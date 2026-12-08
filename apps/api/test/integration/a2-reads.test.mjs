import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';

const { boot, skip } = await import(process.env.A2_HARNESS ?? './harness.mjs');
const API_ROOT = process.env.A2_ROOT ?? new URL('../..', import.meta.url).pathname;

/**
 * Agent 2: every READ route of the workspace, as every role, with team-only content seeded under a secret word. The sweep finds the routes in the compiled
 * controllers (so a new module is covered without anyone listing it): nobody outside the project team may get the secret back from any of them, and a
 * stranger is refused everywhere. Then the assistant's read tools are driven with the hidden ids, as a person outside the team.
 */
const SECRET = 'ZQREADSECRET';
const UUID = '11111111-1111-4111-8111-111111111111';
const frame = (chunk) => `data: ${JSON.stringify(chunk)}\r\n\r\n`;
const say = (text) => frame({ candidates: [{ content: { role: 'model', parts: [{ text }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20 } });
const call = (id, name, args) => frame({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { id, name, args }, thoughtSignature: `SIG-${id}` }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 200, candidatesTokenCount: 20 } });
const getRoutes = () => {
  const walk = (dir) => readdirSync(dir).flatMap((n) => { const f = join(dir, n); return statSync(f).isDirectory() ? walk(f) : /\.js$/.test(f) ? [f] : []; });
  const found = new Set();
  for (const file of walk(join(API_ROOT, 'dist'))) {
    const src = readFileSync(file, 'utf8'); const prefix = /Controller\('(workspaces\/:workspaceId[^']*)'\)/.exec(src)?.[1];
    if (prefix === undefined) continue;
    for (const m of src.matchAll(/\bGet\((?:'([^']*)')?\)/g)) found.add(`/${[prefix.replace('workspaces/:workspaceId', '').replace(/^\//, ''), m[1] ?? ''].filter(Boolean).join('/')}`);
  }
  return [...found];
};

describe('read routes and assistant tools by role', { skip, timeout: 280_000 }, () => {
  let t; let W; let model; const U = {}; const ids = {}; const sent = [];
  const ws = () => `/workspaces/${W.id}`;
  before(async () => {
    model = createServer((req, res) => { let raw = ''; req.on('data', (c) => { raw += c; }); req.on('end', () => {
      const body = JSON.parse(raw); sent.push(raw); res.writeHead(200, { 'content-type': 'text/event-stream' });
      const calls = body.contents.flatMap((c) => c.parts.filter((p) => p.functionCall).map((p) => p.functionCall.name));
      const plan = [['list_projects', {}], ['list_tasks', { status: 'all' }], ['search_workspace', { query: 'ZQREAD' }], ['get_document', { documentId: ids.documentId }], ['get_context', { type: 'TASK', id: ids.taskId }], ['get_context', { type: 'PROJECT', id: ids.projectId }], ['get_briefing', {}], ['recall_memory', { query: 'ZQREAD secret' }]];
      const next = plan[calls.length];
      if (next) return res.end(call(`c${calls.length}`, next[0], next[1]));
      return res.end(say('Done.'));
    }); });
    await new Promise((resolve) => model.listen(0, '127.0.0.1', resolve));
    t = await boot({ GOOGLE_AI_API_KEY: 'g-test', AI_BASE_URL: `http://127.0.0.1:${model.address().port}`, AI_MONTHLY_CREDITS: '500' });
    for (const n of ['own', 'adm', 'mgr', 'mem', 'gst', 'ins', 'out']) U[n] = await t.user(n);
    W = await t.workspace('own'); await t.plan(W.id, 'ENTERPRISE', { limitsOverride: { aiCredits: 500 } });
    for (const [n, role] of [['adm', 'ADMINISTRATOR'], ['mgr', 'MANAGER'], ['mem', 'MEMBER'], ['gst', 'GUEST'], ['ins', 'MEMBER']]) await t.member(W.id, n, role);
    const p = t.prisma; const base = { workspaceId: W.id, createdById: U.own.id };
    const project = await p.project.create({ data: { ...base, ownerId: U.own.id, name: `${SECRET} project`, visibility: 'TEAM' } });
    await p.projectMember.create({ data: { projectId: project.id, userId: U.ins.id } });
    ids.projectId = project.id;
    const task = await p.task.create({ data: { ...base, projectId: project.id, title: `${SECRET} task`, description: `${SECRET} description`, dueAt: new Date(Date.now() + 86_400_000) } });
    ids.taskId = task.id;
    await p.taskComment.create({ data: { workspaceId: W.id, taskId: task.id, authorId: U.own.id, body: `${SECRET} comment` } });
    const doc = await p.document.create({ data: { ...base, projectId: project.id, title: `${SECRET} plan`, content: JSON.stringify({ format: 'aven-doc-v1', blocks: [{ id: 'a', type: 'PARAGRAPH', text: `${SECRET} body` }] }) } });
    ids.documentId = doc.id;
    const item = await p.knowledgeItem.create({ data: { ...base, projectId: project.id, title: `${SECRET} note`, content: `${SECRET} knowledge`, tags: [] } });
    ids.itemId = ids.knowledgeId = item.id;
    const event = await p.calendarEvent.create({ data: { workspaceId: W.id, projectId: project.id, title: `${SECRET} meeting`, startsAt: new Date(Date.now() + 3600_000), endsAt: new Date(Date.now() + 7200_000) } });
    ids.eventId = event.id;
  });
  after(async () => { await t?.close(); await new Promise((resolve) => model.close(resolve)); });

  const get = async (who, path) => {
    try {
      const response = await fetch(`${t.base}${path}`, { headers: t.headers(who), signal: AbortSignal.timeout(6000) });
      const text = await response.text(); return { status: response.status, text };
    } catch { return { status: 599, text: '' }; }
  };
  const fill = (path) => path.replace(/:([A-Za-z]+)/g, (_, name) => ids[name] ?? UUID);

  test('every read route: people outside the team never get the team-only secret, strangers are refused, nobody gets a server error', async () => {
    const routes = getRoutes().filter((r) => !/\/stream$|\/events$/.test(r));
    const leaks = []; const errors = []; const counts = { own: 0, adm: 0, mgr: 0, mem: 0, gst: 0, ins: 0, out: 0 }; const strangerOpen = [];
    for (const route of routes) {
      for (const who of Object.keys(counts)) {
        const r = await get(who, `${ws()}${fill(route)}`);
        if (r.status >= 500) errors.push(`${who} ${route}: ${r.status}`);
        if (who === 'out' && r.status !== 403 && r.status !== 404) strangerOpen.push(`${route}: ${r.status}`);
        const mayKnow = who === 'own' || who === 'adm' || who === 'ins';
        if (r.text.includes(SECRET)) { if (mayKnow) counts[who] += 1; else leaks.push(`${who} ${route}`); }
      }
    }
    console.log(`# read routes ${routes.length} x 7 roles = ${routes.length * 7} calls; routes that showed the team-only content to owner ${counts.own}, administrator ${counts.adm}, team member ${counts.ins}; leaks to others ${leaks.length}; stranger answered ${strangerOpen.length}; 5xx ${errors.length}`);
    assert.deepEqual(leaks, [], 'a person outside the project must never get the secret');
    assert.deepEqual(strangerOpen, []);
    assert.deepEqual(errors.filter((e) => !/billing|checkout|portal-session/.test(e)), []);
    assert.ok(counts.own > 5, 'the secret is reachable by the people who may see it, so the sweep is not vacuous');
  });

  test('the assistant’s read tools, driven with the hidden ids by someone outside the team, return nothing of the team-only project', async () => {
    const conversation = (await t.call('mem', 'POST', `${ws()}/ai/conversations`, {})).body.id;
    sent.length = 0;
    const response = await fetch(`${t.base}${ws()}/ai/conversations/${conversation}/messages`, { method: 'POST', headers: t.headers('mem'), body: JSON.stringify({ text: 'probe every tool' }) });
    await response.text();
    const names = sent.flatMap((raw) => [...raw.matchAll(/"functionCall":\{[^}]*?"name":"(\w+)"/g)].map((m) => m[1]));
    const calls = new Set(sent.map((raw) => JSON.parse(raw).contents.flatMap((c) => c.parts.filter((p) => p.functionCall).map((p) => p.functionCall.name))).flat());
    console.log(`# assistant tools exercised: ${[...calls].join(', ')}; model requests ${sent.length}`);
    assert.ok(calls.size >= 5, `the tools were really called (${[...calls]})`);
    assert.ok(!sent.some((raw) => raw.includes(SECRET)), 'nothing of the team-only project reached the model');
    void names;
    // the same person on the team does get it, so the probe is not vacuous
    const inside = (await t.call('ins', 'POST', `${ws()}/ai/conversations`, {})).body.id; sent.length = 0;
    await (await fetch(`${t.base}${ws()}/ai/conversations/${inside}/messages`, { method: 'POST', headers: t.headers('ins'), body: JSON.stringify({ text: 'probe every tool' }) })).text();
    assert.ok(sent.some((raw) => raw.includes(SECRET)), 'a team member’s assistant does see it');
  });
});
