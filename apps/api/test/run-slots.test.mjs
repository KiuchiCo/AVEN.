import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RunSlots } from '../dist/ai/run-slots.js';

test('one person gets at most two runs at once, a workspace at most six, and releasing frees a slot once', () => {
  const slots = new RunSlots(2, 6);
  const a1 = slots.acquire('ann', 'w'); const a2 = slots.acquire('ann', 'w');
  assert.ok(a1 && a2); assert.equal(slots.acquire('ann', 'w'), null, 'a third parallel run for one person is refused');
  a1(); a1(); // releasing twice must not free two slots
  assert.ok(slots.acquire('ann', 'w')); assert.equal(slots.acquire('ann', 'w'), null);
  const others = ['b', 'c', 'd', 'e'].map((name) => slots.acquire(name, 'w'));
  assert.equal(others.filter(Boolean).length, 4, 'the workspace holds six runs in all (two for ann, four more)');
  assert.equal(slots.acquire('f', 'w'), null, 'a seventh run in the workspace is refused');
  assert.ok(slots.acquire('zed', 'other workspace'), 'another workspace is unaffected');
});
