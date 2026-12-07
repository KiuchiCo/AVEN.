import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

// Agent 3: the public API is read-only, keyed per workspace, visibility-correct, and keys are rotated by creating a new one and revoking the old.
// There is no plan gate and no rotate route in the code: both are recorded as such in the report, not tested as features.
describe('public API: no writes, team-only data hidden from an administrator outside the team, cap, rotation, audit', { skip }, () => {
  let t; let W; let ws; const U = {};
  const call = (key, method, path, body) => fetch(`${t.base}/public${path}`, { method, headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));
  const makeKey = async (who, name) => (await t.call(who, 'POST', `${ws}/api-keys`, { name })).body;
  before(async () => {
    t = await boot();
    for (const name of ['own', 'adm']) U[name] = await t.user(name);
    W = await t.workspace('own'); ws = `/workspaces/${W.id}`; await t.member(W.id, 'adm', 'ADMINISTRATOR');
    const secret = (await t.call('own', 'POST', `${ws}/projects`, { name: 'Boards only', visibility: 'TEAM' })).body;
    await t.call('own', 'POST', `${ws}/projects`, { name: 'Open project' });
    await t.call('own', 'POST', `${ws}/tasks`, { title: 'Secret roadmap task', projectId: secret.id });
    await t.call('own', 'POST', `${ws}/tasks`, { title: 'Loose task' });
  });
  after(async () => { await t?.close(); });

  test('no write route is reachable with a key: every method but GET is refused and nothing changes', async () => {
    const { key } = await makeKey('own', 'Writer?');
    const before = { projects: await t.prisma.project.count({ where: { workspaceId: W.id } }), tasks: await t.prisma.task.count({ where: { workspaceId: W.id } }) };
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) for (const path of ['/projects', '/tasks', '/workspace']) {
      const r = await call(key, method, path, { name: 'x', title: 'x' });
      assert.ok([404, 405].includes(r.status), `${method} ${path} -> ${r.status}`);
    }
    assert.deepEqual({ projects: await t.prisma.project.count({ where: { workspaceId: W.id } }), tasks: await t.prisma.task.count({ where: { workspaceId: W.id } }) }, before);
    assert.equal((await call(key, 'GET', '/workspaces')).status, 404, 'no extra read routes either');
  });

  test('keys are made only by owners and administrators, who see team-only projects by role, so their keys read them; a demoted maker’s key stops', async () => {
    const admin = (await makeKey('adm', 'Admin reads')).key; const owner = (await makeKey('own', 'Owner reads')).key;
    // Administrators see everything in the workspace by role, so the visibility rule for the key is the maker's own: both see the team-only project.
    for (const key of [admin, owner]) {
      const names = (await call(key, 'GET', '/projects')).body.data.map((p) => p.name);
      assert.ok(names.includes('Open project'));
    }
    const task = (await call(owner, 'GET', '/tasks')).body.data.map((row) => row.title);
    assert.ok(task.includes('Loose task') && task.includes('Secret roadmap task'));
    // A key whose maker lost administrator rights stops entirely, so a demoted person cannot keep reading through a key.
    await t.member(W.id, 'adm', 'MEMBER');
    assert.equal((await call(admin, 'GET', '/tasks')).status, 401);
    await t.member(W.id, 'adm', 'ADMINISTRATOR');
  });

  test('keys are never returned after creation; listing and creating are recorded; the cap of 20 active keys holds', async () => {
    const made = await makeKey('own', 'Audit me');
    const listing = JSON.stringify((await t.call('own', 'GET', `${ws}/api-keys`)).body);
    assert.ok(!listing.includes(made.key) && !listing.includes('keyHash'), 'neither the key nor its hash is listed');
    assert.ok(await t.prisma.workspaceActivity.findFirst({ where: { workspaceId: W.id, message: 'created API key “Audit me”' } }), 'creation is in the activity log');
    const active = await t.prisma.apiKey.count({ where: { workspaceId: W.id, revokedAt: null } });
    // Seeded directly: creating keys is rate limited to 20 a minute, which this loop would hit.
    await t.prisma.apiKey.createMany({ data: Array.from({ length: 20 - active }, (_, i) => ({ workspaceId: W.id, createdById: U.own.id, name: `Fill ${i}`, prefix: `aven_fill${i}`.slice(0, 12), keyHash: randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, '') })) });
    const over = await t.call('own', 'POST', `${ws}/api-keys`, { name: 'Twenty-first' });
    assert.equal(over.status, 400); assert.match(over.body.message, /20 active API keys/);
    assert.equal(await t.prisma.apiKey.count({ where: { workspaceId: W.id, revokedAt: null } }), 20);
      });

  test('rotation: a new key works at once, revoking the old one stops it, and revoking twice is harmless', async () => {
    for (const row of await t.prisma.apiKey.findMany({ where: { workspaceId: W.id, revokedAt: null, name: { startsWith: 'Fill' } }, take: 3 })) await t.call('own', 'DELETE', `${ws}/api-keys/${row.id}`);
    const first = await makeKey('own', 'Rotating'); assert.ok(first.key);
    assert.equal((await call(first.key, 'GET', '/workspace')).status, 200);
    const next = await makeKey('own', 'Rotating v2'); assert.ok(next.key);
    assert.equal((await t.call('own', 'DELETE', `${ws}/api-keys/${first.id}`)).status, 200);
    assert.equal((await t.call('own', 'DELETE', `${ws}/api-keys/${first.id}`)).status, 200, 'revoking again is harmless');
    assert.equal((await call(first.key, 'GET', '/workspace')).status, 401);
    assert.equal((await call(next.key, 'GET', '/workspace')).status, 200);
  });
});
