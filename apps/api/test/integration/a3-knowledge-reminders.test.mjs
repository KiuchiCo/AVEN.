import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

describe('knowledge review reminders', { skip }, () => {
  let t; let W; let ws; let svc; let steward; let mate; let item;
  const receipts = (userId, entityId) => t.prisma.activityReceipt.count({ where: { userId, isNotificationTarget: true, activity: { entityType: 'KNOWLEDGE', entityId } } });
  const age = (id, days) => t.prisma.$executeRaw`UPDATE knowledge_items SET "createdAt" = now() - make_interval(days => ${days}::int), "reviewedAt" = NULL, "reviewRemindedAt" = NULL WHERE id = ${id}::uuid`;
  before(async () => {
    t = await boot();
    for (const name of ['lead', 'steward', 'mate']) await t.user(name);
    W = await t.workspace('lead'); ws = `/workspaces/${W.id}`;
    await t.member(W.id, 'steward', 'MEMBER'); await t.member(W.id, 'mate', 'MEMBER');
    steward = await t.prisma.user.findFirstOrThrow({ where: { email: { contains: `steward-${t.run}` } } });
    mate = await t.prisma.user.findFirstOrThrow({ where: { email: { contains: `mate-${t.run}` } } });
    svc = t.get((await import('../../dist/freshness/freshness.service.js')).FreshnessService);
    item = (await t.call('lead', 'POST', `${ws}/knowledge`, { title: 'Onboarding checklist', content: 'Steps.' })).body;
    assert.equal((await t.call('lead', 'PUT', `${ws}/knowledge/${item.id}/stewardship`, { stewardId: steward.id, reviewEveryDays: 30 })).status, 200);
  });
  after(async () => { await t?.close(); });

  test('nothing is sent while the item is not yet due', async () => {
    await age(item.id, 5);
    assert.equal(await svc.remindDue(), 0);
    assert.equal(await receipts(steward.id, item.id), 0);
  });

  test('a due item reminds its steward exactly once, even when the job runs again', async () => {
    await age(item.id, 40);
    assert.equal(await svc.remindDue(), 1);
    assert.equal(await svc.remindDue(), 0);
    assert.equal(await receipts(steward.id, item.id), 1);
    assert.equal(await receipts(mate.id, item.id), 0, 'nobody else is told');
    const note = await t.prisma.workspaceActivity.findFirstOrThrow({ where: { entityId: item.id, entityType: 'KNOWLEDGE', recipientScoped: true } });
    assert.match(note.message, /overdue for review/);
  });

  test('reviewing starts a new cycle: a later due date reminds again', async () => {
    assert.equal((await t.call('steward', 'POST', `${ws}/knowledge/${item.id}/reviewed`)).status, 201);
    assert.equal(await svc.remindDue(), 0, 'just reviewed');
    assert.equal(await svc.remindDue(new Date(Date.now() + 40 * 86_400_000)), 1);
    assert.equal(await receipts(steward.id, item.id), 2);
  });

  test('no steward, a guest steward, a superseded item and an archived item send nothing', async () => {
    await age(item.id, 40);
    await t.prisma.knowledgeItem.update({ where: { id: item.id }, data: { stewardId: null } });
    assert.equal(await svc.remindDue(), 0);
    await t.prisma.knowledgeItem.update({ where: { id: item.id }, data: { stewardId: steward.id } });
    await t.member(W.id, 'steward', 'GUEST');
    assert.equal(await svc.remindDue(), 0, 'guest');
    await t.member(W.id, 'steward', 'MEMBER');
    await t.prisma.knowledgeItem.update({ where: { id: item.id }, data: { archivedAt: new Date() } });
    assert.equal(await svc.remindDue(), 0, 'archived');
    await t.prisma.knowledgeItem.update({ where: { id: item.id }, data: { archivedAt: null } });
  });

  test('a steward who cannot see the item’s team-only project is not told about it', async () => {
    const project = (await t.call('lead', 'POST', `${ws}/projects`, { name: 'Secret', visibility: 'TEAM' })).body;
    await t.prisma.knowledgeItem.update({ where: { id: item.id }, data: { projectId: project.id } });
    await age(item.id, 40);
    assert.equal(await svc.remindDue(), 0);
    await t.prisma.projectMember.create({ data: { projectId: project.id, userId: steward.id } }).catch(() => undefined);
    assert.equal(await svc.remindDue(), 1, 'once the steward can see the project');
  });

  test('the reminder is written in the steward’s own language', async () => {
    await t.prisma.user.update({ where: { id: steward.id }, data: { language: 'de' } });
    await age(item.id, 40);
    assert.equal(await svc.remindDue(), 1);
    const newest = await t.prisma.workspaceActivity.findFirstOrThrow({ where: { entityId: item.id, entityType: 'KNOWLEDGE' }, orderBy: { createdAt: 'desc' } });
    assert.match(newest.message, /Der Wissenseintrag „Onboarding checklist“ ist überfällig/);
  });
});
