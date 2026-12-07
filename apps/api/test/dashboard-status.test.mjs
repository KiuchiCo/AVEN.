import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseConfig } from '../dist/dashboards/dashboard-rules.js';

test('task widget status: Blocked is not a task status; real ones pass, a saved legacy Blocked is ignored', () => {
  assert.equal(parseConfig('tasks', { status: 'IN_REVIEW' }).status, 'IN_REVIEW');
  assert.equal(parseConfig('tasks', { status: 'BLOCKED' }).status, undefined);
  assert.throws(() => parseConfig('tasks', { status: 'NOPE' }));
});
