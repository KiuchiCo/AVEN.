import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

describe('pulse, project intelligence, scheduling, workload and decisions', { skip }, () => {
  let t; let W; let ws; let project; let late; let waiting; let lead;
  before(async () => {
    t = await boot();
    for (const name of ['lead', 'member', 'guest', 'outsider']) await t.user(name);
    W = await t.workspace('lead'); ws = `/workspaces/${W.id}`;
    lead = (await t.prisma.user.findFirst({ where: { displayName: 'lead', identitySubject: { endsWith: t.run } } })).id;
    await t.member(W.id, 'member', 'MEMBER'); await t.member(W.id, 'guest', 'GUEST'); await t.workspace('outsider', 'Other');
    project = (await t.call('lead', 'POST', `${ws}/projects`, { name: 'Launch' })).body;
    late = (await t.call('lead', 'POST', `${ws}/tasks`, { title: 'Sign venue contract', projectId: project.id, dueAt: '2020-01-01T12:00:00.000Z', assigneeId: lead })).body;
    waiting = (await t.call('lead', 'POST', `${ws}/tasks`, { title: 'Send invitations', projectId: project.id, dueAt: '2019-12-01T12:00:00.000Z', assigneeId: lead })).body;
    await t.call('lead', 'POST', `${ws}/tasks`, { title: 'Write FAQ', projectId: project.id, assigneeId: lead });
    await t.prisma.task.update({ where: { id: waiting.id }, data: { dependsOn: { connect: { id: late.id } } } });
  });
  after(async () => { await t?.close(); });

  test('radar adds a scored, documented assessment with history; recovery options become approvals that apply and undo', async () => {
    const radar = (await t.call('lead', 'GET', `${ws}/projects/${project.id}/radar`)).body;
    assert.ok(radar.score.score > 0 && radar.score.method && radar.score.weights.PACE);
    assert.ok(radar.risks.some((risk) => risk.kind === 'DEPENDENCY_ORDER'));
    assert.equal(radar.trend.length, 1); assert.ok(!('_tasks' in radar));
    assert.equal((await t.call('guest', 'POST', `${ws}/projects/${project.id}/radar/recovery`)).status, 403);
    const recovery = (await t.call('lead', 'POST', `${ws}/projects/${project.id}/radar/recovery`)).body;
    assert.ok(recovery.proposed.length >= 1);
    assert.equal((await t.call('lead', 'POST', `${ws}/projects/${project.id}/radar/recovery`)).body.proposed.length, 0, 'no duplicate proposals');
    const pending = (await t.call('lead', 'GET', `${ws}/approvals?status=pending`)).body.filter((row) => row.source === 'RADAR');
    assert.ok(pending.length >= 1 && pending[0].before);
    assert.equal((await t.call('member', 'POST', `${ws}/approvals/${pending[0].id}/decide`, { decision: 'confirm' })).status, 403);
    const applied = (await t.call('lead', 'POST', `${ws}/approvals/${pending[0].id}/decide`, { decision: 'confirm' })).body;
    assert.equal(applied.status, 'APPLIED');
    assert.equal((await t.call('lead', 'POST', `${ws}/approvals/${pending[0].id}/decide`, { decision: 'confirm' })).status, 409);
    assert.equal((await t.call('lead', 'POST', `${ws}/approvals/${pending[0].id}/undo`)).body.undone, true);
    const portfolio = (await t.call('lead', 'GET', `${ws}/portfolio`)).body;
    assert.ok(portfolio.some((row) => row.id === project.id && row.score !== null));
  });

  test('pulse briefs from permitted data with sources and actions; feedback hides; team scope is for leads', async () => {
    const pulse = (await t.call('lead', 'GET', `${ws}/pulse?scope=PERSONAL&period=WEEKLY`)).body;
    const overdue = pulse.insights.find((item) => item.key === `overdue:${late.id}`);
    assert.ok(overdue && overdue.sources[0].id === late.id && overdue.action.href && overdue.explanation && overdue.priority >= 70);
    assert.ok(pulse.insights.some((item) => item.category === 'RISK'));
    await t.call('lead', 'POST', `${ws}/pulse/feedback`, { key: overdue.key, state: 'DISMISSED', evidence: overdue.evidence });
    await t.call('lead', 'POST', `${ws}/pulse/feedback`, { key: `due:${late.id}`, rating: 'HELPFUL' });
    const again = (await t.call('lead', 'GET', `${ws}/pulse?scope=PERSONAL&period=WEEKLY`)).body;
    assert.ok(!again.insights.some((item) => item.key === overdue.key)); assert.ok(again.hiddenCount >= 1);
    assert.equal((await t.call('member', 'GET', `${ws}/pulse?scope=TEAM`)).status, 403);
    assert.equal((await t.call('lead', 'GET', `${ws}/pulse?scope=PROJECT&projectId=${project.id}`)).status, 200);
    assert.ok((await t.call('lead', 'GET', `${ws}/pulse/history`)).body.length >= 1);
    await t.call('lead', 'PUT', `${ws}/pulse/preferences`, { frequency: 'WEEKLY', categories: ['RISK'] });
    assert.ok((await t.call('lead', 'GET', `${ws}/pulse`)).body.insights.every((item) => item.category === 'RISK'));
    assert.equal((await t.call('outsider', 'GET', `${ws}/pulse`)).status, 404);
  });

  test('planner: preferences, estimates, compare, draft edits checked against the calendar, accept adds undoable focus events only', async () => {
    assert.equal((await t.call('lead', 'PUT', `${ws}/planner/preferences`, { dayStart: '18:00', dayEnd: '09:00' })).status, 400);
    await t.call('lead', 'PUT', `${ws}/planner/preferences`, { timeZone: 'UTC', dayStart: '00:00', dayEnd: '23:59', workDays: [0, 1, 2, 3, 4, 5, 6], focusBlockMinutes: 60 });
    await t.call('lead', 'PUT', `${ws}/planner/estimates/${late.id}`, { minutes: 90 });
    const compare = (await t.call('lead', 'POST', `${ws}/planner/compare`, { days: 2 })).body;
    assert.ok(compare.plans.DEADLINE.blocks.length && compare.comparison.length && compare.busyRule);
    const plan = (await t.call('lead', 'POST', `${ws}/planner/plans`, { strategy: 'DEADLINE', days: 2 })).body;
    assert.equal(plan.status, 'DRAFT');
    const [first, second] = plan.blocks;
    assert.equal((await t.call('lead', 'PATCH', `${ws}/planner/plans/${plan.id}`, { blocks: [{ id: second.id, startsAt: first.startsAt, endsAt: first.endsAt }, { id: first.id }] })).status, 409, 'overlapping blocks are refused');
    const locked = (await t.call('lead', 'PATCH', `${ws}/planner/plans/${plan.id}`, { blocks: plan.blocks.map((block, index) => ({ id: block.id, locked: index === 0 })) })).body;
    assert.equal(locked.blocks[0].locked, true);
    const rebuilt = (await t.call('lead', 'POST', `${ws}/planner/plans/${plan.id}/rebuild`, {})).body;
    assert.ok(rebuilt.blocks.some((block) => block.id === first.id && block.locked));
    const before = await t.prisma.calendarEvent.count({ where: { workspaceId: W.id } });
    const accepted = (await t.call('lead', 'POST', `${ws}/planner/plans/${plan.id}/accept`)).body;
    assert.ok(accepted.events >= 1);
    assert.equal(await t.prisma.calendarEvent.count({ where: { workspaceId: W.id, type: 'FOCUS' } }), before + accepted.events);
    const records = (await t.call('lead', 'GET', `${ws}/approvals`)).body.filter((row) => row.source === 'SCHEDULER');
    assert.ok(records.length === accepted.events && records[0].canUndo);
    assert.equal((await t.call('lead', 'POST', `${ws}/planner/plans/${plan.id}/accept`)).status, 409);
    assert.equal((await t.call('member', 'GET', `${ws}/planner/plans/${plan.id}`)).status, 404, 'plans are personal');
  });

  test('workload labels estimated and measured numbers; members see only themselves', async () => {
    const lead_ = (await t.call('lead', 'GET', `${ws}/workload`)).body;
    const me = lead_.people.find((person) => person.name === 'lead');
    assert.ok(me.estimated.openTasks >= 3 && me.estimated.estimatedMinutes >= 90 && me.estimated.unestimated >= 1 && me.estimated.capacityMinutesPerWeek);
    assert.ok('completedLast4Weeks' in me.measured && lead_.labels.estimated && lead_.labels.measured && lead_.imbalance);
    const member = (await t.call('member', 'GET', `${ws}/workload`)).body;
    assert.equal(member.people.length, 1); assert.equal(member.imbalance, null);
  });

  test('decision lifecycle: draft → review → approve (owner or lead) → active → reversed; options, risks, outcome; conflicts', async () => {
    const draft = (await t.call('member', 'POST', `${ws}/decisions`, { title: 'Use the riverside venue', status: 'DRAFT', options: [{ title: 'Riverside', chosen: true }, { title: 'Downtown' }], risks: [{ text: 'Flooding', likelihood: 'LOW' }], links: [{ targetType: 'PROJECT', targetId: project.id, relation: 'DECIDES' }] })).body;
    assert.equal(draft.status, 'DRAFT'); assert.equal(draft.options.length, 2);
    assert.equal((await t.call('member', 'PATCH', `${ws}/decisions/${draft.id}`, { status: 'ACTIVE' })).status, 409, 'drafts go through review');
    await t.call('member', 'PATCH', `${ws}/decisions/${draft.id}`, { status: 'UNDER_REVIEW' });
    assert.equal((await t.call('member', 'PATCH', `${ws}/decisions/${draft.id}`, { status: 'APPROVED' })).status, 403);
    const approved = (await t.call('lead', 'PATCH', `${ws}/decisions/${draft.id}`, { status: 'APPROVED' })).body;
    assert.equal(approved.status, 'APPROVED'); assert.ok(approved.approvedAt);
    await t.call('lead', 'PATCH', `${ws}/decisions/${draft.id}`, { status: 'ACTIVE', reviewOn: '2020-01-01' });
    await t.call('lead', 'POST', `${ws}/decisions`, { title: 'Use the downtown venue', links: [{ targetType: 'PROJECT', targetId: project.id, relation: 'DECIDES' }] });
    const insights = (await t.call('lead', 'GET', `${ws}/decisions/insights`)).body;
    assert.ok(insights.conflicts.some((pair) => [pair.a, pair.b].includes(draft.id)));
    assert.ok(insights.reviewDue.some((item) => item.id === draft.id));
    const outcome = (await t.call('lead', 'PATCH', `${ws}/decisions/${draft.id}`, { outcome: 'Worked well', outcomeStatus: 'AS_EXPECTED', status: 'REVERSED' })).body;
    assert.equal(outcome.status, 'REVERSED'); assert.ok(outcome.outcomeAt);
    assert.ok(outcome.revisions.length >= 4, 'every step is in the timeline');
  });
});
