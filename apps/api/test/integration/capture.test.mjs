import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

describe('universal capture inbox', { skip }, () => {
  let t; let ws; let W; let project; let existing;
  before(async () => {
    t = await boot();
    for (const name of ['lead', 'member', 'guest', 'outsider']) await t.user(name);
    W = await t.workspace('lead'); ws = `/workspaces/${W.id}`;
    await t.member(W.id, 'member', 'MEMBER'); await t.member(W.id, 'guest', 'GUEST'); await t.workspace('outsider', 'Other');
    project = (await t.call('lead', 'POST', `${ws}/projects`, { name: 'Autumn launch' })).body;
    existing = (await t.call('lead', 'POST', `${ws}/tasks`, { title: 'Update the launch FAQ', projectId: project.id })).body;
  });
  after(async () => { await t?.close(); });

  test('a capture is classified with reasons; a retry with the same key creates nothing new', async () => {
    const first = await t.call('member', 'POST', `${ws}/captures`, { content: 'Urgent: update the launch FAQ for Autumn launch', idempotencyKey: 'retry-key-0001' });
    assert.equal(first.status, 201, JSON.stringify(first.body));
    assert.equal(first.body.suggestion.projectId, project.id); assert.equal(first.body.suggestion.priority, 'URGENT'); assert.ok(first.body.suggestion.reasons.length >= 2);
    assert.ok(first.body.duplicates.some((candidate) => candidate.id === existing.id && /words match/.test(candidate.why)), 'a likely duplicate is suggested, not merged');
    const again = await t.call('member', 'POST', `${ws}/captures`, { content: 'Urgent: update the launch FAQ for Autumn launch', idempotencyKey: 'retry-key-0001' });
    assert.equal(again.body.id, first.body.id);
    assert.equal(await t.prisma.captureItem.count({ where: { workspaceId: W.id } }), 1);
  });

  test('routing creates the canonical task with its source, or links, or dismisses; history records each step', async () => {
    const [item] = (await t.call('lead', 'GET', `${ws}/captures?status=NEW`)).body;
    const linked = (await t.call('lead', 'POST', `${ws}/captures/${item.id}/route`, { as: 'LINK', taskId: existing.id })).body;
    assert.equal(linked.status, 'ROUTED'); assert.equal(linked.routedId, existing.id);
    assert.equal((await t.call('lead', 'POST', `${ws}/captures/${item.id}/route`, { as: 'TASK' })).status, 409, 'routed once');
    const second = (await t.call('member', 'POST', `${ws}/captures`, { content: 'Book a photographer for the launch by 2031-05-01' })).body;
    const routed = (await t.call('lead', 'POST', `${ws}/captures/${second.id}/route`, { as: 'TASK', projectId: project.id })).body;
    const task = await t.prisma.task.findUnique({ where: { id: routed.routedId } });
    assert.equal(task.sourceType, 'CAPTURE'); assert.equal(task.sourceId, second.id); assert.equal(task.projectId, project.id); assert.equal(task.dueAt.toISOString(), '2031-05-01T12:00:00.000Z');
    const third = (await t.call('member', 'POST', `${ws}/captures`, { content: 'Please approve the new venue supplier' })).body;
    assert.equal(third.suggestion.type, 'DECISION');
    const decided = (await t.call('lead', 'POST', `${ws}/captures/${third.id}/route`, { as: 'DECISION' })).body;
    assert.equal((await t.call('lead', 'GET', `${ws}/decisions/${decided.routedId}`)).body.status, 'PROPOSED');
    const fourth = (await t.call('member', 'POST', `${ws}/captures`, { content: 'Spam-ish request' })).body;
    const dismissed = (await t.call('lead', 'POST', `${ws}/captures/${fourth.id}/route`, { as: 'DISMISS' })).body;
    const reopened = (await t.call('lead', 'POST', `${ws}/captures/${fourth.id}/route`, { as: 'REOPEN' })).body;
    assert.equal(dismissed.status, 'DISMISSED'); assert.equal(reopened.status, 'NEW');
    assert.deepEqual(reopened.history.map((entry) => entry.action), ['captured via quick', 'dismissed', 'reopened']);
  });

  test('guests and other workspaces cannot capture or triage here', async () => {
    assert.equal((await t.call('guest', 'POST', `${ws}/captures`, { content: 'Hello there' })).status, 403);
    assert.equal((await t.call('outsider', 'GET', `${ws}/captures`)).status, 404);
    const [item] = (await t.call('lead', 'GET', `${ws}/captures`)).body;
    assert.equal((await t.call('guest', 'POST', `${ws}/captures/${item.id}/route`, { as: 'DISMISS' })).status, 403);
  });
});
