import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addCapture, captureQueueKey, readCaptures, refusedQueueKey, writeCaptures } from '../app/workspace/capture-offline.ts';

test('a refused capture is kept in its own queue, separate from the retry queue', () => {
  assert.notEqual(refusedQueueKey('u', 'w'), captureQueueKey('u', 'w'));
  const item = { key: 'abcdefgh1', content: 'x', projectId: null, queuedAt: 'now' };
  const data = new Map();
  const store = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k) };
  const key = refusedQueueKey('u', 'w');
  writeCaptures(store, key, addCapture(readCaptures(store, key), item));
  assert.deepEqual(readCaptures(store, key), [item]);
});
