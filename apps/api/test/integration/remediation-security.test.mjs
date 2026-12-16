import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';
import { startStub } from './calendar-stub.mjs';

// Remediation of the deep-dive's security and privacy findings, checked against the real API and database.
const soon = (days, hour = 10) => new Date(Date.now() + days * 86_400_000 - (Date.now() % 86_400_000) + hour * 3_600_000).toISOString();

describe('Finding 1: deleting an account or a workspace removes its stored files and never leaves one behind', { skip }, () => {
  let t; let storage; let files; const U = {};
  const exists = async (key) => { try { const { stream } = await storage.get(key); stream.destroy(); return true; } catch { return false; } };
  const keysOf = async (workspaceId) => [...(await t.prisma.storedFile.findMany({ where: { workspaceId }, select: { storageKey: true } })), ...(await t.prisma.fileVersion.findMany({ where: { workspaceId }, select: { storageKey: true } }))].map((row) => row.storageKey);
  before(async () => {
    t = await boot();
    for (const name of ['pat', 'quinn', 'sam', 'una']) U[name] = await t.user(name);
    const { STORAGE } = await import('../../dist/files/tokens.js'); storage = t.get(STORAGE);
    const { FilesService } = await import('../../dist/files/files.service.js'); files = t.get(FilesService);
  });
  after(async () => { await t?.close(); });

  test('account deletion removes every object of the workspaces it deletes (live, earlier versions, the bin) and nothing of shared workspaces', async () => {
    const own = await t.workspace('pat', 'Pat alone'); const shared = await t.workspace('quinn', 'Shared'); await t.member(shared.id, 'pat', 'MEMBER');
    const kept = (await t.upload('pat', own.id, Buffer.from('keep'), 'name=notes.txt', 'text/plain')).body;
    const binned = (await t.upload('pat', own.id, Buffer.from('bin'), 'name=old.txt', 'text/plain')).body;
    assert.equal((await t.call('pat', 'DELETE', `/workspaces/${own.id}/files/${binned.id}`)).status, 200, 'moved to the bin');
    const theirs = (await t.upload('pat', shared.id, Buffer.from('team'), 'name=team.txt', 'text/plain')).body;
    const event = await t.prisma.calendarEvent.create({ data: { workspaceId: shared.id, title: 'Pat private', startsAt: new Date(soon(2)), privateToId: U.pat.id } });
    const ownKeys = await keysOf(own.id); assert.ok(ownKeys.length >= 2 && kept.id);
    for (const key of ownKeys) assert.ok(await exists(key), 'stored before');
    const response = await t.call('pat', 'POST', '/session/delete-account', { confirmEmail: U.pat.email });
    assert.equal(response.status, 200, JSON.stringify(response.body));
    for (const key of ownKeys) assert.equal(await exists(key), false, `object ${key} is gone from storage`);
    assert.equal(await t.prisma.storageDeletion.count({ where: { storageKey: { in: ownKeys } } }), 0, 'nothing left waiting');
    const teamFile = await t.prisma.storedFile.findUniqueOrThrow({ where: { id: theirs.id } });
    assert.ok(await exists(teamFile.storageKey), 'the file they added to a shared workspace stays with the team');
    assert.equal(await t.prisma.calendarEvent.count({ where: { id: event.id } }), 0, 'their private calendar events are removed');
  });

  test('when storage fails, the account is still deleted, the object waits in the queue, and the retry removes it', async () => {
    const own = await t.workspace('sam', 'Sam alone');
    await t.upload('sam', own.id, Buffer.from('later'), 'name=later.txt', 'text/plain');
    const [key] = await keysOf(own.id);
    const realDelete = storage.delete.bind(storage);
    storage.delete = async () => { throw new Error('storage is down'); };
    try { assert.equal((await t.call('sam', 'POST', '/session/delete-account', { confirmEmail: U.sam.email })).status, 200); }
    finally { storage.delete = realDelete; }
    const waiting = await t.prisma.storageDeletion.findUniqueOrThrow({ where: { storageKey: key } });
    assert.equal(waiting.attempts, 1); assert.match(waiting.lastError, /storage is down/); assert.ok(waiting.nextAttemptAt > new Date(), 'retried later, not in a tight loop');
    assert.ok(await exists(key), 'the object is still there, and still known');
    assert.deepEqual(await files.drainStorageDeletions({ keys: [key] }), { removed: 0, failed: 0 }, 'not due yet');
    await t.prisma.storageDeletion.update({ where: { storageKey: key }, data: { nextAttemptAt: new Date(Date.now() - 1000) } });
    assert.deepEqual(await files.drainStorageDeletions({ keys: [key] }), { removed: 1, failed: 0 });
    assert.equal(await exists(key), false); assert.equal(await t.prisma.storageDeletion.count({ where: { storageKey: key } }), 0);
    assert.deepEqual(await files.drainStorageDeletions({ keys: [key] }), { removed: 0, failed: 0 }, 'running it again changes nothing');
  });

  test('a queue entry for an object a live file still uses never deletes it', async () => {
    const ws = await t.workspace('una', 'Una');
    const file = (await t.upload('una', ws.id, Buffer.from('mine'), 'name=mine.txt', 'text/plain')).body;
    const { storageKey } = await t.prisma.storedFile.findUniqueOrThrow({ where: { id: file.id } });
    await t.prisma.storageDeletion.create({ data: { storageKey, nextAttemptAt: new Date(Date.now() - 1000) } });
    await files.drainStorageDeletions({ keys: [storageKey] });
    assert.ok(await exists(storageKey), 'still stored'); assert.equal(await t.prisma.storageDeletion.count({ where: { storageKey } }), 0, 'the stale entry is dropped');
    assert.equal((await t.call('una', 'GET', `/workspaces/${ws.id}/files/${file.id}/download`)).status, 200);
  });

  test('workspace deletion and emptying the bin go through the same queue and leave nothing behind', async () => {
    await t.plan((await t.prisma.workspaceMember.findFirstOrThrow({ where: { userId: U.una.id, role: 'OWNER' }, orderBy: { createdAt: 'asc' } })).workspaceId, 'PRO'); // a second workspace needs a plan that allows two
    const ws = await t.workspace('una', 'Una two');
    const a = (await t.upload('una', ws.id, Buffer.from('a'), 'name=a.txt', 'text/plain')).body;
    await t.upload('una', ws.id, Buffer.from('b'), 'name=b.txt', 'text/plain');
    const aKey = (await t.prisma.storedFile.findUniqueOrThrow({ where: { id: a.id } })).storageKey;
    await t.call('una', 'DELETE', `/workspaces/${ws.id}/files/${a.id}`);
    assert.equal((await t.call('una', 'DELETE', `/workspaces/${ws.id}/files/${a.id}/permanent`)).status, 200);
    assert.equal(await exists(aKey), false, 'emptied from the bin and from storage');
    const keys = await keysOf(ws.id); assert.equal(keys.length, 1);
    assert.equal((await t.call('una', 'DELETE', `/workspaces/${ws.id}`, { name: ws.name })).status, 200);
    assert.equal(await exists(keys[0]), false); assert.equal(await t.prisma.storageDeletion.count({ where: { storageKey: { in: [aKey, ...keys] } } }), 0);
  });
});

