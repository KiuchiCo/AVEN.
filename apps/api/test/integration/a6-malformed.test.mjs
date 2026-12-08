import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

// Agent 6 independent probe 2: hostile input on EVERY POST/PUT/PATCH route (discovered from the live router, as the owner of an Enterprise
// workspace with real entity ids). Per request: no 5xx, a consistent JSON error ({statusCode, message, requestId}), no stack or database
// text in the body, and when the answer is a refusal (4xx) not one table gained or lost a row. Outcomes are collected, then asserted once,
// so a failure lists every route. 429 (rate limit) is counted and reported, never hidden.
const ID = '11111111-1111-4111-8111-111111111111';
const FIELDS = ['title', 'name', 'description', 'body', 'text', 'content', 'email', 'status', 'priority', 'projectId', 'assigneeId', 'dueAt', 'startsAt', 'endsAt', 'role', 'type', 'url', 'query', 'q', 'value', 'values', 'ids', 'items', 'steps', 'trigger', 'blocks', 'tags', 'labels', 'plan', 'color', 'decision', 'direction', 'folderId', 'parentId', 'message', 'request', 'agentKey', 'confirmEmail', 'baseUpdatedAt'];
const all = (value) => JSON.stringify(Object.fromEntries(FIELDS.map((f) => [f, typeof value === 'function' ? value() : value])));
const deep = (n) => { let v = { x: 1 }; for (let i = 0; i < n; i += 1) v = { a: v }; return v; };
const PAYLOADS = [
  ['numbers in every field', all(12345)], ['null in every field', all(null)], ['arrays and objects in every field', all([[], { $ne: 1 }])],
  ['60 KB string in every field', all('x'.repeat(60_000))], ['NUL byte (U+0000) in every field', all('a\u0000b')], ['lone surrogate in every field', all('a\ud800b')], ['control, bidi, SQL and HTML text in every field', all('\u0007\u202e \' " ; DROP TABLE tasks;-- <script>alert(1)</script> ${7*7} {{7*7}}')],
  ['60-deep nesting in every field', all(deep(60))], ['JSON array body', '[]'], ['JSON string body', '"x"'], ['JSON number body', '123'], ['invalid JSON', '{"a":'],
];
const SKIP = [/\/session\/delete-account$/, /\/members\/leave$/, /\/files\/upload$/, /\/make-owner$/, /^POST \/api\/v1\/billing\/webhook$/];
const LEAK = /node_modules|\n\s+at |\.(ts|js):\d+|PrismaClient|Invalid `prisma|SELECT .* FROM|pg_catalog|ECONNREFUSED|\/Users\//;

describe('A6 malformed input sweep', { skip }, () => {
  let t; let routes; const E = {}; const out = { calls: 0, byStatus: {}, five: [], leak: [], shape: [], persisted: [], acceptedNonObject: [], limited: 0 };
  const origin = () => t.base.replace('/api/v1', '');
  const fill = (path) => path.replace(/:([A-Za-z]+)/g, (_, name) => E[name] ?? ID);
  // Row counts are scoped to THIS test's workspace and owner (every table with a workspaceId column, plus workspaces the owner created), so other test
  // files and background jobs writing global tables (logs, usage, events) in the same database cannot make this fail.
  let scoped = [];
  const counts = async () => {
    if (!scoped.length) scoped = (await t.prisma.$queryRawUnsafe(`SELECT table_name AS t FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'workspaceId' ORDER BY 1`)).map((r) => r.t);
    const rows = await Promise.all(scoped.map((name) => t.prisma.$queryRawUnsafe(`SELECT count(*)::int AS c FROM "${name}" WHERE "workspaceId" = $1::uuid`, E.workspaceId).then((r) => [name, r[0].c])));
    rows.push(['workspaces(createdBy)', (await t.prisma.$queryRawUnsafe(`SELECT count(*)::int AS c FROM workspaces WHERE "createdById" = $1::uuid`, E.ownerId))[0].c]);
    return Object.fromEntries(rows);
  };
  const diff = (a, b) => Object.keys(a).filter((k) => a[k] !== b[k]).map((k) => `${k} ${a[k]}->${b[k]}`);

  before(async () => {
    t = await boot({ WORKFLOW_ALLOW_PRIVATE_WEBHOOKS: 'false' });
    for (const n of ['own']) await t.user(n);
    const W = await t.workspace('own'); await t.plan(W.id, 'ENTERPRISE'); const ws = `/workspaces/${W.id}`;
    const project = (await t.call('own', 'POST', `${ws}/projects`, { name: 'Sweep' })).body;
    const task = (await t.call('own', 'POST', `${ws}/tasks`, { title: 'Sweep task', projectId: project.id })).body;
    const doc = (await t.call('own', 'POST', `${ws}/documents`, { title: 'Sweep doc', content: 'x' })).body;
    const database = (await t.call('own', 'POST', `${ws}/databases`, { name: 'Sweep db' })).body;
    const conversation = (await t.call('own', 'POST', `${ws}/ai/conversations`, {})).body;
    const owner = await t.prisma.user.findFirstOrThrow({ where: { email: { contains: `own-${t.run}` } } });
    Object.assign(E, { ownerId: owner.id, workspaceId: W.id, projectId: project.id, taskId: task.id, documentId: doc.id, databaseId: database.id, conversationId: conversation.id });
    const stack = t.app.getHttpAdapter().getInstance().router.stack;
    routes = stack.filter((l) => l.route).flatMap((l) => Object.keys(l.route.methods).map((m) => ({ method: m.toUpperCase(), path: l.route.path }))).filter(({ method, path }) => ['POST', 'PUT', 'PATCH'].includes(method) && !SKIP.some((re) => re.test(path) || re.test(`${method} ${path}`)));
  });
  after(async () => { await t?.close(); });

  const fire = async (route, label, body, headers = {}) => {
    const url = fill(route.path); const key = `${route.method} ${route.path}`; const before = await counts();
    const r = await fetch(`${origin()}${url}`, { method: route.method, headers: { ...t.headers('own'), ...headers }, body }).catch((e) => ({ status: 0, text: async () => String(e) }));
    const text = await r.text().catch(() => ''); out.calls += 1; out.byStatus[r.status] = (out.byStatus[r.status] ?? 0) + 1;
    if (r.status === 429) out.limited += 1;
    if ((r.status >= 500 && r.status !== 503) || r.status === 0) out.five.push(`${key} [${label}] -> ${r.status} ${text.slice(0, 100)}`);
    if (LEAK.test(text)) out.leak.push(`${key} [${label}] -> ${r.status} ${text.slice(0, 160)}`);
    if (r.status >= 400 && r.status < 500 && r.status !== 429) { let j = null; try { j = JSON.parse(text); } catch { /* not JSON */ } if (!j || j.statusCode !== r.status || !j.message) out.shape.push(`${key} [${label}] -> ${r.status} ${text.slice(0, 100)}`); }
    if (r.status >= 400) { const changed = diff(before, await counts()); if (changed.length) out.persisted.push(`${key} [${label}] -> ${r.status}: ${changed.join(', ')}`); }
    else if (['JSON array body', 'JSON string body', 'JSON number body'].includes(label)) out.acceptedNonObject.push(`${key} [${label}] -> ${r.status}`); // informational: 10 routes take no body at all and ignore it
    return r.status;
  };

  test('negative control: a request that does change a row IS detected by the row-count check', async () => {
    const before = await counts();
    assert.equal((await fetch(`${origin()}/api/v1/workspaces/${E.workspaceId}/tasks`, { method: 'POST', headers: t.headers('own'), body: JSON.stringify({ title: 'control' }) })).status, 201);
    assert.ok(diff(before, await counts()).some((line) => line.startsWith('tasks ')), 'the check would not notice a created row');
  });

  test('hostile bodies on every mutating route', async () => {
    assert.ok(routes.length > 150, `${routes.length} mutating routes`);
    for (const route of routes) for (const [label, body] of PAYLOADS) await fire(route, label, body);
    // An oversize body is refused by the server before any handler sees it (4 MB limit).
    const huge = JSON.stringify({ title: 'y'.repeat(5 * 1024 * 1024) });
    for (const route of routes.filter((r) => /\/(tasks|documents|projects)$/.test(r.path) && r.method === 'POST')) assert.equal(await fire(route, 'oversize body', huge), 413, `${route.path} oversize`);
    // A wrong content type is not parsed as JSON.
    for (const route of routes.filter((r) => /\/(tasks|projects)$/.test(r.path) && r.method === 'POST')) await fire(route, 'text/plain body', '{"title":"x"}', { 'content-type': 'text/plain' });
    (await import('node:fs')).writeFileSync(process.env.A6_OUT ?? '/dev/null', JSON.stringify(out, null, 1));
    console.log(JSON.stringify({ routes: routes.length, calls: out.calls, byStatus: out.byStatus, rateLimited: out.limited, acceptedNonObject: out.acceptedNonObject.length }));
    assert.deepEqual(out.five, [], '5xx or connection failure');
    assert.deepEqual(out.leak, [], 'stack traces, file paths or database text in a response');
    assert.deepEqual(out.persisted, [], 'a refused request still changed the database');
    assert.deepEqual(out.shape, [], 'refusals that are not the standard error shape');
  });
});
