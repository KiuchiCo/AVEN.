import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

// Visibility matrix. Every entity type that can belong to a team-only project (rows of ENTITIES) is seeded with a title that carries
// one marker, in a project only its owner belongs to. Every consumer that reads such entities (rows of CONSUMERS) is then called as
// people outside the project, and the marker must appear nowhere in any response. The owner sees the marker through the direct
// readers, which proves each seed is real and the check can fail. A new entity or consumer that is not listed here is a gap:
// the last two tests fail when the schema or the route table gains one that this file does not mention.
const SECRET = 'ZQXSECRET';
const soon = (days, hour = 10) => new Date(Date.now() + days * 86_400_000 - (Date.now() % 86_400_000) + hour * 3_600_000);

/** Models with a projectId that carry user-visible text, and what this file does about each one. */
export const ENTITIES = {
  Task: 'seeded', CalendarEvent: 'seeded', CaptureItem: 'seeded', MeetingRecord: 'seeded', KnowledgeItem: 'seeded', Document: 'seeded',
  MemoryItem: 'seeded', Scenario: 'seeded', ProjectMilestone: 'seeded', ClientSpace: 'seeded',
  FileAttachment: 'reviewed: a link row, its file is reached through a project, document or task that is already checked',
  KnowledgeVersion: 'reviewed: reached only through its KnowledgeItem',
  ProjectMember: 'reviewed: names the members of a project that is itself hidden', ProjectRiskFeedback: 'reviewed: reached only through Radar of the project',
  ProjectRiskSnapshot: 'reviewed: reached only through Radar of the project',
};

/** Reads that must not show the marker to an outsider. `:p` is the project id, `:t` a task id, `:d` the document, `:k` knowledge. */
export const CONSUMERS = [
  'GET /search?q=ZQXSEC', 'GET /search/semantic?q=ZQXSEC', 'GET /graph/search?q=ZQXSEC', 'GET /graph/nodes/PROJECT/:p', 'GET /graph/nodes/TASK/:t',
  'GET /graph/duplicates', 'GET /pulse?scope=WORKSPACE', 'GET /pulse?scope=TEAM', 'GET /pulse?scope=PERSONAL', 'GET /pulse/history?scope=WORKSPACE',
  'GET /intelligence/briefing', 'GET /planner/candidates', 'GET /planner', 'GET /workload', 'GET /focus/current', 'GET /mission', 'GET /mission/teams', 'GET /memory', 'GET /memory?q=ZQXSEC',
  'GET /learning/packs', 'GET /learning/due', 'GET /decisions', 'GET /decisions/insights', 'GET /knowledge', 'GET /knowledge?q=ZQXSEC', 'GET /knowledge-review', 'GET /knowledge/tags',
  'GET /meetings', 'GET /meetings/prep', 'GET /captures', 'GET /events', 'GET /documents', 'GET /documents?q=ZQXSEC', 'GET /tasks', 'GET /tasks?q=ZQXSEC', 'GET /tasks/overview', 'GET /tasks/labels',
  'GET /projects/:p', 'GET /projects/:p/team', 'GET /tasks/:t/collaboration/task', 'GET /tasks/:t/collaboration/comments', 'GET /tasks/:t/collaboration/activity', 'GET /tasks/:t/collaboration/checklist', 'GET /captures/:c', 'GET /meetings/:m', 'GET /memory/:y', 'GET /client-spaces/:s', 'GET /graph/nodes/PERSON/:u', 'GET /graph/nodes/TASK/:t/impact', 'GET /graph/nodes/TASK/:t/suggestions', 'GET /graph/nodes/MEMORY/:y', 'GET /graph/nodes/MEETING/:m', 'GET /audit/export', 'GET /governance/export', 'GET /documents/:d/versions', 'GET /documents/:d/comments', 'GET /knowledge/:k/versions', 'GET /tasks/overview/group?groupBy=PROJECT&group=:p', 'GET /graph/nodes/PROJECT/:p/history', 'GET /graph/nodes/PROJECT/:p/suggestions', 'GET /documents/:d', 'GET /documents/:d/export?format=pdf', 'GET /documents/:d/intelligence', 'GET /documents/:d/shares', 'GET /knowledge/:k/links', 'GET /knowledge/:k/freshness', 'PATCH /events/:e {"title":"x"}', 'DELETE /events/:e', 'PATCH /knowledge/:k {"title":"x"}', 'PATCH /documents/:d {"title":"x"}', 'DELETE /documents/:d', 'POST /documents/:d/duplicate {}', 'GET /favourites', 'GET /files?q=ZQXSEC', 'GET /files/:f/download', 'GET /files/:f/versions', 'GET /files/attachments?taskId=:t', 'GET /decisions/:x', 'GET /workflows/:w', 'GET /workflows/:w/runs', 'GET /tasks/:t/collaboration/watchers', 'GET /projects', 'GET /projects/:p/scenarios', 'GET /projects/:p/milestones', 'GET /projects/:p/radar', 'GET /projects/:p/client-spaces', 'GET /portfolio',
  'GET /activity', 'GET /activity/inbox', 'GET /analytics', 'GET /dashboard', 'GET /dashboards', 'GET /favourites', 'GET /files', 'GET /files/attachments', 'GET /approvals', 'GET /governance',
  'GET /audit', 'GET /workflows', 'GET /marketplace', 'GET /whiteboards', 'GET /databases', 'GET /members', 'GET /ai/conversations',
  'POST /command/preview {"text":"find ZQXSEC"}', 'POST /command/preview {"text":"open the ZQXSEC project"}', 'POST /command/preview {"text":"show tasks for ZQXSEC project"}',
];

