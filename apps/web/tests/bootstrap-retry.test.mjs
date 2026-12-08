import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withOneRetry } from '../app/workspace/bootstrap-retry.ts';

const answers = (...steps) => { let calls = 0; return { ask: async () => { const step = steps[calls++]; if (step instanceof Error) throw step; return new Response('{}', { status: step }); }, calls: () => calls }; };

test('a server error is asked once more and the second answer is used', async () => {
  const a = answers(503, 201);
  assert.equal((await withOneRetry(a.ask, 1)).status, 201); assert.equal(a.calls(), 2);
});

test('a network error is asked once more', async () => {
  const a = answers(new Error('reset'), 201);
  assert.equal((await withOneRetry(a.ask, 1)).status, 201); assert.equal(a.calls(), 2);
});

test('a second failure is returned, never a third try', async () => {
  const a = answers(500, 502, 201);
  assert.equal((await withOneRetry(a.ask, 1)).status, 502); assert.equal(a.calls(), 2);
  const b = answers(new Error('x'), new Error('y'));
  await assert.rejects(withOneRetry(b.ask, 1), /y/); assert.equal(b.calls(), 2);
});

test('401, 403, 404 and success are final: asked once', async () => {
  for (const status of [200, 201, 401, 403, 404]) { const a = answers(status, 201); assert.equal((await withOneRetry(a.ask, 1)).status, status); assert.equal(a.calls(), 1); }
});
