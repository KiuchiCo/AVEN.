import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assessProject } from '../dist/radar/radar-rules.js';

const now = new Date('2026-12-01T12:00:00Z');
const d = (offset) => new Date(now.getTime() + offset * 86_400_000);
const task = (id, extra = {}) => ({ id, title: `Task ${id}`, status: 'TODO', dueAt: null, assigneeId: null, assigneeName: null, milestoneId: null, updatedAt: d(-1), completedAt: null, dependsOn: [], ...extra });
const project = { id: '00000000-0000-4000-8000-000000000001', name: 'Launch', dueAt: null };

test('too little data says so instead of guessing', () => {
  const result = assessProject(project, [task('a')], [], now, new Map());
  assert.deepEqual(result.risks, []); assert.match(result.insufficient, /too few to judge/);
});

test('an overdue task that others wait on is flagged with facts, an estimate, the rule and the objects', () => {
  const tasks = [task('a', { dueAt: d(-3), status: 'IN_PROGRESS' }), task('b', { dependsOn: ['a'] }), task('c', { dependsOn: ['a'], assigneeId: 'u1', assigneeName: 'Mayu' })];
  const [risk] = assessProject(project, tasks, [], now, new Map()).risks.filter((item) => item.kind === 'OVERDUE_ON_PATH');
  assert.match(risk.facts[0], /3 days ago/); assert.match(risk.facts[1], /2 open tasks depend on it/);
  assert.ok(risk.estimate); assert.ok(risk.rule); assert.deepEqual(risk.objects.map((item) => item.id), ['a', 'b', 'c']);
  assert.ok(risk.next.some((step) => step.href === '/workspace/tasks/a'));
  const blocked = assessProject(project, tasks, [], now, new Map()).risks.filter((item) => item.kind === 'BLOCKED_NO_OWNER');
  assert.deepEqual(blocked.map((item) => item.key), ['blocked-unowned:b'], 'c has an owner, b does not');
});

test('milestones, quiet critical work, workload and pace each follow their stated rule', () => {
  const tasks = [
    task('m1', { milestoneId: 'ms' }), task('m2', { milestoneId: 'ms' }), task('m3', { milestoneId: 'ms', dueAt: d(20) }),
    task('s', { status: 'IN_PROGRESS', updatedAt: d(-12), dueAt: d(5), assigneeId: 'u1', assigneeName: 'Mayu' }),
    task('old', { status: 'COMPLETED', updatedAt: d(-40), completedAt: d(-40) }),
  ];
  const risks = assessProject({ ...project, dueAt: d(7) }, tasks, [{ id: 'ms', title: 'Beta', dueAt: d(5), completedAt: null }], now, new Map([['u1', 7]])).risks;
  const kinds = risks.map((risk) => risk.kind).sort();
  assert.deepEqual(kinds, ['MILESTONE_LOAD', 'PACE', 'STALE_CRITICAL', 'WORKLOAD']);
  assert.match(risks.find((risk) => risk.kind === 'MILESTONE_LOAD').facts.join(' '), /3 of 3 linked tasks are still open.*1 open task is due after the milestone/);
  assert.match(risks.find((risk) => risk.kind === 'PACE').estimate, /no pace to project from/);
  assert.ok(risks.every((risk) => risk.evidence.length === 32));
});