/** Workspace GET routes not listed in CONSUMERS, each with the reason it cannot show team-only project material. A new route must be added to one or the other. */
const REVIEWED = {
  "/ai/status": "holds no team-only project material (settings, billing, chat, templates, personal views, counters)",
  "/ai/agents": "holds no team-only project material (settings, billing, chat, templates, personal views, counters)",
  "/ai/conversations/:conversationId": "holds no team-only project material (settings, billing, chat, templates, personal views, counters)",
  "/ai-policy": "holds no team-only project material (settings, billing, chat, templates, personal views, counters)",
  "/audit/people": "holds no team-only project material (settings, billing, chat, templates, personal views, counters)",
  "/billing/permissions": "holds no team-only project material (settings, billing, chat, templates, personal views, counters)",
  "/billing": "holds no team-only project material (settings, billing, chat, templates, personal views, counters)",
  "/integrations/calendar": "holds no team-only project material (settings, billing, chat, templates, personal views, counters)",
  "/integrations/calendar/callback": "holds no team-only project material (settings, billing, chat, templates, personal views, counters)",
  "/decisions/:decisionId": "exercised above through the :t, :c, :x, :m, :p, :f, :y ids",
  "/documents/:documentId/export": "documents and Knowledge: ProjectLinkGuard answers not found for outsiders; the listed document and knowledge routes are exercised above",
  "/files/usage": "holds no team-only project material (settings, billing, chat, templates, personal views, counters)",
  "/files/:fileId/download": "exercised above through the :t, :c, :x, :m, :p, :f, :y ids",
  "/files/:fileId/versions": "exercised above through the :t, :c, :x, :m, :p, :f, :y ids",
  "/knowledge/:itemId/freshness": "documents and Knowledge: ProjectLinkGuard answers not found for outsiders; the listed document and knowledge routes are exercised above",
  "/graph/trail": "holds no team-only project material (settings, billing, chat, templates, personal views, counters)",
  "/channels/stream": "holds no team-only project material (settings, billing, chat, templates, personal views, counters)",
  "/channels/search": "holds no team-only project material (settings, billing, chat, templates, personal views, counters)",
  "/channels": "holds no team-only project material (settings, billing, chat, templates, personal views, counters)",
  "/channels/:channelId/messages": "holds no team-only project material (settings, billing, chat, templates, personal views, counters)",
  "/channels/:channelId/messages/:messageId/replies": "holds no team-only project material (settings, billing, chat, templates, personal views, counters)",
  "/spaces": "holds no team-only project material (settings, billing, chat, templates, personal views, counters)",
  "/invites/:token": "holds no team-only project material (settings, billing, chat, templates, personal views, counters)",
  "/spaces/:spaceId": "holds no team-only project material (settings, billing, chat, templates, personal views, counters)",
  "/spaces/:spaceId/documents/:documentId": "holds no team-only project material (settings, billing, chat, templates, personal views, counters)",
  "/spaces/:spaceId/files/:fileId": "holds no team-only project material (settings, billing, chat, templates, personal views, counters)",
  "/automations": "holds no team-only project material (settings, billing, chat, templates, personal views, counters)",
  "/events/revision": "holds no team-only project material (settings, billing, chat, templates, personal views, counters)",
  "/databases/:databaseId/records": "workspace-wide objects, not project-bound; a card keeps only the title its author chose",
  "/documents/:documentId/stream": "documents and Knowledge: ProjectLinkGuard answers not found for outsiders; the listed document and knowledge routes are exercised above",
  "/documents/:documentId/text/:blockId": "documents and Knowledge: ProjectLinkGuard answers not found for outsiders; the listed document and knowledge routes are exercised above",
  "/documents/folders": "documents and Knowledge: ProjectLinkGuard answers not found for outsiders; the listed document and knowledge routes are exercised above",
  "/members/management": "holds no team-only project material (settings, billing, chat, templates, personal views, counters)",
  "/projects/project-templates": "holds no team-only project material (settings, billing, chat, templates, personal views, counters)",
  "/tasks/:taskId/collaboration/watchers": "exercised above through the :t, :c, :x, :m, :p, :f, :y ids",
  "/tasks/views": "holds no team-only project material (settings, billing, chat, templates, personal views, counters)",
  "/search/semantic/status": "holds no team-only project material (settings, billing, chat, templates, personal views, counters)",
  "/documents/:documentId/shares": "documents and Knowledge: ProjectLinkGuard answers not found for outsiders; the listed document and knowledge routes are exercised above",
  "/documents/:documentId/shares/:token": "documents and Knowledge: ProjectLinkGuard answers not found for outsiders; the listed document and knowledge routes are exercised above",
  "/documents/:documentId/shares/:token/images/:fileId": "documents and Knowledge: ProjectLinkGuard answers not found for outsiders; the listed document and knowledge routes are exercised above",
  "/documents/:documentId/shares/:token/export": "documents and Knowledge: ProjectLinkGuard answers not found for outsiders; the listed document and knowledge routes are exercised above",
  "/synced-blocks/:id": "workspace-wide objects, not project-bound; a card keeps only the title its author chose",
  "/whiteboards/:whiteboardId/revision": "holds no team-only project material (settings, billing, chat, templates, personal views, counters)",
  "/whiteboards/:whiteboardId": "workspace-wide objects, not project-bound; a card keeps only the title its author chose",
  "/workflows/templates": "holds no team-only project material (settings, billing, chat, templates, personal views, counters)",
  "/workflows/suggestions": "holds no team-only project material (settings, billing, chat, templates, personal views, counters)",
  "/workflows/:workflowId": "workflows are workspace-wide; the run of a hidden-task trigger is exercised above",
  "/workflows/:workflowId/versions": "workflows are workspace-wide; the run of a hidden-task trigger is exercised above",
  "/workflows/:workflowId/runs": "workflows are workspace-wide; the run of a hidden-task trigger is exercised above",
};

