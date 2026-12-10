import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

/**
 * Deleting an account is one long transaction (about 35 statements, plus a workspace cascade). Prisma gives an interactive transaction 5 seconds by default; on a busy
 * database that ran out and the whole deletion rolled back as a 500 (seen in the full suite under load, never when the file ran alone). It now asks for 60 seconds.
 */
describe('account deletion transaction', { skip }, () => {
  let t;
  before(async () => { t = await boot(); });
  after(async () => { await t?.close(); });

  test('the deletion transaction is given room to finish, and still deletes', async () => {
    const who = await t.user('gone'); await t.workspace('gone', 'Gone ws');
    const seen = []; const original = t.prisma.$transaction.bind(t.prisma);
    t.prisma.$transaction = (work, options) => { seen.push(options); return original(work, options); };
    try {
      const res = await t.call('gone', 'POST', '/session/delete-account', { confirmEmail: who.email });
      assert.equal(res.status, 200, JSON.stringify(res.body));
    } finally { t.prisma.$transaction = original; }
    const options = seen.find((o) => o && typeof o === 'object' && o.timeout);
    assert.ok(options, `a deletion transaction with an explicit timeout was used (saw ${JSON.stringify(seen)})`);
    assert.ok(options.timeout >= 30_000 && options.maxWait >= 5_000, `timeout ${options.timeout} and maxWait ${options.maxWait} are generous enough`);
    assert.equal((await t.prisma.user.findUniqueOrThrow({ where: { id: who.id } })).displayName, 'Deleted user');
  });
});
