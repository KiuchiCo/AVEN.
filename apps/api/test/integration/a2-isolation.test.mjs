import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';

// A2_HARNESS lets this file run against another checkout's code (the integrated tree); by default it uses the harness beside it.
const { boot, skip } = await import(process.env.A2_HARNESS ?? './harness.mjs');
const API_ROOT = process.env.A2_ROOT ?? new URL('../..', import.meta.url).pathname;

/**
 * Agent 2: two workspaces with different owners. Every workspace-scoped route (all methods, found in the compiled controllers) is called with workspace A's
 * person against workspace B's id, and against A's own workspace with B's ids. Nothing of B may come back. Then the tokens: API keys, share links, portal and
 * workspace invitations, and file downloads.
 */
const MARK = 'ZQBSECRETMARK';
const UUID = '11111111-1111-4111-8111-111111111111';
const routes = () => {
  const walk = (dir) => readdirSync(dir).flatMap((n) => { const f = join(dir, n); return statSync(f).isDirectory() ? walk(f) : /\.js$/.test(f) ? [f] : []; });
  const found = new Set();
  for (const file of walk(join(API_ROOT, 'dist'))) {
    const src = readFileSync(file, 'utf8'); const prefix = /Controller\('(workspaces\/:workspaceId[^']*)'\)/.exec(src)?.[1];
    if (prefix === undefined) continue;
    for (const m of src.matchAll(/\b(Get|Post|Patch|Put|Delete)\((?:'([^']*)')?\)/g)) found.add(`${m[1].toUpperCase()} /${[prefix.replace('workspaces/:workspaceId', '').replace(/^\//, ''), m[2] ?? ''].filter(Boolean).join('/')}`);
  }
  return [...found].map((line) => line.split(' '));
};

describe('cross-workspace isolation', { skip }, () => {
  let t; let A; let B; const ids = {};
  const wsA = () => `/workspaces/${A.id}`; const wsB = () => `/workspaces/${B.id}`;
  const fill = (path) => path.replace(/:([A-Za-z]+)/g, (_, name) => ids[name] ?? UUID);
  before(async () => {
    t = await boot();
    await t.user('a'); await t.user('b'); await t.user('c');
    A = await t.workspace('a', 'Alpha'); B = await t.workspace('b', 'Bravo');
    await t.plan(A.id, 'ENTERPRISE'); await t.plan(B.id, 'ENTERPRISE');
    const b = (path, body, method = 'POST') => t.call('b', method, `${wsB()}${path}`, body);
    ids.projectId = (await b('/projects', { name: `${MARK} project` })).body.id;
    ids.taskId = (await b('/tasks', { title: `${MARK} task`, description: MARK, projectId: ids.projectId })).body.id;
    ids.documentId = (await b('/documents', { title: `${MARK} doc`, content: MARK })).body.id;
    ids.whiteboardId = (await b('/whiteboards', { name: `${MARK} board`, elements: [] })).body.id;
    const up = await t.upload('b', B.id, Buffer.from(MARK), `name=${MARK}.txt`, 'text/plain'); ids.fileId = up.body?.id;
    ids.shareId = (await b(`/documents/${ids.documentId}/shares`, {})).body?.id;
    const channels = (await b('/channels', undefined, 'GET')).body; const list = Array.isArray(channels) ? channels : channels?.channels ?? [];
    if (list[0]) ids.channelId = list[0].id;
    for (const k of ['projectId', 'taskId', 'documentId', 'whiteboardId', 'fileId', 'shareId']) assert.ok(ids[k], `seed ${k}`);
  });
  after(async () => { await t?.close(); });

  // Some GET routes are live streams: a stranger must be refused before the stream opens, so waiting longer than a few seconds is itself a failure.
  const guarded = async (method, path) => {
    try {
      const response = await fetch(`${t.base}${path}`, { method, headers: t.headers('a'), body: method === 'GET' ? undefined : '{}', signal: AbortSignal.timeout(6000) });
      const text = await response.text(); let body = null; try { body = JSON.parse(text); } catch { body = text; }
      return { status: response.status, body };
    } catch (error) { return { status: 599, body: String(error) }; }
  };
  const sweep = async (target, label) => {
    const all = routes(); const result = { refused: 0, validation: 0, empty: 0, leaks: [], errors: [], unknown: [], total: all.length };
    for (const [method, path] of all) {
      if (/members\/leave/.test(path) || (method === 'DELETE' && path === '/')) continue; // would remove the caller or the workspace itself
      const r = await guarded(method, `${target()}${fill(path)}`);
      if (JSON.stringify(r.body ?? '').includes(MARK)) result.leaks.push(`${method} ${path}`);
      if (r.status >= 500) result.errors.push(`${method} ${path}: ${r.status}`);
      else if (r.status === 403 || r.status === 404 || r.status === 429) result.refused += 1;
      else if (r.status === 400) result.validation += 1;
      else if (r.status < 300) result.empty += 1; else result.unknown.push(`${method} ${path}: ${r.status}`);
    }
    console.log(`# ${label}: ${result.total} routes, refused ${result.refused}, validation-refused ${result.validation}, answered ok with no B data ${result.empty}, leaks ${result.leaks.length}, 5xx ${result.errors.length}`);
    return result;
  };

  test('A against B’s workspace id: every route is refused as not found or forbidden, and nothing of B comes back', async () => {
    const r = await sweep(wsB, 'A on B workspace');
    assert.deepEqual(r.leaks, []); assert.deepEqual(r.errors, []); assert.deepEqual(r.unknown, []);
    assert.equal(r.validation + r.empty, 0, `a stranger gets 403/404 only: validation ${r.validation}, ok ${r.empty}`);
  });

  test('A against A’s own workspace with B’s ids: nothing of B comes back and nothing of B changes', async () => {
    const counts = async () => [await t.prisma.task.count({ where: { workspaceId: B.id } }), await t.prisma.document.count({ where: { workspaceId: B.id } }), await t.prisma.project.count({ where: { workspaceId: B.id } }), await t.prisma.storedFile.count({ where: { workspaceId: B.id, deletedAt: null } })];
    const before = await counts();
    const r = await sweep(wsA, 'A on A workspace with B ids');
    // 503 on billing = the payment provider is not configured in tests; the channels stream is A's own live stream (it stays open by design).
    assert.deepEqual(r.leaks, []); assert.deepEqual(r.errors.filter((e) => !/^POST \/billing\/(checkout|portal|sync-seats): 503|^GET \/channels\/stream: 599/.test(e)), []);
    assert.deepEqual(await counts(), before, 'B’s rows are unchanged');
    assert.equal((await t.prisma.task.findUnique({ where: { id: ids.taskId } })).title, `${MARK} task`);
  });

  test('file downloads: B’s file by id, in either workspace, never reaches A', async () => {
    for (const base of [wsA(), wsB()]) for (const suffix of ['', '/download', '/versions']) {
      const r = await fetch(`${t.base}${base}/files/${ids.fileId}${suffix}`, { headers: t.headers('a') });
      assert.ok([403, 404].includes(r.status), `${base === wsA() ? 'A' : 'B'}${suffix}: ${r.status}`);
      assert.ok(!(await r.text()).includes(MARK));
    }
    assert.equal((await fetch(`${t.base}${wsB()}/files/${ids.fileId}/download`, { headers: t.headers('b') })).status, 200, 'the owner still gets it');
  });

  test('public API keys: A’s key reads only A’s workspace, whatever ids are asked for', async () => {
    const keyA = (await t.call('a', 'POST', `${wsA()}/api-keys`, { name: 'a-key' })).body.key;
    await t.call('a', 'POST', `${wsA()}/tasks`, { title: 'A only task' });
    for (const path of ['workspace', 'tasks', 'projects', `tasks?projectId=${ids.projectId}`, `tasks/${ids.taskId}`, `projects/${ids.projectId}`]) {
      const r = await fetch(`${t.base}/public/${path}`, { headers: { authorization: `Bearer ${keyA}` } });
      assert.ok(!(await r.text()).includes(MARK), `public/${path}: B's data came back`);
      assert.ok(r.status < 500, `public/${path}: ${r.status}`);
    }
    assert.ok(JSON.stringify(await (await fetch(`${t.base}/public/tasks`, { headers: { authorization: `Bearer ${keyA}` } })).json()).includes('A only task'));
    assert.equal((await fetch(`${t.base}${wsB()}/tasks`, { headers: { authorization: `Bearer ${keyA}` } })).status, 401, 'a key is not a sign-in');
    assert.ok([403, 404].includes((await t.call('a', 'GET', `${wsB()}/api-keys`)).status));
    assert.ok([403, 404].includes((await t.call('a', 'DELETE', `${wsB()}/api-keys/${UUID}`)).status));
  });

  test('share links: a link shows only its own document; B’s other documents are not reachable through it', async () => {
    const share = (await t.call('b', 'POST', `${wsB()}/documents/${ids.documentId}/shares`, {})).body;
    const token = share.token ?? share.url?.split('/').pop(); assert.ok(token, JSON.stringify(share));
    assert.equal((await fetch(`${t.base}/shared/documents/${token}`)).status, 200);
    const other = (await t.call('b', 'POST', `${wsB()}/documents`, { title: 'private B doc', content: 'PRIVATEBODY' })).body.id;
    for (const path of [`${token}/${other}`, `${other}`, `${token}/images/${UUID}`, `${token}/images/${ids.fileId}`]) {
      const r = await fetch(`${t.base}/shared/documents/${path}`); assert.ok([400, 404].includes(r.status), `${path}: ${r.status}`); assert.ok(!(await r.text()).includes('PRIVATEBODY'));
    }
    const mine = (await t.call('a', 'POST', `${wsA()}/documents`, { title: 'A doc', content: 'A' })).body.id;
    const aToken = (await t.call('a', 'POST', `${wsA()}/documents/${mine}/shares`, {})).body;
    assert.ok(!(await (await fetch(`${t.base}/shared/documents/${aToken.token ?? aToken.url?.split('/').pop()}`)).text()).includes(MARK));
    assert.ok([403, 404].includes((await t.call('a', 'DELETE', `${wsB()}/documents/${ids.documentId}/shares/${share.id}`)).status), 'A cannot revoke B’s link');
    assert.equal((await t.call('b', 'DELETE', `${wsB()}/documents/${ids.documentId}/shares/${share.id}`)).status < 300, true);
    assert.equal((await fetch(`${t.base}/shared/documents/${token}`)).status, 404, 'revoked means gone');
  });

  test('invitation tokens: another person cannot use B’s invitation', async () => {
    const invite = await t.call('b', 'POST', `${wsB()}/members/invitations`, { email: 'someone.else@example.com', role: 'MEMBER' });
    assert.ok(invite.status < 300, JSON.stringify(invite.body));
    const body = JSON.stringify(invite.body); const token = /(?:token|link|url|inviteUrl)"?:\s*"[^"]*?([A-Za-z0-9_-]{30,})"/.exec(body)?.[1];
    if (token) {
      const accept = await t.call('c', 'POST', `/invitations/${token}/accept`);
      assert.ok([403, 404].includes(accept.status), `a different account is refused: ${accept.status}`);
    } else console.log('# the invitation token is only sent by email, so wrong-person acceptance is not driven from the API response');
    assert.ok([403, 404].includes((await t.call('a', 'GET', `${wsB()}/members/management`)).status));
    assert.ok([403, 404].includes((await t.call('a', 'DELETE', `${wsB()}/members/invitations/${UUID}`)).status));
  });

  test('portal: a client space of B shows nothing to A, and an invitation works only for the invited address', async () => {
    const space = await t.call('b', 'POST', `${wsB()}/projects/${ids.projectId}/client-spaces`, { name: 'Client space' });
    assert.ok(space.status < 300, JSON.stringify(space.body));
    const spaceId = space.body.id;
    await t.call('b', 'POST', `${wsB()}/client-spaces/${spaceId}/items`, { documents: [ids.documentId] });
    const invite = await t.call('b', 'POST', `${wsB()}/client-spaces/${spaceId}/invites`, { email: 'client.person@example.com' });
    assert.ok(invite.status < 300, JSON.stringify(invite.body));
    for (const path of [`/portal/spaces/${spaceId}`, `/portal/spaces/${spaceId}/documents/${ids.documentId}`, `/portal/spaces/${spaceId}/files/${ids.fileId}`]) {
      const r = await t.call('a', 'GET', path); assert.ok([403, 404].includes(r.status), `${path}: ${r.status}`); assert.ok(!JSON.stringify(r.body).includes(MARK));
    }
    assert.ok([403, 404].includes((await t.call('a', 'GET', `${wsB()}/client-spaces/${spaceId}`)).status));
    assert.ok([403, 404].includes((await t.call('a', 'GET', `${wsA()}/client-spaces/${spaceId}`)).status));
    const token = /"(?:token|link|url|inviteUrl)":\s*"[^"]*?([A-Za-z0-9_-]{30,})"/.exec(JSON.stringify(invite.body))?.[1];
    if (token) { const r = await t.call('a', 'POST', `/portal/invites/${token}/accept`); assert.ok([403, 404].includes(r.status), `wrong address: ${r.status}`); }
  });
});
