import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

describe('offline retries create nothing twice', { skip }, () => {
  let t; let W; let ws;
  before(async () => {
    t = await boot();
    for (const name of ['ann', 'ben']) await t.user(name);
    W = await t.workspace('ann'); ws = `/workspaces/${W.id}`; await t.member(W.id, 'ben', 'MEMBER');
  });
  after(async () => { await t?.close(); });

  test('a document made offline, created twice (a lost reply, then a retry, or both at once), exists once', async () => {
    const body = { title: 'Written on the train', content: '', clientRef: 'local-5f1c2b9e-1111-4111-8111-aaaaaaaaaaaa' };
    const first = await t.call('ann', 'POST', `${ws}/documents`, body);
    assert.equal(first.status, 201, JSON.stringify(first.body));
    const again = await t.call('ann', 'POST', `${ws}/documents`, body);
    assert.equal(again.body.id, first.body.id);
    const racing = { ...body, clientRef: 'local-5f1c2b9e-2222-4222-8222-bbbbbbbbbbbb' };
    const [a, b] = await Promise.all([t.call('ann', 'POST', `${ws}/documents`, racing), t.call('ann', 'POST', `${ws}/documents`, racing)]);
    assert.equal(a.body.id, b.body.id);
    assert.equal(await t.prisma.document.count({ where: { workspaceId: W.id } }), 2);
    assert.equal(await t.prisma.workspaceActivity.count({ where: { workspaceId: W.id, entityType: 'DOCUMENT' } }), 2, 'one activity entry each');
  });

  test('another person’s reference is never reused, and a malformed one is refused', async () => {
    const theirs = await t.call('ben', 'POST', `${ws}/documents`, { title: 'Ben’s', content: '', clientRef: 'local-5f1c2b9e-1111-4111-8111-aaaaaaaaaaaa' });
    assert.equal(theirs.status, 201); assert.equal(theirs.body.title, 'Ben’s', 'gets their own document, never someone else’s');
    assert.equal((await t.call('ann', 'POST', `${ws}/documents`, { title: 'x', content: '', clientRef: 'not-local' })).status, 400);
  });

  test('a capture retried with its key exists once', async () => {
    const body = { content: 'Order more chairs', idempotencyKey: 'offline-key-123456' };
    const [a, b] = await Promise.all([t.call('ann', 'POST', `${ws}/captures`, body), t.call('ann', 'POST', `${ws}/captures`, body)]);
    assert.equal(a.body.id, b.body.id);
    assert.equal(await t.prisma.captureItem.count({ where: { workspaceId: W.id } }), 1);
  });
});