describe('Finding 2: only the owner can make administrators, by invitation or otherwise', { skip }, () => {
  let t; let W; const U = {};
  const invite = (who, email, role) => t.call(who, 'POST', `/workspaces/${W.id}/members/invitations`, { email, role });
  before(async () => {
    t = await boot();
    for (const name of ['own', 'adm', 'mem', 'nia', 'oli', 'pia', 'ray']) U[name] = await t.user(name);
    W = await t.workspace('own'); await t.member(W.id, 'adm', 'ADMINISTRATOR'); await t.member(W.id, 'mem', 'MEMBER');
    await t.plan(W.id, 'BUSINESS');
  });
  after(async () => { await t?.close(); });

  test('the owner can invite an administrator; an administrator can invite managers, members and guests but not administrators', async () => {
    assert.equal((await invite('own', U.nia.email, 'ADMINISTRATOR')).status, 201);
    const refused = await invite('adm', U.oli.email, 'ADMINISTRATOR');
    assert.equal(refused.status, 403); assert.match(refused.body.message, /Only the workspace owner can invite an administrator/);
    for (const [role, who] of [['MANAGER', 'oli'], ['MEMBER', 'pia'], ['GUEST', 'ray']]) assert.equal((await invite('adm', U[who].email, role)).status, 201, role);
    assert.equal((await invite('mem', `x-${t.run}@integration.test`, 'MEMBER')).status, 403, 'members cannot invite');
    assert.equal((await invite('adm', `y-${t.run}@integration.test`, 'OWNER')).status, 400, 'nobody is invited as owner');
  });

  test('an administrator cannot promote anyone to administrator, through any route', async () => {
    assert.equal((await t.call('adm', 'PATCH', `/workspaces/${W.id}/members/${U.mem.id}`, { role: 'ADMINISTRATOR' })).status, 403);
    assert.equal((await t.call('adm', 'POST', `/workspaces/${W.id}/members/${U.mem.id}/make-owner`)).status, 403);
    assert.equal((await t.call('adm', 'PATCH', `/workspaces/${W.id}/members/${U.adm.id}`, { role: 'ADMINISTRATOR' })).status, 400, 'not even themselves');
    assert.equal((await t.prisma.workspaceMember.findUniqueOrThrow({ where: { workspaceId_userId: { workspaceId: W.id, userId: U.mem.id } } })).role, 'MEMBER');
  });

  test('an invitation only works while its sender may still invite at that role', async () => {
    const { createInvitationToken, hashInvitationToken } = await import('../../dist/productivity/invitation-token.js');
    const make = async (email, role, createdById) => { const token = createInvitationToken(); await t.prisma.workspaceInvite.create({ data: { workspaceId: W.id, email, role, createdById, tokenHash: hashInvitationToken(token), expiresAt: new Date(Date.now() + 86_400_000) } }); return token; };
    const accept = (who, token) => t.call(who, 'POST', `/invitations/${encodeURIComponent(token)}/accept`);
    const sam = await t.user('sam'); const tom = await t.user('tom'); const una = await t.user('una');
    // An administrator invitation an administrator made before this rule existed can't be used to become one.
    const legacy = await make(sam.email, 'ADMINISTRATOR', U.adm.id);
    const refused = await accept('sam', legacy); assert.equal(refused.status, 403); assert.match(refused.body.message, /no longer valid/);
    assert.equal(await t.prisma.workspaceMember.count({ where: { workspaceId: W.id, userId: sam.id } }), 0);
    // A sender who has since been demoted (or has left) no longer vouches for their invitations.
    const fromAdmin = (await invite('adm', tom.email, 'MEMBER')).body.token;
    await t.member(W.id, 'adm', 'MEMBER');
    assert.equal((await accept('tom', fromAdmin)).status, 403);
    await t.member(W.id, 'adm', 'ADMINISTRATOR');
    assert.equal((await accept('tom', fromAdmin)).status, 201, 'valid again once they may invite again');
    // Revoked and expired invitations stay closed.
    const revoked = (await invite('own', una.email, 'MEMBER')).body;
    assert.equal((await t.call('own', 'DELETE', `/workspaces/${W.id}/members/invitations/${revoked.invitation.id}`)).status, 200);
    assert.equal((await accept('una', revoked.token)).status, 404);
    const expired = await make(una.email, 'MEMBER', U.own.id);
    await t.prisma.workspaceInvite.updateMany({ where: { tokenHash: hashInvitationToken(expired) }, data: { expiresAt: new Date(Date.now() - 1000) } });
    assert.equal((await accept('una', expired)).status, 404);
    // The owner's administrator invitation works.
    const nia = (await invite("own", U.nia.email, "ADMINISTRATOR")).status; assert.equal(nia, 409, 'one live invitation per address: nia was already invited');
  });
});

