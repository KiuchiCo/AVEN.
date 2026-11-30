import assert from 'node:assert/strict';
import { test } from 'node:test';
import { builtInTeams, canCancel, canPause, canResume, extractPlan, parseTeam } from '../dist/mission/agent-team-rules.js';
import { focusStats } from '../dist/focus/focus-rules.js';
import { eventMatches, parseWorkflow, simulate, triggerVars, workflowTemplates } from '../dist/workflows/workflow-rules.js';
import { detectPatterns } from '../dist/workflows/automation-patterns.js';
import { parseCommand, parseWhen, resolve } from '../dist/command/command-rules.js';

const now = new Date('2026-12-02T10:00:00Z'); // Wednesday

test('teams need one planner, one synthesiser and a specialist; limits are bounded; run controls follow the state', () => {
  const roles = [{ label: 'Plan', agentKey: 'system:project-manager', kind: 'PLANNER' }, { label: 'Look', agentKey: 'system:research-analyst', kind: 'SPECIALIST' }, { label: 'Write', agentKey: 'system:writing-assistant', kind: 'SYNTHESISER' }];
  assert.equal(parseTeam({ name: 'T', roles }).roles.length, 3);
  assert.throws(() => parseTeam({ name: 'T', roles: roles.slice(1) }), /exactly one planner/);
  assert.throws(() => parseTeam({ name: 'T', roles, creditBudget: 5000 }), /creditBudget/);
  assert.throws(() => parseTeam({ name: 'T', roles: [{ ...roles[0], agentKey: 'rm -rf' }, ...roles.slice(1)] }), /Choose an agent/);
  assert.ok(builtInTeams.every((team) => parseTeam({ name: team.name, roles: team.roles })));
  assert.ok(canPause('WORKING') && !canPause('COMPLETED') && canResume('PAUSED') && !canCancel('CANCELLED'));
});

test('plans are read from the planner’s JSON, unknown roles dropped and cut to the limit; unreadable plans fall back openly', () => {
  const specialists = [{ key: 'r1', label: 'Researcher', agentKey: 'x', kind: 'SPECIALIST' }];
  const plan = extractPlan('Sure: [{"role":"Researcher","instruction":"Find the brief"},{"role":"Hacker","instruction":"x"},{"role":"researcher","instruction":"Check dates"}]', specialists, 'req', 1);
  assert.deepEqual(plan.steps.map((step) => step.instruction), ['Find the brief']); assert.equal(plan.fallback, false);
  const fallback = extractPlan('no json here', specialists, 'the request', 3);
  assert.equal(fallback.fallback, true); assert.equal(fallback.steps[0].instruction, 'the request');
});

test('focus stats are measured from ended sessions only', () => {
  const stats = focusStats([{ startedAt: new Date('2026-12-01T09:00:00Z'), endedAt: new Date('2026-12-01T09:50:00Z'), minutes: 50, plannedMinutes: 50, outcome: 'DONE', projectId: 'p', projectName: 'P' }, { startedAt: new Date('2026-12-02T09:00:00Z'), endedAt: null, minutes: null, plannedMinutes: 25, outcome: null, projectId: null, projectName: null }], now);
  assert.equal(stats.sessions, 1); assert.equal(stats.totalMinutes, 50); assert.equal(stats.completionRate, 1); assert.equal(stats.weeks.at(-1).minutes, 50); assert.equal(stats.hours[9], 50);
});

test('new triggers validate and match their events; trigger values are flat text only; templates are valid workflows', () => {
  const wf = parseWorkflow({ name: 'W', trigger: { type: 'project_status_changed', toStatus: 'IN_PROGRESS' }, steps: [{ id: 'a', type: 'create_task', title: 'Kick off {{trigger.name}}' }] });
  assert.ok(eventMatches(wf.trigger, 'project.status_changed', { toStatus: 'IN_PROGRESS' }));
  assert.ok(!eventMatches(wf.trigger, 'project.status_changed', { toStatus: 'ON_HOLD' }));
  assert.throws(() => parseWorkflow({ name: 'W', trigger: { type: 'event_created' }, steps: [{ id: 'a', type: 'update_task', priority: 'HIGH' }] }), /needs a task/);
  assert.deepEqual(triggerVars({ type: 'webhook', payload: { title: 'Hi', nested: { a: 1 }, 'bad key': 'x', n: 3 } }), { type: 'webhook', title: 'Hi', n: '3' });
  for (const template of workflowTemplates) assert.ok(parseWorkflow({ name: template.name, trigger: template.trigger, steps: template.steps }), template.key);
  const steps = simulate(parseWorkflow({ name: 'W', trigger: { type: 'task_created' }, steps: workflowTemplates.find((t) => t.key === 'urgent-tag').steps }), { task: { title: 'URGENT fix', description: '', status: 'TODO', priority: 'LOW', labels: [], assigneeId: null, projectId: null, dueAt: null }, trigger: { type: 'task_created' }, steps: {}, workflow: { name: 'W' }, now });
  assert.deepEqual(steps.map((step) => step.outcome), ['then', 'would update the task']);
});

test('pattern detection: weekly repeats and title-word labels, with evidence', () => {
  const at = (days) => new Date(now.getTime() - days * 86_400_000);
  const tasks = [21, 14, 7].map((days, i) => ({ id: `w${i}`, title: `Weekly report ${i + 1}`, labels: [], createdAt: at(days), createdById: 'u', projectId: null }));
  for (let i = 0; i < 6; i += 1) tasks.push({ id: `b${i}`, title: `Fix login bug ${i}`, labels: ['bug'], createdAt: at(30 + i), createdById: 'u', projectId: null });
  for (let i = 0; i < 6; i += 1) tasks.push({ id: `o${i}`, title: `Write chapter ${i}`, labels: [], createdAt: at(40 + i * 3), createdById: 'v', projectId: null });
  const found = detectPatterns(tasks);
  const weekly = found.find((item) => item.kind === 'RECURRING_TASK');
  assert.ok(weekly && weekly.proposal.trigger.frequency === 'WEEKLY' && weekly.evidence.taskIds.length === 3);
  assert.ok(found.some((item) => item.kind === 'LABEL_RULE' && item.proposal.steps[0].then[0].addLabels[0] === 'bug'));
  for (const item of found) assert.ok(parseWorkflow(item.proposal));
});

test('commands: intents, explicit dates only, and entity resolution with alternatives', () => {
  const task = parseCommand('Create task Send invoice due friday in Billing', now); assert.equal(task.extra.project, 'Billing');
  assert.equal(task.intent, 'create_task'); assert.equal(task.subject, 'Send invoice'); assert.equal(task.when.toISOString().slice(0, 10), '2026-12-04');
  assert.equal(parseCommand('plan my week', now).days, 5);
  assert.equal(parseCommand("what's blocking launch?", now).intent, 'blockers');
  assert.equal(parseCommand('remember that invoices go out on the 1st', now).subject, 'invoices go out on the 1st');
  assert.equal(parseCommand('random words', now).intent, 'search');
  assert.equal(parseWhen('someday', now), null); assert.equal(parseWhen('in 2 weeks', now).toISOString().slice(0, 10), '2026-12-16');
  const found = resolve('launch', [{ type: 'PROJECT', id: '1', title: 'Launch' }, { type: 'PROJECT', id: '2', title: 'Launch party' }, { type: 'TASK', id: '3', title: 'Launch' }], ['PROJECT']);
  assert.equal(found.best.id, '1'); assert.equal(found.alternatives[0].id, '2');
  assert.equal(resolve('zzz', [{ type: 'TASK', id: '1', title: 'Launch' }]).best, null);
});
