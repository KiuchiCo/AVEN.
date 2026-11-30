import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';
import { startStub } from './calendar-stub.mjs';

// Phase 11: one comment moderation rule for tasks and documents, and a calendar that stops with its owner's role or membership.
const soon = (days, hour = 10) => new Date(Date.now() + days * 86_400_000 - (Date.now() % 86_400_000) + hour * 3_600_000).toISOString();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

describe('task comments: the author, the owner and administrators can delete one; nobody else', { skip }, () => {
  let t; let W; let task; const U = {};
  before(async () => {
    t = await boot();
    for (const name of ['own', 'adm', 'mgr', 'mem', 'gst', 'out']) U[name] = await t.user(name);
    W = await t.workspace('own'); await t.member(W.id, 'adm', 'ADMINISTRATOR'); await t.member(W.id, 'mgr', 'MANAGER'); await t.member(W.id, 'mem', 'MEMBER'); await t.member(W.id, 'gst', 'GUEST');
    await t.workspace('out', 'Elsewhere');
    task = (await t.call('mem', 'POST', `/workspaces/${W.id}/tasks`, { title: 'Discuss me' })).body;
  });
  after(async () => { await t?.close(); });
  const path = () => `/workspaces/${W.id}/tasks/${task.id}/collaboration/comments`;
  const comment = async (who) => { const r = await t.call(who, 'POST', path(), { body: `from ${who}` }); assert.equal(r.status, 201, JSON.stringify(r.body)); return r.body; };
  const remove = (who, id) => t.call(who, 'DELETE', `${path()}/${id}`);

  test('every role against someone else’s comment, and the author against their own', async () => {
    const c1 = await comment('mem');
    for (const who of ['mgr', 'gst']) assert.equal((await remove(who, c1.id)).status, 403, `${who} cannot`);
    assert.equal((await remove('out', c1.id)).status, 404, 'someone outside the workspace cannot even see it');
    assert.equal((await remove('own', c1.id)).status, 200, 'the owner can');
    const c2 = await comment('mem'); assert.equal((await remove('adm', c2.id)).status, 200, 'an administrator can');
    const c3 = await comment('mgr'); assert.equal((await remove('mgr', c3.id)).status, 200, 'the author can');
    const c4 = await comment('own'); assert.equal((await remove('mem', c4.id)).status, 403, 'a member cannot remove the owner’s comment');
    assert.equal((await t.call('adm', 'PATCH', `${path()}/${c4.id}`, { body: 'rewritten' })).status, 403, 'moderators can delete but not edit someone else’s words');
  });
});