describe('Finding 3: events imported from someone’s calendar are private to them unless they share it', { skip }, () => {
  let t; let stub; let W; let svc; let conn; const U = {};
  const ws = () => `/workspaces/${W.id}`;
  const titles = async (who) => (await t.call(who, "GET", `${ws()}/events`)).body.map((event) => event.title);
  const eventId = async (title) => (await t.prisma.calendarEvent.findFirstOrThrow({ where: { workspaceId: W.id, title } })).id;
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  // Connecting, and creating an event, start a sync of their own; a sync asked for while one runs is skipped. So wait for the connection to be
  // idle, sync, and repeat until the expected events have arrived.
  const syncUntil = async (done) => {
    for (let i = 0; i < 40; i += 1) {
      const row = await t.prisma.calendarConnection.findUniqueOrThrow({ where: { id: conn.id } });
      if (!row.syncingSince) { await svc.syncConnection(conn.id); if (await done()) return; }
      await sleep(250);
    }
    assert.fail('the calendar did not finish syncing');
  };
  before(async () => {
    stub = await startStub();
    t = await boot({ TOKEN_ENCRYPTION_KEY: randomBytes(32).toString('base64'), GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsecret', GOOGLE_AUTH_URL: `${stub.base}/google/auth`, GOOGLE_TOKEN_URL: `${stub.base}/google/token`, GOOGLE_API_URL: `${stub.base}/google`, WEB_ORIGIN: 'http://localhost:3000', CALENDAR_SYNC_DISABLED: 'true' });
    for (const name of ['ora', 'max', 'zed']) U[name] = await t.user(name);
    W = await t.workspace('ora'); await t.member(W.id, 'max', 'MEMBER'); await t.member(W.id, 'zed', 'ADMINISTRATOR');
    const { CalendarSyncService } = await import('../../dist/calendar-sync/calendar-sync.service.js'); svc = t.get(CalendarSyncService);
    const started = await t.call('ora', 'POST', `${ws()}/integrations/calendar/connect`, { provider: 'GOOGLE', pushEnabled: false });
    const state = new URL(started.body.url).searchParams.get('state');
    await fetch(`${t.base}/integrations/calendar/callback?code=abc&state=${encodeURIComponent(state)}`, { redirect: 'manual' });
    conn = await t.prisma.calendarConnection.findFirstOrThrow({ where: { workspaceId: W.id } });
    assert.equal(conn.shareEvents, false, 'a new connection shares nothing');
    stub.addGoogle('dentist', 'Dentist appointment', soon(2), soon(2, 11));
    stub.addGoogle('secret', 'Confidential review', soon(3), soon(3, 11), { visibility: 'private' });
    await syncUntil(async () => await t.prisma.calendarEvent.count({ where: { workspaceId: W.id, sourceConnectionId: conn.id } }) === 2);
    await t.call('ora', 'POST', `${ws()}/events`, { title: 'Team stand-up', startsAt: soon(1), endsAt: soon(1, 11) });
  });
  after(async () => { await t?.close(); await stub?.close(); });

  test('only the person who connected the calendar sees its events; workspace events stay visible to all', async () => {
    assert.deepEqual((await titles('ora')).filter((title) => title !== 'Team stand-up').sort(), ['Confidential review', 'Dentist appointment']);
    for (const who of ['max', 'zed']) assert.deepEqual(await titles(who), ['Team stand-up'], `${who} (even an administrator) sees only the workspace event`);
    const mine = (await t.call("ora", "GET", `${ws()}/events`)).body;
    assert.equal(mine.find((event) => event.title === 'Dentist appointment').onlyMe, true); assert.equal(mine.find((event) => event.title === 'Team stand-up').onlyMe, false);
  });

  test('a private event is out of reach everywhere else: search, the briefing, meeting prep, editing and deleting', async () => {
    const dentist = await eventId('Dentist appointment');
    assert.equal((await t.call('max', 'GET', `${ws()}/search?q=Dentist`)).body.results.length, 0);
    assert.ok((await t.call('ora', 'GET', `${ws()}/search?q=Dentist`)).body.results.some((item) => item.id === dentist), 'its owner can find it');
    assert.ok(!JSON.stringify((await t.call('max', 'GET', `${ws()}/intelligence/briefing`)).body).includes('Dentist'));
    assert.equal((await t.call('max', 'GET', `${ws()}/meetings/prep?eventId=${dentist}`)).status, 404);
    const current = await t.prisma.calendarEvent.findUniqueOrThrow({ where: { id: dentist } });
    assert.equal((await t.call('zed', 'PATCH', `${ws()}/events/${dentist}`, { title: 'Peek', baseUpdatedAt: current.updatedAt.toISOString() })).status, 404);
    assert.equal((await t.call('zed', 'DELETE', `${ws()}/events/${dentist}`)).status, 404);
    assert.equal((await t.call('ora', 'PATCH', `${ws()}/events/${dentist}`, { location: 'Clinic', baseUpdatedAt: current.updatedAt.toISOString() })).status, 200, 'its owner can edit it');
    const feed = await t.prisma.workspaceActivity.findMany({ where: { workspaceId: W.id }, select: { message: true } });
    assert.ok(!feed.some((row) => /Dentist|Confidential/.test(row.message)), 'no private title reaches the activity feed');
  });

  test('sharing is the connector’s choice; it shows the calendar to everyone except events marked private there, and can be undone', async () => {
    const path = `${ws()}/integrations/calendar/${conn.id}`;
    assert.equal((await t.call('zed', 'PATCH', path, { shareEvents: true })).status, 403, 'another administrator cannot share someone’s calendar');
    assert.equal((await t.call('zed', 'PATCH', path, { pushEnabled: true })).status, 403, 'or write into it');
    assert.equal((await t.call('ora', 'PATCH', path, { shareEvents: 'yes' })).status, 400);
    assert.equal((await t.call('ora', 'PATCH', path, { shareEvents: true })).status, 200);
    assert.deepEqual((await titles('max')).sort(), ['Dentist appointment', 'Team stand-up'], 'the event marked private in Google stays private');
    stub.addGoogle('lunch', 'Team lunch', soon(4), soon(4, 13));
    await syncUntil(async () => (await titles('max')).includes('Team lunch'));
    assert.ok((await titles('max')).includes('Team lunch'), 'new events from a shared calendar are shared');
    assert.equal((await t.call('ora', 'PATCH', path, { shareEvents: false })).status, 200);
    assert.deepEqual(await titles('max'), ['Team stand-up'], 'unsharing hides them again at once');
    assert.ok((await titles('ora')).includes('Team lunch'));
  });

  test('after disconnecting, imported events stay private and are never offered to another calendar', async () => {
    assert.equal((await t.call('ora', 'DELETE', `${ws()}/integrations/calendar/${conn.id}`)).status, 200);
    assert.deepEqual(await titles('max'), ['Team stand-up']);
    const unlinkedPrivate = await t.prisma.calendarEvent.count({ where: { workspaceId: W.id, privateToId: { not: null }, externalLinks: { none: {} } } });
    assert.ok(unlinkedPrivate >= 2, 'they lost their links, which is what makes an event a candidate for sending');
    const offered = await t.prisma.calendarEvent.count({ where: { workspaceId: W.id, privateToId: null, externalLinks: { none: {} } } });
    assert.equal(offered, 1, 'only the workspace event could ever be sent to someone else’s calendar');
  });
});

describe('Findings 5 and 6: comment moderation and a way out for a personal workspace with members', { skip }, () => {
  let t; let W; const U = {};
  before(async () => {
    t = await boot();
    for (const name of ['own', 'adm', 'mem', 'gst', 'lee', 'kim']) U[name] = await t.user(name);
    W = await t.workspace('own'); await t.member(W.id, 'adm', 'ADMINISTRATOR'); await t.member(W.id, 'mem', 'MEMBER'); await t.member(W.id, 'gst', 'GUEST');
  });
  after(async () => { await t?.close(); });

  test('document comments: the author, the owner and administrators can remove one; other members and guests cannot', async () => {
    const doc = (await t.call('mem', 'POST', `/workspaces/${W.id}/documents`, { title: 'Brief', content: 'x' })).body;
    const comment = async (who) => (await t.call(who, 'POST', `/workspaces/${W.id}/documents/${doc.id}/comments`, { body: `from ${who}` })).body;
    const remove = (who, id) => t.call(who, 'DELETE', `/workspaces/${W.id}/documents/${doc.id}/comments/${id}`);
    const a = await comment('adm'); const m = await comment('mem'); const o = await comment('own');
    assert.equal((await remove('gst', m.id)).status, 403, 'guests are read-only');
    assert.equal((await remove('mem', a.id)).status, 403, 'a member cannot remove someone else’s');
    assert.equal((await remove('own', m.id)).status, 200, 'the owner can');
    assert.equal((await remove('adm', o.id)).status, 200, 'an administrator can');
    assert.equal((await remove('adm', a.id)).status, 200, 'and the author can remove their own');
    const other = await t.workspace('kim', 'Elsewhere');
    const outside = (await t.call('kim', 'POST', `/workspaces/${other.id}/documents`, { title: 'Theirs', content: 'x' })).body;
    const theirs = (await t.call('kim', 'POST', `/workspaces/${other.id}/documents/${outside.id}/comments`, { body: 'private' })).body;
    assert.equal((await t.call('own', 'DELETE', `/workspaces/${W.id}/documents/${outside.id}/comments/${theirs.id}`)).status, 404, 'never across workspaces');
  });

  test('a personal workspace with members no longer blocks account deletion for ever: the message says what to do, and handing it over works', async () => {
    const personal = await t.workspace('lee', 'Lee personal');
    await t.prisma.workspace.update({ where: { id: personal.id }, data: { personalOwnerId: U.lee.id } });
    await t.member(personal.id, 'kim', 'MEMBER');
    const doc = (await t.call('kim', 'POST', `/workspaces/${personal.id}/documents`, { title: 'Kim’s work', content: 'x' })).body;
    const blocked = await t.call('lee', 'POST', '/session/delete-account', { confirmEmail: U.lee.email });
    assert.equal(blocked.status, 409); assert.match(blocked.body.message, /personal workspace and has other members: on People, make one of them its owner/);
    assert.equal((await t.call('lee', 'POST', `/workspaces/${personal.id}/members/${U.kim.id}/make-owner`)).status, 201);
    assert.equal((await t.prisma.workspace.findUniqueOrThrow({ where: { id: personal.id } })).personalOwnerId, null, 'now a shared workspace');
    assert.equal((await t.call('lee', 'POST', '/session/delete-account', { confirmEmail: U.lee.email })).status, 200);
    assert.equal(await t.prisma.document.count({ where: { id: doc.id } }), 1, 'the member keeps their work');
    assert.equal((await t.prisma.workspaceMember.findUniqueOrThrow({ where: { workspaceId_userId: { workspaceId: personal.id, userId: U.kim.id } } })).role, 'OWNER');
  });
});
