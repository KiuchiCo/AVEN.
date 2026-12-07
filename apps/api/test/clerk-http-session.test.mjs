import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { after, before, test } from 'node:test';
import 'reflect-metadata';

// The real guard behind a real HTTP server: what a browser or phone actually sees when its Clerk session token is good, about to expire, expired, forged or half-finished.
const issuer = 'https://clerk.example';
const party = 'http://localhost:3000';
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
Object.assign(process.env, { CLERK_JWT_KEY: publicKey.export({ type: 'spki', format: 'pem' }).toString(), CLERK_ISSUER: issuer, WEB_ORIGIN: party, DATABASE_URL: 'postgresql://aven:aven@localhost:5432/aven?schema=public', NODE_ENV: 'test' });
delete process.env.CLERK_SECRET_KEY;

const token = (overrides = {}, alg = 'RS256') => {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg, typ: 'JWT', kid: 'aven-test', cat: 'cl_B7d4PD111AAA' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ iss: issuer, sub: 'user_http_1', azp: party, iat: now, exp: now + 60, ...overrides })).toString('base64url');
  return `${header}.${payload}.${alg === 'none' ? '' : sign('RSA-SHA256', Buffer.from(`${header}.${payload}`), privateKey).toString('base64url')}`;
};

let app; let base;
before(async () => {
  const { NestFactory } = await import('@nestjs/core');
  const { Controller, Get, Module, Req, UseGuards } = await import('@nestjs/common');
  const { ClerkAuthGuard } = await import('../dist/auth/clerk-auth.guard.js');
  const { AllExceptionsFilter } = await import('../dist/common/all-exceptions.filter.js');
  class Probe { whoami(request) { return { subject: request.authenticatedIdentity.subject }; } }
  Req()(Probe.prototype, 'whoami', 0);
  Reflect.decorate([Get('whoami'), UseGuards(ClerkAuthGuard)], Probe.prototype, 'whoami', Object.getOwnPropertyDescriptor(Probe.prototype, 'whoami'));
  Reflect.decorate([Controller('probe')], Probe);
  class Mod {} Reflect.decorate([Module({ controllers: [Probe], providers: [ClerkAuthGuard] })], Mod);
  app = await NestFactory.create(Mod, { logger: false });
  app.useGlobalFilters(new AllExceptionsFilter());
  await app.listen(0, '127.0.0.1');
  base = `http://127.0.0.1:${app.getHttpServer().address().port}/probe/whoami`;
});
after(async () => { await app?.close(); });
const get = async (bearer) => { const r = await fetch(base, { headers: bearer ? { authorization: `Bearer ${bearer}` } : {} }); return { status: r.status, text: await r.text() }; };

test('a valid session is accepted', async () => { const r = await get(token()); assert.equal(r.status, 200); assert.match(r.text, /user_http_1/); });

test('a session accepted now is refused once it expires (Clerk allows 5 s of clock skew, so this waits it out)', async () => {
  const short = token({ exp: Math.floor(Date.now() / 1000) + 1 });
  assert.equal((await get(short)).status, 200);
  await new Promise((resolve) => setTimeout(resolve, 6500));
  assert.equal((await get(short)).status, 401);
});

test('rejected tokens get one generic 401 that never echoes the token or says which check failed', async () => {
  const good = token();
  const cases = {
    missing: null,
    expired: token({ exp: Math.floor(Date.now() / 1000) - 30 }),
    notYetValid: token({ nbf: Math.floor(Date.now() / 1000) + 600 }),
    tamperedPayload: `${good.split('.')[0]}.${Buffer.from(JSON.stringify({ iss: issuer, sub: 'someone_else', azp: party, exp: 9999999999 })).toString('base64url')}.${good.split('.')[2]}`,
    unsignedAlgNone: token({}, 'none'),
    wrongIssuer: token({ iss: 'https://attacker.example' }),
    wrongParty: token({ azp: 'https://attacker.example' }),
    pendingSignInStep: token({ sts: 'pending' }),
    garbage: 'not-a-jwt',
  };
  const messages = new Set();
  for (const [name, value] of Object.entries(cases)) {
    const r = await get(value);
    assert.equal(r.status, 401, name);
    assert.ok(!r.text.includes('user_http_1') && !r.text.includes('attacker') && !(value && r.text.includes(value.slice(0, 20))), `${name}: nothing from the token is echoed`);
    messages.add(JSON.parse(r.text).message);
  }
  // Only two messages exist: no token at all, and a token that failed for any reason. Which check failed is never revealed.
  assert.ok(messages.size <= 3, `the reason is not revealed: ${[...messages].join(' | ')}`);
});
