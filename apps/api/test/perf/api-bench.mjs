/**
 * API performance benchmark against the isolated integration database (never production).
 * Seeds two large workspaces (so indexes must separate tenants), then times the endpoints behind the busiest screens
 * and counts database queries per request. Run: INTEGRATION_DATABASE_URL=… node test/perf/api-bench.mjs [label]
 * Prints a JSON line per endpoint and writes the results to test/perf/results-<label>.json.
 */
import { writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { boot } from '../integration/harness.mjs';

const label = process.argv[2] ?? 'run';
const scale = { tasks: 5000, comments: 20000, checklist: 10000, documents: 1000, versions: 5000, docComments: 3000, activity: 30000, records: 20000, knowledge: 2000, events: 1500 };

const t = await boot();
let queries = 0;
t.prisma.$on('query', () => { queries += 1; });

async function chunked(model, rows, size = 2000) { for (let i = 0; i < rows.length; i += size) await t.prisma[model].createMany({ data: rows.slice(i, i + size) }); }
const pick = (list, i) => list[i % list.length];
const day = 86_400_000;

async function seedWorkspace(owner, name) {
  const W = await t.workspace(owner, name);
  const members = [];
  for (let i = 0; i < 20; i += 1) { const who = `${owner}-m${i}`; await t.user(who); await t.member(W.id, who, 'MEMBER'); members.push(who); }
  const people = await t.prisma.workspaceMember.findMany({ where: { workspaceId: W.id }, select: { userId: true } });
  const ids = people.map((p) => p.userId);
  const projects = Array.from({ length: 20 }, (_, i) => ({ id: randomUUID(), workspaceId: W.id, createdById: ids[0], name: `Project ${i}`, status: 'IN_PROGRESS', dueAt: new Date(Date.now() + (i + 5) * day) }));
  await chunked('project', projects);
  await chunked('projectMilestone', projects.flatMap((p) => Array.from({ length: 8 }, (_, i) => ({ workspaceId: W.id, projectId: p.id, title: `Milestone ${i}`, dueAt: new Date(Date.now() + i * 7 * day), updatedAt: new Date() }))));
  const statuses = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'COMPLETED', 'CANCELLED'];
  const tasks = Array.from({ length: scale.tasks }, (_, i) => ({ id: randomUUID(), workspaceId: W.id, createdById: pick(ids, i), assigneeId: pick(ids, i + 3), projectId: i % 5 ? pick(projects, i).id : null, title: `Task ${i} prepare the quarterly launch materials`, status: pick(statuses, i), priority: pick(['LOW', 'MEDIUM', 'HIGH', 'URGENT'], i), dueAt: new Date(Date.now() + ((i % 60) - 20) * day), labels: i % 3 ? ['launch'] : [] }));
  await chunked('task', tasks);
  await chunked('taskComment', Array.from({ length: scale.comments }, (_, i) => ({ workspaceId: W.id, taskId: tasks[i % 500].id, authorId: pick(ids, i), body: `Comment ${i}`, updatedAt: new Date() })));
  await chunked('taskChecklistItem', Array.from({ length: scale.checklist }, (_, i) => ({ workspaceId: W.id, taskId: tasks[i % 500].id, createdById: pick(ids, i), title: `Step ${i}`, updatedAt: new Date() })));
  const body = JSON.stringify({ format: 'aven-doc-v1', blocks: Array.from({ length: 20 }, (_, i) => ({ id: `b${i}`, type: 'PARAGRAPH', text: 'The launch plan covers budget, venue, press and the run of show for the day. '.repeat(2) })) });
  const documents = Array.from({ length: scale.documents }, (_, i) => ({ id: randomUUID(), workspaceId: W.id, createdById: pick(ids, i), projectId: i % 4 ? pick(projects, i).id : null, title: `Document ${i} launch plan`, content: body }));
  await chunked('document', documents, 500);
  await chunked('documentVersion', Array.from({ length: scale.versions }, (_, i) => ({ workspaceId: W.id, documentId: documents[i % 100].id, createdById: pick(ids, i), title: 'v', content: body })), 500);
  await chunked('documentComment', Array.from({ length: scale.docComments }, (_, i) => ({ workspaceId: W.id, documentId: documents[i % 100].id, createdById: pick(ids, i), body: `Note ${i}`, updatedAt: new Date() })));
  await chunked('workspaceActivity', Array.from({ length: scale.activity }, (_, i) => ({ workspaceId: W.id, actorId: pick(ids, i), entityType: 'TASK', entityId: pick(tasks, i).id, message: `updated task ${i}`, createdAt: new Date(Date.now() - i * 60_000) })));
  const database = await t.prisma.workspaceDatabase.create({ data: { workspaceId: W.id, name: 'Leads', updatedAt: new Date() } });
  await chunked('databaseRecord', Array.from({ length: scale.records }, (_, i) => ({ workspaceId: W.id, databaseId: database.id, values: { name: `Lead ${i}` }, updatedAt: new Date(Date.now() - i * 1000) })));
  await chunked('knowledgeItem', Array.from({ length: scale.knowledge }, (_, i) => ({ workspaceId: W.id, createdById: pick(ids, i), title: `Reference ${i}`, content: 'How we run launches and refunds within 14 days.' })));
  await chunked('calendarEvent', Array.from({ length: scale.events }, (_, i) => ({ workspaceId: W.id, title: `Meeting ${i}`, startsAt: new Date(Date.now() + ((i % 90) - 30) * day), endsAt: new Date(Date.now() + ((i % 90) - 30) * day + 3_600_000), updatedAt: new Date() })));
  return { W, owner, tasks, documents, projects, database };
}

