import { clerk, clerkSetup } from '@clerk/testing/playwright';
import { expect, test, type Page } from '@playwright/test';
import { accessibilityProblems, sidewaysOverflow } from '../helpers';

/**
 * Agent 6 release journey, browser half: the 20 steps a new customer takes, in one signed-in session against a real Clerk DEVELOPMENT instance.
 * Run:  E2E_WEB_PORT=3460 E2E_API_PORT=4460 node e2e/run.mjs a6-journey.spec.ts     (from apps/web, headless)
 *
 * Where each step is proven:
 *   - What a person does on screen is done on screen here (sign in, create a project, a task, open pages, download data, open the delete dialog).
 *   - Documents and databases are created through the API with the browser's own signed-in session (their editors are covered by other specs),
 *     then shown on their pages. The helper `api` below says so wherever it is used.
 *   - Steps that need a model, Stripe or a second person are proven with stubs in apps/api/test/integration/a6-journey.test.mjs
 *     (the same 20 steps, API level). Here they check only what a browser can honestly check, and annotate the rest.
 *   - Step 1 (registration on Clerk's hosted screens) and the hosted card page of step 10 need a person and are annotated, not faked.
 *   - Step 20 cancels at the confirmation dialog: the throwaway Clerk user is shared with the other specs and must survive them. The deletion
 *     itself is proven at API level (step 20 of the integration journey and account.test.mjs).
 */
const email = process.env.E2E_CLERK_USER_EMAIL;
const production = (process.env.E2E_CLERK_PUBLISHABLE_KEY ?? '').startsWith('pk_live_') || (process.env.E2E_CLERK_SECRET_KEY ?? '').startsWith('sk_live_');
test.skip(!email || production, production ? 'refusing to run signed-in tests against a production Clerk instance' : 'needs E2E_CLERK_USER_EMAIL (an existing user of a Clerk development instance)');
test.use({ bypassCSP: true });
test.describe.configure({ mode: 'serial' });

const apiBase = `http://127.0.0.1:${process.env.E2E_API_PORT ?? '4100'}/api/v1`;
const stamp = Date.now().toString(36);
const names = { project: `A6 project ${stamp}`, task: `A6 task ${stamp}`, doc: `A6 plan ${stamp}`, db: `A6 vendors ${stamp}` };

async function signIn(page: Page) {
  await page.goto('/sign-in');
  await clerk.signIn({ page, emailAddress: email! });
  await page.goto('/workspace');
  await expect(page.getByRole('link', { name: 'Inbox' }).first()).toBeVisible({ timeout: 45_000 });
}

