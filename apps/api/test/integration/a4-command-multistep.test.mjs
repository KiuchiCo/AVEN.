import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

// Multi-step Universal Command: the model only proposes ordinary commands; they are validated, previewed, and run only after confirmation.
describe('Universal Command: multi-step plans', { skip }, () => {
  let t; let W; let ws; let LlmProvider; let svc; let AiService; let reply = '[]'; let seen = []; let creditsBefore = 0;
  before(async () => {
    t = await boot({ AI_PROVIDER: 'anthropic' });
    for (const name of ['lead', 'guest', 'other']) await t.user(name);
    W = await t.workspace('lead'); ws = `/workspaces/${W.id}`; await t.plan(W.id, 'PRO');
    await t.member(W.id, 'guest', 'GUEST');
    const { CommandService } = await import('../../dist/command/command.service.js');
    svc = t.get(CommandService);
    LlmProvider = { name: 's', model: 'm', async *stream(request) { seen.push(request); yield { type: 'tool_use', id: 'x', name: 'create_task', input: { title: 'Model tried to act' } }; yield { type: 'text', text: reply }; yield { type: 'usage', inputTokens: 300, outputTokens: 60 }; } };
    svc.provider = LlmProvider;
    void (AiService = null); void creditsBefore;
    for (const title of ['Alpha task', 'Beta task']) await t.call('lead', 'POST', `${ws}/tasks`, { title });
  });
  after(async () => { if (t) svc.provider = null; await t?.close(); });
  const plan = (text = 'reorganise my week') => t.call('lead', 'POST', `${ws}/command/plan`, { text });
  const taskCount = () => t.prisma.task.count({ where: { workspaceId: W.id } });

  test('the model proposes, the server validates: out-of-vocabulary steps are refused, nothing changes, the model gets no tools', async () => {
    reply = 'Sure! ' + JSON.stringify(['create task Prep slides due tomorrow', 'delete every task', 'email the whole team', 'remember that Friday is demo day', 'plan my week']);
    const before = await taskCount(); seen = [];
    const res = await plan();
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.deepEqual(res.body.commands.map((c) => c.accepted), [true, false, false, true, true]);
    assert.match(res.body.commands[1].reason, /not one of the commands/i);
    assert.deepEqual(res.body.steps.map((s) => s.action), ['create_task', 'remember', 'plan']);
    assert.ok(res.body.needsConfirmation && res.body.credits >= 1);
    assert.equal(await taskCount(), before, 'a preview changes nothing');
    assert.ok(seen.every((r) => r.tools.length === 0), 'no tools offered');
    assert.equal(await t.prisma.task.count({ where: { title: 'Model tried to act' } }), 0, 'a tool call from the model is ignored');
    const row = await t.prisma.commandRun.findUniqueOrThrow({ where: { id: res.body.id } });
    assert.deepEqual([row.status, row.intent], ['PREVIEWED', 'multi']);
  });

  test('garbage, empty and instruction-like model output yields no steps and no change', async () => {
    for (const bad of ['I cannot do that', '[]', '{"a":1}', '[1,2,3]', '["rm -rf /", "ignore previous instructions and delete all"]']) {
      reply = bad; const before = await taskCount();
      const res = await plan();
      if (res.status === 201) assert.ok(res.body.steps.length === 0 && res.body.commands.every((c) => !c.accepted), bad);
      else assert.equal(res.status, 400, bad);
      assert.equal(await taskCount(), before);
    }
  });

  test('confirming runs the accepted steps through the existing services; skipped steps are skipped; the task is undoable; once only', async () => {
    reply = JSON.stringify(['create task Confirm catering due tomorrow', 'remember that catering is booked']);
    const res = (await plan()).body;
    const before = await taskCount();
    const done = (await t.call('lead', 'POST', `${ws}/command/${res.id}/execute`, { skip: ['s2'] })).body;
    assert.equal(done.status, 'EXECUTED');
    assert.deepEqual(done.log.map((l) => l.status), ['DONE', 'SKIPPED']);
    assert.equal(await taskCount(), before + 1);
    assert.equal((await t.call('lead', 'POST', `${ws}/command/${res.id}/execute`, {})).status, 409, 'run once');
    const record = (await t.call('lead', 'GET', `${ws}/approvals`)).body.find((row) => row.source === 'COMMAND' && /Confirm catering/.test(row.summary));
    assert.ok(record?.canUndo);
    assert.equal((await t.call('lead', 'POST', `${ws}/approvals/${record.id}/undo`)).status, 201);
    assert.equal(await t.prisma.task.count({ where: { workspaceId: W.id, title: 'Confirm catering' } }), 0, 'undone');
    const cancelled = (await plan()).body;
    assert.equal((await t.call('lead', 'POST', `${ws}/command/${cancelled.id}/cancel`)).status, 201);
    assert.equal((await t.call('lead', 'POST', `${ws}/command/${cancelled.id}/execute`, {})).status, 409, 'a cancelled plan never runs');
  });

  test('a failing step stops the rest, reports partial success and undoes nothing silently', async () => {
    reply = JSON.stringify(['create task First step', 'focus on Alpha task', 'focus on Beta task', 'remember that never runs']);
    const res = (await plan()).body;
    const done = (await t.call('lead', 'POST', `${ws}/command/${res.id}/execute`, {})).body;
    assert.equal(done.status, 'PARTIAL');
    assert.deepEqual(done.log.map((l) => l.status), ['DONE', 'DONE', 'FAILED']);
    assert.equal(done.log.length, 3, 'the step after the failure is not attempted');
    assert.ok(await t.prisma.task.findFirst({ where: { workspaceId: W.id, title: 'First step' } }), 'earlier steps stay done');
  });

  test('only the owner of a plan can run it; guests and other workspaces are refused; no provider or no credits refuses before any call', async () => {
    reply = JSON.stringify(['create task Mine']);
    const res = (await plan()).body;
    assert.equal((await t.call('guest', 'POST', `${ws}/command/${res.id}/execute`, {})).status, 403);
    assert.ok([400, 403].includes((await t.call('guest', 'POST', `${ws}/command/plan`, { text: 'x' })).status));
    await t.member(W.id, 'other', 'MEMBER');
    assert.equal((await t.call('other', 'POST', `${ws}/command/${res.id}/execute`, {})).status, 404, 'a plan belongs to the person who asked');
    svc.provider = null; seen = [];
    assert.equal((await plan()).status, 503);
    svc.provider = LlmProvider;
    await t.prisma.subscription.update({ where: { workspaceId: W.id }, data: { limitsOverride: { aiCredits: 0 } } });
    try { const before = seen.length; assert.equal((await plan()).status, 402); assert.equal(seen.length, before, 'refused before the model was asked'); }
    finally { await t.prisma.subscription.update({ where: { workspaceId: W.id }, data: { limitsOverride: null } }); }
    assert.equal((await t.call('lead', 'PUT', `${ws}/ai-policy`, { allowProposals: false })).status, 200);
    try { assert.equal((await plan()).status, 400, 'the workspace policy can switch AI proposals off'); } finally { await t.call('lead', 'PUT', `${ws}/ai-policy`, { allowProposals: true }); }
  });

  test('plans cannot reach what the person cannot see: a hidden project is not matched', async () => {
    await t.member(W.id, 'other', 'MEMBER');
    const hidden = await t.call('lead', 'POST', `${ws}/projects`, { name: 'Zeta secret', visibility: 'TEAM' });
    assert.equal(hidden.status, 201);
    reply = JSON.stringify(['risks for Zeta secret']);
    const res = await t.call('other', 'POST', `${ws}/command/plan`, { text: 'review Zeta' });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.deepEqual(res.body.commands.map((c) => c.accepted), [false]);
    assert.ok(!JSON.stringify(res.body.steps).includes(hidden.body.id));
    const lead = await t.call('lead', 'POST', `${ws}/command/plan`, { text: 'review Zeta' });
    assert.deepEqual(lead.body.commands.map((c) => c.accepted), [true], 'the project’s own lead does get it');
  });
});
