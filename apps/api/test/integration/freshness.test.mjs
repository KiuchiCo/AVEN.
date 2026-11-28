import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

describe('knowledge freshness and conflict checks', { skip }, () => {
  let t; let W; let ws; let lead; let member; let item; let doc; let task;
  before(async () => {
    t = await boot();
    for (const name of ['lead', 'member', 'guest', 'outsider']) await t.user(name);
    W = await t.workspace('lead'); ws = `/workspaces/${W.id}`;
    await t.member(W.id, 'member', 'MEMBER'); await t.member(W.id, 'guest', 'GUEST'); await t.workspace('outsider', 'Other');
    lead = await t.prisma.user.findFirstOrThrow({ where: { email: { contains: `lead-${t.run}` } } });
    member = await t.prisma.user.findFirstOrThrow({ where: { email: { contains: `member-${t.run}` } } });
    doc = (await t.call('lead', 'POST', `${ws}/documents`, { title: 'Refund handbook', content: '' })).body;
    task = (await t.call('lead', 'POST', `${ws}/tasks`, { title: 'Rewrite the refund rules' })).body;
    item = (await t.call('lead', 'POST', `${ws}/knowledge`, { title: 'Refund policy for customers', content: 'Refunds within 14 days.', documentId: doc.id, taskId: task.id })).body;
    await t.call('lead', 'POST', `${ws}/knowledge`, { title: 'Refund policy for customers (EU)', content: 'Refunds within 30 days.' });
  });
  after(async () => { await t?.close(); });

  test('a stewarded item with a cadence becomes overdue, and the review list says why', async () => {
    assert.equal((await t.call('lead', 'PUT', `${ws}/knowledge/${item.id}/stewardship`, { reviewEveryDays: 45 })).status, 400, 'only the listed cadences');
    assert.equal((await t.call('lead', 'PUT', `${ws}/knowledge/${item.id}/stewardship`, { stewardId: lead.id, reviewEveryDays: 30 })).status, 200);
    await t.prisma.$executeRaw`UPDATE knowledge_items SET "createdAt" = now() - interval '40 days', "updatedAt" = now() - interval '40 days' WHERE id = ${item.id}::uuid`;
    await t.prisma.$executeRaw`UPDATE tasks SET status = 'COMPLETED', "completedAt" = now() WHERE id = ${task.id}::uuid`;
    await t.prisma.$executeRaw`UPDATE documents SET "updatedAt" = now() WHERE id = ${doc.id}::uuid`;
    const review = (await t.call('member', 'GET', `${ws}/knowledge-review`)).body;
    const found = review.find((row) => row.id === item.id);
    assert.equal(found.freshness.state, 'OVERDUE'); assert.equal(found.steward.id, lead.id);
    assert.deepEqual(found.signals.map((signal) => signal.kind).sort(), ['POSSIBLE_CONFLICT', 'SOURCE_CHANGED', 'WORK_CLOSED']);
    assert.match(found.signals.find((signal) => signal.kind === 'POSSIBLE_CONFLICT').text, /14 days here, 30 days there/);
    const listed = (await t.call('member', 'GET', `${ws}/knowledge`)).body.items.find((row) => row.id === item.id);
    assert.equal(listed.freshness.state, 'OVERDUE');
  });

  test('marking it reviewed clears the dated signals, keeps the edit date, and is recorded', async () => {
    const before = await t.prisma.knowledgeItem.findUniqueOrThrow({ where: { id: item.id } });
    const reviewed = (await t.call('member', 'POST', `${ws}/knowledge/${item.id}/reviewed`)).body;
    assert.equal(reviewed.freshness.state, 'REVIEWED'); assert.equal(reviewed.reviewedBy, (await t.prisma.user.findUniqueOrThrow({ where: { id: member.id } })).displayName);
    assert.deepEqual(reviewed.signals.map((signal) => signal.kind), ['POSSIBLE_CONFLICT'], 'only the conflict, which is not about dates, remains');
    assert.equal((await t.prisma.knowledgeItem.findUniqueOrThrow({ where: { id: item.id } })).updatedAt.getTime(), before.updatedAt.getTime());
    assert.ok(await t.prisma.workspaceActivity.findFirst({ where: { workspaceId: W.id, entityId: item.id, message: { contains: 'still current' } } }));
  });

  test('superseding points to the replacement; a loop and a guest are refused', async () => {
    const newer = (await t.call('lead', 'POST', `${ws}/knowledge`, { title: 'Refund policy 2027', content: 'Refunds within 21 days.' })).body;
    const replaced = (await t.call('lead', 'POST', `${ws}/knowledge/${item.id}/supersede`, { byId: newer.id })).body;
    assert.equal(replaced.freshness.state, 'SUPERSEDED'); assert.deepEqual(replaced.supersededBy, { id: newer.id, title: 'Refund policy 2027' });
    assert.equal((await t.call('lead', 'POST', `${ws}/knowledge/${newer.id}/supersede`, { byId: item.id })).status, 400);
    assert.equal((await t.call('guest', 'POST', `${ws}/knowledge/${item.id}/reviewed`)).status, 403);
    assert.equal((await t.call('guest', 'PUT', `${ws}/knowledge/${item.id}/stewardship`, { reviewEveryDays: 30 })).status, 403);
    assert.equal((await t.call('lead', 'PUT', `${ws}/knowledge/${item.id}/stewardship`, { stewardId: (await t.prisma.user.findFirstOrThrow({ where: { email: { contains: `guest-${t.run}` } } })).id })).status, 400, 'a guest cannot be steward');
    assert.equal((await t.call('outsider', 'GET', `${ws}/knowledge-review`)).status, 404);
    assert.equal((await t.call('outsider', 'GET', `${ws}/knowledge/${item.id}/freshness`)).status, 404);
  });
});