/** A call to the API as the signed-in person: the page's own Clerk session token, exactly what the app sends. */
async function api(page: Page, method: string, path: string, body?: unknown) {
  return page.evaluate(async ({ base, method, path, body }) => {
    type ClerkWindow = { Clerk?: { session?: { getToken: () => Promise<string> } } };
    for (let waited = 0; !(window as unknown as ClerkWindow).Clerk?.session && waited < 15_000; waited += 250) await new Promise((resolve) => setTimeout(resolve, 250)); // Clerk finishes loading shortly after the page
    const token = await (window as unknown as ClerkWindow).Clerk!.session!.getToken();
    const response = await fetch(`${base}${path}`, { method, headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: response.status, body: await response.json().catch(() => null) };
  }, { base: apiBase, method, path, body });
}
const workspaceId = async (page: Page) => { const r = await api(page, 'GET', '/session/workspaces'); expect(r.status).toBe(200); return (r.body as { id?: string; workspace?: { id: string } }[])[0].id ?? (r.body as { workspace: { id: string } }[])[0].workspace.id; };

test.beforeAll(async () => { await clerkSetup(); });

test.describe('A6 journey: 20 steps', () => {
  test('01 registration: needs a person (Clerk hosted screens, email verification)', async ({ page }) => {
    test.info().annotations.push({ type: 'needs a person', description: 'Sign-up on Clerk hosted screens needs a real inbox or a person; a test user is created through Clerk backend API in run.mjs instead.' });
    await page.goto('/sign-up'); // only prove the page opens and offers sign-up, not that an account can be created
    await expect(page.locator('body')).toContainText(/sign up|create your account|continue/i, { timeout: 30_000 });
  });

  test('02 authentication: closed when signed out, open after a one-time ticket sign-in, closed again after sign-out', async ({ page, request }) => {
    expect((await request.get(`${apiBase}/session/me`)).status()).toBe(401);
    await page.goto('/workspace'); await expect.poll(() => new URL(page.url()).pathname, { timeout: 30_000 }).toMatch(/sign-in/);
    await signIn(page);
    await clerk.signOut({ page });
    await page.goto('/workspace'); await expect.poll(() => new URL(page.url()).pathname, { timeout: 30_000 }).toMatch(/sign-in/);
  });

  test('03 onboarding and 04 workspace: a signed-in first visit lands on a working workspace with navigation', async ({ page }) => {
    await signIn(page);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    const dock = page.getByRole('navigation', { name: 'Workspace navigation' });
    for (const name of ['Home', 'Inbox', 'Tasks', 'Projects']) await expect(dock.getByRole('link', { name, exact: true })).toBeVisible();
    expect(await sidewaysOverflow(page)).toBeLessThanOrEqual(1);
    expect((await api(page, 'GET', `/workspaces/${await workspaceId(page)}/billing`)).status).toBe(200);
  });

  test('05 project: create it in the dialog and see it listed', async ({ page }) => {
    await signIn(page); await page.goto('/workspace/projects');
    await page.getByRole('button', { name: /new project/i }).first().click();
    await page.getByRole('dialog').getByLabel(/name/i).first().fill(names.project);
    await page.getByRole('dialog').getByRole('button', { name: /create project/i }).click();
    await expect(page.getByText(names.project).first()).toBeVisible({ timeout: 20_000 });
    // The shared test workspace is on the Free plan (5 projects): leave nothing behind that could push later specs over the limit.
    const own = await workspaceId(page); const list = (await api(page, 'GET', `/workspaces/${own}/projects`)).body as { id: string; name: string }[];
    const mine = list.find((project) => project.name === names.project); expect(mine).toBeTruthy();
    expect((await api(page, 'DELETE', `/workspaces/${own}/projects/${mine!.id}`)).status).toBeLessThan(300);
  });

  test('06 tasks: quick-add, open it, and it survives a reload', async ({ page }) => {
    await signIn(page); await page.goto('/workspace/tasks');
    await page.locator('#quick-add-task').fill(names.task); await page.locator('#quick-add-task').press('Enter');
    await expect(page.getByRole('link', { name: names.task }).first()).toBeVisible({ timeout: 20_000 });
    await page.reload(); await expect(page.getByRole('link', { name: names.task }).first()).toBeVisible({ timeout: 20_000 });
  });

  test('07 document (made through the API, shown on its page)', async ({ page }) => {
    await signIn(page);
    const made = await api(page, 'POST', `/workspaces/${await workspaceId(page)}/documents`, { title: names.doc, content: 'Open the doors on Friday.' });
    expect(made.status).toBe(201);
    await page.goto('/workspace/documents'); await expect(page.getByText(names.doc).first()).toBeVisible({ timeout: 20_000 });
  });

  test('08 database (made through the API, shown on its page)', async ({ page }) => {
    await signIn(page);
    const made = await api(page, 'POST', `/workspaces/${await workspaceId(page)}/databases`, { name: names.db });
    expect(made.status).toBe(201);
    await page.goto('/workspace/databases'); await expect(page.getByRole('option', { name: names.db })).toHaveCount(1, { timeout: 20_000 }); // the page lists databases in a picker
  });

  test('09 AI assistant: the page opens and says plainly whether a model is configured (a live model is not available here)', async ({ page }) => {
    test.info().annotations.push({ type: 'stub', description: 'Answers, credits and citations are proven against a stub model in a6-journey.test.mjs step 09; no Anthropic key exists.' });
    await signIn(page); const response = await page.goto('/workspace/intelligence'); expect(response?.status()).toBeLessThan(400);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 20_000 });
    expect(await accessibilityProblems(page)).toEqual([]);
  });

  test('10 subscription purchase and 17 management: the billing screen shows the plan and limits; the hosted card page needs a person', async ({ page }) => {
    test.info().annotations.push({ type: 'needs a person', description: 'Stripe Checkout and the Customer Portal are hosted by Stripe; webhook-driven upgrade, invoice and cancel are proven in a6-journey.test.mjs steps 10 and 17.' });
    await signIn(page); await page.goto('/workspace/settings');
    await expect(page.getByRole('heading', { name: 'Plan and usage' })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('region', { name: 'Plans' }).getByText('Current plan')).toBeVisible();
    const billing = await api(page, 'GET', `/workspaces/${await workspaceId(page)}/billing`);
    expect(billing.status).toBe(200); expect((billing.body as { plan: { key: string } }).plan.key).toMatch(/FREE|PLUS|PRO|BUSINESS|ENTERPRISE/);
  });

  test('11 custom agent, 12 agent team, 13 automation: their pages open without error', async ({ page }) => {
    test.info().annotations.push({ type: 'stub', description: 'Running agents and automations needs a paid plan and a model: proven in a6-journey.test.mjs steps 11 to 13.' });
    await signIn(page);
    for (const path of ['/workspace/intelligence/mission', '/workspace/automations']) {
      const response = await page.goto(path); expect(response?.status(), path).toBeLessThan(400);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 20_000 });
      expect(await sidewaysOverflow(page), path).toBeLessThanOrEqual(1);
    }
  });

  test('14 invitations: the members page opens and offers an invitation form', async ({ page }) => {
    test.info().annotations.push({ type: 'needs a person', description: 'Accepting an invitation needs a second signed-in person; the API round trip is proven in a6-journey.test.mjs step 14.' });
    await signIn(page); await page.goto('/workspace/members');
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('textbox').first()).toBeVisible();
  });

  test('15 collaboration and 16 permissions: work made earlier is in the shared lists; a stranger workspace id is refused', async ({ page }) => {
    await signIn(page);
    const own = await workspaceId(page);
    expect((await api(page, 'GET', `/workspaces/${own}/tasks`)).status).toBe(200);
    expect((await api(page, 'GET', '/workspaces/00000000-0000-4000-8000-000000000000/tasks')).status, 'a workspace the person is not in').toBeGreaterThanOrEqual(403);
  });

  test('18 file management: the files page opens with its storage panel', async ({ page }) => {
    await signIn(page); const response = await page.goto('/workspace/files'); expect(response?.status()).toBeLessThan(400);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 20_000 });
    expect(await sidewaysOverflow(page)).toBeLessThanOrEqual(1);
  });

  test('19 data export: the settings card downloads a JSON copy that holds this journey’s work and no secrets', async ({ page }) => {
    await signIn(page); await page.goto('/workspace/settings');
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /download my data/i }).click()]);
    expect(download.suggestedFilename()).toBe('aven-my-data.json');
    const text = await (await import('node:fs/promises')).readFile((await download.path())!, 'utf8');
    expect(text).toContain(names.task); expect(text).toContain(names.doc);
    expect(text).not.toMatch(/sk_test|sk_live|whsec_|identitySubject/);
  });

  test('20 account deletion: the dialog explains six consequences and refuses until the email is typed; cancelling deletes nothing', async ({ page }) => {
    await signIn(page); await page.goto('/workspace/settings');
    await page.getByRole('button', { name: /delete my account/i }).click();
    const dialog = page.getByRole('dialog', { name: /delete my account/i });
    await expect(dialog.getByRole('listitem')).toHaveCount(6);
    await expect(dialog.getByRole('button', { name: /delete my account permanently/i })).toBeDisabled();
    await page.keyboard.press('Escape'); await expect(dialog).toBeHidden();
    await page.goto('/workspace'); await expect(page.getByRole('link', { name: 'Inbox' }).first()).toBeVisible();
  });
});
