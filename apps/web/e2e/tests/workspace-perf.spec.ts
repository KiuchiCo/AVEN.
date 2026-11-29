import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { clerk, clerkSetup } from '@clerk/testing/playwright';
import { expect, test, type Page, type Request } from '@playwright/test';

/**
 * Signed-in performance of the workspace in real Chrome, against the throwaway e2e database seeded with a large workspace.
 * Opt-in (it measures, it does not assert speed): run with a production build so the numbers mean something:
 *
 *   E2E_PERF=1 E2E_WEB_PROD=1 E2E_PERF_TASKS=5000 E2E_PERF_LABEL=before npm run test:e2e --workspace @aven/web -- workspace-perf.spec.ts
 *
 * Writes e2e/perf/workspace-<label>.json: per screen the median of three loads (API done, LCP, blocking time, DOM size, JS heap,
 * API requests and bytes), plus timed interactions. Signs in with a Clerk testing ticket, exactly as authenticated.spec.ts does.
 */
const email = process.env.E2E_CLERK_USER_EMAIL;
const production = (process.env.E2E_CLERK_PUBLISHABLE_KEY ?? '').startsWith('pk_live_') || (process.env.E2E_CLERK_SECRET_KEY ?? '').startsWith('sk_live_');
test.skip(process.env.E2E_PERF !== '1' || !email || production, 'performance run: set E2E_PERF=1 (needs a Clerk development test user)');
test.use({ bypassCSP: true, viewport: { width: 1440, height: 900 } });
test.describe.configure({ mode: 'serial' });
test.setTimeout(1_800_000);

