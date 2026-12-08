import { clerk, clerkSetup } from '@clerk/testing/playwright';
import { expect, test, type Page } from '@playwright/test';
import { sidewaysOverflow } from '../helpers';

/**
 * Hostile text: a 300-character unbroken token in every user-written field that shows on a detail screen or list row must never make
 * the page scroll sideways at 320 and 375 px. Data is seeded through the API as the signed-in person.
 */
const email = process.env.E2E_CLERK_USER_EMAIL;
const production = (process.env.E2E_CLERK_PUBLISHABLE_KEY ?? '').startsWith('pk_live_') || (process.env.E2E_CLERK_SECRET_KEY ?? '').startsWith('sk_live_');
test.skip(!email || production, 'needs E2E_CLERK_USER_EMAIL (a Clerk development user)');
test.use({ bypassCSP: true });
test.beforeAll(async () => { await clerkSetup(); });

// The API caps titles (board 80, project and database 160, task and document 200): each token is as long as the field allows, up to 300.
const long = (label: string, max = 300) => `${label}${'W'.repeat(Math.min(300, max) - label.length)}`;

async function api<T>(page: Page, method: string, path: string, body?: unknown): Promise<T> {
  return page.evaluate(async ({ method, path, body, port }) => {
    const clerk = () => (window as unknown as { Clerk?: { session?: { getToken: () => Promise<string> } } }).Clerk;
    for (let i = 0; i < 100 && !clerk()?.session; i += 1) await new Promise((resolve) => setTimeout(resolve, 100));
    const token = await clerk()!.session!.getToken();
    const response = await fetch(`http://127.0.0.1:${port}/api/v1${path}`, { method, headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
    return response.json();
  }, { method, path, body, port: process.env.E2E_API_PORT ?? '4100' }) as Promise<T>;
}

/** Projects and databases made here count against the plan caps (Free allows 5 and 3); later specs fail with 402 if they stay. */
test.afterEach(async ({ page }) => {
  try {
    await page.goto('/workspace'); // the last screen of the test may not have Clerk on it (window.Clerk undefined)
    const listed = await api<{ id: string }[] | { workspaces: { id: string }[] }>(page, 'GET', '/session/workspaces');
    const ws = `/workspaces/${(Array.isArray(listed) ? listed : listed.workspaces)[0].id}`;
    for (const project of await api<{ id: string; name: string }[]>(page, 'GET', `${ws}/projects`)) if (/^ProjectW{20,}/.test(project.name)) await api(page, 'DELETE', `${ws}/projects/${project.id}`);
    for (const database of await api<{ id: string; name: string }[]>(page, 'GET', `${ws}/databases`)) if (/^DatabaseW{20,}/.test(database.name)) await api(page, 'DELETE', `${ws}/databases/${database.id}`);
  } catch (error) { console.log(`a5 cleanup failed: ${String(error).slice(0, 200)}`); }
});

for (const [width, height] of [[320, 640], [375, 812], [1440, 900]] as const) {
  test(`a 300-character unbroken token never scrolls the page sideways at ${width}`, async ({ page }) => {
    test.setTimeout(600_000);
    await page.setViewportSize({ width, height });
    await page.goto('/sign-in'); await clerk.signIn({ page, emailAddress: email! }); await page.goto('/workspace');
    await expect(page.getByRole('link', { name: 'Inbox' }).first()).toBeVisible({ timeout: 45_000 });
    const list = await api<{ id: string }[] | { workspaces: { id: string }[] }>(page, 'GET', '/session/workspaces');
    const ws = `/workspaces/${(Array.isArray(list) ? list : list.workspaces)[0].id}`;
    const me = (await api<{ id: string }>(page, 'GET', '/session/me')).id;
    const seeded: string[] = []; const failed: string[] = [];
    const seed = async <T,>(name: string, work: () => Promise<T>) => { try { const out = await work(); seeded.push(name); return out; } catch (error) { failed.push(`${name}: ${String(error).slice(0, 160)}`); return undefined; } };

    const project = await seed('project', () => api<{ id: string }>(page, 'POST', `${ws}/projects`, { name: long('Project', 160) }));
    const task = await seed('task', () => api<{ id: string }>(page, 'POST', `${ws}/tasks`, { title: long('Task', 200), description: long('Desc'), assigneeId: me, ...(project ? { projectId: project.id } : {}) }));
    if (task) await seed('attachment', async () => {
      const name = `${long('File', 120)}.txt`;
      const file = await page.evaluate(async ({ ws, port, name }) => {
        const clerkOf = () => (window as unknown as { Clerk?: { session?: { getToken: () => Promise<string> } } }).Clerk;
        const token = await clerkOf()!.session!.getToken();
        const response = await fetch(`http://127.0.0.1:${port}/api/v1${ws}/files/upload?name=${encodeURIComponent(name)}`, { method: 'POST', body: 'plain text', headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/octet-stream', 'x-file-mime': 'text/plain' } });
        if (!response.ok) throw new Error(`upload ${response.status}`);
        return response.json() as Promise<{ id: string }>;
      }, { ws, port: process.env.E2E_API_PORT ?? '4100', name });
      return api(page, 'POST', `${ws}/files/attachments`, { fileId: file.id, taskId: task.id });
    });
    const doc = await seed('document', () => api<{ id: string }>(page, 'POST', `${ws}/documents`, { title: long('Doc', 200), content: JSON.stringify({ format: 'aven-doc-v1', blocks: [{ id: 'a', type: 'PARAGRAPH', text: long('Body') }] }) }));
    if (doc) await seed('document comment', () => api(page, 'POST', `${ws}/documents/${doc.id}/comments`, { body: long('Comment'), blockId: 'a' }));
    const board = await seed('whiteboard', () => api<{ id: string }>(page, 'POST', `${ws}/whiteboards`, { name: long('Board', 80) }));
    const database = await seed('database', () => api<{ id: string }>(page, 'POST', `${ws}/databases`, { name: long('Database', 160) }));
    if (database) await seed('database record', () => api(page, 'POST', `${ws}/databases/${database.id}/records`, { values: {}, title: long('Row', 76) }));
    const channel = await seed('channel', () => api<{ id: string }>(page, 'POST', `${ws}/channels`, { name: `c${Date.now().toString(36)}${'x'.repeat(30)}`, kind: 'CHANNEL' }));
    if (channel) await seed('message', () => api(page, 'POST', `${ws}/channels/${channel.id}/messages`, { body: long('Message') }));
    await seed('knowledge', () => api(page, 'POST', `${ws}/knowledge`, { title: long('Knowledge', 76), content: long('K') }));
    await seed('decision', () => api(page, 'POST', `${ws}/decisions`, { title: long('Decision', 76), status: 'DRAFT' }));
    await seed('event', () => api(page, 'POST', `${ws}/events`, { title: long('Event', 76), startsAt: new Date(Date.now() + 3_600_000).toISOString(), endsAt: new Date(Date.now() + 7_200_000).toISOString() }));
    expect(failed, `could not seed: ${failed.join(' | ')} (seeded: ${seeded.join(', ')})`).toEqual([]);

    const paths = ['/workspace', '/workspace/inbox', '/workspace/tasks', '/workspace/projects', '/workspace/documents', '/workspace/databases', '/workspace/messages', '/workspace/whiteboards', '/workspace/knowledge', '/workspace/decisions', '/workspace/calendar', '/workspace/search?q=WWWW', '/workspace/activity', '/workspace/members', '/workspace/files', '/workspace/settings'];
    if (project) paths.push(`/workspace/projects/${project.id}`);
    if (task) paths.push(`/workspace/tasks/${task.id}`);
    if (doc) paths.push(`/workspace/documents/${doc.id}`);
    if (board) paths.push(`/workspace/whiteboards/${board.id}`);
    if (database) paths.push(`/workspace/databases/${database.id}`);
    const problems: string[] = [];
    for (const path of paths) {
      await page.goto(path); await page.waitForLoadState('load'); await page.waitForTimeout(1500);
      const wide = await sidewaysOverflow(page);
      if (wide > 1) {
        const culprits = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('body *')].filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1 && getComputedStyle(el).position !== 'fixed' && !el.closest('nav.dock')).sort((a, b) => a.getBoundingClientRect().width - b.getBoundingClientRect().width).slice(0, 4).map((el) => `${el.tagName}.${String(el.className).slice(0, 40)}`));
        problems.push(`${path} overflows by ${wide}px: ${culprits.join(', ')}`);
      }
    }
    expect(problems).toEqual([]);
  });
}
