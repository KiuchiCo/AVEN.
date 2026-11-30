import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

/** A stand-in model: answers the planner with a JSON plan and everyone else with short text, and reports token use like a real provider. */
const stub = { name: 'stub', model: 'stub-1', calls: 0, async *stream(request) {
  stub.calls += 1;
  const prompt = JSON.stringify(request.messages.at(-1));
  yield { type: 'text', text: prompt.includes('Reply with ONLY a JSON list') ? '[{"role":"Researcher","instruction":"Look up the venue notes"}]' : 'Found the venue notes; nothing is overdue.' };
  yield { type: 'usage', inputTokens: 1500, outputTokens: 200 };
  yield { type: 'stop', reason: 'end_turn' };
} };

describe('mission control, agent teams, automations, command and focus', { skip }, () => {
  let t; let W; let ws; let project; let task;
  before(async () => {
    t = await boot();
    for (const name of ['lead', 'member', 'guest']) await t.user(name);
    W = await t.workspace('lead'); ws = `/workspaces/${W.id}`;
    await t.member(W.id, 'member', 'MEMBER'); await t.member(W.id, 'guest', 'GUEST');
    project = (await t.call('lead', 'POST', `${ws}/projects`, { name: 'Launch' })).body;
    task = (await t.call('lead', 'POST', `${ws}/tasks`, { title: 'Book the venue', projectId: project.id })).body;
  });
  after(async () => { await t?.close(); });

  test('focus: one session at a time, context, notes, measured end, history and stats', async () => {
    const session = (await t.call('lead', 'POST', `${ws}/focus/sessions`, { taskId: task.id, plannedMinutes: 25 })).body;
    assert.equal((await t.call('lead', 'POST', `${ws}/focus/sessions`, {})).status, 409);
    const current = (await t.call('lead', 'GET', `${ws}/focus/current`)).body;
    assert.equal(current.session.id, session.id); assert.ok(Array.isArray(current.context.related));
    await t.call('lead', 'PATCH', `${ws}/focus/sessions/${session.id}`, { notes: 'Called two venues', interruptions: 1 });
    const ended = (await t.call('lead', 'POST', `${ws}/focus/sessions/${session.id}/end`, { outcome: 'DONE', completeTask: true })).body;
    assert.equal(ended.outcome, 'DONE'); assert.ok(ended.minutes >= 0);
    assert.equal((await t.prisma.task.findUnique({ where: { id: task.id } })).status, 'COMPLETED');
    assert.equal((await t.call('lead', 'GET', `${ws}/focus/stats`)).body.sessions, 1);
    assert.equal((await t.call('guest', 'POST', `${ws}/focus/sessions`, {})).status, 403);
  });

  test('agent teams are refused honestly without a plan or a model; with them, the run is bounded, logged and controllable', async () => {
    assert.equal((await t.call('lead', 'POST', `${ws}/mission/teams/builtin:research-brief/runs`, { request: 'What do we know about the venue?' })).status, 402);
    await t.plan(W.id, 'PRO');
    assert.equal((await t.call('lead', 'POST', `${ws}/mission/teams/builtin:research-brief/runs`, { request: 'What do we know about the venue?' })).status, 503);
    const { AiService } = await import('../../dist/ai/ai.service.js'); const { TeamRunner } = await import('../../dist/mission/team-runner.service.js');
    t.get(AiService).provider = stub; t.get(TeamRunner).provider = stub;
    const run = (await t.call('lead', 'POST', `${ws}/mission/teams/builtin:research-brief/runs`, { request: 'What do we know about the venue?' })).body;
    assert.equal(run.status, 'QUEUED'); assert.ok(run.creditBudget <= 25);
    await t.get(TeamRunner).tick();
    const detail = (await t.call('lead', 'GET', `${ws}/mission/runs/${run.id}`)).body;
    assert.equal(detail.status, 'COMPLETED', JSON.stringify(detail.steps.map((step) => step.summary)));
    assert.deepEqual(detail.steps.map((step) => step.kind), ['PLAN', 'WORK', 'SYNTHESIS']);
    assert.equal(detail.stepsUsed, 3); assert.ok(detail.creditsUsed >= 3 && detail.result);
    assert.equal((await t.call('member', 'GET', `${ws}/mission/runs/${run.id}`)).status, 404, 'members see only their own runs');
    // Limits: a run with a 1-credit budget stops after the first model call and says why.
    const tight = await t.prisma.agentRun.create({ data: { workspaceId: W.id, userId: run.userId, kind: 'TEAM', title: 'Tight', request: 'x', plan: { roles: detail.plan.roles, steps: [], findings: [] }, creditBudget: 1, maxSteps: 4, timeoutSeconds: 60 } });
    await t.get(TeamRunner).tick();
    const stopped = await t.prisma.agentRun.findUnique({ where: { id: tight.id } });
    assert.equal(stopped.status, 'FAILED'); assert.match(stopped.error, /credit budget/);
    // Pause and cancel act on queued runs straight away.
    const queued = (await t.call('lead', 'POST', `${ws}/mission/teams/builtin:research-brief/runs`, { request: 'Second question' })).body;
    assert.equal((await t.call('lead', 'POST', `${ws}/mission/runs/${queued.id}/pause`)).body.status, 'PAUSED');
    assert.equal((await t.call('lead', 'POST', `${ws}/mission/runs/${queued.id}/resume`)).body.status, 'QUEUED');
    assert.equal((await t.call('lead', 'POST', `${ws}/mission/runs/${queued.id}/cancel`)).body.status, 'CANCELLED');
    const overview = (await t.call('lead', 'GET', `${ws}/mission`)).body;
    assert.ok(overview.runs.length >= 3 && overview.credits.byPurpose.some((row) => row.purpose === 'agent-team'));
    t.get(AiService).provider = null; t.get(TeamRunner).provider = null;
  });

  test('automations: event triggers queue runs, versions restore, test runs change nothing, templates install off, webhooks are data', async () => {
    const wf = (await t.call('lead', 'POST', `${ws}/workflows`, { name: 'On start', enabled: true, trigger: { type: 'project_status_changed', toStatus: 'IN_PROGRESS' }, steps: [{ id: 'a', type: 'create_task', title: 'Kick off {{trigger.name}}' }] })).body;
    await t.call('lead', 'PATCH', `${ws}/projects/${project.id}`, { status: 'IN_PROGRESS' });
    const queued = await t.prisma.workflowRun.findMany({ where: { workflowId: wf.id } });
    assert.equal(queued.length, 1); assert.equal(queued[0].trigger.name, 'Launch');
    assert.equal((await t.call('lead', 'POST', `${ws}/mission/workflow-runs/${queued[0].id}/cancel`)).body.cancelled, true);
    await t.call('lead', 'PATCH', `${ws}/workflows/${wf.id}`, { name: 'On start v2' });
    assert.equal((await t.call('lead', 'GET', `${ws}/workflows/${wf.id}/versions`)).body[0].name, 'On start');
    await t.call('lead', 'POST', `${ws}/workflows/${wf.id}/versions/1/restore`);
    assert.equal((await t.call('lead', 'GET', `${ws}/workflows/${wf.id}`)).body.name, 'On start');
    const before = await t.prisma.task.count({ where: { workspaceId: W.id } });
    const dry = (await t.call('lead', 'POST', `${ws}/workflows/${wf.id}/test`, { trigger: { name: 'Sample' } })).body;
    assert.match(dry.steps[0].detail, /Kick off Sample/); assert.equal(await t.prisma.task.count({ where: { workspaceId: W.id } }), before);
    const installed = (await t.call('lead', 'POST', `${ws}/workflows/templates/incoming-request`, {})).body;
    assert.equal(installed.enabled, false);
    const hook = (await t.call('lead', 'POST', `${ws}/workflows/${installed.id}/webhook`)).body;
    const token = hook.path.split('/').pop();
    assert.equal((await t.call(null, 'POST', `/hooks/workflows/${token}`, { title: 'From CRM' })).status, 404, 'switched-off workflows do not accept calls');
    await t.call('lead', 'PATCH', `${ws}/workflows/${installed.id}`, { enabled: true });
    assert.equal((await t.call(null, 'POST', `/hooks/workflows/${token}`, { title: 'From CRM', nested: { evil: true } })).status, 201);
    const run = await t.prisma.workflowRun.findFirst({ where: { workflowId: installed.id } });
    assert.deepEqual(run.trigger.payload, { title: 'From CRM' });
    assert.equal((await t.call(null, 'POST', '/hooks/workflows/not-a-real-token-at-all-xyz')).status, 404);
  });

  test('pattern suggestions are proposals; accepting creates the workflow switched off', async () => {
    for (const days of [21, 14, 7]) await t.prisma.task.create({ data: { workspaceId: W.id, createdById: (await t.prisma.user.findFirst({ where: { identitySubject: `lead-${t.run}` } })).id, title: `Send weekly update ${days}`, createdAt: new Date(Date.now() - days * 86_400_000) } });
    assert.ok((await t.call('lead', 'POST', `${ws}/workflows/suggestions/detect`)).body.created >= 1);
    const [suggestion] = (await t.call('lead', 'GET', `${ws}/workflows/suggestions`)).body;
    assert.ok(suggestion.reason && suggestion.evidence.taskIds.length);
    const accepted = (await t.call('lead', 'POST', `${ws}/workflows/suggestions/${suggestion.id}`, { decision: 'accept' })).body;
    assert.equal((await t.prisma.workflow.findUnique({ where: { id: accepted.workflowId } })).enabled, false);
  });

  test('command: preview reads only, running applies with an undoable record, history is kept', async () => {
    const before = await t.prisma.task.count({ where: { workspaceId: W.id } });
    const preview = (await t.call('lead', 'POST', `${ws}/command/preview`, { text: 'create task Confirm catering due tomorrow in Launch' })).body;
    assert.equal(preview.intent, 'create_task'); assert.equal(preview.entity.title, 'Launch'); assert.ok(preview.needsConfirmation);
    assert.equal(await t.prisma.task.count({ where: { workspaceId: W.id } }), before, 'a preview changes nothing');
    const done = (await t.call('lead', 'POST', `${ws}/command/${preview.id}/execute`, {})).body;
    assert.equal(done.status, 'EXECUTED');
    const created = await t.prisma.task.findFirst({ where: { workspaceId: W.id, title: 'Confirm catering' } });
    assert.equal(created.projectId, project.id);
    assert.equal((await t.call('lead', 'POST', `${ws}/command/${preview.id}/execute`, {})).status, 409);
    const record = (await t.call('lead', 'GET', `${ws}/approvals`)).body.find((row) => row.source === 'COMMAND');
    assert.ok(record.canUndo);
    const risks = (await t.call('lead', 'POST', `${ws}/command/preview`, { text: 'risks for launch' })).body;
    assert.equal(risks.steps[0].kind, 'read');
    assert.equal((await t.call('guest', 'POST', `${ws}/command/preview`, { text: 'create task x' })).status, 400);
    assert.ok((await t.call('lead', 'GET', `${ws}/command/history`)).body.length >= 2);
  });
});
