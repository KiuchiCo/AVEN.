import { clerk, clerkSetup } from '@clerk/testing/playwright';
import { expect, test, type Page } from '@playwright/test';
import { sidewaysOverflow } from '../helpers';

/**
 * Agent 2: the Content-Security-Policy is ENFORCED here (no bypassCSP), so a blocked script, style, font or frame is a failure, and hostile text stored in
 * every kind of content must be shown as text: no script runs, no dialog opens, nothing breaks the layout. Signed in against a Clerk development
 * instance, skipped otherwise (same rules as authenticated.spec.ts).
 */
const email = process.env.E2E_CLERK_USER_EMAIL;
const production = (process.env.E2E_CLERK_PUBLISHABLE_KEY ?? '').startsWith('pk_live_') || (process.env.E2E_CLERK_SECRET_KEY ?? '').startsWith('sk_live_');
test.use({ viewport: { width: 1440, height: 900 } });

const PAYLOAD = '"><img src=x onerror="window.__xss=1;alert(1)"><script>window.__xss=2;alert(2)</script><svg onload="window.__xss=3"><a href="javascript:window.__xss=4">click</a>';
const LONG = `${'W'.repeat(400)} ${PAYLOAD}`;

/** Collects every CSP violation and console error of a page, and fails on any dialog. */
function watch(page: Page) {
  const problems: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error' && /Content Security Policy|Refused to/i.test(message.text())) problems.push(`console: ${message.text().slice(0, 200)}`); });
  page.on('pageerror', (error) => { if (/Content Security Policy/i.test(error.message)) problems.push(`pageerror: ${error.message.slice(0, 200)}`); });
  page.on('dialog', async (dialog) => { problems.push(`DIALOG: ${dialog.message()}`); await dialog.dismiss(); });
  void page.addInitScript(() => { document.addEventListener('securitypolicyviolation', (event) => { ((window as unknown as { __csp?: string[] }).__csp ??= []).push(`${event.violatedDirective} ${event.blockedURI}`); }); });
  return problems;
}
const violations = (page: Page) => page.evaluate(() => (window as unknown as { __csp?: string[] }).__csp ?? []);
const executed = (page: Page) => page.evaluate(() => (window as unknown as { __xss?: number }).__xss ?? null);

