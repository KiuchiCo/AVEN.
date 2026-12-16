import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

// Security review (December 2026): abuse limits that had no test.
describe('security review: abuse limits', { skip }, () => {
  let t;
  before(async () => { t = await boot(); await t.user('maker'); await t.user('other'); });
  after(async () => { await t?.close(); });

  test('one account cannot create workspaces without end, since each one brings its own AI credits and storage allowance', async () => {
    const statuses = [];
    for (let i = 0; i < 25; i += 1) statuses.push((await t.call('maker', 'POST', '/session/workspaces', { name: `Spare ${i}` })).status);
    assert.ok(statuses.slice(0, 10).every((status) => status === 201), `the first ten are created: ${statuses}`);
    assert.ok(statuses.includes(403), `creation stops at the cap: ${statuses}`);
    const made = await t.prisma.workspace.count({ where: { createdById: (await t.prisma.user.findFirst({ where: { displayName: 'maker', email: { endsWith: `-${t.run}@integration.test` } } })).id } });
    assert.ok(made <= 20, `at most 20 created, saw ${made}`);
    assert.equal((await t.call('other', 'POST', '/session/workspaces', { name: 'Unaffected' })).status, 201, 'another person is not affected');
  });
});