const TASKS = Number(process.env.E2E_PERF_TASKS ?? 5000);
const RUNS = 3;
const apiBase = `http://127.0.0.1:${process.env.E2E_API_PORT ?? '4100'}/api/v1`;
const { Client } = createRequire(`${process.cwd()}/../api/package.json`)('pg') as typeof import('pg');
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/** Fills the signed-in person's workspace with a realistic large dataset (direct SQL into the throwaway database only). */
async function seed(): Promise<Record<string, string>> {
  const db = new Client({ connectionString: process.env.E2E_DATABASE_URL }); await db.connect();
  try {
    const { rows: [who] } = await db.query(`SELECT u.id AS "userId", m."workspaceId" FROM users u JOIN workspace_members m ON m."userId" = u.id WHERE lower(u.email) = lower($1) ORDER BY m."createdAt" LIMIT 1`, [email]);
    if (!who) throw new Error('the signed-in user has no workspace yet');
    const W = who.workspaceId; const U = who.userId;
    await db.query('BEGIN');
    await db.query(`INSERT INTO subscriptions (id, "workspaceId", "planKey", status, seats, "updatedAt") VALUES (gen_random_uuid(), $1, 'PRO', 'ACTIVE', 1, now()) ON CONFLICT ("workspaceId") DO UPDATE SET "planKey" = 'PRO', status = 'ACTIVE'`, [W]);
    await db.query(`INSERT INTO projects (id, "workspaceId", "createdById", name, status, "dueAt", "updatedAt") SELECT gen_random_uuid(), $1, $2, 'Perf project ' || lpad(g::text, 2, '0'), 'IN_PROGRESS', now() + (g || ' days')::interval, now() FROM generate_series(1, 20) g`, [W, U]);
    await db.query(`INSERT INTO project_milestones (id, "workspaceId", "projectId", title, "dueAt", "updatedAt") SELECT gen_random_uuid(), $1, p.id, 'Milestone ' || g, now() + (g * 7 || ' days')::interval, now() FROM projects p, generate_series(1, 5) g WHERE p."workspaceId" = $1`, [W]);
    await db.query(`WITH p AS (SELECT id, row_number() OVER (ORDER BY name) - 1 AS n FROM projects WHERE "workspaceId" = $1)
      INSERT INTO tasks (id, "workspaceId", "createdById", "assigneeId", "projectId", title, description, status, priority, "dueAt", labels, "updatedAt")
      SELECT gen_random_uuid(), $1, $2, CASE WHEN g % 2 = 0 THEN $2::uuid END, CASE WHEN g % 5 <> 0 THEN (SELECT id FROM p WHERE n = g % 20) END,
        'Task ' || g || ' prepare the quarterly launch materials', CASE WHEN g % 4 = 0 THEN repeat('Background, decisions and the acceptance criteria for this piece of work. ', 6) END,
        (ARRAY['TODO','IN_PROGRESS','IN_REVIEW','COMPLETED','CANCELLED'])[1 + g % 5]::"TaskStatus", (ARRAY['LOW','MEDIUM','HIGH','URGENT'])[1 + g % 4]::"TaskPriority",
        now() + (((g % 60) - 20) || ' days')::interval, CASE WHEN g % 3 <> 0 THEN ARRAY['launch'] ELSE ARRAY[]::text[] END, now() - (g || ' minutes')::interval
      FROM generate_series(1, $3::int) g`, [W, U, TASKS]);
    await db.query(`INSERT INTO task_comments (id, "workspaceId", "taskId", "authorId", body, "updatedAt") SELECT gen_random_uuid(), $1, t.id, $2, 'Comment ' || g || ' on the plan', now() FROM (SELECT id FROM tasks WHERE "workspaceId" = $1 ORDER BY "updatedAt" DESC LIMIT 200) t, generate_series(1, 10) g`, [W, U]);
    await db.query(`INSERT INTO task_checklist_items (id, "workspaceId", "taskId", "createdById", title, position, "updatedAt") SELECT gen_random_uuid(), $1, t.id, $2, 'Step ' || g, g, now() FROM (SELECT id FROM tasks WHERE "workspaceId" = $1 ORDER BY "updatedAt" DESC LIMIT 200) t, generate_series(1, 5) g`, [W, U]);
    const body = JSON.stringify({ format: 'aven-doc-v1', blocks: Array.from({ length: 40 }, (_, i) => ({ id: `b${i}`, type: i % 10 === 0 ? 'HEADING_2' : 'PARAGRAPH', text: 'The launch plan covers budget, venue, press and the run of show for the day. '.repeat(3) })) });
    await db.query(`INSERT INTO documents (id, "workspaceId", "createdById", title, content, "updatedAt") SELECT gen_random_uuid(), $1, $2, 'Launch plan ' || g, $3, now() - (g || ' minutes')::interval FROM generate_series(1, 300) g`, [W, U, body]);
    await db.query(`INSERT INTO calendar_events (id, "workspaceId", title, "startsAt", "endsAt", "updatedAt") SELECT gen_random_uuid(), $1, 'Meeting ' || g, date_trunc('hour', now()) + (((g % 90) - 30) || ' days')::interval, date_trunc('hour', now()) + (((g % 90) - 30) || ' days')::interval + interval '1 hour', now() FROM generate_series(1, 500) g`, [W]);
    await db.query(`INSERT INTO knowledge_items (id, "workspaceId", "createdById", title, content, "updatedAt") SELECT gen_random_uuid(), $1, $2, 'Reference ' || g, 'How we run launches and refunds within 14 days. ' || repeat('Detail. ', 40), now() FROM generate_series(1, 300) g`, [W, U]);
    const { rows: [database] } = await db.query(`INSERT INTO workspace_databases (id, "workspaceId", name, "updatedAt") VALUES (gen_random_uuid(), $1, 'Leads', now()) RETURNING id`, [W]);
    await db.query(`INSERT INTO database_records (id, "workspaceId", "databaseId", values, "updatedAt") SELECT gen_random_uuid(), $1, $2, jsonb_build_object('name', 'Lead ' || g), now() - (g || ' seconds')::interval FROM generate_series(1, 2000) g`, [W, database.id]);
    await db.query('COMMIT'); await db.query('ANALYZE');
    const pick = async (sql: string) => (await db.query(sql, [W])).rows[0]?.id as string;
    return {
      workspace: W, database: database.id,
      project: await pick(`SELECT id FROM projects WHERE "workspaceId" = $1 AND name LIKE 'Perf project%' ORDER BY name LIMIT 1`),
      task: await pick(`SELECT t.id FROM tasks t JOIN task_comments c ON c."taskId" = t.id WHERE t."workspaceId" = $1 AND t."projectId" IS NOT NULL LIMIT 1`),
      document: await pick(`SELECT id FROM documents WHERE "workspaceId" = $1 AND title LIKE 'Launch plan %' ORDER BY "updatedAt" DESC LIMIT 1`),
    };
  } catch (error) { await db.query('ROLLBACK').catch(() => undefined); throw error; } finally { await db.end(); }
}