// A run that crashed leaves its two workspaces behind; remove them so every run measures the same amount of data.
await t.prisma.workspace.deleteMany({ where: { name: { in: (await t.prisma.workspace.findMany({ where: { OR: [{ name: { startsWith: 'Bench ' } }, { name: { startsWith: 'Noise ' } }] }, select: { name: true } })).map((w) => w.name).filter((name) => /^(Bench|Noise) [0-9a-f]{8}$/.test(name)) } } });
console.error('seeding…');
const started = Date.now();
await t.user('bench'); await t.user('noise');
const main = await seedWorkspace('bench', 'Bench');
const noise = await seedWorkspace('noise', 'Noise');
await t.prisma.$executeRawUnsafe('VACUUM (ANALYZE)'); // also moves bulk-inserted rows out of GIN pending lists, as autovacuum does over time
console.error(`seeded in ${Math.round((Date.now() - started) / 1000)} s`);

// BENCH_EXPLAIN=1: the plan and time of each table's search query (as the search service sends it) for a common, a rare and a missing term.
if (process.env.BENCH_EXPLAIN === '1') {
  const tables = {
    tasks: `SELECT id FROM tasks WHERE "workspaceId" = $1::uuid AND (title ILIKE $2 OR description ILIKE $2 OR labels @> ARRAY[$3]) ORDER BY "updatedAt" DESC LIMIT 12`,
    documents: `SELECT id FROM documents WHERE "workspaceId" = $1::uuid AND (title ILIKE $2 OR content ILIKE $2) ORDER BY "updatedAt" DESC LIMIT 12`,
    knowledge: `SELECT id FROM knowledge_items WHERE "workspaceId" = $1::uuid AND "archivedAt" IS NULL AND (title ILIKE $2 OR content ILIKE $2 OR tags @> ARRAY[$3]) ORDER BY "isPinned" DESC, "updatedAt" DESC LIMIT 12`,
    events: `SELECT id FROM calendar_events WHERE "workspaceId" = $1::uuid AND (title ILIKE $2 OR description ILIKE $2 OR location ILIKE $2) ORDER BY "updatedAt" DESC LIMIT 12`,
    projects: `SELECT id FROM projects WHERE "workspaceId" = $1::uuid AND (name ILIKE $2 OR description ILIKE $2) ORDER BY "updatedAt" DESC LIMIT 12`,
  };
  for (const term of ['launch', 'Task 4999', 'zebra']) {
    for (const [name, sql] of Object.entries(tables)) {
      const params = [main.W.id, `%${term}%`, term.toLowerCase()].slice(0, sql.includes('$3') ? 3 : 2);
      const rows = await t.prisma.$queryRawUnsafe(`EXPLAIN (ANALYZE, BUFFERS) ${sql}`, ...params);
      const plan = rows.map((r) => r['QUERY PLAN']);
      const scans = plan.filter((line) => /Scan/.test(line)).map((line) => line.trim().replace(/\s+\(cost.*$/, '')).join(' + ');
      console.log(JSON.stringify({ explain: name, term, ms: Number(plan.at(-1).match(/[\d.]+/)[0]), scans }));
    }
  }
  // The same check on the exact SQL Prisma sends for a search, so a cast or a different operator cannot hide an unused index.
  const sent = []; const capture = (event) => { if (/^\s*SELECT/i.test(event.query) && /ILIKE/.test(event.query) && /"(tasks|documents)"/.test(event.query)) sent.push(event); };
  t.prisma.$on('query', capture);
  await fetch(`${t.base}/workspaces/${main.W.id}/search?q=zebra`, { headers: t.headers('bench') });
  for (const event of sent) {
    const plan = (await t.prisma.$queryRawUnsafe(`EXPLAIN (ANALYZE) ${event.query}`, ...JSON.parse(event.params))).map((r) => r['QUERY PLAN']);
    console.log(JSON.stringify({ explain: `prisma ${event.query.match(/"(tasks|documents)"/)[1]}`, term: 'zebra', ms: Number(plan.at(-1).match(/[\d.]+/)[0]), scans: plan.filter((line) => /Scan/.test(line)).map((line) => line.trim().replace(/\s+\(cost.*$/, '')).join(' + ') }));
  }
}

const ws = `/workspaces/${main.W.id}`;
const task = main.tasks[0].id; const doc = main.documents[0].id; const project = main.projects[0].id;
const endpoints = [
  ['session workspaces', '/session/workspaces'],
  ['dashboard', `${ws}/dashboard`],
  ['tasks list', `${ws}/tasks`],
  ['tasks list (summary)', `${ws}/tasks?view=summary`],
  ['tasks list (one project)', `${ws}/tasks?projectId=${main.projects[1].id}`],
  ['tasks list (open, summary)', `${ws}/tasks?open=true&view=summary`],
  ['task detail', `${ws}/tasks/${task}/collaboration/task`],
  ['task comments', `${ws}/tasks/${task}/collaboration/comments`],
  ['task checklist', `${ws}/tasks/${task}/collaboration/checklist`],
  ['projects', `${ws}/projects`],
  ['project', `${ws}/projects/${project}`],
  ['milestones', `${ws}/projects/${project}/milestones`],
  ['radar', `${ws}/projects/${project}/radar`],
  ['activity', `${ws}/activity`],
  ['inbox', `${ws}/activity/inbox`],
  ['search', `${ws}/search?q=launch`],
  ['search (rare)', `${ws}/search?q=${encodeURIComponent('Task 4999')}`],
  ['search (no match)', `${ws}/search?q=zebra`],
  ['documents', `${ws}/documents`],
  ['document', `${ws}/documents/${doc}`],
  ['document versions', `${ws}/documents/${doc}/versions`],
  ['document comments', `${ws}/documents/${doc}/comments`],
  ['records page', `${ws}/databases/${main.database.id}/records?page=1&pageSize=50`],
  ['knowledge', `${ws}/knowledge`],
  ['events', `${ws}/events`],
  ['briefing', `${ws}/intelligence/briefing`],
  ['members', `${ws}/members`],
];

const results = [];
for (const [name, path] of endpoints) {
  for (let i = 0; i < 2; i += 1) await fetch(`${t.base}${path}`, { headers: t.headers('bench') }); // warm-up
  const times = []; let count = 0; let status = 0; let bytes = 0;
  for (let i = 0; i < 7; i += 1) {
    queries = 0;
    const start = performance.now();
    const response = await fetch(`${t.base}${path}`, { headers: t.headers('bench') });
    const text = await response.text();
    times.push(performance.now() - start); count = queries; status = response.status; bytes = text.length;
  }
  times.sort((a, b) => a - b);
  const row = { name, status, medianMs: Math.round(times[3]), p90Ms: Math.round(times[6]), queries: count, kb: Math.round(bytes / 1024) };
  results.push(row); console.log(JSON.stringify(row));
}
// Cascade deletes: the first tasks and documents carry the seeded comments, checklists and versions. One request at a time, as people delete.
for (const [name, ids, path] of [['delete task (cascade)', main.tasks.slice(0, 15).map((x) => x.id), 'tasks'], ['delete document (cascade)', main.documents.slice(0, 15).map((x) => x.id), 'documents']]) {
  const times = []; let count = 0; let status = 0;
  for (const id of ids) { queries = 0; const start = performance.now(); const response = await fetch(`${t.base}${ws}/${path}/${id}`, { method: 'DELETE', headers: t.headers('bench') }); await response.text(); times.push(performance.now() - start); count = queries; status = response.status; }
  times.sort((a, b) => a - b);
  const row = { name, status, medianMs: Math.round(times[7]), p90Ms: Math.round(times[13]), queries: count, kb: 0 };
  results.push(row); console.log(JSON.stringify(row));
}
// Leave the database as it was, so the next run measures the same amount of data.
await t.prisma.workspace.deleteMany({ where: { id: { in: [main.W.id, noise.W.id] } } });
writeFileSync(new URL(`./results-${label}.json`, import.meta.url), JSON.stringify({ label, scale, results }, null, 1));
await t.close();
process.exit(0);