describe('team-only project material never reaches people outside the project', { skip }, () => {
  let t; let W; const U = {}; const ids = {};
  const ws = () => `/workspaces/${W.id}`;
  const fill = (path) => path.replace(':p', ids.project).replace(/:t\b/, ids.task).replace(':d', ids.document).replace(':k', ids.knowledge).replace(':c', ids.capture).replace(':m', ids.meeting).replace(':y', ids.memory).replace(':s', ids.space).replace(':u', ids.ora).replace(':e', ids.event).replace(':f', ids.file).replace(':x', ids.decision).replace(':w', ids.workflow);
  const run = (who, line) => {
    const [method, path, ...rest] = line.split(' ');
    return t.call(who, method, `${ws()}${fill(path)}`, rest.length ? JSON.parse(rest.join(' ')) : undefined);
  };
  before(async () => {
    t = await boot();
    for (const name of ['ora', 'adm', 'mgr', 'mem', 'gst', 'ins']) U[name] = await t.user(name);
    W = await t.workspace('ora');
    for (const [name, role] of [['adm', 'ADMINISTRATOR'], ['mgr', 'MANAGER'], ['mem', 'MEMBER'], ['gst', 'GUEST'], ['ins', 'MEMBER']]) await t.member(W.id, name, role);
    const p = t.prisma; const base = { workspaceId: W.id }; const by = { createdById: U.ora.id };
    const project = await p.project.create({ data: { ...base, ...by, ownerId: U.ora.id, name: `${SECRET} project`, visibility: 'TEAM' } });
    await p.projectMember.create({ data: { projectId: project.id, userId: U.ins.id } });
    const task = await p.task.create({ data: { ...base, ...by, projectId: project.id, title: `${SECRET} task`, dueAt: soon(1), assigneeId: U.ora.id } });
    const document = await p.document.create({ data: { ...base, ...by, projectId: project.id, title: `${SECRET} document` } });
    const knowledge = await p.knowledgeItem.create({ data: { ...base, ...by, projectId: project.id, title: `${SECRET} knowledge`, content: `${SECRET} body` } });
    Object.assign(ids, { project: project.id, task: task.id, document: document.id, knowledge: knowledge.id });
    const event = await p.calendarEvent.create({ data: { ...base, projectId: project.id, title: `${SECRET} event`, startsAt: soon(1), endsAt: soon(1, 11) } });
    const capture = await p.captureItem.create({ data: { ...base, channel: 'WEB', title: `${SECRET} intake`, content: 'x', suggestion: {}, projectId: project.id, createdAt: new Date(Date.now() - 3 * 86_400_000) } });
    const meeting = await p.meetingRecord.create({ data: { ...base, projectId: project.id, title: `${SECRET} meeting`, createdById: U.ora.id } });
    await p.scenario.create({ data: { ...base, ...by, projectId: project.id, name: `${SECRET} scenario` } });
    await p.projectMilestone.create({ data: { ...base, projectId: project.id, title: `${SECRET} milestone` } });
    const space = await p.clientSpace.create({ data: { ...base, ...by, projectId: project.id, name: `${SECRET} client space` } });
    const memory = await p.memoryItem.create({ data: { ...base, projectId: project.id, scope: 'PROJECT', kind: 'FACT', subject: `${SECRET} memory`, content: `${SECRET} memory`, status: 'ACTIVE', sourceType: 'MANUAL', fingerprint: `${SECRET}-fp`, updatedAt: new Date() } });
    // Created through the API, so the activity feed, notifications, audit log and AI/graph links are written the way real use writes them.
    const viaApi = await t.call('ora', 'POST', `${ws()}/tasks`, { title: `${SECRET} api task`, projectId: project.id, assigneeId: U.ins.id });
    assert.equal(viaApi.status, 201, JSON.stringify(viaApi.body));
    await t.call('ora', 'POST', `${ws()}/tasks/${viaApi.body.id}/collaboration/comments`, { body: `${SECRET} comment` });
    await t.call('ora', 'PATCH', `${ws()}/tasks/${viaApi.body.id}`, { status: 'IN_PROGRESS' });
    const file = (await t.upload('ora', W.id, Buffer.from(`${SECRET} bytes`), `name=${SECRET}-file.txt`)).body;
    assert.equal((await t.call('ora', 'POST', `${ws()}/files/attachments`, { fileId: file.id, taskId: task.id })).status, 201);
    const decision = (await t.call('ora', 'POST', `${ws()}/decisions`, { title: 'Pick a vendor', links: [{ targetType: 'PROJECT', targetId: project.id, relation: 'RELATES_TO' }] })).body;
    const workflow = (await t.call('ora', 'POST', `${ws()}/workflows`, { name: 'Manual', trigger: { type: 'manual' }, steps: [{ id: 's1', type: 'notify', message: 'hi', recipients: 'creator' }] })).body;
    await t.call('ora', 'POST', `${ws()}/workflows/${workflow.id}/run`, { taskId: task.id });
    Object.assign(ids, { file: file.id, decision: decision.id, workflow: workflow.id });
    Object.assign(ids, { event: event.id, ora: U.ora.id, capture: capture.id, meeting: meeting.id, memory: memory.id, space: space.id });
  });
  after(async () => { await t?.close(); });

  for (const line of CONSUMERS) {
    test(`outside the project (manager, member, guest): ${line}`, async () => {
      for (const who of ['mgr', 'mem', 'gst']) {
        const r = await run(who, line);
        assert.ok(r.status < 500, `${who} ${line}: ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`);
        if (/^(PATCH|DELETE) |^POST .*duplicate|^GET \/files\/:f/.test(line)) assert.ok([403, 404].includes(r.status), `${who} ${line} must be refused, got ${r.status}`);
        assert.ok(!JSON.stringify(r.body ?? '').includes(SECRET), `${who} ${line} leaked: ...${(() => { const j = JSON.stringify(r.body ?? ''); const i = j.indexOf(SECRET); return j.slice(Math.max(0, i - 60), i + 60); })()}...`);
      }
    });
  }

  test('whiteboards: a card cannot point at a team-only project or task its author cannot see', async () => {
    const card = (type, id) => ({ id: 'c1', type: 'card', x: 0, y: 0, w: 200, h: 80, color: 'ivory', text: 'x', entity: { type, id } });
    for (const [type, id] of [['TASK', ids.task], ['PROJECT', ids.project]]) {
      assert.equal((await t.call('mem', 'POST', `${ws()}/whiteboards`, { name: 'Probe', elements: [card(type, id)] })).status, 400, `outsider ${type}`);
      assert.equal((await t.call('ins', 'POST', `${ws()}/whiteboards`, { name: 'Insider', elements: [card(type, id)] })).status, 201, `insider ${type}`);
    }
  });

  test('the check can fail: the owner and the project member do see the marker through the direct readers', async () => {
    for (const who of ['ora', 'ins']) {
      for (const line of ['GET /search?q=ZQXSEC', 'GET /tasks', 'GET /projects', 'GET /captures', 'GET /meetings', 'GET /events', 'GET /documents', 'GET /knowledge', 'GET /documents/:d']) {
        const r = await run(who, line);
        assert.ok(JSON.stringify(r.body ?? '').includes(SECRET), `${who} ${line} should show the marker (${r.status})`);
      }
    }
  });

  test('every model with a projectId is listed in ENTITIES', async () => {
    const { readFileSync } = await import('node:fs');
    const schema = readFileSync(new URL('../../prisma/schema.prisma', import.meta.url), 'utf8');
    const withProject = [...schema.matchAll(/^model (\w+) \{([^]*?)^\}/gm)].filter((m) => /^\s+projectId\s/m.test(m[2])).map((m) => m[1]);
    const missing = withProject.filter((name) => !(name in ENTITIES));
    assert.deepEqual(missing, [], `Add these models to ENTITIES (seed them or say why they are reached only through another): ${missing}`);
  });

  test('every workspace GET route is either in CONSUMERS or exempt with a reason', async () => {
    const { readFileSync, readdirSync, statSync } = await import('node:fs'); const { join } = await import('node:path');
    const walk = (dir) => readdirSync(dir).flatMap((n) => { const f = join(dir, n); return statSync(f).isDirectory() ? walk(f) : f.endsWith('.controller.js') ? [f] : []; });
    const routes = new Set();
    for (const file of walk(new URL('../../dist', import.meta.url).pathname)) {
      const src = readFileSync(file, 'utf8'); const prefix = /Controller\('workspaces\/:workspaceId\/?([^']*)'\)/.exec(src)?.[1];
      if (prefix === undefined) continue;
      for (const m of src.matchAll(/Get\('([^']*)'\)|Get\(\)/g)) routes.add(`/${[prefix, m[1] ?? ''].filter(Boolean).join('/')}`);
    }
    const listed = CONSUMERS.map((line) => line.split(' ')[1].split('?')[0].replace(/\/(TASK|PROJECT|PERSON|MEMORY|MEETING)\//, '/:id/').replace(/:[a-z]\b/g, ':id'));
    const known = new Set(listed);
    const total = routes.size;
    assert.ok(total > 60, `route scan found only ${total}`);
    // Routes that take one id, or that hold no project material (settings, billing, streams), are reviewed in docs/release/AGENT-2-REPORT.md.
    const unlisted = [...routes].filter((r) => !known.has(r.replace(/:[A-Za-z]+/g, ':id')));
    const fresh = unlisted.filter((r) => !(r in REVIEWED));
    assert.deepEqual(fresh, [], `New workspace GET routes: add each to CONSUMERS, or to REVIEWED with a reason in docs/release/AGENT-2-REPORT.md: ${fresh}`);
    console.log(JSON.stringify(unlisted));
  });
});
