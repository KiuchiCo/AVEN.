import assert from 'node:assert/strict';
import { test } from 'node:test';
import { snapshot, unchanged } from '../dist/approvals/approval-rules.js';
import { applyEdits } from '../dist/ai/ai-rules.js';

test('a snapshot holds only the fields the change touches, in comparable form', () => {
  const task = { title: 'A', priority: 'LOW', dueAt: new Date('2031-01-01T12:00:00.000Z'), labels: ['b', 'a'], secret: 'x' };
  assert.deepEqual(snapshot(task, { priority: 'HIGH', dueAt: null, labels: [], secret: 'y' }), { priority: 'LOW', dueAt: '2031-01-01T12:00:00.000Z', labels: '["a","b"]' });
});

test('unchanged spots a later edit and tolerates date precision', () => {
  const before = { priority: 'LOW', dueAt: '2031-01-01T12:00:00.000Z' };
  assert.equal(unchanged({ priority: 'LOW', dueAt: new Date('2031-01-01T12:00:00.000Z') }, before), true);
  assert.equal(unchanged({ priority: 'MEDIUM', dueAt: new Date('2031-01-01T12:00:00.000Z') }, before), false);
  assert.equal(unchanged({ priority: 'LOW', dueAt: null }, before), false);
});

test('edits before approval may only change fields the proposal has, never the target', () => {
  const input = { taskId: '11111111-1111-4111-8111-111111111111', priority: 'HIGH' };
  assert.deepEqual(applyEdits('update_task', input, { input: { priority: 'LOW' } }), { ok: true, value: { ...input, priority: 'LOW' } });
  assert.equal(applyEdits('update_task', input, { input: { taskId: '22222222-2222-4222-8222-222222222222' } }).ok, false);
  assert.equal(applyEdits('update_task', input, { input: { status: 'COMPLETED' } }).ok, false);
  assert.equal(applyEdits('update_task', input, { input: { priority: 'NOPE' } }).ok, false);
  assert.deepEqual(applyEdits('update_task', input, {}), { ok: true, value: input });
});
