import assert from 'node:assert/strict';
import test from 'node:test';
import * as api from '../dist/config/api-environment.js';
import { checkEnv, hintFor, parseEnv } from '../../../scripts/check-env-lib.mjs';

const good = {
  API_PUBLIC_URL: 'https://api.example.com', WEB_ORIGIN: 'https://app.example.com', DATABASE_URL: 'postgresql://aven:s3cret-Zx81-long@db.internal:5432/aven?schema=public',
  CLERK_ISSUER: 'https://clerk.example.com', CLERK_SECRET_KEY: 'sk_live_checkenvfixture', NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_live_checkenvfixture',
  NEXT_PUBLIC_API_BASE_URL: 'https://api.example.com/api/v1', NEXT_PUBLIC_SITE_URL: 'https://app.example.com', TRUST_PROXY: '1',
};

test('parseEnv reads quoted and commented lines', () => {
  assert.deepEqual(parseEnv('# c\nA=1\nexport B="two words"\nC=x # note\n\nbad line\n'), { A: '1', B: 'two words', C: 'x' });
});

test('a complete production environment has no errors', () => {
  assert.deepEqual(checkEnv(good, api).errors, []);
});

test('missing and invalid keys are listed by name with an owner hint, and no value is ever reported', () => {
  const secret = 'hunter2-very-secret-value';
  const bad = { ...good, DATABASE_URL: `postgresql://aven:postgres@db:5432/aven`, API_PUBLIC_URL: 'http://localhost:4000', CLERK_SECRET_KEY: secret, METRICS_TOKEN: 'short' };
  delete bad.CLERK_ISSUER; delete bad.NEXT_PUBLIC_API_BASE_URL;
  const { errors } = checkEnv(bad, api);
  const names = errors.map((e) => e.name);
  for (const expected of ['DATABASE_URL', 'API_PUBLIC_URL', 'CLERK_ISSUER', 'NEXT_PUBLIC_API_BASE_URL', 'METRICS_TOKEN', 'CLERK_SECRET_KEY']) assert.ok(names.includes(expected), `${expected} in ${names}`);
  assert.ok(errors.every((e) => e.name === 'API' || e.hint), 'every named variable has an owner hint');
  const printed = JSON.stringify(errors);
  for (const value of [secret, 'postgres@db', 'short']) assert.ok(!printed.includes(value), 'no value leaks into the report');
});

test('valid but unsuitable settings are warnings: test keys, in-memory shared state, no error tracking', () => {
  const { errors, warnings } = checkEnv({ ...good, CLERK_SECRET_KEY: 'sk_test_fixture', NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture' }, api);
  assert.deepEqual(errors, []);
  const names = warnings.map((w) => w.name);
  for (const expected of ['CLERK_SECRET_KEY', 'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY', 'RATE_LIMIT_STORE', 'REALTIME_BUS', 'ERROR_TRACKING_DSN', 'METRICS_TOKEN', 'STRIPE_SECRET_KEY']) assert.ok(names.includes(expected), expected);
});

test('hints name who owns the value', () => { assert.match(hintFor('STRIPE_WEBHOOK_SECRET'), /Stripe/); assert.equal(hintFor('SOMETHING_ELSE'), undefined); });

test('NEXT_PUBLIC_API_BASE_URL must include the /api/v1 path (a bare host makes every web call a 404)', () => {
  const flagged = (env) => JSON.stringify(checkEnv(env, api).errors).includes('NEXT_PUBLIC_API_BASE_URL');
  assert.equal(flagged({ ...good, NEXT_PUBLIC_API_BASE_URL: 'https://api.example.com' }), true);
  assert.equal(flagged(good), false);
});