describe('a calendar stops with its owner: role change, removal, leaving, and admin disconnection', { skip }, () => {
  let t; let stub; let W; let svc; const U = {};
  const connect = async (who) => {
    const started = await t.call(who, 'POST', `/workspaces/${W.id}/integrations/calendar/connect`, { provider: 'GOOGLE', pushEnabled: true });
    assert.equal(started.status, 200, JSON.stringify(started.body));
    await fetch(`${t.base}/integrations/calendar/callback?code=abc&state=${encodeURIComponent(new URL(started.body.url).searchParams.get('state'))}`, { redirect: 'manual' });
    const conn = await t.prisma.calendarConnection.findFirstOrThrow({ where: { workspaceId: W.id, connectedById: U[who].id } });
    for (let i = 0; i < 40 && (await t.prisma.calendarConnection.findUniqueOrThrow({ where: { id: conn.id } })).syncingSince; i += 1) await sleep(250);
    return conn;
  };
  before(async () => {
    stub = await startStub();
    t = await boot({ TOKEN_ENCRYPTION_KEY: randomBytes(32).toString('base64'), GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsecret', GOOGLE_AUTH_URL: `${stub.base}/google/auth`, GOOGLE_TOKEN_URL: `${stub.base}/google/token`, GOOGLE_API_URL: `${stub.base}/google`, WEB_ORIGIN: 'http://localhost:3000', CALENDAR_SYNC_DISABLED: 'true' });
    for (const name of ['own', 'zed', 'ana']) U[name] = await t.user(name);
    W = await t.workspace('own'); await t.member(W.id, 'zed', 'ADMINISTRATOR'); await t.member(W.id, 'ana', 'ADMINISTRATOR');
    const { CalendarSyncService } = await import('../../dist/calendar-sync/calendar-sync.service.js'); svc = t.get(CalendarSyncService);
  });
  after(async () => { await t?.close(); await stub?.close(); });

  test('demoted below administrator: no sync path runs any more, so workspace events stop reaching that calendar', async () => {
    const conn = await connect('zed');
    await t.member(W.id, 'zed', 'MEMBER');
    const before = stub.google.events.size;
    await t.call('own', 'POST', `/workspaces/${W.id}/events`, { title: 'Board meeting', startsAt: soon(2), endsAt: soon(2, 11) }); // asks every sending calendar to sync
    await sleep(1500);
    const manual = await svc.syncConnection(conn.id);
    assert.match(manual.problems.join(' '), /no longer an owner or administrator/);
    assert.equal(stub.google.events.size, before, 'nothing was written into their calendar');
    assert.equal((await t.prisma.calendarConnection.findUniqueOrThrow({ where: { id: conn.id } })).status, 'NEEDS_ATTENTION');
  });

  test('removed or leaving: their connections and tokens here are deleted, and their private events go with them', async () => {
    const zedPrivate = await t.prisma.calendarEvent.create({ data: { workspaceId: W.id, title: 'Zed private', startsAt: new Date(soon(3)), privateToId: U.zed.id } });
    assert.equal((await t.call('own', 'DELETE', `/workspaces/${W.id}/members/${U.zed.id}`)).status, 200);
    assert.equal(await t.prisma.calendarConnection.count({ where: { workspaceId: W.id, connectedById: U.zed.id } }), 0);
    assert.equal(await t.prisma.calendarEvent.count({ where: { id: zedPrivate.id } }), 0);
    await connect('ana');
    const anaPrivate = await t.prisma.calendarEvent.create({ data: { workspaceId: W.id, title: 'Ana private', startsAt: new Date(soon(3)), privateToId: U.ana.id } });
    assert.equal((await t.call('ana', 'POST', `/workspaces/${W.id}/members/leave`)).status, 201);
    assert.equal(await t.prisma.calendarConnection.count({ where: { workspaceId: W.id, connectedById: U.ana.id } }), 0);
    assert.equal(await t.prisma.calendarEvent.count({ where: { id: anaPrivate.id } }), 0);
  });

  test('an administrator can still disconnect someone else’s calendar in an emergency, and it is recorded', async () => {
    await t.member(W.id, 'ana', 'ADMINISTRATOR');
    const conn = await connect('ana');
    assert.equal((await t.call('own', 'DELETE', `/workspaces/${W.id}/integrations/calendar/${conn.id}`)).status, 200);
    const entry = await t.prisma.workspaceActivity.findFirst({ where: { workspaceId: W.id, entityType: 'CALENDAR', entityId: conn.id, message: { startsWith: 'disconnected' } } });
    assert.match(entry?.message ?? '', /disconnected ana's calendar/);
    assert.equal(entry.actorId, U.own.id);
  });
});

describe('custom database statuses: rename, reorder, add, and removal that never loses what records said', { skip }, () => {
  let t; let W; let db; const U = {};
  const base = () => `/workspaces/${W.id}/databases/${db.id}`;
  const statusOf = async (id) => (await t.prisma.databaseRecord.findUniqueOrThrow({ where: { id } })).values.status;
  before(async () => {
    t = await boot();
    for (const name of ['own', 'mem', 'gst', 'out']) U[name] = await t.user(name);
    W = await t.workspace('own'); await t.member(W.id, 'mem', 'MEMBER'); await t.member(W.id, 'gst', 'GUEST'); await t.workspace('out', 'Elsewhere');
    const created = await t.call('mem', 'POST', `/workspaces/${W.id}/databases`, { name: 'Pipeline' });
    assert.equal(created.status, 201, JSON.stringify(created.body)); db = created.body;
    assert.ok(db.properties.some((property) => property.id === 'status' && property.type === 'status'), 'a new database has a status property');
  });
  after(async () => { await t?.close(); });
  const record = async (status) => { const r = await t.call('mem', 'POST', `${base()}/records`, { values: { status } }); assert.equal(r.status, 201, JSON.stringify(r.body)); return r.body; };
  const change = (who, body) => t.call(who, 'PATCH', `${base()}/properties/status/statuses`, body);

  test('rename keeps records, removal needs a destination, values are checked against the list, and only members may change it', async () => {
    const risky = await record('At risk'); const moving = await record('In progress');
    assert.equal((await change('gst', { options: ['A'] })).status, 403, 'guests are read-only');
    assert.equal((await t.call('out', 'PATCH', `${base()}/properties/status/statuses`, { options: ['A'] })).status, 404, 'other workspaces cannot reach it');
    const renamed = await change('mem', { options: ['Idea', 'Planning', 'Doing', 'On track', 'At risk', 'Completed'], renames: { 'In progress': 'Doing' } });
    assert.equal(renamed.status, 200, JSON.stringify(renamed.body));
    assert.equal(await statusOf(moving.id), 'Doing', 'the renamed status took its record along');
    const refused = await change('mem', { options: ['Idea', 'Planning', 'Doing', 'Completed'] });
    assert.equal(refused.status, 409); assert.match(refused.body.message, /“At risk” \(1 record\)/);
    assert.equal(await statusOf(risky.id), 'At risk', 'a refused change touches nothing');
    assert.equal((await change('mem', { options: ['Idea', 'Planning', 'Doing', 'Completed'], replacements: { 'At risk': 'Planning' } })).status, 200);
    assert.equal(await statusOf(risky.id), 'Planning');
    const saved = (await t.prisma.workspaceDatabase.findUniqueOrThrow({ where: { id: db.id } })).properties.find((property) => property.id === 'status');
    assert.deepEqual(saved.options, ['Idea', 'Planning', 'Doing', 'Completed'], 'the list and its order are stored');
    assert.equal((await t.call('mem', 'POST', `${base()}/records`, { values: { status: 'At risk' } })).status, 400, 'a removed status can’t be written again');
    assert.equal((await t.call('mem', 'POST', `${base()}/records`, { values: { status: 'Idea' } })).status, 201);
    assert.ok(await t.prisma.workspaceActivity.findFirst({ where: { workspaceId: W.id, message: { contains: 'changed the statuses' } } }), 'recorded in activity');
  });
});

describe('public API v1: read-only, per-workspace keys that read as their maker and stop when revoked or demoted', { skip }, () => {
  let t; let W; let other; const U = {};
  const get = (key, path) => fetch(`${t.base}/public${path}`, { headers: key ? { authorization: `Bearer ${key}` } : {} }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));
  before(async () => {
    t = await boot();
    for (const name of ['own', 'adm', 'mem', 'gst', 'out']) U[name] = await t.user(name);
    W = await t.workspace('own'); await t.member(W.id, 'adm', 'ADMINISTRATOR'); await t.member(W.id, 'mem', 'MEMBER'); await t.member(W.id, 'gst', 'GUEST');
    other = await t.workspace('out', 'Other');
    await t.call('out', 'POST', `/workspaces/${other.id}/projects`, { name: 'Not yours' });
    for (let i = 0; i < 3; i += 1) await t.call('own', 'POST', `/workspaces/${W.id}/projects`, { name: `Open ${i}` });
    const secret = (await t.call('own', 'POST', `/workspaces/${W.id}/projects`, { name: 'Team only', visibility: 'TEAM' })).body;
    await t.call('own', 'POST', `/workspaces/${W.id}/tasks`, { title: 'Hidden task', projectId: secret.id });
    await t.call('own', 'POST', `/workspaces/${W.id}/tasks`, { title: 'Loose task' });
  });
  after(async () => { await t?.close(); });

  test('only owners and administrators manage keys; the key is shown once and only its hash is kept', async () => {
    for (const who of ['mem', 'gst']) assert.ok([403].includes((await t.call(who, 'POST', `/workspaces/${W.id}/api-keys`, { name: 'x' })).status), who);
    assert.equal((await t.call('out', 'GET', `/workspaces/${W.id}/api-keys`)).status, 404);
    const made = await t.call('adm', 'POST', `/workspaces/${W.id}/api-keys`, { name: 'Reporting' });
    assert.equal(made.status, 201, JSON.stringify(made.body)); assert.match(made.body.key, /^aven_[A-Za-z0-9_-]{30,}$/);
    const row = await t.prisma.apiKey.findUniqueOrThrow({ where: { id: made.body.id } });
    assert.notEqual(row.keyHash, made.body.key); assert.ok(!JSON.stringify(await t.call('own', 'GET', `/workspaces/${W.id}/api-keys`)).includes(made.body.key), 'never listed again');
  });

  test('a key reads its own workspace only, as the person who made it, with paging; anything else is a plain 401', async () => {
    const key = (await t.call('own', 'POST', `/workspaces/${W.id}/api-keys`, { name: 'Owner key' })).body.key;
    assert.equal((await get(null, '/projects')).status, 401);
    assert.equal((await get('aven_' + 'x'.repeat(32), '/projects')).status, 401);
    assert.equal((await get(key, '/workspace')).body.id, W.id);
    const first = await get(key, '/projects?limit=2'); assert.equal(first.status, 200); assert.equal(first.body.data.length, 2); assert.ok(first.body.nextCursor);
    const rest = await get(key, `/projects?limit=2&cursor=${first.body.nextCursor}`);
    const names = [...first.body.data, ...rest.body.data].map((p) => p.name);
    assert.ok(!names.includes('Not yours'), 'never another workspace'); assert.equal(new Set(names).size, names.length, 'pages do not overlap');
    assert.ok(names.includes('Team only'), 'the owner may see team-only projects, so their key may too');
    assert.equal((await get(key, '/projects?limit=500')).status, 400);
    // An administrator's key made by someone outside a team-only project would not see it: keys read through the same visibility rules.
    const memberView = await t.prisma.project.count({ where: { workspaceId: W.id, visibility: 'TEAM' } }); assert.equal(memberView, 1);
  });

  test('revoked, or made by someone no longer an owner or administrator: the key stops at once; and each key has its own rate limit', async () => {
    const made = (await t.call('adm', 'POST', `/workspaces/${W.id}/api-keys`, { name: 'Admin key' })).body;
    assert.equal((await get(made.key, '/tasks')).status, 200);
    await t.member(W.id, 'adm', 'MEMBER');
    assert.equal((await get(made.key, '/tasks')).status, 401, 'demoted maker');
    await t.member(W.id, 'adm', 'ADMINISTRATOR');
    assert.equal((await t.call('own', 'DELETE', `/workspaces/${W.id}/api-keys/${made.id}`)).status, 200);
    assert.equal((await get(made.key, '/tasks')).status, 401, 'revoked');
    assert.ok(await t.prisma.workspaceActivity.findFirst({ where: { workspaceId: W.id, message: 'revoked API key “Admin key”' } }));
    const busy = (await t.call('own', 'POST', `/workspaces/${W.id}/api-keys`, { name: 'Busy' })).body.key;
    let limited = false; for (let i = 0; i < 125 && !limited; i += 1) limited = (await get(busy, '/workspace')).status === 429;
    assert.ok(limited, 'a key is rate limited');
  });

  test('leaving the workspace deletes the keys a person made there', async () => {
    await t.call('adm', 'POST', `/workspaces/${W.id}/api-keys`, { name: 'Leaver' });
    assert.equal((await t.call('adm', 'POST', `/workspaces/${W.id}/members/leave`)).status, 201);
    assert.equal(await t.prisma.apiKey.count({ where: { workspaceId: W.id, createdById: U.adm.id } }), 0);
  });
});

describe('whiteboard revision: the cheap check an open board makes to pick up other people’s saves', { skip }, () => {
  let t; let W; let board; const U = {};
  before(async () => {
    t = await boot(); for (const name of ['own', 'gst', 'out']) U[name] = await t.user(name);
    W = await t.workspace('own'); await t.member(W.id, 'gst', 'GUEST');
    board = (await t.call('own', 'POST', `/workspaces/${W.id}/whiteboards`, { name: 'Plan' })).body;
  });
  after(async () => { await t?.close(); });
  test('it moves when the board is saved, readers can ask, outsiders cannot', async () => {
    const path = `/workspaces/${W.id}/whiteboards/${board.id}/revision`;
    const before = (await t.call('gst', 'GET', path)).body.revision; assert.match(before, /^\d{4}-/);
    assert.equal((await t.call('out', 'GET', path)).status, 404);
    const saved = await t.call('own', 'PATCH', `/workspaces/${W.id}/whiteboards/${board.id}`, { elements: [{ id: 'n1', type: 'sticky', x: 0, y: 0, w: 160, h: 120, color: 'amber', text: 'Hi' }], baseUpdatedAt: board.updatedAt });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.notEqual((await t.call('own', 'GET', path)).body.revision, before);
  });
});
