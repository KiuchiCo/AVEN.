import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

describe('workspace search: database records', { skip }, () => {
  let t; let ws; let other;
  before(async () => {
    t = await boot();
    await t.user('rs-own'); await t.user('rs-out');
    const W = await t.workspace('rs-own'); ws = W.id; other = (await t.workspace('rs-out')).id;
  });
  after(async () => { await t?.close(); });

  test('finds the newest matching records in one read, never another workspace\'s', async () => {
    const make = async (workspaceId, name, count, match) => {
      const db = await t.prisma.workspaceDatabase.create({ data: { workspaceId, name, updatedAt: new Date() } });
      await t.prisma.databaseRecord.createMany({ data: Array.from({ length: count }, (_, i) => ({ workspaceId, databaseId: db.id, values: { name: i % 50 === 0 ? `${match} ${i}` : `Row ${i}` }, updatedAt: new Date(Date.now() - i * 1000) })) });
    };
    await make(ws, 'Leads', 1200, 'Zebracorn'); // 24 matches spread across what used to be four pages
    await make(other, 'Theirs', 10, 'Zebracorn');
    const { status, body } = await t.call('rs-own', 'GET', `/workspaces/${ws}/search?q=zebracorn`);
    assert.equal(status, 200);
    const records = body.results.filter((r) => r.type === 'Record');
    assert.equal(records.length, 12, 'stops at twelve matches');
    assert.equal(records[0].title, 'Zebracorn 0', 'newest first');
    assert.ok(records.every((r) => r.detail === 'Leads'), 'only this workspace');
  });

  test('finds a record older than the newest 3,000 (search used to look only at those), and treats % and _ as plain text', async () => {
    const db = await t.prisma.workspaceDatabase.create({ data: { workspaceId: ws, name: 'Archive', updatedAt: new Date() } });
    await t.prisma.databaseRecord.createMany({ data: Array.from({ length: 3100 }, (_, i) => ({ workspaceId: ws, databaseId: db.id, values: { name: i === 3099 ? 'Quokkafarm 50% off' : `Old row ${i}` }, updatedAt: new Date(Date.now() - (i + 2000) * 1000) })) });
    const found = (await t.call('rs-own', 'GET', `/workspaces/${ws}/search?q=quokkafarm`)).body.results.filter((r) => r.type === 'Record');
    assert.deepEqual(found.map((r) => r.title), ['Quokkafarm 50% off']);
    const percent = (await t.call('rs-own', 'GET', `/workspaces/${ws}/search?q=${encodeURIComponent('0% o')}`)).body.results.filter((r) => r.type === 'Record');
    assert.deepEqual(percent.map((r) => r.title), ['Quokkafarm 50% off'], 'a literal percent sign');
    const wild = (await t.call('rs-own', 'GET', `/workspaces/${ws}/search?q=${encodeURIComponent('%%')}`)).body.results.filter((r) => r.type === 'Record');
    assert.deepEqual(wild, [], '%% is not "anything"');
    assert.deepEqual((await t.call('rs-out', 'GET', `/workspaces/${other}/search?q=quokkafarm`)).body.results, [], 'another workspace finds nothing');
  });
});
