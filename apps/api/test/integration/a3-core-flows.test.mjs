import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

// Agent 3, final phase: core workflows that had no API-level proof.
// First sign-in uses a fake sign-in provider (the request to Clerk's API is answered locally), so the real bootstrap code runs.
describe('first sign-in, workspaces and personal settings', { skip }, () => {
  let t; const people = new Map();
  const clerkUser = (id, email, verified = true, name = 'Fiona Fresh') => ({ id, object: 'user', first_name: name.split(' ')[0], last_name: name.split(' ')[1] ?? '', primary_email_address_id: `idn_${id}`, email_addresses: [{ id: `idn_${id}`, object: 'email_address', email_address: email, verification: { status: verified ? 'verified' : 'unverified', strategy: 'email_code' }, linked_to: [] }], phone_numbers: [], web3_wallets: [], external_accounts: [], public_metadata: {}, private_metadata: {}, unsafe_metadata: {}, created_at: 1, updated_at: 1 });

  const realFetch = globalThis.fetch;
  before(async () => {
    // The sign-in provider's API is answered locally; every other request (the app's own, over loopback) goes through untouched.
    globalThis.fetch = async (input, init) => {
      const url = String(input?.url ?? input);
      if (!url.startsWith('https://api.clerk.com/')) return realFetch(input, init);
      const person = people.get(decodeURIComponent(new URL(url).pathname.split('/').pop() ?? ''));
      return new Response(JSON.stringify(person ?? { errors: [{ message: 'not found', code: 'resource_not_found' }] }), { status: person ? 200 : 404, headers: { 'content-type': 'application/json' } });
    };
    process.env.CLERK_SECRET_KEY = 'sk_test_a3_fake_provider_key'; process.env.CLERK_ISSUER = 'https://integration.test';
    t = await boot();
  });
  after(async () => { globalThis.fetch = realFetch; await t?.close(); });

  /** Makes a test identity that the fake provider knows but that has no AVEN account yet. */
  const signIn = async (name, email, verified = true) => {
    people.set(`${name}-${t.run}`, clerkUser(`${name}-${t.run}`, email, verified));
    const user = await t.user(name); await t.prisma.user.delete({ where: { id: user.id } });
  };

  test('the first sign-in creates the account, a personal workspace and an owner membership, once', async () => {
    await signIn('fiona', `fiona-${t.run}@integration.test`);
    const first = await t.call('fiona', 'POST', '/session/bootstrap', {});
    assert.equal(first.status, 201, JSON.stringify(first.body));
    assert.equal(first.body.user.email, `fiona-${t.run}@integration.test`); assert.equal(first.body.user.displayName, 'Fiona Fresh');
    assert.equal(first.body.workspace.role, 'OWNER'); assert.equal(first.body.workspace.isPersonal, true); assert.equal(first.body.workspace.memberCount, 1);
    const again = await t.call('fiona', 'POST', '/session/bootstrap', {});
    assert.equal(again.body.workspace.id, first.body.workspace.id, 'signing in again reuses the same workspace');
    assert.equal(await t.prisma.workspace.count({ where: { createdById: first.body.user.id } }), 1);
    assert.equal(await t.prisma.workspaceMember.count({ where: { userId: first.body.user.id } }), 1);
  });

  test('an unverified email is refused, and an email already used by another account is a clear conflict', async () => {
    await signIn('ursula', `ursula-${t.run}@integration.test`, false);
    const refused = await t.call('ursula', 'POST', '/session/bootstrap', {});
    assert.equal(refused.status, 401); assert.match(refused.body.message, /Verify your primary email/);
    assert.equal(await t.prisma.user.count({ where: { email: `ursula-${t.run}@integration.test` } }), 0, 'nothing was created');
    await t.user('owner');
    await signIn('clash', `owner-${t.run}@integration.test`);
    const clash = await t.call('clash', 'POST', '/session/bootstrap', {});
    assert.equal(clash.status, 409); assert.match(clash.body.message, /already linked to another AVEN account/);
  });

  test('creating and switching workspaces: each has its own data, and the list shows both', async () => {
    assert.equal((await t.call('fiona', 'GET', '/session/workspaces')).body.length, 1);
    await t.plan((await t.call('fiona', 'GET', '/session/workspaces')).body[0].id, 'PLUS'); // Free has one workspace; Plus has two
    const second = await t.call('fiona', 'POST', '/session/workspaces', { name: 'Client work' });
    assert.equal(second.status, 201, JSON.stringify(second.body));
    const list = (await t.call('fiona', 'GET', '/session/workspaces')).body;
    assert.equal(list.length, 2); assert.ok(list.some((w) => w.name === 'Client work' && w.role === 'OWNER' && !w.isPersonal));
    const personal = list.find((w) => w.isPersonal); const client = list.find((w) => !w.isPersonal);
    assert.equal((await t.call('fiona', 'POST', `/workspaces/${client.id}/projects`, { name: 'Only in client' })).status, 201);
    const inPersonal = (await t.call('fiona', 'GET', `/workspaces/${personal.id}/projects`)).body;
    assert.ok(!JSON.stringify(inPersonal).includes('Only in client'), 'data does not cross between workspaces');
    const switched = await t.call('fiona', 'POST', '/session/bootstrap', { workspaceId: client.id });
    assert.equal(switched.body.workspace.id, client.id, 'the chosen workspace is the active one');
    assert.equal((await t.call('fiona', 'PATCH', `/session/workspaces/${client.id}`, { name: 'Client work 2' })).status, 200);
    assert.equal((await t.call('fiona', 'POST', '/session/workspaces', { name: '' })).status, 400);
  });

  test('personal settings: name, language, dock position and notification choices are saved, and bad values are refused', async () => {
    const saved = await t.call('fiona', 'PATCH', '/session/me', { displayName: 'Fiona F', language: 'fr', dockPosition: 'left', notifyTeamActivity: false, notifyTaskUpdates: false });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    const me = (await t.call('fiona', 'GET', '/session/me')).body;
    assert.deepEqual({ n: me.displayName, l: me.language, d: me.dockPosition, a: me.notifyTeamActivity, u: me.notifyTaskUpdates }, { n: 'Fiona F', l: 'fr', d: 'left', a: false, u: false });
    const mail = await t.call('fiona', 'PATCH', '/session/me', { emailNotifications: true });
    assert.equal(mail.status, 400, 'email notifications cannot be turned on while no email service is set up'); assert.match(mail.body.message, /isn’t set up/);
    assert.equal((await t.call('fiona', 'PATCH', '/session/me', { language: 'xx' })).status, 400);
    assert.equal((await t.call('fiona', 'PATCH', '/session/me', { dockPosition: 'top' })).status, 400);
    assert.equal((await t.call('fiona', 'PATCH', '/session/me', { displayName: '' })).status, 400);
    const reset = (await t.call('fiona', 'PATCH', '/session/me', { language: null, dockPosition: null })).body;
    assert.deepEqual({ l: reset.language, d: reset.dockPosition }, { l: null, d: null });
    assert.equal((await t.call('fiona', 'GET', '/session/me')).body.displayName, 'Fiona F', 'refused changes changed nothing');
  });
});
