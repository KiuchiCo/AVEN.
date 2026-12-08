import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

/**
 * Agent 2: the privacy lifecycle with seeded data and real counts. Member removal, leaving, ownership hand-over, workspace deletion (a hard scan of every
 * table that has a workspace column), the file deletion queue with real stored bytes, the retention sweep, and what the audit log is allowed to hold.
 */
describe('privacy lifecycle', { skip }, () => {
  let t; let W; const U = {}; let STORAGE; let GovernanceService;
  const ws = () => `/workspaces/${W.id}`;
  const hash = (value) => createHash('sha256').update(value).digest('hex');
  before(async () => {
    t = await boot();
    ({ STORAGE } = await import('../../dist/files/tokens.js')); ({ GovernanceService } = await import('../../dist/governance/governance.service.js'));
    for (const n of ['own', 'adm', 'mem', 'gst']) U[n] = await t.user(n);
    W = await t.workspace('own', 'Lifecycle');
    for (const [n, role] of [['adm', 'ADMINISTRATOR'], ['mem', 'MEMBER'], ['gst', 'GUEST']]) await t.member(W.id, n, role);
    await t.plan(W.id, 'ENTERPRISE');
  });
  after(async () => { await t?.close(); });

  test('removing a member ends everything tied to them at once: access, API keys, share links, calendar tokens', async () => {
    const adm = U.adm;
    // seed: an API key, a share link, a calendar connection (with stored tokens) and a push device, all made by the administrator who will be removed
    const rawKey = `aven_${randomBytes(20).toString('hex')}`;
    await t.prisma.apiKey.create({ data: { workspaceId: W.id, createdById: adm.id, name: 'lifecycle', prefix: rawKey.slice(0, 12), keyHash: hash(rawKey) } });
    const doc = (await t.call('adm', 'POST', `${ws()}/documents`, { title: 'Shared by adm', content: '' })).body;
    const share = (await t.call('adm', 'POST', `${ws()}/documents/${doc.id}/shares`, {})).body;
    const shareToken = share.token ?? share.url?.split('/').pop();
    await t.prisma.calendarConnection.create({ data: { workspaceId: W.id, connectedById: adm.id, provider: 'GOOGLE', accountEmail: 'adm@example.com', accessTokenEnc: 'enc', refreshTokenEnc: 'enc', expiresAt: new Date(Date.now() + 3600_000) } });
    await t.prisma.pushSubscription.create({ data: { userId: adm.id, endpoint: `https://push.example/${randomBytes(6).toString('hex')}`, p256dh: 'p', auth: 'a' } });
    const before = {
      key: (await fetch(`${t.base}/public/workspace`, { headers: { authorization: `Bearer ${rawKey}` } })).status,
      share: shareToken ? (await fetch(`${t.base}/shared/documents/${shareToken}`)).status : null,
      calendars: await t.prisma.calendarConnection.count({ where: { workspaceId: W.id, connectedById: adm.id } }),
      keys: await t.prisma.apiKey.count({ where: { workspaceId: W.id, createdById: adm.id } }),
    };
    assert.ok(shareToken, JSON.stringify(share)); assert.equal(before.share, 200, 'the link works while its creator is a member');
    assert.equal(before.key, 200, 'the key works while the administrator is a member');
    assert.deepEqual([before.calendars, before.keys], [1, 1]);

    assert.equal((await t.call('own', 'DELETE', `${ws()}/members/${adm.id}`)).status, 200);

    assert.equal((await t.call('adm', 'GET', `${ws()}/tasks`)).status, 404, 'a stranger now: the next request is refused, there is no session to wait out');
    assert.equal((await fetch(`${t.base}/public/workspace`, { headers: { authorization: `Bearer ${rawKey}` } })).status, 401, 'the API key is dead');
    assert.notEqual((await fetch(`${t.base}/shared/documents/${shareToken}`)).status, 200, 'the share link is dead');
    const after = {
      calendars: await t.prisma.calendarConnection.count({ where: { workspaceId: W.id, connectedById: adm.id } }),
      keys: await t.prisma.apiKey.count({ where: { workspaceId: W.id, createdById: adm.id } }),
      shareRows: await t.prisma.documentShare.count({ where: { createdById: adm.id, workspaceId: W.id } }),
      push: await t.prisma.pushSubscription.count({ where: { userId: adm.id } }),
    };
    console.log(`# member removal: calendar connections ${before.calendars}->${after.calendars}, API keys ${before.keys}->${after.keys}, share links ${before.share === 200 ? 'worked' : '?'} -> rows left ${after.shareRows}, push devices kept (device-level, not workspace data) ${after.push}`);
    assert.deepEqual([after.calendars, after.keys, after.shareRows], [0, 0, 0]);
    // The device row belongs to the person, not to this workspace.
    assert.equal(after.push, 1);
    await t.member(W.id, 'adm', 'ADMINISTRATOR');
  });

  test('leaving and handing over: a leaver loses access; a new owner takes the workspace, the old owner becomes an administrator', async () => {
    assert.equal((await t.call('mem', 'POST', `${ws()}/members/leave`)).status, 201);
    assert.equal((await t.call('mem', 'GET', `${ws()}/tasks`)).status, 404);
    assert.equal(await t.prisma.workspaceMember.count({ where: { workspaceId: W.id, userId: U.mem.id } }), 0);
    await t.member(W.id, 'mem', 'MEMBER');
    assert.equal((await t.call('own', 'POST', `${ws()}/members/${U.adm.id}/make-owner`)).status, 201);
    const roles = Object.fromEntries((await t.prisma.workspaceMember.findMany({ where: { workspaceId: W.id } })).map((m) => [m.userId, m.role]));
    assert.equal(roles[U.adm.id], 'OWNER'); assert.equal(roles[U.own.id], 'ADMINISTRATOR');
    assert.equal((await t.call('own', 'DELETE', `${ws()}`, { name: 'x' })).status, 403, 'the former owner can no longer delete it');
    await t.call('adm', 'POST', `${ws()}/members/${U.own.id}/make-owner`); // hand it back for the rest of the file
  });

  test('audit and activity rows hold who and what happened, never secrets, file contents or message bodies', async () => {
    const rawKey = (await t.call('own', 'POST', `${ws()}/api-keys`, { name: 'audit probe' })).body.key;
    const SECRET = 'AUDITBODYSECRET';
    await t.call('own', 'POST', `${ws()}/tasks`, { title: 'plain title', description: SECRET });
    const up = await t.upload('own', W.id, Buffer.from(`file content ${SECRET}`), `name=${SECRET}-name.txt`, 'text/plain');
    assert.ok(up.status < 300);
    const dumped = JSON.stringify([
      await t.prisma.workspaceActivity.findMany({ where: { workspaceId: W.id } }),
      await t.prisma.systemEvent.findMany({ where: { workspaceId: W.id } }),
      (await t.call('own', 'GET', `${ws()}/audit/export`)).body,
    ]);
    assert.ok(!dumped.includes(rawKey), 'the raw API key is never in an audit row');
    assert.ok(!dumped.includes(hash(rawKey)), 'nor its hash');
    assert.ok(!dumped.includes(`file content ${SECRET}`), 'no file contents');
    assert.ok(!dumped.includes(`"description":"${SECRET}"`), 'no task body in the audit trail');
  });

  test('retention: old intelligence records go, workspace content stays, counts are exact', async () => {
    const old = new Date(Date.now() - 400 * 86_400_000);
    const task = (await t.call('own', 'POST', `${ws()}/tasks`, { title: 'keep me' })).body;
    for (let i = 0; i < 3; i += 1) await t.prisma.systemEvent.create({ data: { workspaceId: W.id, type: 'T', entityType: 'TASK', entityId: task.id, createdAt: old } });
    await t.prisma.systemEvent.create({ data: { workspaceId: W.id, type: 'T', entityType: 'TASK', entityId: task.id } });
    await t.prisma.commandRun.create({ data: { workspaceId: W.id, userId: U.own.id, text: 'old command', intent: 'x', status: 'DONE', createdAt: old } });
    const counts = async () => [await t.prisma.systemEvent.count({ where: { workspaceId: W.id } }), await t.prisma.commandRun.count({ where: { workspaceId: W.id } }), await t.prisma.task.count({ where: { workspaceId: W.id } })];
    const [e0, c0, k0] = await counts();
    const removed = await t.get(GovernanceService).sweep();
    const [e1, c1, k1] = await counts();
    console.log(`# retention sweep removed ${JSON.stringify(removed)}; system events ${e0}->${e1}, command runs ${c0}->${c1}, tasks ${k0}->${k1}`);
    assert.equal(e0 - e1, 3); assert.equal(c0 - c1, 1); assert.equal(k0, k1);
  });

  test('the file deletion queue really deletes the stored bytes, and keeps a failed key for a retry', async () => {
    const storage = t.get(STORAGE);
    const up = await t.upload('own', W.id, Buffer.from('queue me'), 'name=queue.txt', 'text/plain');
    const row = await t.prisma.storedFile.findUnique({ where: { id: up.body.id } });
    await storage.get(row.storageKey); // exists
    assert.equal((await t.call('own', 'DELETE', `${ws()}/files/${row.id}`)).status, 200); // recycle bin: bytes stay
    await storage.get(row.storageKey);
    // a storage outage: the delete fails, the key stays queued with a later retry time
    const realDelete = storage.delete.bind(storage); storage.delete = async () => { throw new Error('storage down'); };
    const files = t.get((await import('../../dist/files/files.service.js')).FilesService);
    await t.call('own', 'DELETE', `${ws()}/files/${row.id}/permanent`).catch(() => null);
    storage.delete = realDelete;
    const queued = await t.prisma.storageDeletion.findUnique({ where: { storageKey: row.storageKey } });
    assert.ok(queued && queued.attempts === 1, 'a failed removal stays queued with its attempt count');
    await t.prisma.storageDeletion.update({ where: { id: queued.id }, data: { nextAttemptAt: new Date(Date.now() - 1000) } });
    const result = await files.drainStorageDeletions();
    assert.ok(result.removed >= 1);
    await assert.rejects(() => storage.get(row.storageKey), 'the bytes are gone');
    assert.equal(await t.prisma.storageDeletion.count({ where: { storageKey: row.storageKey } }), 0);
  });

  test('deleting a workspace leaves no row in any table that has a workspace column, and removes the stored bytes', async () => {
    const owner = await t.user('doomed-owner'); const D = await t.workspace('doomed-owner', 'Doomed');
    const storage = t.get(STORAGE);
    const d = (path, body, method = 'POST') => t.call('doomed-owner', method, `/workspaces/${D.id}${path}`, body);
    const project = (await d('/projects', { name: 'p' })).body;
    const task = (await d('/tasks', { title: 't', projectId: project.id })).body;
    await d(`/tasks/${task.id}/collaboration/comments`, { body: 'c' });
    await d('/documents', { title: 'd', content: '' }); await d('/whiteboards', { name: 'w', elements: [] });
    await d('/api-keys', { name: 'k' });
    const up = await t.upload('doomed-owner', D.id, Buffer.from('doomed bytes'), 'name=doomed.txt', 'text/plain');
    const file = await t.prisma.storedFile.findUnique({ where: { id: up.body.id } });
    await storage.get(file.storageKey);
    const tables = (await t.prisma.$queryRaw`select table_name from information_schema.columns where table_schema = 'public' and column_name = 'workspaceId' and table_name <> 'workspaces'`).map((r) => r.table_name);
    const count = async (id) => { let total = 0; const per = {}; for (const name of tables) { const n = Number((await t.prisma.$queryRawUnsafe(`select count(*)::int as n from "${name}" where \"workspaceId\" = $1::uuid`, id))[0].n); if (n) per[name] = n; total += n; } return { total, per }; };
    const seeded = await count(D.id);
    assert.ok(seeded.total >= 8, `seeded rows across tables: ${JSON.stringify(seeded.per)}`);
    assert.equal((await d('', { name: D.name }, 'DELETE')).status, 200);
    const left = await count(D.id);
    console.log(`# workspace deletion: ${tables.length} tables with a workspace column scanned, ${seeded.total} rows in ${Object.keys(seeded.per).length} tables before, ${left.total} after`);
    assert.equal(left.total, 0, `rows left: ${JSON.stringify(left.per)}`);
    assert.equal(await t.prisma.workspace.count({ where: { id: D.id } }), 0);
    await assert.rejects(() => storage.get(file.storageKey), 'the stored bytes are removed too');
    void owner;
  });

  test('deleting an account also removes their share links and takes their name out of the membership notes of the activity feed', async () => {
    const name = `Zqname${t.run}`;
    const who = await t.user('leaver'); await t.prisma.user.update({ where: { id: who.id }, data: { displayName: name } });
    await t.member(W.id, 'leaver', 'MEMBER');
    const doc = (await t.call('leaver', 'POST', `${ws()}/documents`, { title: 'leaver doc', content: '' })).body;
    assert.equal((await t.call('leaver', 'POST', `${ws()}/documents/${doc.id}/shares`, {})).status < 300, true);
    assert.equal((await t.call('leaver', 'POST', `${ws()}/members/leave`)).status, 201);
    const notes = (where) => t.prisma.workspaceActivity.findMany({ where: { workspaceId: W.id, message: { contains: name }, ...where } });
    assert.ok((await notes({})).length >= 1, 'the feed said who left');
    await t.prisma.workspaceMember.deleteMany({ where: { userId: who.id } });
    const res = await t.call('leaver', 'POST', '/session/delete-account', { confirmEmail: who.email });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    console.log(`# account deletion: activity notes naming the person ${1}->${(await notes({})).length}, share rows left ${await t.prisma.documentShare.count({ where: { createdById: who.id } })}`);
    assert.equal((await notes({})).length, 0, 'their name is gone from the feed');
    assert.equal(await t.prisma.documentShare.count({ where: { createdById: who.id } }), 0);
  });
});
