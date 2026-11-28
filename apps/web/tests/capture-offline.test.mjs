import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addCapture, captureQueueKey, dropCapture, outcome, readCaptures, writeCaptures } from '../app/workspace/capture-offline.ts';

const memory = () => { const map = new Map(); return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => { map.set(k, v); }, removeItem: (k) => { map.delete(k); } }; };

test('queued captures survive a reload, keep their key, and a double press keeps one', () => {
  const store = memory(); const key = captureQueueKey('u1', 'w1');
  const item = { key: 'abcdef123456', content: 'Order chairs', projectId: null, queuedAt: '2026-11-29T10:00:00.000Z' };
  assert.equal(writeCaptures(store, key, addCapture(addCapture([], item), item)), true);
  assert.deepEqual(readCaptures(store, key), [item]);
  writeCaptures(store, key, dropCapture(readCaptures(store, key), item.key));
  assert.equal(store.getItem(key), null, 'an empty queue leaves nothing behind');
});

test('bad entries are ignored, and a full store says so', () => {
  const store = memory(); store.setItem('k', JSON.stringify([{ key: 'short', content: 'x', projectId: null, queuedAt: 'now' }, 'junk']));
  assert.deepEqual(readCaptures(store, 'k'), []);
  assert.equal(writeCaptures({ ...store, setItem: () => { throw new Error('quota'); } }, 'k', [{ key: 'abcdef123456', content: 'x', projectId: null, queuedAt: 'now' }]), false);
});

test('only a definite answer removes a capture from the queue', () => {
  assert.deepEqual([null, 401, 429, 503, 201, 200, 400, 403].map(outcome), ['retry', 'retry', 'retry', 'retry', 'sent', 'sent', 'refused', 'refused']);
});
