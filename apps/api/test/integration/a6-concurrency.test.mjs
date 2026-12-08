import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

// Agent 6 independent probe 3: concurrency and idempotency, by firing real parallel HTTP requests at the real application and database.
// Documented rules checked: documents refuse a stale edit (409); webhooks and intake are idempotent; an invitation joins one person once;
// a queued workflow run is executed once. Where the product has NO idempotency rule (a plain double submit), the test records the
// observed behaviour in the output instead of inventing a rule.
const SECRET = `whsec_${randomBytes(12).toString('hex')}`; // generated per run: never a literal
const par = (n, make) => Promise.all(Array.from({ length: n }, (_, i) => make(i)));

describe('A6 concurrency and idempotency', { skip }, () => {
  let t; let W; let ws; let project; let seq = 0;
  const notes = {};
  const hook = async (event) => { const body = JSON.stringify(event); const ts = Math.floor(Date.now() / 1000); const r = await fetch(`${t.base}/billing/webhook`, { method: 'POST', body, headers: { 'stripe-signature': `t=${ts},v1=${createHmac('sha256', SECRET).update(`${ts}.${body}`).digest('hex')}`, 'content-type': 'application/json' } }); return { status: r.status, body: await r.json().catch(() => null) }; };

  before(async () => {
    t = await boot({ STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: SECRET, STRIPE_PRICE_PRO: 'price_pro' });
    for (const n of ['own', 'a', 'b', 'c']) await t.user(n);
    W = await t.workspace('own'); await t.plan(W.id, 'ENTERPRISE'); ws = `/workspaces/${W.id}`;
    project = (await t.call('own', 'POST', `${ws}/projects`, { name: 'Race' })).body;
  });
  after(async () => { console.log('A6 CONCURRENCY NOTES', JSON.stringify(notes)); await t?.close(); });

  test('document: five edits from the same base version, exactly one wins and the rest are refused with 409 (no lost update, no 500)', async () => {
    const doc = (await t.call('own', 'POST', `${ws}/documents`, { title: 'Race doc', content: 'x' })).body;
    const results = await par(5, (i) => t.call('own', 'PATCH', `${ws}/documents/${doc.id}`, { title: `Edit ${i}`, baseUpdatedAt: doc.updatedAt }));
    const codes = results.map((r) => r.status).sort();
    assert.deepEqual(codes, [200, 409, 409, 409, 409], JSON.stringify(results.map((r) => r.body?.message)));
    const final = (await t.call('own', 'GET', `${ws}/documents/${doc.id}`)).body;
    assert.equal(final.title, results.find((r) => r.status === 200).body.title, 'the stored title is the winner’s');
  });

  test('task: parallel edits of DIFFERENT fields all survive; parallel edits of the SAME field end on one of the values; no 5xx', async () => {
    const task = (await t.call('own', 'POST', `${ws}/tasks`, { title: 'Race task', projectId: project.id })).body;
    const mixed = await par(3, (i) => t.call('own', 'PATCH', `${ws}/tasks/${task.id}`, [{ title: 'Renamed in parallel' }, { priority: 'HIGH' }, { status: 'IN_PROGRESS' }][i]));
    assert.ok(mixed.every((r) => r.status === 200), JSON.stringify(mixed.map((r) => r.status)));
    const after = await t.prisma.task.findUniqueOrThrow({ where: { id: task.id } }); // read the row itself: the GET shape is not the point here
    const lost = [after.title !== 'Renamed in parallel' && 'title', after.priority !== 'HIGH' && 'priority', after.status !== 'IN_PROGRESS' && 'status'].filter(Boolean);
    notes.taskParallelDifferentFieldsLost = lost;
    assert.deepEqual(lost, [], 'a field edit was overwritten by a concurrent edit of another field');
    const same = await par(6, (i) => t.call('own', 'PATCH', `${ws}/tasks/${task.id}`, { title: `Same field ${i}` }));
    assert.ok(same.every((r) => r.status < 500), JSON.stringify(same.map((r) => r.status)));
    assert.match((await t.prisma.task.findUniqueOrThrow({ where: { id: task.id } })).title, /^Same field [0-5]$/);
  });

  test('double submit: five identical task creates (no idempotency rule exists for tasks: the count is recorded); five identical Intake captures with one idempotencyKey create ONE item', async () => {
    const tasks = await par(5, () => t.call('own', 'POST', `${ws}/tasks`, { title: 'Double click', projectId: project.id }));
    assert.ok(tasks.every((r) => r.status === 201));
    notes.identicalTaskCreatesProduced = await t.prisma.task.count({ where: { workspaceId: W.id, title: 'Double click' } });
    const key = `a6-key-${t.run}-1`;
    const items = await par(5, () => t.call('own', 'POST', `${ws}/captures`, { title: 'Phone call', idempotencyKey: key }));
    assert.ok(items.every((r) => r.status === 201 || r.status === 200), JSON.stringify(items.map((r) => [r.status, r.body?.message])));
    assert.equal(await t.prisma.captureItem.count({ where: { workspaceId: W.id, idempotencyKey: key } }), 1);
    assert.equal(new Set(items.map((r) => r.body.id)).size, 1, 'every retry returns the same item');
  });

  test('webhook replay: the same signed event delivered eight times at once is applied once; the subscription and invoice are single rows', async () => {
    const sub = { object: 'subscription', id: `sub_${t.run}`, customer: `cus_${t.run}`, status: 'active', metadata: { workspaceId: W.id, plan: 'PRO' }, cancel_at_period_end: false, current_period_end: Math.floor(Date.now() / 1000) + 86400 * 30, items: { data: [{ price: { id: 'price_pro' }, quantity: 1 }] } };
    const event = { id: `evt_replay_${t.run}`, type: 'customer.subscription.created', data: { object: sub } };
    const results = await par(8, () => hook(event));
    notes.webhookResults = results.map((r) => r.body?.result ?? r.status);
    assert.ok(results.every((r) => r.status === 200), JSON.stringify(results));
    assert.equal(results.filter((r) => r.body.result === 'applied').length, 1);
    assert.equal(await t.prisma.subscription.count({ where: { workspaceId: W.id } }), 1);
    const invoice = { id: `evt_inv_${t.run}`, type: 'invoice.paid', data: { object: { id: `in_${t.run}`, object: 'invoice', customer: `cus_${t.run}`, number: 'A6-1', status: 'paid', total: 100, currency: 'aud', hosted_invoice_url: 'https://invoice.stripe.test/i', created: Math.floor(Date.now() / 1000) } } };
    await par(6, () => hook(invoice));
    assert.equal(await t.prisma.billingInvoice.count({ where: { workspaceId: W.id } }), 1);
  });

  test('invitation: one token accepted by two different people at once joins exactly one; the same person twice joins once', async () => {
    const make = async (email) => (await t.call('own', 'POST', `${ws}/members/invitations`, { email, role: 'MEMBER' })).body.token;
    const token = await make(`a-${t.run}@integration.test`);
    const racers = await par(2, (i) => t.call(['a', 'b'][i], 'POST', `/invitations/${token}/accept`));
    notes.invitationTwoPeople = racers.map((r) => r.status);
    const joined = await t.prisma.workspaceMember.count({ where: { workspaceId: W.id, user: { email: { in: [`a-${t.run}@integration.test`, `b-${t.run}@integration.test`] } } } });
    assert.ok(racers.every((r) => r.status < 500), JSON.stringify(racers));
    assert.equal(racers.filter((r) => r.status === 201).length, 1, 'a single-use invitation can be used once');
    assert.ok(joined <= 1, `${joined} people joined`);
    const token2 = await make(`c-${t.run}@integration.test`);
    const same = await par(4, () => t.call('c', 'POST', `/invitations/${token2}/accept`));
    assert.ok(same.every((r) => r.status < 500));
    assert.equal(await t.prisma.workspaceMember.count({ where: { workspaceId: W.id, user: { email: `c-${t.run}@integration.test` } } }), 1);
  });

  test('workflow: two runner ticks at once execute a queued run once (one follow-up task)', async () => {
    const wf = (await t.call('own', 'POST', `${ws}/workflows`, { name: 'Once', description: '', enabled: true, trigger: { type: 'task_status_changed', toStatus: 'COMPLETED' }, steps: [{ id: 'a', type: 'create_task', title: 'Follow-up once' }] })).body;
    const task = (await t.call('own', 'POST', `${ws}/tasks`, { title: 'Finish me' })).body;
    await t.call('own', 'PATCH', `${ws}/tasks/${task.id}`, { status: 'COMPLETED' });
    const { WorkflowRunner } = await import('../../dist/workflows/workflow-runner.service.js');
    const runner = t.get(WorkflowRunner);
    await Promise.all([runner.tick(), runner.tick(), runner.tick()]);
    assert.equal(await t.prisma.workflowRun.count({ where: { workflowId: wf.id, status: 'SUCCEEDED' } }), 1);
    assert.equal(await t.prisma.task.count({ where: { workspaceId: W.id, title: 'Follow-up once' } }), 1, 'the step ran once');
  });

  test('retries: deleting twice answers 200 then 404; repeating a PATCH with the same body is harmless; neither is a 5xx', async () => {
    const task = (await t.call('own', 'POST', `${ws}/tasks`, { title: 'Retry me' })).body;
    const patch = await par(3, () => t.call('own', 'PATCH', `${ws}/tasks/${task.id}`, { priority: 'LOW' }));
    assert.ok(patch.every((r) => r.status === 200));
    const del = [await t.call('own', 'DELETE', `${ws}/tasks/${task.id}`), await t.call('own', 'DELETE', `${ws}/tasks/${task.id}`)];
    notes.deleteTwice = del.map((r) => r.status);
    assert.equal(del[0].status, 200); assert.equal(del[1].status, 404);
    const raced = (await t.call('own', 'POST', `${ws}/tasks`, { title: 'Delete race' })).body;
    const r = await par(4, () => t.call('own', 'DELETE', `${ws}/tasks/${raced.id}`));
    assert.ok(r.every((x) => x.status === 200 || x.status === 404), JSON.stringify(r.map((x) => x.status)));
  });
});
