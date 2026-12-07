import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { decryptToken, decryptWithAnyKey, encryptToken } from '../dist/calendar-sync/token-crypto.js';
import { planRotation } from '../dist/calendar-sync/token-rotation.js';
import { readApiEnvironment } from '../dist/config/api-environment.js';

const oldKey = randomBytes(32); const newKey = randomBytes(32); const otherKey = randomBytes(32);
const stored = (key) => ({ accessTokenEnc: encryptToken(key, 'access-secret-value'), refreshTokenEnc: encryptToken(key, 'refresh-secret-value') });

test('a token written with the old key is read during rotation, and flagged so it can be rewritten', () => {
  const token = encryptToken(oldKey, 'abc');
  assert.deepEqual(decryptWithAnyKey([newKey, oldKey], token), { plain: 'abc', legacy: true });
  assert.deepEqual(decryptWithAnyKey([newKey, oldKey], encryptToken(newKey, 'abc')), { plain: 'abc', legacy: false });
});

test('a wrong key, or no previous key, cannot read it, and the error says nothing about the token', () => {
  const token = encryptToken(oldKey, 'abc');
  assert.throws(() => decryptWithAnyKey([newKey], token), /cannot be read with the configured key/);
  assert.throws(() => decryptWithAnyKey([newKey, otherKey], token), (error) => !String(error.message).includes('abc') && !String(error.message).includes(token));
  assert.throws(() => decryptToken(newKey, token));
});

test('rotation plan: current stays, old is rewritten with the current key only, unknown is unreadable', () => {
  assert.deepEqual(planRotation(newKey, oldKey, stored(newKey)), { status: 'current' });
  const plan = planRotation(newKey, oldKey, stored(oldKey));
  assert.equal(plan.status, 'rewrite');
  assert.equal(decryptToken(newKey, plan.accessTokenEnc), 'access-secret-value');
  assert.equal(decryptToken(newKey, plan.refreshTokenEnc), 'refresh-secret-value');
  assert.throws(() => decryptToken(oldKey, plan.accessTokenEnc), 'after the rewrite the old key is no longer needed');
  assert.deepEqual(planRotation(newKey, undefined, stored(oldKey)), { status: 'unreadable' });
  assert.deepEqual(planRotation(newKey, oldKey, stored(otherKey)), { status: 'unreadable' });
  assert.equal(planRotation(newKey, oldKey, { accessTokenEnc: encryptToken(oldKey, 'a'), refreshTokenEnc: encryptToken(newKey, 'b') }).status, 'rewrite', 'a mix is rewritten');
  assert.deepEqual(planRotation(newKey, oldKey, { accessTokenEnc: 'garbage', refreshTokenEnc: 'x.y.z.w' }), { status: 'unreadable' });
});

test('TOKEN_ENCRYPTION_KEY_PREVIOUS is validated', () => {
  const base = { DATABASE_URL: 'postgresql://aven:local-only@localhost:5432/aven?schema=public' };
  const a = oldKey.toString('base64'); const b = newKey.toString('base64');
  const read = (extra) => readApiEnvironment({ ...base, ...extra });
  assert.ok(read({ TOKEN_ENCRYPTION_KEY: b, TOKEN_ENCRYPTION_KEY_PREVIOUS: a }).calendar.previousTokenKey.equals(oldKey));
  assert.equal(read({ TOKEN_ENCRYPTION_KEY: b }).calendar.previousTokenKey, undefined);
  assert.throws(() => read({ TOKEN_ENCRYPTION_KEY_PREVIOUS: a }), /TOKEN_ENCRYPTION_KEY_PREVIOUS needs TOKEN_ENCRYPTION_KEY/);
  assert.throws(() => read({ TOKEN_ENCRYPTION_KEY: b, TOKEN_ENCRYPTION_KEY_PREVIOUS: b }), /must differ/);
  assert.throws(() => read({ TOKEN_ENCRYPTION_KEY: b, TOKEN_ENCRYPTION_KEY_PREVIOUS: 'short' }), /32 random bytes/);
});
