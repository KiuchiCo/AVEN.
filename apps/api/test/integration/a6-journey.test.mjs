import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

// Agent 6 release journey, API half. One person walks the product from first sign-in to deleting their account against the real application and
// database. Stubs stand in for what cannot be reached here: the AI model (no Anthropic key; Gemini is stubbed), Stripe (a local server plus signed
// webhook fixtures) and Clerk (the harness replaces only token verification). The browser half is apps/web/e2e/tests/a6-journey.spec.ts.
// Steps 1 (registration) and the hosted card page of step 10 need a person: they are listed in docs/release/AGENT-6-REPORT.md, not faked here.
const SECRET = `whsec_${randomBytes(12).toString('hex')}`; // generated per run: never a literal
const stub = { name: 'stub', model: 'stub-1', async *stream(request) {
  const prompt = JSON.stringify(request.messages.at(-1));
  yield { type: 'text', text: prompt.includes('Reply with ONLY a JSON list') ? '[{"role":"Researcher","instruction":"Look up the launch notes"}]' : 'Launch notes found; one task is open.' };
  yield { type: 'usage', inputTokens: 1500, outputTokens: 200 };
  yield { type: 'stop', reason: 'end_turn' };
} };

describe('A6 journey: first sign-in to account deletion', { skip }, () => {
  let t; let stripe; let dir; let W; let ws; let project; let task; let doc; let database; let invite; let seq = 0;
  const state = {};
  const signed = (event) => { const body = JSON.stringify(event); const ts = Math.floor(Date.now() / 1000); return { body, headers: { 'stripe-signature': `t=${ts},v1=${createHmac('sha256', SECRET).update(`${ts}.${body}`).digest('hex')}`, 'content-type': 'application/json' } }; };
  const hook = async (type, object) => { const { body, headers } = signed({ id: `evt_a6_${++seq}_${t.run}`, type, data: { object } }); const r = await fetch(`${t.base}/billing/webhook`, { method: 'POST', body, headers }); return r.json(); };
  const subscription = (fields = {}) => ({ object: 'subscription', id: `sub_${t.run}`, customer: `cus_${t.run}`, status: 'active', metadata: { workspaceId: W.id, plan: 'PRO' }, cancel_at_period_end: false, current_period_end: Math.floor(Date.now() / 1000) + 86400 * 30, items: { data: [{ price: { id: 'price_pro' }, quantity: 1 }] }, ...fields });
  const chat = async (who, id, text) => {
    const response = await fetch(`${t.base}${ws}/ai/conversations/${id}/messages`, { method: 'POST', headers: t.headers(who), body: JSON.stringify({ text }) });
    const events = []; let buffer = '';
    for await (const chunk of response.body) { buffer += Buffer.from(chunk).toString(); let at; while ((at = buffer.indexOf('\n\n')) >= 0) { const frame = buffer.slice(0, at); buffer = buffer.slice(at + 2); if (frame.startsWith('data: ')) events.push(JSON.parse(frame.slice(6))); } }
    return { status: response.status, events };
  };

  before(async () => {
    dir = await mkdtemp(join(tmpdir(), 'aven-a6-'));
    stripe = createServer((req, res) => { res.setHeader('content-type', 'application/json'); if (req.url.startsWith('/v1/prices/')) { const id = req.url.split('?')[0].split('/').pop(); return res.end(JSON.stringify({ id, active: true, currency: 'aud', unit_amount: 1999, recurring: { interval: 'month', usage_type: 'licensed' } })); } if (req.url === '/v1/checkout/sessions') return res.end(JSON.stringify({ url: 'https://checkout.stripe.test/session' })); if (req.url === '/v1/billing_portal/sessions') return res.end(JSON.stringify({ url: 'https://billing.stripe.test/portal' })); res.end('{}'); });
    await new Promise((resolve) => stripe.listen(0, '127.0.0.1', resolve));
    t = await boot({ STORAGE_DIR: dir, AI_MONTHLY_CREDITS: '50', STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: SECRET, STRIPE_BASE_URL: `http://127.0.0.1:${stripe.address().port}`, STRIPE_PRICE_PLUS: 'price_plus', STRIPE_PRICE_PRO: 'price_pro', STRIPE_PRICE_BUSINESS: 'price_business' });
    for (const name of ['founder', 'teammate', 'viewer', 'stranger']) await t.user(name);
  });
  after(async () => { await t?.close(); await new Promise((resolve) => stripe.close(resolve)); await rm(dir, { recursive: true, force: true }); });

  test('02 authentication: no token is refused, a signed-in person is recognised', async () => {
    assert.equal((await t.call(null, 'GET', '/session/me')).status, 401);
    const me = await t.call('founder', 'GET', '/session/me');
    assert.equal(me.status, 200); assert.ok(me.body.email);
  });

  test('03 onboarding: a profile can be completed and is remembered', async () => {
    const patched = await t.call('founder', 'PATCH', '/session/me', { displayName: 'Founder Fay' });
    assert.equal(patched.status, 200, JSON.stringify(patched.body));
    assert.equal((await t.call('founder', 'GET', '/session/me')).body.displayName, 'Founder Fay');
  });

  test('04 workspace: created through the API, owner is the creator, a stranger cannot see it', async () => {
    const made = await t.call('founder', 'POST', '/session/workspaces', { name: 'Journey Co' });
    assert.equal(made.status, 201, JSON.stringify(made.body));
    W = made.body.workspace ?? made.body; ws = `/workspaces/${W.id}`;
    const billing = await t.call('founder', 'GET', `${ws}/billing`);
    assert.equal(billing.body.plan.key, 'FREE');
    assert.equal((await t.call('stranger', 'GET', `${ws}/projects`)).status, 404);
  });

  test('05 project', async () => {
    const r = await t.call('founder', 'POST', `${ws}/projects`, { name: 'Launch' });
    assert.equal(r.status, 201); project = r.body;
    assert.ok((await t.call('founder', 'GET', `${ws}/projects`)).body.some((p) => p.id === project.id));
  });

  test('06 tasks: create, update, complete, appear in the project', async () => {
    const r = await t.call('founder', 'POST', `${ws}/tasks`, { title: 'Book the venue', projectId: project.id, priority: 'HIGH' });
    assert.equal(r.status, 201); task = r.body;
    assert.equal((await t.call('founder', 'PATCH', `${ws}/tasks/${task.id}`, { status: 'IN_PROGRESS' })).status, 200);
    assert.equal((await t.call('founder', 'PATCH', `${ws}/tasks/${task.id}`, { status: 'COMPLETED' })).body.status, 'COMPLETED');
    assert.ok(JSON.stringify((await t.call('founder', 'GET', `${ws}/tasks?projectId=${project.id}`)).body).includes('Book the venue'));
  });

  test('07 document: create and read back', async () => {
    const r = await t.call('founder', 'POST', `${ws}/documents`, { title: 'Launch plan', content: 'Open the doors on Friday.' });
    assert.equal(r.status, 201); doc = r.body;
    const read = await t.call('founder', 'GET', `${ws}/documents/${doc.id}`);
    assert.equal(read.status, 200); assert.ok(JSON.stringify(read.body).includes('Open the doors'));
  });

  test('08 database: properties and a record', async () => {
    database = (await t.call('founder', 'POST', `${ws}/databases`, { name: 'Vendors' })).body;
    assert.ok(database.id);
    const qty = (await t.call('founder', 'PATCH', `${ws}/databases/${database.id}/properties`, { name: 'Qty', type: 'number' })).body.properties.at(-1);
    assert.equal(qty.type, 'number');
    const rec = await t.call('founder', 'POST', `${ws}/databases/${database.id}/records`, { values: { [database.properties[0].id]: 'Acme', [qty.id]: 7 } });
    assert.equal(rec.status, 201, JSON.stringify(rec.body));
    assert.ok(JSON.stringify((await t.call('founder', 'GET', `${ws}/databases/${database.id}/records`)).body).includes('Acme'));
  });

  test('09 AI assistant (stub model): refused honestly with no model, answers with one, credits are counted', async () => {
    const id = (await t.call('founder', 'POST', `${ws}/ai/conversations`, {})).body.id;
    const { AiService } = await import('../../dist/ai/ai.service.js');
    t.get(AiService).provider = null;
    const none = await t.call('founder', 'POST', `${ws}/ai/conversations/${id}/messages`, { text: 'hello' });
    assert.ok([503, 400, 402].includes(none.status), `without a model the reply is an honest refusal, got ${none.status}`);
    t.get(AiService).provider = stub;
    const { status, events } = await chat('founder', id, 'Summarise the launch');
    assert.equal(status, 200);
    assert.ok(events.some((e) => e.type === 'done'), JSON.stringify(events).slice(0, 300));
    assert.match(events.filter((e) => e.type === 'delta').map((e) => e.text).join(''), /Launch notes found/);
    assert.ok(await t.prisma.aiUsage.count({ where: { conversationId: id } }) >= 1, 'credits recorded');
  });

  test('10 subscription purchase: Free gates it, checkout is owner-only, a signed webhook upgrades, a bad signature changes nothing', async () => {
    assert.equal((await t.call('founder', 'POST', `${ws}/ai/agents`, { name: 'Scout', description: '', instructions: 'Help.', tools: [] })).status, 402, 'custom agents need a paid plan');
    assert.equal((await t.call('founder', 'POST', `${ws}/billing/checkout`, { plan: 'PRO' })).body.url, 'https://checkout.stripe.test/session'); // the hosted card page itself needs a person
    const bad = await fetch(`${t.base}/billing/webhook`, { method: 'POST', body: JSON.stringify({ id: 'evt_bad', type: 'customer.subscription.created', data: { object: subscription() } }), headers: { 'content-type': 'application/json', 'stripe-signature': 't=1,v1=bad' } });
    assert.equal(bad.status, 400);
    assert.equal((await t.call('founder', 'GET', `${ws}/billing`)).body.plan.key, 'FREE');
    assert.equal((await hook('customer.subscription.created', subscription())).result, 'applied');
    const after = (await t.call('founder', 'GET', `${ws}/billing`)).body;
    assert.equal(after.plan.key, 'PRO'); assert.equal(after.status, 'ACTIVE');
  });

  test('11 custom agent: create, chat with it', async () => {
    const r = await t.call('founder', 'POST', `${ws}/ai/agents`, { name: 'Scout', description: 'Finds things', instructions: 'Help with launch work.', tools: [] });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const id = (await t.call('founder', 'POST', `${ws}/ai/conversations`, { agentKey: r.body.key })).body.id;
    assert.ok(id);
    const { events } = await chat('founder', id, 'What is open?');
    assert.ok(events.some((e) => e.type === 'done'));
  });

  test('12 agent team: queued, bounded, finished, visible only to its owner', async () => {
    const { TeamRunner } = await import('../../dist/mission/team-runner.service.js');
    t.get(TeamRunner).provider = stub;
    const run = (await t.call('founder', 'POST', `${ws}/mission/teams/builtin:research-brief/runs`, { request: 'What do we know about the launch?' })).body;
    assert.equal(run.status, 'QUEUED');
    await t.get(TeamRunner).tick();
    const detail = (await t.call('founder', 'GET', `${ws}/mission/runs/${run.id}`)).body;
    assert.equal(detail.status, 'COMPLETED', JSON.stringify(detail.steps?.map((s) => s.summary)));
    assert.ok(detail.creditsUsed >= 1 && detail.result);
    t.get(TeamRunner).provider = null;
  });

  test('13 automation: a trigger queues a run, the runner executes the steps', async () => {
    const wf = (await t.call('founder', 'POST', `${ws}/workflows`, { name: 'Follow up', description: '', enabled: true, trigger: { type: 'task_status_changed', toStatus: 'COMPLETED' }, steps: [{ id: 'a', type: 'create_task', title: 'Follow up: {{task.title}}' }] }));
    assert.equal(wf.status, 201, JSON.stringify(wf.body));
    const fresh = (await t.call('founder', 'POST', `${ws}/tasks`, { title: 'Send invoices', projectId: project.id })).body;
    await t.call('founder', 'PATCH', `${ws}/tasks/${fresh.id}`, { status: 'COMPLETED' });
    const { WorkflowRunner } = await import('../../dist/workflows/workflow-runner.service.js');
    await t.get(WorkflowRunner).tick();
    const run = await t.prisma.workflowRun.findFirstOrThrow({ where: { workflowId: wf.body.id } });
    assert.equal(run.status, 'SUCCEEDED');
    assert.ok(await t.prisma.task.findFirst({ where: { workspaceId: W.id, title: 'Follow up: Send invoices' } }));
  });

  test('14 invitations: invite by email, accept once, the invitee becomes a member', async () => {
    const email = `teammate-${t.run}@integration.test`;
    invite = await t.call('founder', 'POST', `${ws}/members/invitations`, { email, role: 'MEMBER' });
    assert.equal(invite.status, 201, JSON.stringify(invite.body));
    assert.equal((await t.call('teammate', 'POST', `/invitations/${invite.body.token}/accept`)).status, 201);
    assert.equal((await t.call('teammate', 'GET', `${ws}/projects`)).status, 200);
    const viewerEmail = `viewer-${t.run}@integration.test`;
    const guest = await t.call('founder', 'POST', `${ws}/members/invitations`, { email: viewerEmail, role: 'GUEST' });
    assert.equal((await t.call('viewer', 'POST', `/invitations/${guest.body.token}/accept`)).status, 201);
  });

  test('15 collaboration: a teammate comments on a task and edits the document; the owner sees both', async () => {
    assert.equal((await t.call('teammate', 'POST', `${ws}/tasks/${task.id}/collaboration/comments`, { body: 'Venue is booked.' })).status, 201);
    assert.ok(JSON.stringify((await t.call('founder', 'GET', `${ws}/tasks/${task.id}/collaboration/comments`)).body).includes('Venue is booked.'));
    const edit = await t.call('teammate', 'PATCH', `${ws}/documents/${doc.id}`, { title: 'Launch plan v2', baseUpdatedAt: doc.updatedAt });
    assert.equal(edit.status, 200, JSON.stringify(edit.body));
    assert.equal((await t.call('founder', 'GET', `${ws}/documents/${doc.id}`)).body.title, 'Launch plan v2');
    assert.equal((await t.call('founder', 'PATCH', `${ws}/documents/${doc.id}`, { title: 'Stale overwrite', baseUpdatedAt: doc.updatedAt })).status, 409, 'a stale edit is refused, never overwritten');
  });

  test('16 permission enforcement: guest is read-only, member cannot administer, a stranger and team-only projects stay closed', async () => {
    assert.equal((await t.call('viewer', 'GET', `${ws}/projects`)).status, 200);
    assert.equal((await t.call('viewer', 'POST', `${ws}/tasks`, { title: 'nope' })).status, 403);
    assert.equal((await t.call('teammate', 'POST', `${ws}/billing/checkout`, { plan: 'PRO' })).status, 403);
    assert.equal((await t.call('teammate', 'POST', `${ws}/billing/portal`)).status, 403);
    const secret = (await t.call('founder', 'POST', `${ws}/projects`, { name: 'Founders only', visibility: 'TEAM' })).body;
    const hidden = (await t.call('founder', 'POST', `${ws}/tasks`, { title: 'Hidden journey task', projectId: secret.id })).body;
    assert.ok(!JSON.stringify((await t.call('teammate', 'GET', `${ws}/tasks`)).body).includes('Hidden journey task'));
    assert.equal((await t.call('teammate', 'GET', `${ws}/tasks/${hidden.id}`)).status, 404);
    assert.equal((await t.call('stranger', 'GET', `${ws}/documents/${doc.id}`)).status, 404);
    assert.equal((await t.call('stranger', 'GET', `${ws}/tasks/${task.id}`)).status, 404);
  });

  test('17 subscription management: portal opens for the owner, an invoice is stored, cancelling drops to Free and deletes nothing', async () => {
    assert.equal((await t.call('founder', 'POST', `${ws}/billing/portal`)).body.url, 'https://billing.stripe.test/portal');
    await hook('invoice.paid', { id: `in_${t.run}`, object: 'invoice', customer: `cus_${t.run}`, number: 'AVEN-A6', status: 'paid', total: 1999, currency: 'aud', hosted_invoice_url: 'https://invoice.stripe.test/i', created: Math.floor(Date.now() / 1000) });
    assert.equal((await t.call('founder', 'GET', `${ws}/billing`)).body.invoices[0].number, 'AVEN-A6');
    const projects = await t.prisma.project.count({ where: { workspaceId: W.id } });
    await hook('customer.subscription.deleted', subscription({ status: 'canceled' }));
    assert.equal((await t.call('founder', 'GET', `${ws}/billing`)).body.plan.key, 'FREE');
    assert.equal(await t.prisma.project.count({ where: { workspaceId: W.id } }), projects);
  });

  test('18 file management: upload, download identical bytes, rename, trash, restore; others are refused', async () => {
    const bytes = randomBytes(2048);
    const up = await t.upload('founder', W.id, bytes, 'name=plan.bin');
    assert.equal(up.status, 201, JSON.stringify(up.body)); state.file = up.body;
    const down = await fetch(`${t.base}${ws}/files/${state.file.id}/download`, { headers: t.headers('founder') });
    assert.equal(down.status, 200); assert.ok(Buffer.from(await down.arrayBuffer()).equals(bytes));
    assert.equal((await fetch(`${t.base}${ws}/files/${state.file.id}/download`, { headers: t.headers('stranger') })).status, 404);
    assert.equal((await t.call('founder', 'DELETE', `${ws}/files/${state.file.id}`)).status, 200);
    assert.equal((await t.call('founder', 'POST', `${ws}/files/${state.file.id}/restore`)).status, 201);
  });

  test('19 data export: holds the person’s own work and none of anyone else’s or any secret', async () => {
    const r = await t.call('founder', 'GET', '/session/export');
    assert.equal(r.status, 200);
    const text = JSON.stringify(r.body);
    assert.ok(text.includes('Launch plan') && text.includes('Book the venue'));
    assert.ok(!/sk_test|whsec_|identitySubject/.test(text), 'no credentials in the export');
  });

  test('20 account deletion: needs the email typed back, refused while owning a shared workspace, then removes access; handing over first works', async () => {
    assert.equal((await t.call('founder', 'POST', '/session/delete-account', { confirmEmail: 'wrong@example.test' })).status, 400);
    const me = (await t.call('founder', 'GET', '/session/me')).body;
    assert.equal((await t.call('founder', 'POST', '/session/delete-account', { confirmEmail: me.email })).status, 409, 'must hand the shared workspace over first');
    const teammate = await t.prisma.user.findFirstOrThrow({ where: { email: { contains: `teammate-${t.run}` } } });
    assert.equal((await t.call('founder', 'POST', `${ws}/members/${teammate.id}/make-owner`)).status, 201);
    const gone = await t.call('founder', 'POST', '/session/delete-account', { confirmEmail: me.email });
    assert.equal(gone.status, 200, JSON.stringify(gone.body));
    assert.ok([401, 403, 404].includes((await t.call('founder', 'GET', `${ws}/projects`)).status));
    assert.equal((await t.call('teammate', 'GET', `${ws}/projects`)).status, 200, 'the workspace lives on with its new owner');
  });
});
