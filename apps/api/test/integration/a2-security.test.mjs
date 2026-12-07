import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

// Agent 2 security audit: five roles and an outsider, trigger-task visibility, log redaction, hostile search input, webhook replay.
const WEBHOOK_SECRET = 'whsec_a2_test_only';
const ROLES = ['own', 'adm', 'mgr', 'mem', 'gst', 'out'];

describe('security audit: roles, logs, hostile input and webhooks', { skip }, () => {
  let t; let W; let project; let task; let workflow; let hiddenTask; const U = {}; const lines = [];
  const ws = () => `/workspaces/${W.id}`;
  before(async () => {
    t = await boot({ STRIPE_SECRET_KEY: 'sk_test_a2', STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET });
    Logger.overrideLogger({ log: (m) => lines.push(String(m)), error: (m, s) => lines.push(`${m} ${s ?? ''}`), warn: (m) => lines.push(String(m)), debug: () => {}, verbose: () => {} });
    for (const name of ROLES) U[name] = await t.user(name);
    W = await t.workspace('own');
    for (const [name, role] of [['adm', 'ADMINISTRATOR'], ['mgr', 'MANAGER'], ['mem', 'MEMBER'], ['gst', 'GUEST']]) await t.member(W.id, name, role);
    await t.workspace('out', 'Elsewhere');
    await t.plan(W.id, 'BUSINESS');
    project = await t.prisma.project.create({ data: { workspaceId: W.id, createdById: U.own.id, ownerId: U.own.id, name: 'Quiet project', visibility: 'TEAM' } });
    hiddenTask = await t.prisma.task.create({ data: { workspaceId: W.id, createdById: U.own.id, projectId: project.id, title: 'Quiet task' } });
    task = await t.prisma.task.create({ data: { workspaceId: W.id, createdById: U.own.id, title: 'abc plain' } });
    workflow = (await t.call('own', 'POST', `${ws()}/workflows`, { name: 'Manual', trigger: { type: 'manual' }, steps: [{ id: 's1', type: 'notify', message: 'hi', recipients: 'creator' }] })).body;
  });
  after(async () => { Logger.overrideLogger(false); await t?.close(); });

  // ---- 1. five roles and an outsider --------------------------------------------------------------------------------------------
  const rank = { own: 5, adm: 4, mgr: 3, mem: 2, gst: 1, out: 0 };
  const SWEEP = [
    ['GET /audit', 'adm'], ['GET /audit/export', 'adm'], ['GET /governance', 'adm'], ['GET /governance/export', 'adm'], ['GET /api-keys', 'adm'],
    ['POST /api-keys {"name":"k"}', 'adm'], ['GET /pulse?scope=TEAM', 'mgr'], ['GET /pulse?scope=WORKSPACE', 'mgr'],
    ['GET /pulse?scope=PERSONAL', 'gst'], ['GET /tasks', 'gst'], ['GET /members', 'gst'], ['POST /tasks {"title":"role probe"}', 'mem'], ['POST /documents {"title":"role probe","content":""}', 'mem'],
    ['POST /projects {"name":"role probe"}', 'mem'], ['PUT /billing/permissions {"projects":"ADMINS"}', 'adm'],
  ];
  for (const [line, min] of SWEEP) {
    test(`roles: ${line} needs ${min} or above`, async () => {
      const [method, path, ...rest] = line.split(' ');
      for (const who of ROLES) {
        const r = await t.call(who, method, `${ws()}${path}`, rest.length ? JSON.parse(rest.join(' ')) : undefined);
        if (rank[who] >= rank[min]) assert.ok(r.status < 400 || r.status === 402, `${who} ${line} should be allowed, got ${r.status} ${JSON.stringify(r.body).slice(0, 120)}`);
        else assert.ok([403, 404].includes(r.status), `${who} ${line} must be refused, got ${r.status}`);
      }
    });
  }

  // ---- 1b. every mutating route of the workspace -------------------------------------------------------------------------------
  // The product's rule (member-rules.ts, workspace-access.ts): a Guest is read-only everywhere, and a stranger to the workspace gets "not found" from every route.
  // Owner-or-administrator-only routes are the ones the product documents: members and invitations, API keys, billing policy, AI policy, governance.
  // Every mutating route found in the compiled controllers is called with fixed ids and an empty body; the answer must be the refusal and never a success.
  const mutating = async () => {
    const { readFileSync, readdirSync, statSync } = await import('node:fs'); const { join } = await import('node:path');
    const walk = (dir) => readdirSync(dir).flatMap((n) => { const f = join(dir, n); return statSync(f).isDirectory() ? walk(f) : /controller\.js$|module\.js$|public-api\.js$/.test(f) ? [f] : []; });
    const found = [];
    for (const file of walk(new URL('../../dist', import.meta.url).pathname)) {
      const src = readFileSync(file, 'utf8'); const prefix = /Controller\('(workspaces\/:workspaceId[^']*)'\)/.exec(src)?.[1];
      if (prefix === undefined) continue;
      for (const m of src.matchAll(/(Post|Patch|Put|Delete)\((?:'([^']*)')?\)/g)) found.push([m[1].toUpperCase(), `/${[prefix.replace('workspaces/:workspaceId', '').replace(/^\//, ''), m[2] ?? ''].filter(Boolean).join('/')}`]);
    }
    return found;
  };
  const fillIds = (path) => path.replace(/:[A-Za-z]+/g, () => '11111111-1111-4111-8111-111111111111');
  // Personal or read-like actions a Guest may still do: they change nothing in shared content (own favourites, own settings, previews, own conversations).
  const guestMay = /^(POST \/(billing\/webhook|command\/:runId\/cancel|learning\/|marketplace\/|channels\/:channelId\/read|invites\/|spaces\/:spaceId\/requests|documents\/:documentId\/focus|scenarios\/:scenarioId\/simulate|planner\/compare|workflows\/test|workflows\/:workflowId\/test|workflows\/:token|ai\/conversations\/:conversationId\/actions|tasks\/:taskId\/collaboration\/checklist\/:itemId\/move|command\/preview|pulse\/feedback|activity|favourites|focus|search\/semantic|ai\/conversations|experience|graph|planner\/preferences|members\/leave|dashboards)|PUT \/(pulse\/preferences|planner\/preferences|experience|dashboards)|PATCH \/dashboards|DELETE \/(favourites|dashboards|experience\/profile|ai\/conversations)|PATCH \/activity)/;
  const adminOnly = /^(POST|PATCH|PUT|DELETE) \/(members\/invitations|members\/:[A-Za-z]+\/(role|ownership)|api-keys|ai-policy|billing\/permissions|governance)/;
  test('every mutating route: a stranger gets "not found", a Guest gets "forbidden", managers cannot reach owner-or-administrator routes', async () => {
    const routes = await mutating();
    assert.ok(routes.length > 200, `found ${routes.length} mutating routes`);
    const report = { strangerOk: 0, strangerOther: [], guestOk: 0, guestOther: [], managerOk: 0, managerOther: [], limited: 0, personal: 0 };
    for (const [method, path] of routes) {
      const url = `${ws()}${fillIds(path)}`; const line = `${method} ${path}`;
      const out = await t.call('out', method, url, {});
      if (out.status === 429) report.limited += 1; else if (out.status === 404 || out.status === 403) report.strangerOk += 1; else report.strangerOther.push(`${line}: ${out.status}`);
      if (/members\/leave/.test(line)) { report.personal += 1; continue; } // the Guest would really leave the workspace and every later call would be a stranger's
      const gst = await t.call('gst', method, url, {});
      if (gst.status === 429) report.limited += 1;
      else if (guestMay.test(line)) report.personal += 1;
      else if (gst.status === 403) report.guestOk += 1; else report.guestOther.push(`${line}: ${gst.status}`);
      if (adminOnly.test(line)) { const mgr = await t.call('mgr', method, url, {}); if (mgr.status === 403) report.managerOk += 1; else report.managerOther.push(`${line}: ${mgr.status}`); }
    }
    console.log(`# mutating routes ${routes.length}: stranger refused ${report.strangerOk}, guest refused ${report.guestOk}, guest-allowed personal ${report.personal}, manager refused on owner/admin routes ${report.managerOk}, rate-limited ${report.limited}`);
    console.log(`# stranger other: ${JSON.stringify(report.strangerOther)}\n# guest other: ${JSON.stringify(report.guestOther)}\n# manager other: ${JSON.stringify(report.managerOther)}`);
    assert.deepEqual(report.strangerOther, [], 'a stranger must always be refused');
    assert.deepEqual(report.guestOther, [], 'a Guest is read-only');
    assert.deepEqual(report.managerOther, [], 'only owners and administrators');
  });

  test('pending invitations are shown only to owners and administrators', async () => {
    const made = await t.call('own', 'POST', `${ws()}/members/invitations`, { email: 'invitee.person@example.com', role: 'MEMBER' });
    assert.ok(made.status < 300, JSON.stringify(made.body));
    for (const who of ROLES.filter((r) => r !== 'out')) {
      const r = await t.call(who, 'GET', `${ws()}/members/management`);
      assert.equal(r.status, 200);
      const shows = JSON.stringify(r.body).includes('invitee.person@example.com');
      assert.equal(shows, who === 'own' || who === 'adm', `${who}: invitee addresses ${shows ? 'shown' : 'hidden'}`);
    }
    assert.ok([403, 404].includes((await t.call('out', 'GET', `${ws()}/members/management`)).status));
  });

  // ---- 2. a workflow cannot be pointed at a task its starter cannot see ---------------------------------------------------------
  test('manual workflow run: a trigger task in a team-only project is "not found" for an outsider, accepted for its owner', async () => {
    const refused = await t.call('mgr', 'POST', `${ws()}/workflows/${workflow.id}/run`, { taskId: hiddenTask.id });
    assert.equal(refused.status, 404, JSON.stringify([workflow, refused.body]).slice(0, 300));
    assert.ok([200, 201, 202].includes((await t.call('own', 'POST', `${ws()}/workflows/${workflow.id}/run`, { taskId: hiddenTask.id })).status));
  });

  // ---- 3. hostile search input ---------------------------------------------------------------------------------------------------
  test('search: quotes, wildcards and SQL fragments are plain text', async () => {
    const hostile = ["'; DROP TABLE tasks;--", '" OR 1=1 --', '%%', '_%_', '\\', "a'b", '${{7*7}}', '<script>alert(1)</script>'];
    for (const q of hostile) for (const path of [`/search?q=${encodeURIComponent(q)}`, `/tasks?q=${encodeURIComponent(q)}`, `/knowledge?q=${encodeURIComponent(q)}`, `/documents?q=${encodeURIComponent(q)}`]) {
      const r = await t.call('mem', 'GET', `${ws()}${path}`);
      assert.ok(r.status < 500, `${path}: ${r.status}`);
    }
    assert.ok(JSON.stringify((await t.call('mem', 'GET', `${ws()}/search?q=abc`)).body).includes('abc plain'), 'the plain search still finds it');
    assert.equal(await t.prisma.task.count({ where: { id: task.id } }), 1, 'the tasks table is intact');
  });

  test('stored markup stays text in API answers', async () => {
    const title = '<img src=x onerror=alert(1)>';
    const made = await t.call('mem', 'POST', `${ws()}/tasks`, { title });
    assert.equal(made.status, 201); assert.equal(made.body.title, title, 'stored as typed, rendered as text by the app (React escapes it)');
  });

  // ---- 4. logs --------------------------------------------------------------------------------------------------------------------
  test('request logs carry no tokens, query strings, emails, bodies or secrets', async () => {
    lines.length = 0;
    const secretToken = 'SECRETTOKEN0123456789abcdefghij';
    const emailQuery = 'private.person@example.com';
    await fetch(`${t.base}/hooks/workflows/${secretToken}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ note: 'BODYSECRET' }) });
    await fetch(`${t.base}/shared/documents/${secretToken}`);
    await fetch(`${t.base}/invitations/${secretToken}`);
    await fetch(`${t.base}/portal/invites/${secretToken}`, { headers: t.headers('mem') });
    await t.call('mem', 'GET', `${ws()}/search?q=${encodeURIComponent(emailQuery)}`);
    await t.call('mem', 'POST', `${ws()}/tasks`, { title: 'BODYSECRET title', description: 'BODYSECRET' });
    await fetch(`${t.base}${ws()}/tasks`, { headers: { authorization: 'Bearer BEARERSECRET.jwt.value', 'x-test-user': 'nobody' } });
    await fetch(`${t.base}${ws()}/nothing-here?token=QUERYSECRET`);
    const log = lines.join('\n');
    assert.ok(lines.length > 5, `logs were captured (${lines.length} lines)`);
    for (const needle of [secretToken, emailQuery, 'BODYSECRET', 'BEARERSECRET', 'QUERYSECRET', U.mem.email, 'sk_test_a2', WEBHOOK_SECRET]) assert.ok(!log.includes(needle), `the logs must not contain ${needle.slice(0, 12)}…`);
  });

  test('the audit export holds no secrets or hashes', async () => {
    const key = (await t.call('own', 'POST', `${ws()}/api-keys`, { name: 'for audit' })).body;
    const exported = JSON.stringify((await t.call('own', 'GET', `${ws()}/audit/export`)).body) + JSON.stringify((await t.call('own', 'GET', `${ws()}/governance/export`)).body);
    assert.ok(key.key && !exported.includes(key.key), 'the raw key never appears');
    assert.ok(!/tokenHash|keyHash|"token"|passwordHash/.test(exported), 'no hash or token field');
  });

  // ---- 5. webhooks ---------------------------------------------------------------------------------------------------------------
  const stripeSigned = (event, timestamp, secret = WEBHOOK_SECRET) => {
    const body = JSON.stringify(event);
    const signature = createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
    return { body, headers: { 'content-type': 'application/json', 'stripe-signature': `t=${timestamp},v1=${signature}` } };
  };
  test('Stripe webhook: wrong secret, stale timestamp (replay) and no signature are all refused', async () => {
    const event = { id: 'evt_a2_replay', type: 'customer.subscription.updated', data: { object: {} } };
    const post = async ({ body, headers }) => (await fetch(`${t.base}/billing/webhook`, { method: 'POST', body, headers })).status;
    const now = Math.floor(Date.now() / 1000);
    assert.equal(await post(stripeSigned(event, now, 'whsec_wrong')), 400, 'wrong secret');
    assert.equal(await post(stripeSigned(event, now - 3600)), 400, 'a correctly signed but old request is a replay');
    assert.equal(await post({ body: JSON.stringify(event), headers: { 'content-type': 'application/json' } }), 400, 'no signature');
  });
});
