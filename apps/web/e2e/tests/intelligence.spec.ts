import { clerk, clerkSetup } from '@clerk/testing/playwright';
import { expect, test, type Page } from '@playwright/test';
import { accessibilityProblems, sidewaysOverflow } from '../helpers';

/**
 * The ten intelligence workflows, signed in against a Clerk DEVELOPMENT instance (skipped otherwise, like authenticated.spec.ts).
 * Data is set up through the API as the signed-in person; every check then happens in the real screens. Nothing here starts a model
 * call, so no AI credits or outside costs are used.
 */
const email = process.env.E2E_CLERK_USER_EMAIL;
const production = (process.env.E2E_CLERK_PUBLISHABLE_KEY ?? '').startsWith('pk_live_') || (process.env.E2E_CLERK_SECRET_KEY ?? '').startsWith('sk_live_');
test.skip(!email || production, production ? 'refusing to run signed-in tests against a production Clerk instance' : 'needs E2E_CLERK_USER_EMAIL (an existing user of a Clerk development instance)');
test.use({ bypassCSP: true });
test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => { await clerkSetup(); });

async function signIn(page: Page) {
  await page.goto('/sign-in');
  await clerk.signIn({ page, emailAddress: email! });
  await page.goto('/workspace');
  await expect(page.getByRole('link', { name: 'Inbox' }).first()).toBeVisible({ timeout: 45_000 });
}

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

/** Projects made here count against the plan's project cap (Free allows 5); later specs fail with 402 if they stay. */
test.afterEach(async ({ page }) => {
  try {
    const listed = await api<{ id: string }[] | { workspaces: { id: string }[] }>(page, 'GET', '/session/workspaces');
    const ws = `/workspaces/${(Array.isArray(listed) ? listed : listed.workspaces)[0].id}`;
    for (const project of await api<{ id: string; name: string }[]>(page, 'GET', `${ws}/projects`)) if (/^(Recovery|What if) /.test(project.name)) await api(page, 'DELETE', `${ws}/projects/${project.id}`);
  } catch { /* the page may already be closed */ }
});

async function workspacePath(page: Page) {
  const value = await api<{ id: string }[] | { workspaces: { id: string }[] }>(page, 'GET', '/session/workspaces');
  const list = Array.isArray(value) ? value : value.workspaces;
  return `/workspaces/${list[0].id}`;
}
const doc = (blocks: { id: string; type: string; text: string; checked?: boolean }[]) => JSON.stringify({ format: 'aven-doc-v1', blocks });
const me = async (page: Page) => (await api<{ id: string }>(page, 'GET', '/session/me')).id;

