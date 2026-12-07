import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

// Agent 3: workspace search on a seeded set. It is substring matching (not ranked by relevance, no typo tolerance); these tests pin what it does promise.
describe('workspace search: matching, visibility and limits', { skip }, () => {
  let t; let W; let ws; const U = {};
  const find = async (who, q) => (await t.call(who, 'GET', `${ws}/search?q=${encodeURIComponent(q)}`));
  const titles = (response) => response.body.results.map((row) => row.title);
  before(async () => {
    t = await boot();
    for (const name of ['own', 'mem', 'out']) U[name] = await t.user(name);
    W = await t.workspace('own'); ws = `/workspaces/${W.id}`; await t.member(W.id, 'mem', 'MEMBER'); await t.workspace('out', 'Other');
    const secret = (await t.call('own', 'POST', `${ws}/projects`, { name: 'Zephyr secret programme', visibility: 'TEAM' })).body;
    await t.call('own', 'POST', `${ws}/tasks`, { title: 'Zephyr hidden task', projectId: secret.id });
    await t.call('own', 'POST', `${ws}/tasks`, { title: 'Zephyr public task' });
    await t.call('own', 'POST', `${ws}/documents`, { title: 'Zephyr handbook', content: '' });
    await t.call('own', 'POST', `${ws}/knowledge`, { title: 'Refund policy', content: 'Refunds within fourteen days', tags: ['finance'] });
    await t.call('out', 'POST', `/workspaces/${(await t.prisma.workspaceMember.findFirstOrThrow({ where: { userId: U.out.id } })).workspaceId}/tasks`, { title: 'Zephyr in another workspace' });
    await t.prisma.calendarEvent.create({ data: { workspaceId: W.id, title: 'Zephyr private appointment', startsAt: new Date(), endsAt: new Date(Date.now() + 3_600_000), privateToId: U.own.id } });
  });
  after(async () => { await t?.close(); });

  test('finds by title, body text and tag, ignoring case; a seeded miss returns an empty list, not an error', async () => {
    assert.ok(titles(await find('own', 'zephyr HANDBOOK')).includes('Zephyr handbook'), 'case is ignored');
    assert.deepEqual(titles(await find('own', 'handbook zephyr')), [], 'it matches the phrase as typed, not word by word');
    assert.ok(titles(await find('mem', 'ZEPHYR')).includes('Zephyr handbook'));
    assert.ok(titles(await find('mem', 'fourteen days')).includes('Refund policy'), 'matches body text');
    assert.ok(titles(await find('mem', 'finance')).includes('Refund policy'), 'matches a tag');
    assert.deepEqual((await find('mem', 'nothing-like-this')).body.results, []);
  });

  test('no typo tolerance and no ranking: a misspelling finds nothing (semantic search is the separate, key-dependent route)', async () => {
    assert.deepEqual((await find('mem', 'Zephir')).body.results, []);
  });

  test('a member never sees a team-only project, its tasks, another workspace, or someone else’s private event', async () => {
    const seen = titles(await find('mem', 'Zephyr'));
    assert.ok(seen.includes('Zephyr public task') && seen.includes('Zephyr handbook'));
    for (const hidden of ['Zephyr secret programme', 'Zephyr hidden task', 'Zephyr in another workspace', 'Zephyr private appointment']) assert.ok(!seen.includes(hidden), hidden);
    const owner = titles(await find('own', 'Zephyr'));
    assert.ok(owner.includes('Zephyr secret programme') && owner.includes('Zephyr hidden task') && owner.includes('Zephyr private appointment'), 'the owner sees their own');
  });

  test('limits: 2 to 100 characters, each kind capped, wildcards are plain text, outsiders get 404', async () => {
    assert.equal((await find('mem', 'z')).status, 400);
    assert.equal((await find('mem', 'z'.repeat(101))).status, 400);
    assert.deepEqual((await find('mem', '%%')).body.results, [], 'LIKE wildcards are not wildcards');
    await t.prisma.task.createMany({ data: Array.from({ length: 60 }, (_, i) => ({ workspaceId: W.id, createdById: U.own.id, title: `Bulk limit item ${i}` })) });
    assert.equal((await find('mem', 'Bulk limit item')).body.results.length, 12, 'each kind is capped (12 tasks), and the whole answer at 40');
    assert.equal((await find('out', 'Zephyr')).status, 404);
  });
});
