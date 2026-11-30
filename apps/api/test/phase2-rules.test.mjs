import assert from 'node:assert/strict';
import { test } from 'node:test';
import { criticalPath, forecastCompletion, predictiveRisks, recoveryOptions, riskScore } from '../dist/radar/radar-rules.js';
import { applyFeedback, buildInsights } from '../dist/pulse/pulse-rules.js';
import { buildPlan, checkBlocks, comparePlans, concentrations, freeIntervals, imbalance, weeklyLoad, workingWindows, defaultPreference } from '../dist/scheduling/scheduling-rules.js';
import { canMove, decisionConflicts, parseDecision } from '../dist/decisions/decision-rules.js';
import { similarity } from '../dist/graph/graph-rules.js';

const now = new Date('2026-12-02T10:00:00Z'); // a Wednesday
const d = (days) => new Date(now.getTime() + days * 86_400_000);
const task = (id, extra = {}) => ({ id, title: `T${id}`, status: 'TODO', dueAt: null, assigneeId: null, assigneeName: null, milestoneId: null, updatedAt: d(-1), completedAt: null, createdAt: d(-30), dependsOn: [], priority: 'MEDIUM', ...extra });

test('forecast uses the project’s own weekly throughput, and refuses with too little history', () => {
  assert.ok('insufficient' in forecastCompletion([task('a'), task('b', { status: 'COMPLETED', completedAt: d(-3) })], now));
  const done = [1, 2, 3, 4, 5, 6].map((n) => task(`c${n}`, { status: 'COMPLETED', completedAt: d(-7 * n + 1) }));
  const f = forecastCompletion([...done, task('o1'), task('o2'), task('o3')], now);
  assert.equal(f.open, 3); assert.ok(f.p85 >= f.p50); assert.match(f.basis, /median/);
});

test('critical path is the longest chain of open dependencies, weighted by estimates when present', () => {
  const path = criticalPath([task('a'), task('b', { dependsOn: ['a'] }), task('c', { dependsOn: ['b'] }), task('x')]);
  assert.deepEqual(path.ids, ['a', 'b', 'c']); assert.equal(path.unit, 'tasks');
  const loop = criticalPath([task('a', { dependsOn: ['b'] }), task('b', { dependsOn: ['a'] })]);
  assert.ok(loop.ids.length <= 2, 'a dependency loop does not hang');
});

test('predictive risks: impossible order, scope growth, missing work, quiet project; score is the capped weighted sum', () => {
  const project = { id: 'p', name: 'P', dueAt: null, status: 'IN_PROGRESS' };
  const tasks = [task('a', { dueAt: d(10) }), task('b', { dueAt: d(5), dependsOn: ['a'] }), ...[1, 2, 3, 4].map((n) => task(`n${n}`, { createdAt: d(-2) }))];
  const risks = predictiveRisks(project, tasks, [{ id: 'm', title: 'M', dueAt: null, completedAt: null }], now);
  const kinds = risks.map((risk) => risk.kind);
  assert.ok(kinds.includes('DEPENDENCY_ORDER') && kinds.includes('SCOPE_GROWTH') && kinds.includes('MISSING_WORK'));
  const quiet = predictiveRisks(project, [task('q', { updatedAt: d(-30) })], [], now);
  assert.equal(quiet[0].kind, 'STALE_PROJECT');
  const score = riskScore([{ kind: 'OVERDUE_ON_PATH' }, { kind: 'OVERDUE_ON_PATH' }, { kind: 'OVERDUE_ON_PATH' }, { kind: 'PACE' }, { kind: 'MISSING_WORK' }]);
  assert.equal(score.factors.OVERDUE_ON_PATH, 40); assert.equal(score.score, 64); assert.equal(score.level, 'high');
  const options = recoveryOptions(risks, tasks, [], now);
  assert.ok(options.some((option) => option.kind === 'RESCHEDULE' && option.taskId === 'b' && option.changes.dueAt.startsWith('2026-12-13')));
});

test('pulse scores overdue above due-soon, adds +10 for the reader’s own work, and hides by feedback until evidence changes', () => {
  const facts = { now, period: 'DAILY', scope: 'PERSONAL', readerId: 'me', tasks: [{ id: 'a', title: 'Late', status: 'TODO', dueAt: d(-2), assigneeId: 'me', assigneeName: 'Me', project: null, blockers: [] }, { id: 'b', title: 'Soon', status: 'TODO', dueAt: d(0.5), assigneeId: 'me', assigneeName: 'Me', project: null, blockers: [] }], projects: [{ id: 'p', name: 'P', score: 70, level: 'high', change: 5, ownerId: 'me' }], decisions: [], meetings: [{ id: 'e', title: 'Sync', startsAt: d(0.2), projectId: null, prepared: false }], followUps: [], workload: [], knowledge: [], failedRuns: [], approvals: [], memoryToReview: 0, studyDue: 2 };
  const insights = buildInsights(facts);
  const overdue = insights.find((item) => item.key === 'overdue:a');
  assert.equal(overdue.priority, 84); assert.equal(overdue.level, 'high'); assert.ok(overdue.sources.length && overdue.action.href && overdue.explanation);
  assert.ok(insights.findIndex((item) => item.key === 'overdue:a') < insights.findIndex((item) => item.key === 'due:b'));
  assert.ok(insights.some((item) => item.category === 'MEETING_PREP') && insights.some((item) => item.category === 'LEARNING'));
  const { shown, hidden } = applyFeedback(insights, [{ insightKey: 'overdue:a', state: 'DISMISSED', evidence: overdue.evidence, until: null }], [], now);
  assert.equal(hidden, 1); assert.ok(!shown.some((item) => item.key === 'overdue:a'));
  assert.equal(applyFeedback(insights, [{ insightKey: 'overdue:a', state: 'DISMISSED', evidence: 'old', until: null }], [], now).hidden, 0);
  assert.ok(applyFeedback(insights, [], ['RISK'], now).shown.every((item) => item.category === 'RISK'));
});

