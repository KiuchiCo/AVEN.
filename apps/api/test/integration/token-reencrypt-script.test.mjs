import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { boot, skip } from './harness.mjs';
import { decryptToken, encryptToken } from '../../dist/calendar-sync/token-crypto.js';

const script = fileURLToPath(new URL('../../scripts/reencrypt-tokens.mjs', import.meta.url));
describe('the key-rotation script', { skip }, () => {
  let t; let W; const oldKey = randomBytes(32); const newKey = randomBytes(32); const strangerKey = randomBytes(32);
  const rows = {};
  const run = (...args) => spawnSync(process.execPath, [script, `--workspace=${W.id}`, ...args], { encoding: 'utf8', env: { ...process.env, NODE_ENV: 'test', DATABASE_URL: process.env.INTEGRATION_DATABASE_URL, TOKEN_ENCRYPTION_KEY: newKey.toString('base64'), TOKEN_ENCRYPTION_KEY_PREVIOUS: oldKey.toString('base64') } });
  const make = (email, key) => t.prisma.calendarConnection.create({ data: { workspaceId: W.id, connectedById: owner.id, provider: 'GOOGLE', accountEmail: email, accessTokenEnc: encryptToken(key, `access-for-${email}`), refreshTokenEnc: encryptToken(key, `refresh-for-${email}`), expiresAt: new Date(Date.now() + 3_600_000) } });
  let owner;
  before(async () => {
    t = await boot(); owner = await t.user('rot'); W = await t.workspace('rot');
    rows.old = await make('old@example.test', oldKey); rows.current = await make('current@example.test', newKey); rows.stranger = await make('stranger@example.test', strangerKey);
  });
  after(async () => { await t?.prisma.calendarConnection.deleteMany({ where: { workspaceId: W?.id } }); await t?.close(); }); // leave no never-synced rows behind for the background-sync test (they sort first)

  test('dry run changes nothing and prints counts only; --apply rewrites old-key tokens, keeps the rest, flags the unreadable, and never prints a token', async () => {
    const before = await t.prisma.calendarConnection.findMany({ where: { workspaceId: W.id }, orderBy: { accountEmail: 'asc' } });
    const dry = run();
    assert.match(dry.stdout, /DRY RUN/);
    assert.match(dry.stdout, /3 connections; 1 already use the current key; 1 would be rewritten; 1 cannot be read/);
    assert.deepEqual((await t.prisma.calendarConnection.findMany({ where: { workspaceId: W.id }, orderBy: { accountEmail: 'asc' } })).map((r) => [r.accessTokenEnc, r.refreshTokenEnc]), before.map((r) => [r.accessTokenEnc, r.refreshTokenEnc]), 'dry run wrote nothing');

    const applied = run('--apply');
    assert.match(applied.stdout, /APPLIED/); assert.match(applied.stdout, /1 rewritten/); assert.equal(applied.status, 1, 'exit 1 because one connection is unreadable');
    const output = applied.stdout + applied.stderr;
    for (const secret of ['access-for-', 'refresh-for-', oldKey.toString('base64'), newKey.toString('base64'), 'old@example.test', rows.old.accessTokenEnc]) assert.ok(!output.includes(secret), 'nothing secret is printed');

    const old = await t.prisma.calendarConnection.findUnique({ where: { id: rows.old.id } });
    assert.equal(decryptToken(newKey, old.accessTokenEnc), 'access-for-old@example.test');
    assert.equal(decryptToken(newKey, old.refreshTokenEnc), 'refresh-for-old@example.test');
    assert.throws(() => decryptToken(oldKey, old.accessTokenEnc));
    const current = await t.prisma.calendarConnection.findUnique({ where: { id: rows.current.id } });
    assert.equal(current.accessTokenEnc, rows.current.accessTokenEnc, 'already-current tokens are not touched');
    const stranger = await t.prisma.calendarConnection.findUnique({ where: { id: rows.stranger.id } });
    assert.equal(stranger.accessTokenEnc, rows.stranger.accessTokenEnc, 'unreadable tokens are left as they are');

    const again = run('--apply'); assert.match(again.stdout, /2 already use the current key; 0 rewritten/, 'running twice is safe');
  });
});
