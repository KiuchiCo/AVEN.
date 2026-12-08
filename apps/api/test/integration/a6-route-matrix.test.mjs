import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

// Agent 6 independent probe 1: every route is discovered from the live router and must be CLASSIFIED. A new module or a new public route fails
// this test until someone decides what it is. Then, per class: anonymous -> 401; a signed-in person from ANOTHER workspace (with this
// workspace's id and with this workspace's real entity ids) -> never data and never a change; a Member -> refused on administrator-only routes.
const PUBLIC = new Set(['GET /api/v1/health', 'GET /api/v1/health/ready', 'POST /api/v1/telemetry/client-error', 'POST /api/v1/push/devices/unregister', 'POST /api/v1/billing/webhook', 'GET /api/v1/integrations/calendar/callback', 'GET /api/v1/shared/documents/:token', 'GET /api/v1/shared/documents/:token/images/:fileId', 'GET /api/v1/shared/documents/:token/export', 'GET /api/v1/public/experience/registry', 'POST /api/v1/public/experience/resolve', 'POST /api/v1/public/experience/events', 'GET /api/v1/plans', 'POST /api/v1/contact', 'GET /api/v1/invitations/:token', 'POST /api/v1/hooks/workflows/:token']);
// First path segment after /api/v1 (or after /workspaces/:workspaceId) that has been reviewed. A segment not listed here is an unclassified route.
const TOP = new Set(['health', 'metrics', 'telemetry', 'public', 'invitations', 'integrations', 'marketplace', 'hooks', 'experience', 'session', 'billing', 'plans', 'contact', 'portal', 'shared', 'push', 'workspaces']);
const WS = new Set(['graph', 'api-keys', '', 'projects', 'tasks', 'documents', 'events', 'databases', 'search', 'members', 'activity', 'intelligence', 'knowledge', 'automations', 'dashboard', 'files', 'integrations', 'memory', 'pulse', 'planner', 'workload', 'focus', 'mission', 'ai', 'ai-policy', 'approvals', 'knowledge-review', 'command', 'portfolio', 'scenarios', 'learning', 'dashboards', 'governance', 'marketplace', 'workflows', 'experience', 'billing', 'decisions', 'meetings', 'captures', 'client-spaces', 'whiteboards', 'channels', 'analytics', 'audit', 'favourites', 'synced-blocks']);
// Routes only an administrator or the owner may call (a MEMBER must get 403). Observed behaviour is reported, not assumed.
const ADMIN_ONLY = ['POST /api/v1/workspaces/:workspaceId/members/invitations', 'PATCH /api/v1/workspaces/:workspaceId/members/:memberId', 'DELETE /api/v1/workspaces/:workspaceId/members/:memberId', 'POST /api/v1/workspaces/:workspaceId/billing/checkout', 'POST /api/v1/workspaces/:workspaceId/billing/portal', 'PATCH /api/v1/session/workspaces/:workspaceId', 'DELETE /api/v1/workspaces/:workspaceId'];
const ID = '11111111-1111-4111-8111-111111111111';
const MARK = 'A6SECRETMARK';

