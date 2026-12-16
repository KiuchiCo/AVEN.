import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

// Security review (December 2026): abuse limits that had no test.
describe('security review: abuse limits', { skip }, () => {
  let t;
  before(async () => { t = await boot(); await t.user('maker'); await t.user('other'); });
  after(async () => { await t?.close(); });

  test('one account cannot own workspaces without end, since each one brings its own AI credits and storage allowance', async () => {
    const statuses = [];
    const first = await t.workspace('maker', 'Paid for'); await t.plan(first.id, 'ENTERPRISE'); // the plan's own number is lower; this is the ceiling above every plan
    for (let i = 0; i < 25; i += 1) statuses.push((await t.call('maker', 'POST', '/session/workspaces', { name: `Spare ${i}` })).status);
    assert.ok(statuses.slice(0, 10).every((status) => status === 201), `the first ones are created: ${statuses}`);
    assert.ok(statuses.includes(403), `creation stops at the cap: ${statuses}`);
    const maker = await t.prisma.user.findFirst({ where: { email: `maker-${t.run}@integration.test` } });
    const owned = await t.prisma.workspaceMember.count({ where: { userId: maker.id, role: 'OWNER', workspace: { personalOwnerId: null } } });
    assert.equal(owned, 20, 'exactly 20 owned');
    assert.equal((await t.call('other', 'POST', '/session/workspaces', { name: 'Unaffected' })).status, 201, 'another person is not affected');
  });
});
