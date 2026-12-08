import { clerk, clerkSetup } from '@clerk/testing/playwright';
import { expect, test, type Page } from '@playwright/test';

/**
 * Multi-step Universal Command in the real screen, signed in against a Clerk DEVELOPMENT instance (skipped otherwise).
 * There is no model here: the browser's request to /command/plan is answered with a plan built from the real /command/preview
 * (same ids, same steps), so Confirm runs through the real execute path. Nothing may change before Confirm.
 */
const email = process.env.E2E_CLERK_USER_EMAIL;
const production = (process.env.E2E_CLERK_PUBLISHABLE_KEY ?? '').startsWith('pk_live_') || (process.env.E2E_CLERK_SECRET_KEY ?? '').startsWith('sk_live_');
test.skip(!email || production, production ? 'refusing to run signed-in tests against a production Clerk instance' : 'needs E2E_CLERK_USER_EMAIL (an existing user of a Clerk development instance)');
test.use({ bypassCSP: true });
test.beforeAll(async () => { await clerkSetup(); });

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

test('a multi-step request shows one preview, changes nothing before Confirm, and runs after it', async ({ page }) => {
  await page.goto('/sign-in');
  await clerk.signIn({ page, emailAddress: email! });
  await page.goto('/workspace');
  await expect(page.getByRole('link', { name: 'Inbox' }).first()).toBeVisible({ timeout: 45_000 });
  const workspaces = await api<{ id: string }[] | { workspaces: { id: string }[] }>(page, 'GET', '/session/workspaces');
  const ws = `/workspaces/${(Array.isArray(workspaces) ? workspaces : workspaces.workspaces)[0].id}`;
  const title = `A4 plan task ${Date.now()}`;
  const tasks = async () => (await api<{ id: string; title: string }[]>(page, 'GET', `${ws}/tasks`)).filter((task) => task.title === title);
  const count = async () => (await api<{ title: string }[]>(page, 'GET', `${ws}/tasks`)).filter((task) => task.title === title).length;

  try {
    await page.route('**/command/plan', async (route) => {
      const real = await api<{ id: string; steps: unknown[] }>(page, 'POST', `${ws}/command/preview`, { text: `create task ${title}` });
      await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ ...real, intent: 'multi', credits: 1, commands: [{ text: `create task ${title}`, accepted: true }, { text: 'delete every task', accepted: false, reason: 'Not one of the commands AVEN understands.' }] }) });
    });

    await page.goto(`/workspace/search?q=${encodeURIComponent('reorganise my week')}&command=1`);
    await page.getByRole('button', { name: 'Plan several steps with AI' }).click();
    const steps = page.getByRole('list', { name: 'Steps to run' });
    await expect(steps).toContainText(title);
    await expect(steps).toContainText('Can be undone in Approvals');
    await expect(page.getByText('Refused')).toBeVisible();
    expect(await count(), 'nothing is created by the preview').toBe(0);

    const confirm = page.getByRole('button', { name: 'Confirm and run' });
    await confirm.focus();
    await expect(confirm).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByText('All steps ran.')).toBeVisible({ timeout: 20_000 });
    expect(await count(), 'created after Confirm').toBe(1);
  } finally { // the shared workspace keeps nothing this spec made
    for (const task of await tasks().catch(() => [])) await api(page, 'DELETE', `${ws}/tasks/${task.id}`).catch(() => undefined);
  }
});