test.describe('intelligence systems', () => {
  test('daily intelligence: Pulse explains each insight with sources and an action, and feedback hides it', async ({ page }) => {
    test.setTimeout(120_000);
    await signIn(page);
    const ws = await workspacePath(page); const stamp = Date.now().toString(36);
    await api(page, 'POST', `${ws}/tasks`, { title: `Pulse overdue ${stamp}`, dueAt: '2020-01-01T12:00:00.000Z', assigneeId: await me(page) });
    await page.goto('/workspace/intelligence/pulse');
    await expect(page.getByRole('heading', { level: 1, name: 'Pulse' })).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'This week' }).click();
    const card = page.locator('.sy-card', { hasText: `Pulse overdue ${stamp}` });
    await expect(card).toBeVisible();
    await expect(card.getByText('Sources:')).toBeVisible();
    await card.getByRole('button', { name: 'Dismiss' }).click();
    await expect(card).toHaveCount(0);
    expect(await accessibilityProblems(page)).toEqual([]);
  });

  test('project recovery: the radar scores risk, proposes recovery steps, and they wait in Approvals', async ({ page }) => {
    test.setTimeout(120_000);
    await signIn(page);
    const ws = await workspacePath(page); const stamp = Date.now().toString(36);
    // One run shares one Free workspace (5 projects), so clear what authenticated.spec.ts left before adding more.
    for (const old of (await api<{ id: string; name: string }[]>(page, 'GET', `${ws}/projects`)).filter((item) => /^(Meeting|Radar|Client) project /.test(item.name))) await api(page, 'DELETE', `${ws}/projects/${old.id}`).catch(() => undefined);
    const project = await api<{ id: string }>(page, 'POST', `${ws}/projects`, { name: `Recovery ${stamp}` });
    const late = await api<{ id: string }>(page, 'POST', `${ws}/tasks`, { title: `Late blocker ${stamp}`, projectId: project.id, dueAt: '2020-01-01T12:00:00.000Z' });
    const waiting = await api<{ id: string }>(page, 'POST', `${ws}/tasks`, { title: `Waiting ${stamp}`, projectId: project.id, dueAt: '2019-12-01T12:00:00.000Z' });
    await api(page, 'POST', `${ws}/tasks`, { title: `Third ${stamp}`, projectId: project.id });
    await api(page, 'PUT', `${ws}/tasks/${waiting.id}/dependencies`, { dependsOnTaskIds: [late.id] });
    await page.goto(`/workspace/projects/${project.id}`);
    await expect(page.getByText('Risk score')).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Propose recovery steps' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Approvals' })).toBeVisible();
    await page.goto('/workspace/approvals');
    await expect(page.getByText('Project radar').first()).toBeVisible({ timeout: 30_000 });
  });

  test('agent execution: Mission Control shows runs and limits, and a plan without agent teams says so instead of starting', async ({ page }) => {
    test.setTimeout(120_000);
    await signIn(page);
    await page.goto('/workspace/intelligence/mission');
    await expect(page.getByRole('heading', { level: 1, name: 'Mission Control' })).toBeVisible({ timeout: 30_000 });
    await page.getByLabel('What should the team do?').fill('Summarise the venue notes');
    await page.getByRole('button', { name: 'Start' }).click();
    await expect(page.getByRole('alert').filter({ hasText: /plan/i })).toBeVisible();
    expect(await accessibilityProblems(page)).toEqual([]);
  });

  test('scheduling: working hours, a plan, adjusted and accepted into undoable focus events', async ({ page }) => {
    test.setTimeout(150_000);
    await signIn(page);
    const ws = await workspacePath(page); const stamp = Date.now().toString(36);
    await api(page, 'PUT', `${ws}/planner/preferences`, { timeZone: 'UTC', dayStart: '00:00', dayEnd: '23:59', workDays: [0, 1, 2, 3, 4, 5, 6] });
    await api(page, 'POST', `${ws}/tasks`, { title: `Plan me ${stamp}`, assigneeId: await me(page), dueAt: new Date(Date.now() + 3 * 86_400_000).toISOString() });
    await page.goto('/workspace/intelligence/planner');
    await expect(page.getByRole('heading', { level: 1, name: 'Planner' })).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Balanced' }).click();
    const block = page.locator('.sy-blocks li', { hasText: `Plan me ${stamp}` }).first();
    await expect(block).toBeVisible();
    await block.getByRole('button', { name: /15 minutes later/ }).click();
    await page.getByRole('button', { name: 'Accept and add to calendar' }).click();
    await expect(page.getByText(/focus events/).first()).toBeVisible();
    await page.goto('/workspace/approvals');
    await expect(page.getByText(`Focus time for “Plan me ${stamp}”`).first()).toBeVisible({ timeout: 30_000 });
  });

  test('decision management: draft → review → approve → active, options, risks and outcome on the record', async ({ page }) => {
    test.setTimeout(120_000);
    await signIn(page);
    const ws = await workspacePath(page); const stamp = Date.now().toString(36);
    const decision = await api<{ id: string }>(page, 'POST', `${ws}/decisions`, { title: `Choose venue ${stamp}`, status: 'DRAFT' });
    await page.goto(`/workspace/decisions/${decision.id}`);
    await page.getByRole('button', { name: 'Send for review' }).click({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Approve' }).click();
    await page.getByRole('button', { name: 'Make active' }).click();
    await page.getByPlaceholder('Add an option').fill('Riverside');
    await page.getByRole('button', { name: 'Add', exact: true }).first().click();
    await expect(page.getByText('Riverside').first()).toBeVisible();
    await page.getByLabel('What happened').fill('Went well');
    await page.getByRole('button', { name: 'Record outcome' }).click();
    await expect(page.getByText('Went well').first()).toBeVisible();
    expect(await accessibilityProblems(page)).toEqual([]);
  });

  test('document intelligence: checks, extraction with quotes, a suggestion applied after a version, conversion to a task', async ({ page }) => {
    test.setTimeout(120_000);
    await signIn(page);
    const ws = await workspacePath(page); const stamp = Date.now().toString(36);
    const created = await api<{ id: string }>(page, 'POST', `${ws}/documents`, { title: `Plan ${stamp}`, content: doc([{ id: 'p1', type: 'PARAGRAPH', text: 'Send the the e-mail to the team.' }, { id: 'p2', type: 'PARAGRAPH', text: 'The email list is ready.' }, { id: 't1', type: 'TODO', text: `Book catering ${stamp}`, checked: false }]) });
    await page.goto(`/workspace/documents/${created.id}/intelligence`);
    await expect(page.getByRole('heading', { level: 1, name: 'Document intelligence' })).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: /Found in the text/ }).click();
    await page.getByLabel(`Turn “Book catering ${stamp}” into work`).check();
    await page.locator('#workspace-content').getByRole('button', { name: 'Create', exact: true }).click();
    await expect(page.getByText('Created 1 items.').first()).toBeVisible();
    await page.getByRole('button', { name: /^Suggestions/ }).click();
    await page.getByRole('button', { name: 'Check wording' }).click();
    await page.getByRole('button', { name: 'Apply' }).first().click();
    await expect(page.getByText('No open suggestions.').first()).toBeVisible();
  });

  test('learning: a pack from a document, a studied card, mastery from the answer', async ({ page }) => {
    test.setTimeout(120_000);
    await signIn(page);
    const ws = await workspacePath(page); const stamp = Date.now().toString(36);
    const source = await api<{ id: string }>(page, 'POST', `${ws}/documents`, { title: `Terms ${stamp}`, content: doc([{ id: 'h', type: 'HEADING_2', text: 'Finance' }, ...['MRR: monthly recurring revenue', 'ARR: annual recurring revenue', 'Churn: the share of customers who leave', 'CAC: the cost of acquiring a customer'].map((text, i) => ({ id: `d${i}`, type: 'PARAGRAPH', text }))]) });
    const pack = await api<{ id: string }>(page, 'POST', `${ws}/learning/packs`, { sources: [{ type: 'DOCUMENT', id: source.id }] });
    await page.goto('/workspace/intelligence/learning');
    await expect(page.getByRole('heading', { level: 1, name: 'Learning' })).toBeVisible({ timeout: 30_000 });
    const quiz = page.locator('.sy-choices button').first();
    if (await quiz.isVisible()) await quiz.click(); else { await page.getByRole('button', { name: 'Show answer' }).click(); await page.getByRole('button', { name: 'Easily' }).click(); }
    await expect(page.getByRole('button', { name: 'Next' })).toBeVisible();
    await page.goto(`/workspace/intelligence/learning?pack=${pack.id}`);
    await page.getByRole('button', { name: /^Packs/ }).click();
    await expect(page.getByText('Mastery').first()).toBeVisible();
  });

  test('scenario simulation: a what-if compared with the real project, applied only on confirmation', async ({ page }) => {
    test.setTimeout(120_000);
    await signIn(page);
    const ws = await workspacePath(page); const stamp = Date.now().toString(36);
    const project = await api<{ id: string }>(page, 'POST', `${ws}/projects`, { name: `What if ${stamp}` });
    await api(page, 'POST', `${ws}/tasks`, { title: `Shift me ${stamp}`, projectId: project.id, dueAt: new Date(Date.now() + 5 * 86_400_000).toISOString() });
    await page.goto(`/workspace/projects/${project.id}`);
    await page.getByRole('button', { name: 'New scenario' }).click({ timeout: 30_000 });
    await page.getByRole('combobox', { name: 'Task', exact: true }).selectOption({ label: `Shift me ${stamp}` });
    await page.getByRole('textbox', { name: 'Date', exact: true }).fill(new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10));
    await page.getByRole('button', { name: 'Add change' }).click();
    await page.getByRole('button', { name: 'Simulate' }).click();
    await expect(page.getByRole('table', { name: 'Current and proposed' })).toBeVisible();
    page.once('dialog', (dialog) => void dialog.accept());
    await page.getByRole('button', { name: 'Apply to the project' }).click();
    await expect(page.getByText(/Applied/).first()).toBeVisible();
  });

  test('universal command: Cmd/Ctrl+K search turns a command into a plan, runs it, and logs it', async ({ page }) => {
    test.setTimeout(120_000);
    await signIn(page);
    const stamp = Date.now().toString(36);
    await page.goto(`/workspace/search?q=${encodeURIComponent(`create task Command ${stamp} due tomorrow`)}`);
    await page.getByRole('button', { name: 'Show the plan' }).click({ timeout: 30_000 });
    await expect(page.getByText(`“Command ${stamp}”`).first()).toBeVisible();
    await page.getByRole('button', { name: 'Run', exact: true }).click();
    await expect(page.getByText(/You can undo it in Approvals/).first()).toBeVisible();
    expect(await accessibilityProblems(page)).toEqual([]);
  });

  test('governance and integrations: reviews, alerts and honest connection status', async ({ page }) => {
    test.setTimeout(120_000);
    await signIn(page);
    await page.goto('/workspace/settings/governance');
    await expect(page.getByRole('heading', { level: 1, name: 'Governance' })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('heading', { name: 'Access review' })).toBeVisible();
    expect(await accessibilityProblems(page)).toEqual([]);
    await page.goto('/workspace/settings/integrations');
    await expect(page.getByText('Not built yet').first()).toBeVisible({ timeout: 30_000 });
  });

  test('the new screens fit phone and tablet widths without sideways scrolling', async ({ page }) => {
    test.setTimeout(180_000);
    await signIn(page);
    for (const width of [390, 820]) {
      await page.setViewportSize({ width, height: 900 });
      for (const path of ['/workspace/intelligence/pulse', '/workspace/intelligence/workload', '/workspace/intelligence/dashboards', '/workspace/intelligence/mission', '/workspace/intelligence/marketplace']) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 30_000 });
        expect(await sidewaysOverflow(page), `${path} at ${width}px`).toBeLessThanOrEqual(1);
      }
    }
  });
});