async function api<T>(page: Page, method: string, path: string, body?: unknown): Promise<T> {
  return page.evaluate(async ({ method, path, body, port }) => {
    const clerkOf = () => (window as unknown as { Clerk?: { session?: { getToken: () => Promise<string> } } }).Clerk;
    for (let i = 0; i < 100 && !clerkOf()?.session; i += 1) await new Promise((resolve) => setTimeout(resolve, 100));
    const token = await clerkOf()!.session!.getToken();
    const response = await fetch(`http://127.0.0.1:${port}/api/v1${path}`, { method, headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
    return response.json();
  }, { method, path, body, port: process.env.E2E_API_PORT ?? '4100' }) as Promise<T>;
}

test.describe('public pages run under the enforced policy', () => {
  for (const path of ['/', '/pricing', '/help', '/faq', '/sign-in', '/about', '/contact', '/security', '/features/tasks', '/product', '/integrations', '/enterprise', '/teams', '/legal/privacy', '/legal/terms']) {
    test(`${path}: no policy violation`, async ({ page }) => {
      const problems = watch(page);
      const response = await page.goto(path); expect(response?.status()).toBeLessThan(400);
      await page.waitForLoadState('load'); await page.waitForTimeout(2000);
      expect([...problems, ...(await violations(page))]).toEqual([]);
    });
  }
});

test.describe('signed in: pages run under the enforced policy, and hostile text stays text', () => {
  test.skip(!email || production, 'needs E2E_CLERK_USER_EMAIL (a Clerk development instance user)');
  test.beforeAll(async () => { await clerkSetup(); });
  const ids: Record<string, string> = {};
  let ws = '';

  test('seed hostile content in every kind of content', async ({ page }) => {
    await page.goto('/sign-in'); await clerk.signIn({ page, emailAddress: email! });
    await page.goto('/workspace'); await page.waitForFunction(() => Boolean((window as unknown as { Clerk?: { session?: unknown } }).Clerk?.session), undefined, { timeout: 45_000 }); // not tied to a link label, so the page language does not matter
    const list = await api<{ id: string }[] | { workspaces: { id: string }[] }>(page, 'GET', '/session/workspaces');
    ws = `/workspaces/${(Array.isArray(list) ? list : list.workspaces)[0].id}`;
    ids.project = (await api<{ id: string }>(page, 'POST', `${ws}/projects`, { name: `P ${PAYLOAD}`.slice(0, 160) })).id;
    ids.task = (await api<{ id: string }>(page, 'POST', `${ws}/tasks`, { title: `T ${PAYLOAD}`.slice(0, 200), description: PAYLOAD, projectId: ids.project })).id;
    await api(page, 'POST', `${ws}/tasks/${ids.task}/collaboration/comments`, { body: PAYLOAD });
    ids.document = (await api<{ id: string }>(page, 'POST', `${ws}/documents`, { title: `D ${PAYLOAD}`.slice(0, 200), content: JSON.stringify({ format: 'aven-doc-v1', blocks: [{ id: 'a', type: 'PARAGRAPH', text: PAYLOAD }, { id: 'b', type: 'HEADING_2', text: PAYLOAD }, { id: 'c', type: 'BOOKMARK', text: PAYLOAD, url: 'javascript:window.__xss=5' }] }) })).id;
    ids.board = (await api<{ id: string }>(page, 'POST', `${ws}/whiteboards`, { name: `B ${PAYLOAD}`.slice(0, 120), elements: [{ id: 'n1', type: 'sticky', x: 20, y: 20, w: 200, h: 120, color: 'amber', text: PAYLOAD }, { id: 't1', type: 'text', x: 20, y: 200, w: 300, h: 60, color: 'ivory', text: LONG.slice(0, 1500) }] })).id;
    const channels = await api<{ id: string }[] | { channels: { id: string }[] }>(page, 'GET', `${ws}/channels`);
    const channel = (Array.isArray(channels) ? channels : channels.channels)[0];
    if (channel) await api(page, 'POST', `${ws}/channels/${channel.id}/messages`, { body: PAYLOAD });
    await page.evaluate(async ({ ws, port, payload }) => {
      const clerkOf = () => (window as unknown as { Clerk?: { session?: { getToken: () => Promise<string> } } }).Clerk;
      const token = await clerkOf()!.session!.getToken();
      await fetch(`http://127.0.0.1:${port}/api/v1${ws}/files/upload?name=${encodeURIComponent(`${payload.replace(/[\\/]/g, '_')}.txt`.slice(0, 120))}`, { method: 'POST', body: 'plain text', headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/octet-stream', 'x-file-mime': 'text/plain' } });
    }, { ws, port: process.env.E2E_API_PORT ?? '4100', payload: PAYLOAD });
  });

  const screens = (): string[] => ['/workspace', '/workspace/tasks', `/workspace/tasks/${ids.task}`, '/workspace/projects', `/workspace/projects/${ids.project}`, '/workspace/documents', `/workspace/documents/${ids.document}`, '/workspace/whiteboards', `/workspace/whiteboards/${ids.board}`, '/workspace/messages', '/workspace/files', '/workspace/search?q=img', '/help'];
  for (const index of Array.from({ length: 13 }, (_, i) => i)) {
    test(`screen ${index + 1}: no policy violation, nothing executes, no sideways overflow`, async ({ page }) => {
      const problems = watch(page);
      await page.goto('/sign-in'); await clerk.signIn({ page, emailAddress: email! });
      const path = screens()[index];
      const response = await page.goto(path); expect(response?.status(), path).toBeLessThan(400);
      await page.waitForLoadState('load'); await page.waitForTimeout(2500);
      expect(await executed(page), `${path}: a script ran`).toBeNull();
      expect(await sidewaysOverflow(page), `${path}: sideways overflow`).toBeLessThanOrEqual(1);
      expect([...problems, ...(await violations(page))], path).toEqual([]);
    });
  }

  test('clean up the seeded content', async ({ page }) => {
    await page.goto('/sign-in'); await clerk.signIn({ page, emailAddress: email! }); await page.goto('/workspace');
    // finds what the seed made by its marker, not by ids kept in this worker, so it also cleans up after a failed screen, a restarted worker or a half-finished seed
    await page.waitForFunction(() => Boolean((window as unknown as { Clerk?: { session?: unknown } }).Clerk?.session), undefined, { timeout: 45_000 });
    const list = await api<{ id: string }[] | { workspaces: { id: string }[] }>(page, 'GET', '/session/workspaces');
    const base = `/workspaces/${(Array.isArray(list) ? list : list.workspaces)[0].id}`;
    const mine = async (path: string) => {
      const body = await api<unknown>(page, 'GET', `${base}${path}`).catch(() => []);
      const rows = Array.isArray(body) ? body : (Object.values(body as object).find(Array.isArray) as unknown[] | undefined) ?? [];
      return (rows as { id: string }[]).filter((row) => JSON.stringify(row).includes('window.__xss=1'));
    };
    const gone: Record<string, number> = {};
    for (const [kind, path] of [['whiteboards', '/whiteboards'], ['documents', '/documents'], ['tasks', '/tasks'], ['projects', '/projects']] as const) {
      const rows = await mine(path); gone[kind] = rows.length;
      for (const row of rows) await api(page, 'DELETE', `${base}${path}/${row.id}`);
    }
    for (const file of await mine('/files')) { await api(page, 'DELETE', `${base}/files/${file.id}`); await api(page, 'DELETE', `${base}/files/${file.id}/permanent`).catch(() => undefined); }
    const channels = await api<{ id: string }[] | { channels: { id: string }[] }>(page, 'GET', `${base}/channels`);
    for (const channel of Array.isArray(channels) ? channels : channels.channels) for (const message of await mine(`/channels/${channel.id}/messages`)) await api(page, 'DELETE', `${base}/channels/${channel.id}/messages/${message.id}`).catch(() => undefined);
    for (const [kind, path] of [['whiteboards', '/whiteboards'], ['documents', '/documents'], ['tasks', '/tasks'], ['projects', '/projects'], ['files', '/files']] as const) expect(await mine(path), `${kind} left behind (deleted ${gone[kind] ?? 0})`).toEqual([]);
  });
});
