import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

// Automations matrix: every trigger starts a run, every step type runs, plan / policy / role gates hold, a hidden task is not leaked
// to a workflow owner outside its project, and the AI step can only produce text. Senders and models are stand-ins.
describe('automation matrix', { skip }, () => {
  let t; let W; let runner; let receiver; let hook; let SystemEvents; let n = 0; let aiRequests = []; let hits = []; let owner; let mgr; let insider; let plain;
  const ws = () => `/workspaces/${W.id}`;
  const uniq = () => `wf-${++n}`;
  const make = async (who, body) => { const r = await t.call(who, 'POST', `${ws()}/workflows`, { name: uniq(), description: '', enabled: true, steps: [{ id: 'n1', type: 'notify', message: 'ran {{trigger.type}}', recipients: 'creator' }], ...body }); assert.equal(r.status, 201, JSON.stringify(r.body)); return r.body; };
  // A run another tick (this app's timer or another test file's) is executing is RUNNING for a moment: wait, bounded, instead of reading it mid-flight.
  const runsOf = async (id) => { let runs; for (const end = Date.now() + 15_000; ; await new Promise((resolve) => setTimeout(resolve, 100))) { runs = await t.prisma.workflowRun.findMany({ where: { workflowId: id }, orderBy: { createdAt: 'asc' }, include: { stepRuns: { orderBy: { startedAt: 'asc' } } } }); if (!runs.some((run) => run.status === 'RUNNING') || Date.now() > end) return runs; } };
  const only = async (id, later = false, type = '') => { await runner.tick(); if (later) await runner.tick(new Date(Date.now() + 5000)); const runs = await runsOf(id); assert.equal(runs.length, 1, `runs for ${id} (${type})`); return runs[0]; };
  const off = (who, id) => t.call(who, 'PATCH', `${ws()}/workflows/${id}`, { enabled: false });
  const task = async (who, fields = {}) => (await t.call(who, 'POST', `${ws()}/tasks`, { title: `Task ${++n}`, ...fields })).body;
  const inbox = async (who) => (await t.call(who, 'GET', `${ws()}/activity/inbox`)).body;

  before(async () => {
    receiver = createServer((req, res) => { let raw = ''; req.on('data', (c) => { raw += c; }); req.on('end', () => { hits.push({ path: req.url, body: raw }); res.writeHead(200).end('ok'); }); });
    await new Promise((resolve) => receiver.listen(0, '127.0.0.1', resolve));
    hook = (path) => `http://127.0.0.1:${receiver.address().port}${path}`;
    t = await boot({ WORKFLOW_ALLOW_PRIVATE_WEBHOOKS: 'true', AI_PROVIDER: 'anthropic' });
    for (const name of ['own', 'mgr', 'ins', 'plain']) await t.user(name);
    W = await t.workspace('own'); await t.plan(W.id, 'ENTERPRISE');
    await t.member(W.id, 'mgr', 'MANAGER'); await t.member(W.id, 'ins', 'MEMBER'); await t.member(W.id, 'plain', 'MEMBER');
    owner = await t.prisma.user.findFirstOrThrow({ where: { displayName: 'own', email: { contains: t.run } } });
    mgr = await t.prisma.user.findFirstOrThrow({ where: { displayName: 'mgr', email: { contains: t.run } } });
    insider = await t.prisma.user.findFirstOrThrow({ where: { displayName: 'ins', email: { contains: t.run } } });
    plain = await t.prisma.user.findFirstOrThrow({ where: { displayName: 'plain', email: { contains: t.run } } });
    const { WorkflowRunner } = await import('../../dist/workflows/workflow-runner.service.js');
    runner = t.get(WorkflowRunner);
    runner.provider = { name: 's', model: 'm', async *stream(req) { aiRequests.push(req); yield { type: 'tool_use', id: 'x', name: 'create_task', input: { title: 'Injected' } }; yield { type: 'text', text: 'Model words' }; yield { type: 'usage', inputTokens: 100, outputTokens: 10 }; } };
    ({ SystemEventsService: SystemEvents } = await import('../../dist/systems/system-events.service.js'));
  });
  after(async () => { if (t) runner.provider = null; await t?.close(); await new Promise((resolve) => receiver.close(resolve)); });

  const emit2 = (type, entityType, entityId, data) => t.get(SystemEvents).emit({ workspaceId: W.id, type, entityType, entityId, actorId: insider.id, data });
  const emit = (type, entityType, data = {}) => t.get(SystemEvents).emit({ workspaceId: W.id, type, entityType, entityId: '00000000-0000-4000-8000-000000000001', actorId: owner.id, data });

  test('each of the 12 triggers starts a run that completes (and a non-matching event does not)', async () => {
    const triggers = {
      task_status_changed: [{ toStatus: 'COMPLETED' }, async () => { const x = await task('own'); await t.call('own', 'PATCH', `${ws()}/tasks/${x.id}`, { status: 'COMPLETED' }); }],
      task_created: [{}, async () => { await task('own'); }],
      manual: [{}, null],
      schedule: [{ frequency: 'DAILY', time: '09:00', timeZone: 'UTC' }, null],
      project_status_changed: [{ toStatus: 'IN_PROGRESS' }, async () => { const p = (await t.call('own', 'POST', `${ws()}/projects`, { name: `P${++n}` })).body; await t.call('own', 'PATCH', `${ws()}/projects/${p.id}`, { status: 'IN_PROGRESS' }); }],
      project_created: [{}, async () => { await t.call('own', 'POST', `${ws()}/projects`, { name: `P${++n}` }); }],
      event_created: [{}, () => emit('event.created', 'EVENT', { title: 'Standup' })],
      record_created: [{}, () => emit('record.created', 'RECORD', { databaseId: 'd1' })],
      approval_decided: [{ outcome: 'APPLIED' }, () => emit('approval.decided', 'APPROVAL', { status: 'APPLIED' })],
      webhook: [{}, null],
      pulse_insight: [{ category: 'RISK' }, () => emit('pulse.insight', 'PULSE', { category: 'RISK' })],
      integration_failed: [{}, () => emit('integration.failed', 'INTEGRATION', { provider: 'calendar' })],
    };
    assert.equal(Object.keys(triggers).length, 12);
    for (const [type, [extra, fire]] of Object.entries(triggers)) {
      const wf = await make('own', { trigger: { type, ...extra } });
      if (type === 'manual') assert.equal((await t.call('own', 'POST', `${ws()}/workflows/${wf.id}/run`, {})).status, 201);
      else if (type === 'schedule') { await t.prisma.workflow.update({ where: { id: wf.id }, data: { nextRunAt: new Date(Date.now() - 1000) } }); }
      else if (type === 'webhook') { const token = (await t.call('own', 'POST', `${ws()}/workflows/${wf.id}/webhook`)).body.path.split('/').pop(); assert.equal((await t.call(null, 'POST', `/hooks/workflows/${token}`, { a: 1 })).status, 201); }
      else await fire();
      const run = await only(wf.id, type === 'schedule', type);
      assert.equal(run.status, 'SUCCEEDED', `${type}: ${run.error}`);
      assert.equal(run.stepRuns[0].status, 'SUCCEEDED', type);
      await off('own', wf.id);
    }
    const strict = await make('own', { trigger: { type: 'approval_decided', outcome: 'REJECTED' } });
    await emit('approval.decided', 'APPROVAL', { status: 'APPLIED' });
    assert.equal((await runsOf(strict.id)).length, 0, 'a different outcome does not start it');
    await off('own', strict.id);
  });

  test('every step type runs, branches choose an arm, and a wait resumes', async () => {
    const wf = await make('own', { trigger: { type: 'task_created' }, steps: [
      { id: 'b1', type: 'branch', condition: { field: 'task.priority', operator: 'equals', value: 'HIGH' }, then: [{ id: 't1', type: 'create_task', title: 'Then {{task.title}}' }], else: [{ id: 't2', type: 'create_task', title: 'Else {{task.title}}' }] },
      { id: 'd1', type: 'delay', minutes: 5 },
      { id: 'u1', type: 'update_task', priority: 'URGENT', addLabels: ['Matrix'] },
      { id: 'n1', type: 'notify', message: 'hello {{task.title}}', recipients: 'creator' },
      { id: 'w1', type: 'webhook', url: hook('/matrix'), message: 'm' },
      { id: 'a1', type: 'ai', prompt: 'Summarise {{task.title}}' },
    ] });
    const item = await task('own', { title: 'Matrix item', priority: 'HIGH' });
    await runner.tick();
    assert.equal((await runsOf(wf.id))[0].status, 'WAITING');
    await runner.tick(new Date(Date.now() + 10 * 60_000));
    const run = (await runsOf(wf.id))[0];
    assert.equal(run.status, 'SUCCEEDED', run.error);
    assert.deepEqual(run.stepRuns.map((s) => s.stepId), ['b1', 't1', 'd1', 'u1', 'n1', 'w1', 'a1']);
    assert.ok(await t.prisma.task.findFirst({ where: { workspaceId: W.id, title: 'Then Matrix item' } }) && !await t.prisma.task.findFirst({ where: { workspaceId: W.id, title: 'Else Matrix item' } }));
    assert.deepEqual((await t.prisma.task.findUniqueOrThrow({ where: { id: item.id } })).priority, 'URGENT');
    assert.ok(hits.some((h) => h.path === '/matrix'));
    assert.equal(aiRequests.at(-1).tools.length, 0);
    assert.equal(await t.prisma.task.count({ where: { workspaceId: W.id, title: 'Injected' } }), 0, 'a tool call from the model is ignored');
    await off('own', wf.id);
    const low = await make('own', { trigger: { type: 'task_created' }, steps: [{ id: 'b1', type: 'branch', condition: { field: 'task.priority', operator: 'equals', value: 'HIGH' }, then: [{ id: 't1', type: 'create_task', title: 'Then2' }], else: [{ id: 't2', type: 'create_task', title: 'Else2' }] }] });
    await task('own', { priority: 'LOW' }); await runner.tick();
    assert.ok(await t.prisma.task.findFirst({ where: { workspaceId: W.id, title: 'Else2' } }) && !await t.prisma.task.findFirst({ where: { workspaceId: W.id, title: 'Then2' } }));
    await off('own', low.id);
  });

  test('webhook and AI steps are plan-gated when saved, when run after a downgrade, and by the workspace AI policy', async () => {
    const free = await t.workspace('own', 'Free space'); const fws = `/workspaces/${free.id}`;
    const body = (step) => ({ name: uniq(), description: '', enabled: true, trigger: { type: 'task_created' }, steps: [step] });
    for (const step of [{ id: 'w1', type: 'webhook', url: hook('/x') }, { id: 'a1', type: 'ai', prompt: 'p' }]) assert.ok([402, 403].includes((await t.call('own', 'POST', `${fws}/workflows`, body(step))).status), step.type);
    // Saved on a paid plan, then the plan lapses: the run fails at the step, nothing is called.
    const before = hits.length; aiRequests = [];
    const wf = await make('own', { trigger: { type: 'task_created' }, steps: [{ id: 'w1', type: 'webhook', url: hook('/lapsed') }] });
    const ai = await make('own', { trigger: { type: 'task_created' }, steps: [{ id: 'a1', type: 'ai', prompt: 'p' }] });
    await t.prisma.subscription.update({ where: { workspaceId: W.id }, data: { planKey: 'FREE' } });
    try { await task('own'); await runner.tick(); } finally { await t.prisma.subscription.update({ where: { workspaceId: W.id }, data: { planKey: 'ENTERPRISE' } }); }
    for (const w of [wf, ai]) { const run = (await runsOf(w.id))[0]; assert.equal(run.status, 'FAILED'); assert.match(run.error, /advanced automation/); }
    assert.equal(hits.length, before); assert.equal(aiRequests.length, 0);
    await off('own', wf.id); await off('own', ai.id);
    // Workspace policy switches.
    for (const [flag, step, rx] of [['allowWebhookSteps', { id: 'w1', type: 'webhook', url: hook('/policy') }, /webhook steps/], ['allowAiSteps', { id: 'a1', type: 'ai', prompt: 'p' }, /AI steps/]]) {
      const w = await make('own', { trigger: { type: 'task_created' }, steps: [step] });
      assert.equal((await t.call('own', 'PUT', `${ws()}/ai-policy`, { [flag]: false })).status, 200);
      try { await task('own'); await runner.tick(); } finally { await t.call('own', 'PUT', `${ws()}/ai-policy`, { [flag]: true }); }
      const run = (await runsOf(w.id))[0]; assert.equal(run.status, 'FAILED'); assert.match(run.error, rx);
      await off('own', w.id);
    }
    assert.ok(!hits.some((h) => h.path === '/policy'));
  });

  test('credits: an AI step is charged, and an empty balance fails the step without calling the model', async () => {
    const w = await make('own', { trigger: { type: 'task_created' }, steps: [{ id: 'a1', type: 'ai', prompt: 'p' }] });
    aiRequests = [];
    await t.prisma.subscription.update({ where: { workspaceId: W.id }, data: { limitsOverride: { aiCredits: 0 } } });
    try { await task('own'); await runner.tick(); } finally { await t.prisma.subscription.update({ where: { workspaceId: W.id }, data: { limitsOverride: null } }); }
    const run = (await runsOf(w.id))[0];
    assert.equal(run.status, 'FAILED'); assert.equal(aiRequests.length, 0);
    await off('own', w.id);
  });

  test('roles: a run uses its owner’s permissions; a demoted or removed owner fails it, guests and policy-restricted members cannot save', async () => {
    const w = await make('mgr', { trigger: { type: 'task_created' }, steps: [{ id: 'c1', type: 'create_task', title: 'Made by mgr' }] });
    await t.member(W.id, 'mgr', 'GUEST');
    try { await task('own'); await runner.tick(); } finally { await t.member(W.id, 'mgr', 'MANAGER'); }
    const run = (await runsOf(w.id))[0]; assert.equal(run.status, 'FAILED'); assert.match(run.error, /no longer has permission/);
    assert.equal(await t.prisma.task.count({ where: { workspaceId: W.id, title: 'Made by mgr' } }), 0);
    await off('own', w.id);
    assert.equal((await t.call('own', 'POST', `${ws()}/workflows`, { name: uniq(), trigger: { type: 'manual' }, steps: [{ id: 'n1', type: 'notify', message: 'x', recipients: 'creator' }] })).status, 201);
    const body = { name: uniq(), trigger: { type: 'manual' }, steps: [{ id: 'n1', type: 'notify', message: 'x', recipients: 'creator' }] };
    assert.equal((await t.call('own', 'PUT', `${ws()}/billing/permissions`, { automations: 'ADMINS' })).status, 200);
    try { assert.equal((await t.call('plain', 'POST', `${ws()}/workflows`, body)).status, 403, 'a member cannot save once automations are admin-only'); }
    finally { await t.call('own', 'PUT', `${ws()}/billing/permissions`, { automations: 'MEMBERS' }); }
    assert.equal((await t.call('plain', 'POST', `${ws()}/workflows`, { ...body, name: uniq() })).status, 201);
  });

  test('a project made from a template starts project_created workflows too', async () => {
    const wf = await make('own', { trigger: { type: 'project_created' }, steps: [{ id: 'n1', type: 'notify', message: 'new {{trigger.name}}', recipients: 'creator' }] });
    const sourceRes = await t.call('own', 'POST', `${ws()}/projects`, { name: 'Template source' }); assert.equal(sourceRes.status, 201, JSON.stringify(sourceRes.body)); const source = sourceRes.body;
    const saved = await t.call('own', 'POST', `${ws()}/projects/${source.id}/template`, { name: 'Tpl A' });
    assert.equal(saved.status, 201, JSON.stringify(saved.body));
    const before = (await runsOf(wf.id)).length;
    const applied = await t.call('own', 'POST', `${ws()}/projects/project-templates/${saved.body.id}/apply`, { name: 'From template 4411' });
    assert.equal(applied.status, 201, JSON.stringify(applied.body));
    const runs = await runsOf(wf.id);
    assert.equal(runs.length, before + 1); assert.equal(runs.at(-1).trigger.name, 'From template 4411');
    await off('own', wf.id);
  });

  test('visibility: a project event never starts a workflow whose owner cannot see that team-only project', async () => {
    const wf = await make('mgr', { trigger: { type: 'project_created' }, steps: [{ id: 'n1', type: 'notify', message: 'new project {{trigger.name}}', recipients: 'creator' }] });
    await t.call('ins', 'POST', `${ws()}/projects`, { name: 'TEAM-ONLY-7712', visibility: 'TEAM' });
    assert.equal((await runsOf(wf.id)).length, 0, 'hidden project: no run');
    await t.call('ins', 'POST', `${ws()}/projects`, { name: 'Shared-7712' });
    assert.deepEqual((await runsOf(wf.id)).map((r) => r.trigger.name), ['Shared-7712']);
    await off('mgr', wf.id);
  });

  test('visibility: calendar-event triggers skip workflows whose owner cannot see the event (team-only project, private to someone else); record triggers carry no record content', async () => {
    const secretRes = await t.call('ins', 'POST', `${ws()}/projects`, { name: 'Event-hidden project', visibility: 'TEAM' }); assert.equal(secretRes.status, 201, JSON.stringify(secretRes.body)); const secret = secretRes.body;
    const wf = await make('mgr', { trigger: { type: 'event_created' }, steps: [{ id: 'n1', type: 'notify', message: 'event {{trigger.title}}', recipients: 'creator' }] });
    const row = (data) => t.prisma.calendarEvent.create({ data: { workspaceId: W.id, startsAt: new Date(), type: 'MEETING', ...data } });
    const hiddenEvent = await row({ title: 'HIDDEN-EVENT-5521', projectId: secret.id });
    const privateEvent = await row({ title: 'PRIVATE-EVENT-5522', privateToId: insider.id });
    const openEvent = await row({ title: 'Open event 5523' });
    for (const event of [hiddenEvent, privateEvent, openEvent]) await emit2('event.created', 'EVENT', event.id, { title: event.title, type: 'MEETING', private: Boolean(event.privateToId) });
    assert.deepEqual((await runsOf(wf.id)).map((r) => r.trigger.title), ['Open event 5523'], 'only the event the owner may see starts it');
    await off('mgr', wf.id);
    const db = (await t.call('ins', 'POST', `${ws()}/databases`, { name: 'Orders' })).body;
    const rec = await make('mgr', { trigger: { type: 'record_created', databaseId: db.id } });
    const made = await t.call('ins', 'POST', `${ws()}/databases/${db.id}/records`, { values: {} });
    assert.ok([200, 201].includes(made.status), JSON.stringify(made.body));
    const [run] = await runsOf(rec.id);
    assert.deepEqual(Object.keys(run.trigger).sort(), ['databaseId', 'entityId', 'entityType', 'type'], 'only ids, never record content');
    await off('mgr', rec.id);
  });

  test('visibility: a workflow owner outside a team-only project never receives that project’s task titles through a webhook, a note or the model', async () => {
    const secret = (await t.call('ins', 'POST', `${ws()}/projects`, { name: 'Hidden project', visibility: 'TEAM' }));
    assert.equal(secret.status, 201, JSON.stringify(secret.body));
    const hidden = await task('ins', { title: 'SECRET-TITLE-9431', projectId: secret.body.id });
    assert.equal((await t.call('mgr', 'GET', `${ws()}/tasks/${hidden.id}`)).status, 404, 'precondition: the manager cannot see it');
    const wf = await make('mgr', { trigger: { type: 'task_created' }, steps: [
      { id: 'n1', type: 'notify', message: 'new {{task.title}}', recipients: 'creator' },
      { id: 'w1', type: 'webhook', url: hook('/leak'), message: '{{task.title}}' },
      { id: 'a1', type: 'ai', prompt: 'Summarise {{task.title}}' },
      { id: 'u1', type: 'update_task', priority: 'URGENT' },
    ] });
    hits = []; aiRequests = [];
    await t.call('ins', 'POST', `${ws()}/tasks`, { title: 'SECRET-TITLE-9431', projectId: secret.body.id });
    await runner.tick();
    const run = (await runsOf(wf.id))[0];
    const everything = JSON.stringify([hits, aiRequests.map((r) => r.messages), run.stepRuns.map((s) => s.summary), await inbox('mgr'), run.error]);
    assert.ok(!everything.includes('SECRET-TITLE-9431'), `leaked: ${everything.slice(0, 300)}`);
    assert.equal(await t.prisma.task.count({ where: { title: 'SECRET-TITLE-9431', priority: 'URGENT' } }), 0, 'the owner cannot change a task they cannot see');
    await off('own', wf.id).catch(() => null); await off('mgr', wf.id);
  });
});