test('working windows follow the person’s time zone and days; free time excludes events', () => {
  const windows = workingWindows({ ...defaultPreference, timeZone: 'Australia/Sydney' }, new Date('2026-12-04T00:00:00Z'), new Date('2026-12-08T00:00:00Z'));
  assert.equal(windows[0].start.toISOString(), '2026-12-04T00:00:00.000Z'); assert.equal(windows[0].end.toISOString(), '2026-12-04T06:00:00.000Z'); // clipped Friday, ends 17:00 Sydney (UTC+11)
  assert.equal(windows[1].start.toISOString(), '2026-12-06T22:00:00.000Z'); // Monday 09:00 Sydney
  assert.equal(windows.length, 3, 'Friday, Monday and the start of Tuesday; no weekend');
  const free = freeIntervals([{ start: new Date('2026-12-03T22:00:00Z'), end: new Date('2026-12-04T06:00:00Z') }], [{ start: new Date('2026-12-04T00:00:00Z'), end: new Date('2026-12-04T01:00:00Z') }]);
  assert.equal(free.length, 2);
});

test('plans respect dependencies, focus length, estimates (assumed when missing) and never overlap; locked blocks stay', () => {
  const free = [{ start: new Date('2026-12-03T09:00:00Z'), end: new Date('2026-12-03T17:00:00Z') }];
  const tasks = [{ id: 'b', title: 'B', priority: 'URGENT', dueAt: null, estimateMinutes: 60, blockedBy: ['a'] }, { id: 'a', title: 'A', priority: 'LOW', dueAt: null, estimateMinutes: 120, blockedBy: [] }, { id: 'c', title: 'C', priority: 'MEDIUM', dueAt: null, estimateMinutes: null, blockedBy: ['zzz'] }];
  const plan = buildPlan({ tasks, free, preference: { ...defaultPreference, focusBlockMinutes: 90 }, strategy: 'PRIORITY', now: new Date('2026-12-03T09:00:00Z') });
  const firstB = plan.blocks.find((block) => block.taskId === 'b'); const lastA = plan.blocks.filter((block) => block.taskId === 'a').at(-1);
  assert.ok(firstB.startsAt >= lastA.endsAt, 'B waits for A');
  assert.equal(plan.blocks.filter((block) => block.taskId === 'a').length, 2, '120 min split into 90 + 30');
  assert.equal(plan.unscheduled[0].taskId, 'c');
  assert.equal(checkBlocks(plan.blocks, []), null);
  assert.match(checkBlocks(plan.blocks, [{ start: new Date('2026-12-03T09:30:00Z'), end: new Date('2026-12-03T10:00:00Z') }]), /overlaps an event/);
  const locked = [{ ...plan.blocks[0], locked: true }];
  const again = buildPlan({ tasks, free, preference: defaultPreference, strategy: 'DEADLINE', now: new Date('2026-12-03T09:00:00Z'), locked });
  assert.ok(again.blocks.some((block) => block.id === locked[0].id && block.locked));
  assert.equal(comparePlans(plan, again).length, 3);
});

test('workload: weekly cells, imbalance and deadline concentration from stored data only', () => {
  const tasks = [{ id: '1', assigneeId: 'u', projectId: null, dueAt: d(1), estimateMinutes: 60 }, { id: '2', assigneeId: 'u', projectId: null, dueAt: d(1), estimateMinutes: null }, { id: '3', assigneeId: 'u', projectId: null, dueAt: d(1), estimateMinutes: 30 }];
  const load = weeklyLoad(tasks, now, 2, (t) => t.assigneeId).get('u');
  assert.deepEqual(load[0], { due: 3, estimated: 90, unestimated: 1 });
  assert.equal(concentrations(tasks).length, 1);
  assert.equal(imbalance([10, 0, 0]).imbalanced, true); assert.equal(imbalance([3, 3, 3]).imbalanced, false);
});

test('decision lifecycle moves, options and risks are validated; live decisions deciding the same object conflict', () => {
  assert.ok(canMove('DRAFT', 'UNDER_REVIEW')); assert.ok(!canMove('DRAFT', 'ACTIVE')); assert.ok(canMove('PROPOSED', 'APPROVED')); assert.ok(!canMove('REVERSED', 'ACTIVE'));
  const parsed = parseDecision({ title: 'X', status: 'DRAFT', options: [{ title: 'A', chosen: true }, { title: 'B' }], risks: [{ text: 'Late', likelihood: 'HIGH' }] }, true);
  assert.equal(parsed.options.length, 2); assert.equal(parsed.risks[0].likelihood, 'HIGH');
  assert.throws(() => parseDecision({ title: 'X', options: [{ title: 'A', chosen: true }, { title: 'B', chosen: true }] }, true));
  const pairs = decisionConflicts([{ id: '1', title: 'Use Postgres', links: [{ targetType: 'PROJECT', targetId: 'p', relation: 'DECIDES' }] }, { id: '2', title: 'Pick MySQL', links: [{ targetType: 'PROJECT', targetId: 'p', relation: 'DECIDES' }] }], similarity);
  assert.equal(pairs.length, 1); assert.match(pairs[0].reason, /same project/);
});