/** Observers for paint, layout shift, long tasks and input latency, installed before any page script runs. */
const observe = () => {
  const m = { lcp: 0, cls: 0, tbt: 0, longTasks: 0, events: [] as { name: string; duration: number }[] };
  (window as unknown as { __perf: typeof m }).__perf = m;
  new PerformanceObserver((list) => { for (const e of list.getEntries()) m.lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver((list) => { for (const e of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) if (!e.hadRecentInput) m.cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
  new PerformanceObserver((list) => { for (const e of list.getEntries()) { m.longTasks += 1; m.tbt += Math.max(0, e.duration - 50); } }).observe({ type: 'longtask', buffered: true });
  new PerformanceObserver((list) => { for (const e of list.getEntries()) m.events.push({ name: e.name, duration: e.duration }); }).observe({ type: 'event', durationThreshold: 16, buffered: true } as PerformanceObserverInit);
};

type Api = { url: string; ms: number; wireKb: number; kb: number; end: number };
/** Records every API call the page makes; `settled` waits until none has been in flight for a second. */
function trackApi(page: Page) {
  const calls: Api[] = []; let inFlight = 0; let last = Date.now(); let prefetches = 0;
  const started = new Map<Request, number>();
  page.on('request', (r) => {
    if (r.url().includes('_rsc=')) prefetches += 1; // Next route payloads: link prefetches and client navigations
    if (r.url().startsWith(apiBase) && !/\/stream(\?|$)/.test(r.url())) { inFlight += 1; started.set(r, Date.now()); last = Date.now(); } // live streams stay open by design
  });
  const done = async (r: Request) => {
    if (!started.has(r)) return;
    const begin = started.get(r)!; started.delete(r);
    try {
      const sizes = await r.sizes(); const body = await r.response().then((res) => res?.body()).catch(() => undefined);
      calls.push({ url: r.url().slice(apiBase.length).replace(/[0-9a-f-]{36}/g, ':id'), ms: Date.now() - begin, wireKb: sizes.responseBodySize / 1024, kb: (body?.length ?? 0) / 1024, end: Date.now() });
    } catch { /* the page went away */ }
    inFlight -= 1; last = Date.now();
  };
  page.on('requestfinished', (r) => void done(r)); page.on('requestfailed', (r) => void done(r));
  return {
    calls,
    get prefetches() { return prefetches; },
    reset() { calls.length = 0; prefetches = 0; },
    /** Waits for the first API call (screens fetch after Clerk has loaded, which takes a moment), then until none has been in flight for a second. */
    async settled(limit = 45_000, waitForFirst = true) {
      const until = Date.now() + limit; const firstBy = waitForFirst ? Date.now() + 15_000 : 0;
      while (Date.now() < firstBy && calls.length === 0 && inFlight === 0) await page.waitForTimeout(100);
      while (Date.now() < until && (inFlight > 0 || Date.now() - last < 1000)) await page.waitForTimeout(100);
    },
  };
}

async function snapshot(page: Page) {
  return page.evaluate(() => {
    const m = (window as unknown as { __perf: { lcp: number; cls: number; tbt: number; longTasks: number; events: { duration: number }[] } }).__perf;
    const memory = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
    const js = performance.getEntriesByType('resource').filter((e) => /\.js(\?|$)/.test(e.name)).reduce((sum, e) => sum + ((e as PerformanceResourceTiming).transferSize || 0), 0);
    return { lcp: m.lcp, cls: m.cls, tbt: m.tbt, longTasks: m.longTasks, maxEvent: Math.max(0, ...m.events.map((e) => e.duration)), dom: document.getElementsByTagName('*').length, heapMb: (memory?.usedJSHeapSize ?? 0) / 1048576, jsKb: js / 1024 };
  });
}

const results: Record<string, unknown> = { label: process.env.E2E_PERF_LABEL ?? 'run', tasks: TASKS, runs: RUNS, screens: {}, interactions: {} };
let ids: Record<string, string> = {};

test.beforeAll(async () => { await clerkSetup(); });
test.afterAll(() => { writeFileSync(`${process.cwd()}/e2e/perf/workspace-${results.label}.json`, JSON.stringify(results, null, 1)); });

async function signIn(page: Page) {
  await page.goto('/sign-in'); await clerk.signIn({ page, emailAddress: email! });
  await page.goto('/workspace'); await expect(page.getByRole('link', { name: 'Inbox' }).first()).toBeVisible({ timeout: 60_000 });
}

test('signed-in screens and interactions with a large workspace', async ({ page }) => {
  await page.addInitScript(observe);
  await signIn(page);
  ids = await seed();
  const api = trackApi(page);
  if (process.env.E2E_PERF_DEBUG === '1') { // prints what the page requests, to check the measurement sees the API calls
    const seen: string[] = []; page.on('request', (r) => seen.push(`${r.resourceType()} ${r.url().slice(0, 90)}`));
    await page.goto('/workspace/tasks', { waitUntil: 'load' }); await page.waitForTimeout(8000);
    console.log(seen.filter((line) => !line.includes('/_next/static')).join('\n')); console.log('dom', await page.evaluate(() => document.getElementsByTagName('*').length));
    return;
  }
  const screens: [string, string][] = [
    ['home', '/workspace'], ['my tasks', '/workspace/tasks'], ['projects', '/workspace/projects'], ['project', `/workspace/projects/${ids.project}`],
    ['task detail', `/workspace/tasks/${ids.task}`], ['documents', '/workspace/documents'], ['document editor', `/workspace/documents/${ids.document}`],
    ['databases', '/workspace/databases'], ['calendar', '/workspace/calendar'], ['knowledge', '/workspace/knowledge'], ['search', '/workspace/search?q=launch'],
    ['inbox', '/workspace/inbox'], ['activity', '/workspace/activity'], ['messages', '/workspace/messages'], ['whiteboards', '/workspace/whiteboards'],
    ['automations', '/workspace/automations'], ['intelligence', '/workspace/intelligence'], ['analytics', '/workspace/analytics'], ['members', '/workspace/members'], ['settings', '/workspace/settings'],
  ];
  for (const [name, path] of screens) {
    const runs: (Awaited<ReturnType<typeof snapshot>> & { apiDone: number; prefetches: number; requests: number; apiKb: number; apiWireKb: number; slowest: string[] })[] = [];
    for (let i = 0; i < RUNS; i += 1) {
      api.reset(); const start = Date.now();
      await page.goto(path, { waitUntil: 'load' }); await api.settled();
      const shot = await snapshot(page);
      const apiDone = Math.max(0, ...api.calls.map((c) => c.end - start));
      runs.push({ ...shot, apiDone, prefetches: api.prefetches, requests: api.calls.length, apiKb: api.calls.reduce((s, c) => s + c.kb, 0), apiWireKb: api.calls.reduce((s, c) => s + c.wireKb, 0), slowest: [...api.calls].sort((a, b) => b.ms - a.ms).slice(0, 3).map((c) => `${c.url} ${c.ms}ms ${Math.round(c.kb)}KB`) });
    }
    const keys = ['apiDone', 'lcp', 'cls', 'tbt', 'longTasks', 'dom', 'heapMb', 'jsKb', 'requests', 'apiKb', 'apiWireKb', 'prefetches'] as const;
    const row = Object.fromEntries(keys.map((k) => [k, Math.round(median(runs.map((r) => r[k] as number)) * 100) / 100]));
    (results.screens as Record<string, unknown>)[name] = { ...row, slowest: runs[runs.length - 1].slowest };
    console.log(name.padEnd(16), JSON.stringify(row));
  }

  // Interactions, each measured three times from a fresh load: input latency (Event Timing) and how long until the API work they cause is done.
  const interaction = async (name: string, path: string, act: () => Promise<void>) => {
    const runs: { done: number; maxEvent: number; requests: number; apiKb: number; slowest: string[] }[] = [];
    for (let i = 0; i < RUNS; i += 1) {
      await page.goto(path, { waitUntil: 'load' }); await api.settled();
      await page.evaluate(() => { (window as unknown as { __perf: { events: unknown[] } }).__perf.events.length = 0; });
      api.reset(); const start = Date.now();
      await act(); await page.waitForTimeout(150); await api.settled(45_000, false);
      const shot = await snapshot(page);
      runs.push({ done: Math.max(Date.now() - start - 1150, 0), maxEvent: shot.maxEvent, requests: api.calls.length + api.prefetches, apiKb: api.calls.reduce((s, c) => s + c.kb, 0), slowest: [...api.calls].sort((a, b) => b.ms - a.ms).slice(0, 3).map((c) => `${c.url} ${c.ms}ms ${Math.round(c.kb)}KB @${c.end - start}ms`) });
    }
    const row = { doneMs: median(runs.map((r) => r.done)), inputLatencyMs: median(runs.map((r) => r.maxEvent)), requests: median(runs.map((r) => r.requests)), apiKb: Math.round(median(runs.map((r) => r.apiKb))), slowest: runs[runs.length - 1].slowest };
    (results.interactions as Record<string, unknown>)[name] = row; console.log(name.padEnd(26), JSON.stringify(row));
  };
  const search = () => page.locator('.task-toolbar__search input');
  await interaction('my tasks: type a search', '/workspace/tasks', async () => { await search().click(); await search().pressSequentially('Task 42', { delay: 60 }); });
  await interaction('my tasks: complete a task', '/workspace/tasks', async () => { await page.locator('.rd-taskrow input.rd-check').first().click(); });
  await interaction('my tasks: open a task', '/workspace/tasks', async () => { await page.locator('.rd-taskrow h4 a').first().click(); await page.waitForURL(/\/workspace\/tasks\/[0-9a-f-]{36}/); });
  await interaction('board view: switch', '/workspace/tasks', async () => { await page.locator('.rd-viewswitch button').nth(1).click(); await page.locator('.pw-board').waitFor(); });
  await interaction('sidebar: go to calendar', '/workspace/tasks', async () => { await page.getByRole('link', { name: 'Calendar' }).first().click(); await page.waitForURL(/\/workspace\/calendar/); });
  await interaction('sidebar: go to projects', '/workspace', async () => { await page.getByRole('link', { name: 'Projects' }).first().click(); await page.waitForURL(/\/workspace\/projects/); });

  // A phone-sized window for the heaviest screens.
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [name, path] of [['my tasks (phone)', '/workspace/tasks'], ['project (phone)', `/workspace/projects/${ids.project}`], ['home (phone)', '/workspace']] as const) {
    const runs: (Awaited<ReturnType<typeof snapshot>> & { apiDone: number })[] = [];
    for (let i = 0; i < RUNS; i += 1) { api.reset(); const start = Date.now(); await page.goto(path, { waitUntil: 'load' }); await api.settled(); runs.push({ ...(await snapshot(page)), apiDone: Math.max(0, ...api.calls.map((c) => c.end - start)) }); }
    const row = { apiDone: median(runs.map((r) => r.apiDone)), tbt: Math.round(median(runs.map((r) => r.tbt))), dom: median(runs.map((r) => r.dom)), heapMb: Math.round(median(runs.map((r) => r.heapMb))) };
    (results.screens as Record<string, unknown>)[name] = row; console.log(name.padEnd(16), JSON.stringify(row));
  }
});
