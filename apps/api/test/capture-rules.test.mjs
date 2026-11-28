import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classify, parseCapture } from '../dist/capture/capture-rules.js';

const today = new Date('2026-11-29T09:00:00Z');
const context = { today, projects: [{ id: 'p-launch', name: 'Autumn launch' }, { id: 'p-site', name: 'Website' }], members: [{ userId: 'u-ana', displayName: 'Ana Ruiz' }], projectId: null };

test('a request is classified with reasons and a confidence that follows the signals found', () => {
  const rich = classify('Urgent: @Ana update the Autumn launch FAQ by 2026-12-02', context);
  assert.equal(rich.type, 'TASK'); assert.equal(rich.projectId, 'p-launch'); assert.equal(rich.ownerId, 'u-ana'); assert.equal(rich.priority, 'URGENT'); assert.equal(rich.dueAt, '2026-12-02T12:00:00.000Z');
  assert.equal(rich.confidence, 'high'); assert.ok(rich.reasons.some((reason) => reason.includes('Autumn launch')));
  assert.equal(classify('Tidy the shared drive', context).confidence, 'low');
  assert.equal(classify('Please approve the new supplier', context).type, 'DECISION');
  assert.equal(classify('Is the launch still on the 17th?', context).type, 'QUESTION');
  assert.equal(classify('Could you send the logo?', context).type, 'TASK', 'a polite request is still work');
});

test('captures are validated and keep an optional idempotency key for safe retries', () => {
  assert.throws(() => parseCapture({}), /Write what needs doing/);
  assert.deepEqual(parseCapture({ content: 'Fix the footer link\nIt points to the old pricing page', idempotencyKey: 'abc12345' }), { title: 'Fix the footer link', content: 'Fix the footer link\nIt points to the old pricing page', channel: 'QUICK', projectId: null, idempotencyKey: 'abc12345' });
  assert.equal(parseCapture({ content: 'x y z', channel: 'PORTAL' }).channel, 'PORTAL', 'the service, not the client, decides whether PORTAL is allowed');
});
