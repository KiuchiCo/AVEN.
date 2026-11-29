/**
 * Scale benchmark on the isolated integration database (never production): one workspace grows to 1k, 5k, 10k, 25k and 50k
 * tasks and database records, and at each size the busiest task requests and record searches are timed (median of 7, after
 * 2 warm-ups), with database queries counted. Measured as an ordinary member (not an admin), so the team-only visibility
 * rule is part of every query. Run: INTEGRATION_DATABASE_URL=… node test/perf/scale-bench.mjs <label>
 * Writes test/perf/scale-<label>.json and removes its workspaces afterwards.
 */
import { writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { boot } from '../integration/harness.mjs';

const label = process.argv[2] ?? 'run';
const sizes = (process.env.SCALE_SIZES ?? '1000,5000,10000,25000,50000').split(',').map(Number);
const t = await boot();
let queries = 0; let slow = []; t.prisma.$on('query', (event) => { queries += 1; slow.push([Number(event.duration), event.query.replace(/\s+/g, ' ').slice(0, 90)]); });
const day = 86_400_000;
const chunked = async (model, rows, size = 2500) => { for (let i = 0; i < rows.length; i += size) await t.prisma[model].createMany({ data: rows.slice(i, i + size) }); };

// Leftovers of a crashed run would change the amount of data measured.
await t.prisma.workspace.deleteMany({ where: { name: { startsWith: 'Scale ' } } });
await t.user('sc-own'); await t.user('sc-mem');
const W = await t.workspace('sc-own', 'Scale'); const ws = `/workspaces/${W.id}`;
await t.plan(W.id, 'PRO'); const member = await t.member(W.id, 'sc-mem', 'MEMBER');
const owner = (await t.prisma.workspaceMember.findFirst({ where: { workspaceId: W.id, role: 'OWNER' }, select: { userId: true } })).userId;
const projects = Array.from({ length: 20 }, (_, i) => ({ id: randomUUID(), workspaceId: W.id, createdById: owner, name: `Project ${i}`, status: 'IN_PROGRESS', visibility: i === 0 ? 'TEAM' : 'WORKSPACE', updatedAt: new Date() }));
await chunked('project', projects);
const database = await t.prisma.workspaceDatabase.create({ data: { workspaceId: W.id, name: 'Leads', updatedAt: new Date() } });

const statuses = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'COMPLETED', 'CANCELLED'];
const today = new Date().toISOString().slice(0, 10); const weekEnd = new Date(Date.now() + 7 * day).toISOString().slice(0, 10);
let tasksSoFar = 0; let recordsSoFar = 0;
async function growTo(size) {
  const tasks = Array.from({ length: size - tasksSoFar }, (_, k) => { const i = tasksSoFar + k; return { workspaceId: W.id, createdById: owner, assigneeId: i % 2 ? member.userId : owner, projectId: i % 5 ? projects[i % 20].id : null, title: `Task ${i} prepare the quarterly launch materials`, status: statuses[i % 5], priority: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'][i % 4], dueAt: new Date(Date.now() + ((i % 60) - 20) * day), labels: i % 3 ? ['launch'] : [], updatedAt: new Date() }; });
  await chunked('task', tasks);
  // The oldest record carries the rare word, so a search that only looks at recent records misses it.
  const records = Array.from({ length: size - recordsSoFar }, (_, k) => { const i = recordsSoFar + k; return { workspaceId: W.id, databaseId: database.id, values: { name: i === 0 ? 'Zebracorn Holdings' : `Lead ${i}`, stage: ['New', 'Qualified', 'Won'][i % 3], notes: 'Met at the launch event; follow up about pricing.' }, updatedAt: i === 0 ? new Date('2020-01-01T00:00:00Z') : new Date(Date.now() - i * 1000) }; });
  await chunked('databaseRecord', records);
  tasksSoFar = size; recordsSoFar = size;
  await t.prisma.$executeRawUnsafe('VACUUM (ANALYZE) tasks, database_records');
}

async function time(path) {
  for (let i = 0; i < 2; i += 1) await (await fetch(`${t.base}${path}`, { headers: t.headers('sc-mem') })).text();
  const runs = []; let kb = 0; let count = 0; let status = 0; let body = '';
  for (let i = 0; i < 7; i += 1) {
    queries = 0; slow = []; const start = performance.now();
    const response = await fetch(`${t.base}${path}`, { headers: t.headers('sc-mem') }); body = await response.text();
    runs.push(performance.now() - start); kb = body.length / 1024; count = queries; status = response.status;
  }
  runs.sort((a, b) => a - b);
  const slowest = slow.sort((a, b) => b[0] - a[0]).slice(0, 2).map(([ms, sql]) => `${ms}ms ${sql}`);
  return { status, medianMs: Math.round(runs[3] * 10) / 10, p90Ms: Math.round(runs[6] * 10) / 10, queries: count, kb: Math.round(kb), slowest, body };
}

const results = [];
for (const size of sizes) {
  const started = Date.now(); await growTo(size); console.error(`grew to ${size} in ${Math.round((Date.now() - started) / 1000)} s`);
  const checks = [
    ['my tasks (old: summary of every task)', `${ws}/tasks?view=summary`],
    ['my tasks (overview)', `${ws}/tasks/overview?today=${today}&weekEnd=${weekEnd}`],
    ['my tasks (overview, board)', `${ws}/tasks/overview?today=${today}&weekEnd=${weekEnd}&board=true`],
    ['my tasks (overview, search)', `${ws}/tasks/overview?today=${today}&weekEnd=${weekEnd}&q=quarterly`],
    ['analytics', `${ws}/analytics`],
    ['search: common word', `${ws}/search?q=lead`],
    ['search: rare word in the oldest record', `${ws}/search?q=zebracorn`],
    ['search: no match', `${ws}/search?q=qqxzv`],
  ];
  for (const [name, path] of checks) {
    const { body, ...row } = await time(path);
    const extra = name.startsWith('search') ? { records: (JSON.parse(body).results ?? []).filter((r) => r.type === 'Record').length } : {};
    const result = { size, name, ...row, ...extra }; results.push(result); console.log(JSON.stringify(result));
  }
}
writeFileSync(new URL(`./scale-${label}.json`, import.meta.url), JSON.stringify({ label, sizes, results }, null, 1));
if (process.env.SCALE_KEEP !== '1') await t.prisma.workspace.deleteMany({ where: { id: W.id } }); // SCALE_KEEP=1 leaves the data for EXPLAIN (removed by the next run)
await t.close();
process.exit(0);