describe('A6 route matrix', { skip }, () => {
  let t; let routes; let W1; let W2; const E = {};
  const origin = () => t.base.replace('/api/v1', '');
  const fill = (path, ids) => path.replace(/:([A-Za-z]+)/g, (_, name) => ids[name] ?? ID);
  const send = (who, method, url, body) => fetch(`${origin()}${url}`, { method, headers: who ? t.headers(who, url.includes('/files/upload') ? { 'content-type': 'application/octet-stream' } : {}) : { 'content-type': 'application/json' }, body: ['GET', 'HEAD', 'DELETE'].includes(method) ? undefined : (body ?? '{}') }).then(async (r) => ({ status: r.status, text: await r.text().catch(() => '') })).catch((e) => ({ status: 0, text: String(e) }));

  before(async () => {
    t = await boot();
    for (const n of ['own', 'mem', 'gst', 'out']) await t.user(n);
    W1 = await t.workspace('own', 'Victim'); W2 = await t.workspace('out', 'Attacker'); await t.plan(W1.id, 'ENTERPRISE');
    await t.member(W1.id, 'mem', 'MEMBER'); await t.member(W1.id, 'gst', 'GUEST');
    const ws = `/workspaces/${W1.id}`;
    const owner = await t.prisma.user.findFirstOrThrow({ where: { email: { contains: `own-${t.run}` } } });
    const project = (await t.call('own', 'POST', `${ws}/projects`, { name: `${MARK} project` })).body;
    const task = (await t.call('own', 'POST', `${ws}/tasks`, { title: `${MARK} task`, projectId: project.id })).body;
    const doc = (await t.call('own', 'POST', `${ws}/documents`, { title: `${MARK} doc`, content: `${MARK} body` })).body;
    const database = (await t.call('own', 'POST', `${ws}/databases`, { name: `${MARK} db` })).body;
    const event = await t.prisma.calendarEvent.create({ data: { workspaceId: W1.id, title: `${MARK} event`, startsAt: new Date(), endsAt: new Date(Date.now() + 3600_000) } });
    const workflow = (await t.call('own', 'POST', `${ws}/workflows`, { name: `${MARK} wf`, description: '', enabled: false, trigger: { type: 'task_created' }, steps: [{ id: 'a', type: 'notify', message: 'x', recipients: 'creator' }] })).body;
    const conversation = (await t.call('own', 'POST', `${ws}/ai/conversations`, {})).body;
    const channel = await t.prisma.channel?.create?.({ data: { workspaceId: W1.id, name: `${MARK}-chan`, createdById: owner.id } }).catch(() => null);
    Object.assign(E, { workspaceId: W1.id, projectId: project.id, taskId: task.id, documentId: doc.id, databaseId: database.id, eventId: event.id, workflowId: workflow?.id, conversationId: conversation?.id, channelId: channel?.id });
    const stack = t.app.getHttpAdapter().getInstance().router.stack;
    routes = stack.filter((layer) => layer.route).flatMap((layer) => Object.keys(layer.route.methods).map((method) => ({ method: method.toUpperCase(), path: `${layer.route.path}`, key: `${method.toUpperCase()} ${layer.route.path}` })));
  });
  after(async () => { await t?.close(); });
  const snapshot = async () => JSON.stringify(await Promise.all(['project', 'task', 'document', 'databaseRecord', 'calendarEvent', 'workflow', 'aiConversation', 'workspaceMember', 'subscription', 'file', 'knowledgeItem', 'channel'].filter((m) => t.prisma[m]).map((m) => t.prisma[m].findMany({ where: { workspaceId: W1.id }, orderBy: { id: 'asc' } }).catch(() => null))));

  test('every route is classified (a new module or public route fails here until reviewed)', () => {
    assert.ok(routes.length > 350, `found ${routes.length} routes`);
    const unclassified = [];
    for (const { key, path } of routes) {
      const parts = path.split('/').filter(Boolean); // api v1 <top> ...
      const top = parts[2]; const isWs = top === 'workspaces' && parts[3] === ':workspaceId'; const module = isWs ? (parts[4] ?? '') : null;
      if (!TOP.has(top) || (top === 'workspaces' && (!isWs || !WS.has(module)))) unclassified.push(key);
    }
    assert.deepEqual(unclassified, [], 'routes in a module nobody has classified');
  });

  test('anonymous: 401 everywhere except the explicit public list, and the public list has no stale entries', async () => {
    const wrong = []; const publicSeen = new Set(); const leaks = [];
    for (const { key, method, path } of routes) {
      const r = await send(null, method, fill(path, {}));
      if (PUBLIC.has(key)) { publicSeen.add(key); if (r.status >= 500 && r.status !== 503) wrong.push(`${key} -> ${r.status}`); if (/\n\s+at |node_modules/.test(r.text)) leaks.push(key); continue; }
      if (r.status !== 401) wrong.push(`${key} -> ${r.status}`);
    }
    assert.deepEqual(wrong, [], 'routes reachable without signing in (or public routes that crash)');
    assert.deepEqual([...PUBLIC].filter((key) => !publicSeen.has(key)), [], 'public allow-list entries that are no longer routes');
    assert.deepEqual(leaks, [], 'stack traces on public routes');
  });

  test('another workspace’s member, using THIS workspace’s id and real entity ids: no data and no change, on every workspace route', async () => {
    const before = await snapshot(); const bad = []; let calls = 0;
    for (const { key, method, path } of routes.filter((r) => r.path.includes(':workspaceId'))) {
      for (const url of [fill(path, E), fill(path, { ...E, workspaceId: W2.id })]) { // the victim's workspace; then the attacker's own workspace with the victim's entity ids (IDOR)
        if (url.includes(W2.id) && !/:(?!workspaceId)[A-Za-z]+/.test(path)) continue; // own-workspace routes without ids: nothing of the victim's is addressed
        if (/\/members\/leave$|^DELETE \/api\/v1\/workspaces\/:workspaceId$/.test(key) && url.includes(W2.id)) continue;
        const r = await send('out', method, url); calls += 1;
        if (r.text.includes(MARK)) bad.push(`${key} (${url.includes(W2.id) ? 'own workspace + victim ids' : 'victim workspace'}) LEAKS the marker -> ${r.status}`);
        else if (r.status >= 500) bad.push(`${key} -> ${r.status}`);
        else if (r.status >= 200 && r.status < 300 && !url.includes(W2.id) && !/\/(session|billing\/webhook)/.test(url)) bad.push(`${key} on the victim workspace answered ${r.status}`);
      }
    }
    assert.ok(calls > 500, `made ${calls} calls`);
    assert.equal(await snapshot(), before, 'the victim workspace changed');
    assert.deepEqual(bad, []);
  });

  test('a Member is refused (403) on the administrator-only routes', async () => {
    const bad = [];
    for (const key of ADMIN_ONLY) {
      const route = routes.find((r) => r.key === key); if (!route) { bad.push(`${key} no longer exists`); continue; }
      const r = await send('mem', route.method, fill(route.path, { ...E, memberId: ID, workspaceId: W1.id }), JSON.stringify({ plan: 'PRO', email: 'x@y.test', role: 'MEMBER', name: 'x' }));
      if (r.status !== 403) bad.push(`${key} -> ${r.status} ${r.text.slice(0, 80)}`);
    }
    assert.deepEqual(bad, []);
  });
});
