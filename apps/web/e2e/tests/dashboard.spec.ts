import { clerk, clerkSetup } from '@clerk/testing/playwright';
import { expect, test, type Page } from '@playwright/test';
import { accessibilityProblems, sidewaysOverflow } from '../helpers';

/** The dashboard builder in a real browser, signed in against a Clerk DEVELOPMENT instance (skipped otherwise, like authenticated.spec.ts). */
const email = process.env.E2E_CLERK_USER_EMAIL;
const production = (process.env.E2E_CLERK_PUBLISHABLE_KEY ?? '').startsWith('pk_live_') || (process.env.E2E_CLERK_SECRET_KEY ?? '').startsWith('sk_live_');
test.skip(!email || production, production ? 'refusing to run signed-in tests against a production Clerk instance' : 'needs E2E_CLERK_USER_EMAIL (an existing user of a Clerk development instance)');
test.use({ bypassCSP: true, viewport: { width: 1440, height: 900 } });
test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => { await clerkSetup(); });

const shots = process.env.DASH_SHOTS;
const shot = async (page: Page, name: string, full = false) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: full }); };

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
    for (const project of await api<{ id: string; name: string }[]>(page, 'GET', `${ws}/projects`)) if (/^Dash project /.test(project.name)) await api(page, 'DELETE', `${ws}/projects/${project.id}`);
  } catch { /* the page may already be closed */ }
});

type Item = { id: string; widget: string; x: number; y: number; w: number; h: number; hidden: boolean; config: Record<string, unknown> };
type Board = { id: string; name: string; isHome: boolean; version: number; layout: Item[] };
async function workspacePath(page: Page) {
  const value = await api<{ id: string }[] | { workspaces: { id: string }[] }>(page, 'GET', '/session/workspaces');
  return `/workspaces/${(Array.isArray(value) ? value : value.workspaces)[0].id}`;
}
const boards = async (page: Page, ws: string) => (await api<{ dashboards: Board[] }>(page, 'GET', `${ws}/dashboards`)).dashboards;
const home = async (page: Page, ws: string) => (await boards(page, ws)).find((board) => board.isHome)!;
const itemOf = async (page: Page, ws: string, widget: string) => (await home(page, ws)).layout.find((item) => item.widget === widget)!;
const widget = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const saved = (page: Page) => expect(page.locator('.db-status')).toHaveText('All changes saved', { timeout: 20_000 });
const option = async (page: Page, name: string, button: string) => {
  await widget(page, name).getByLabel(`Options for ${name}`).click();
  await widget(page, name).getByRole('button', { name: button, exact: true }).click();
};

test.describe('dashboard builder', () => {
  test('Home becomes your dashboard: add, move, resize, hide, remove, undo, and it survives reload and signing in again', async ({ page }) => {
    test.setTimeout(240_000);
    await signIn(page);
    const ws = await workspacePath(page); const stamp = Date.now().toString(36);
    await page.getByRole('button', { name: 'Customise dashboard' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'My Home' })).toBeVisible({ timeout: 30_000 });
    await expect(widget(page, 'Workspace figures')).toBeVisible();
    // The AVEN Intelligence panel is not a widget: it stays on the right of a person's own Home.
    const panel = page.getByRole('complementary', { name: 'AVEN Intelligence' });
    await expect(panel).toBeVisible();
    expect((await panel.boundingBox())!.x).toBeGreaterThan((await widget(page, 'Workspace figures').boundingBox())!.x + (await widget(page, 'Workspace figures').boundingBox())!.width);

    await page.getByRole('button', { name: 'Add widget' }).click();
    const library = page.getByRole('dialog', { name: 'Widget library' });
    await library.getByRole('searchbox').fill('quick note');
    await library.getByRole('button', { name: /^Quick note/ }).click();
    await library.getByRole('button', { name: 'Small', exact: true }).click();
    await library.getByRole('button', { name: 'Add to dashboard' }).click();
    await expect(library.getByRole('status')).toContainText('Quick note added');
    expect(await accessibilityProblems(page)).toEqual([]);
    await shot(page, 'library');
    await library.getByRole('button', { name: 'Done', exact: true }).click();
    await widget(page, 'Quick note').getByRole('textbox').fill(`Remember ${stamp}`);
    await saved(page);
    expect((await itemOf(page, ws, 'note')).config.text).toBe(`Remember ${stamp}`);

    // Preset size, then the keyboard alternative to dragging.
    await option(page, 'Quick note', 'Medium');
    await saved(page);
    expect(await itemOf(page, ws, 'note')).toMatchObject({ w: 6, h: 3 });
    const handle = widget(page, 'Quick note').getByRole('button', { name: 'Move or resize Quick note' });
    await handle.focus();
    await handle.press('Shift+ArrowRight');
    await saved(page);
    expect((await itemOf(page, ws, 'note')).w).toBe(7);

    // Drag it to the top with the pointer.
    await handle.scrollIntoViewIfNeeded();
    const before = await itemOf(page, ws, 'note');
    const from = (await handle.boundingBox())!;
    await page.mouse.move(from.x + 5, from.y + 5); await page.mouse.down();
    await page.mouse.move(from.x + 5, from.y - 108 * 2, { steps: 12 });
    await expect(page.locator('.db-ghost')).toBeVisible();
    await shot(page, 'dragging');
    await page.mouse.up();
    await saved(page);
    expect((await itemOf(page, ws, 'note')).y).toBeLessThan(before.y);

    // Free resize from the corner snaps to the grid.
    const card = widget(page, 'Quick note');
    await card.scrollIntoViewIfNeeded();
    const corner = (await card.locator('.db-resize--se').boundingBox())!;
    const sized = await itemOf(page, ws, 'note');
    await page.mouse.move(corner.x + 8, corner.y + 8); await page.mouse.down();
    await page.mouse.move(corner.x + 8 - 300, corner.y + 8 + 108, { steps: 10 });
    await page.mouse.up();
    await saved(page);
    const resized = await itemOf(page, ws, 'note');
    expect(resized.w).toBeLessThan(sized.w); expect(resized.h).toBe(sized.h + 1);
    const overlap = (await home(page, ws)).layout.filter((item) => !item.hidden).some((a, _, all) => all.some((b) => a.id !== b.id && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h));
    expect(overlap).toBe(false);

    await page.getByRole('button', { name: 'Undo' }).click(); await saved(page);
    expect(await itemOf(page, ws, 'note')).toMatchObject({ w: sized.w, h: sized.h });
    expect((await itemOf(page, ws, 'note')).config.text).toBe(`Remember ${stamp}`);
    await page.getByRole('button', { name: 'Redo' }).click(); await saved(page);
    expect((await itemOf(page, ws, 'note')).w).toBe(resized.w);

    await option(page, 'Team activity', 'Hide'); await saved(page);
    await page.getByRole('button', { name: 'Show Team activity' }).click(); await saved(page);
    await expect(widget(page, 'Team activity')).toBeVisible();
    await option(page, 'Team activity', 'Remove'); await saved(page);
    await expect(widget(page, 'Team activity')).toHaveCount(0);
    expect(await accessibilityProblems(page)).toEqual([]);
    await shot(page, 'editing', true);
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    expect(await accessibilityProblems(page)).toEqual([]);
    await shot(page, 'home', true);

    const stored = (await home(page, ws)).layout;
    await page.reload();
    await expect(widget(page, 'Quick note').getByRole('textbox')).toHaveValue(`Remember ${stamp}`, { timeout: 30_000 });
    await page.goto('/workspace/tasks'); await page.goto('/workspace');
    await expect(widget(page, 'Quick note')).toBeVisible({ timeout: 30_000 });
    await clerk.signOut({ page });
    await signIn(page);
    await expect(widget(page, 'Quick note').getByRole('textbox')).toHaveValue(`Remember ${stamp}`, { timeout: 30_000 });
    expect((await home(page, ws)).layout).toEqual(stored);
  });

  test('widgets work: tick off a task, point a widget at a project, and a stale tab cannot overwrite', async ({ page, context }) => {
    test.setTimeout(180_000);
    await signIn(page);
    const ws = await workspacePath(page); const stamp = Date.now().toString(36);
    const mine = (await api<{ id: string }>(page, 'GET', '/session/me')).id;
    // The shared test workspace sits on the Free plan's 5 projects once other specs have run: reuse one rather than create a sixth.
    const existing = await api<{ id: string; name: string }[]>(page, 'GET', `${ws}/projects`);
    const project = existing.length >= 4 ? existing[0] : await api<{ id: string; name: string }>(page, 'POST', `${ws}/projects`, { name: `Dash project ${stamp}` });
    const task = await api<{ id: string }>(page, 'POST', `${ws}/tasks`, { title: `Dash task ${stamp}`, assigneeId: mine, priority: 'URGENT', projectId: project.id });
    await page.reload();
    await widget(page, 'My tasks').getByRole('button', { name: `Mark “Dash task ${stamp}” as completed` }).click({ timeout: 30_000 });
    await expect.poll(async () => (await api<{ id: string; status: string }[]>(page, 'GET', `${ws}/tasks?view=summary`)).find((row) => row.id === task.id)?.status).toBe('COMPLETED');
    await expect(widget(page, 'My tasks').getByText(`Dash task ${stamp}`)).toHaveCount(0);

    await page.getByRole('button', { name: 'Customise dashboard' }).click();
    await page.getByRole('button', { name: 'Add widget' }).click();
    const library = page.getByRole('dialog', { name: 'Widget library' });
    await library.getByRole('button', { name: /^Project overview/ }).click();
    await library.getByRole('button', { name: 'Add to dashboard' }).click();
    await library.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(widget(page, 'Project overview').getByText('Choose a project in this widget’s settings.')).toBeVisible();
    await option(page, 'Project overview', 'Settings');
    const settings = page.getByRole('dialog', { name: 'Settings for Project overview' });
    await settings.getByLabel('Project').selectOption(project.id);
    await settings.getByLabel('Title', { exact: true }).fill('Launch');
    expect(await accessibilityProblems(page)).toEqual([]);
    await settings.getByRole('button', { name: 'Save' }).click();
    await expect(widget(page, 'Launch').getByRole('link', { name: project.name })).toBeVisible();
    await saved(page);
    await page.getByRole('button', { name: 'Done', exact: true }).click();

    const other = await context.newPage();
    await other.goto('/workspace');
    await expect(other.getByRole('button', { name: 'Customise dashboard' })).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Customise dashboard' }).click();
    await option(page, 'Launch', 'Large'); await saved(page);
    const version = (await home(page, ws)).version;
    await other.getByRole('button', { name: 'Customise dashboard' }).click();
    await option(other, 'Launch', 'Remove');
    await expect(other.getByRole('alert').filter({ hasText: 'changed somewhere else' })).toBeVisible({ timeout: 20_000 });
    expect((await home(page, ws)).version).toBe(version);
    await other.getByRole('button', { name: 'Reload' }).click();
    await expect(widget(other, 'Launch')).toBeVisible();
    await other.close();
  });

  test('several dashboards: a template, a described one, rename, duplicate, order and delete without touching records', async ({ page }) => {
    test.setTimeout(180_000);
    await signIn(page);
    const ws = await workspacePath(page);
    page.on('dialog', (dialog) => void dialog.accept());
    // Boards other specs in this shared workspace left behind: this test counts from the one home board.
    for (const board of (await boards(page, ws)).filter((row) => !row.isHome)) await api(page, 'DELETE', `${ws}/dashboards/${board.id}`);
    await page.reload();
    await page.getByRole('button', { name: 'New dashboard' }).click({ timeout: 30_000 });
    let create = page.getByRole('dialog', { name: 'New dashboard' });
    await create.getByLabel('Describe the dashboard you want').fill('Build me a dashboard for managing my university semester');
    await create.getByRole('button', { name: 'Propose' }).click();
    await expect(create.getByRole('list', { name: 'Preview' })).toBeVisible();
    expect((await boards(page, ws)).length).toBe(1);
    expect(await accessibilityProblems(page)).toEqual([]);
    await shot(page, 'create');
    await create.getByLabel('Name').fill('Semester');
    await create.getByRole('button', { name: 'Create dashboard' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Semester' })).toBeVisible();
    await expect(widget(page, 'Study')).toBeVisible();
    await page.getByRole('button', { name: 'Done', exact: true }).click();

    await page.getByRole('button', { name: 'New dashboard' }).click();
    create = page.getByRole('dialog', { name: 'New dashboard' });
    await create.getByLabel('Start from').selectOption('ai-command');
    await create.getByRole('button', { name: 'Create dashboard' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'AI command centre' })).toBeVisible();
    await expect(widget(page, 'Mission Control')).toBeVisible();
    await shot(page, 'ai-command', true);
    await page.getByRole('button', { name: 'Done', exact: true }).click();

    const menu = async (name: string, item: string) => { await page.getByLabel(`Options for ${name}`, { exact: true }).click(); await page.getByRole('button', { name: item, exact: true }).click(); };
    await menu('AI command centre', 'Rename');
    await page.getByRole('dialog', { name: 'Rename' }).getByLabel('Name').fill('Command');
    await page.getByRole('dialog', { name: 'Rename' }).getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Command' })).toBeVisible();
    await menu('Command', 'Duplicate');
    await expect(page.getByRole('heading', { level: 1, name: 'Command (copy)' })).toBeVisible();
    await menu('Command (copy)', 'Save as template');
    await expect(page.getByText('Saved as a template for this workspace.', { exact: false })).toBeVisible();
    await menu('Command (copy)', 'Move earlier in the list');
    await expect.poll(async () => (await boards(page, ws)).map((board) => board.name).indexOf('Command (copy)')).toBe(2);
    const projects = (await api<unknown[]>(page, 'GET', `${ws}/projects`)).length;
    await menu('Command (copy)', 'Delete');
    await expect.poll(async () => (await boards(page, ws)).length).toBe(3);
    expect((await api<unknown[]>(page, 'GET', `${ws}/projects`)).length).toBe(projects);
    await page.getByRole('navigation', { name: 'Your dashboards' }).getByRole('button', { name: /^Semester/ }).click();
    await expect(widget(page, 'Study')).toBeVisible();
  });

  test('every widget draws, at every width, without sideways scrolling, and large dashboards stay quick', async ({ page }) => {
    test.setTimeout(300_000);
    await signIn(page);
    const ws = await workspacePath(page);
    const catalog = await api<{ widgets: { key: string; minW: number; minH: number }[] }>(page, 'GET', `${ws}/dashboards`);
    const project = (await api<{ id: string }[]>(page, 'GET', `${ws}/projects`))[0] ?? await api<{ id: string }>(page, 'POST', `${ws}/projects`, { name: 'Dashboard widgets project' });
    const original = (await home(page, ws)).id;
    const make = async (name: string, keys: { key: string; minW: number; minH: number }[]) => {
      const layout = keys.map((def, index) => ({ id: `w${index}`, widget: def.key, x: (index % 2) * 6, y: Math.floor(index / 2) * 4, w: 6, h: Math.max(3, def.minH), config: ['projectOverview', 'connections'].includes(def.key) ? { projectId: project.id } : {} }));
      const made = await api<{ id: string }>(page, 'POST', `${ws}/dashboards`, { name, layout });
      await api(page, 'PUT', `${ws}/dashboards/home`, { dashboardId: made.id });
      return made.id;
    };
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const failed: string[] = [];
    page.on('response', (response) => { if (response.url().includes('/api/v1/') && response.status() >= 400) failed.push(`${response.status()} ${new URL(response.url()).pathname.replace(/[0-9a-f-]{36}/g, ':id')}`); });
    const scrollThrough = async () => {
      for (let y = 0; ; y += 600) {
        const done = await page.evaluate((top) => { const scroller = document.querySelector('.db-grid')!.closest('main') ?? document.scrollingElement!; scroller.scrollTop = top; window.scrollTo(0, top); return top > Math.max(scroller.scrollHeight, document.body.scrollHeight); }, y);
        await page.waitForTimeout(120);
        if (done) break;
      }
      await expect(page.locator('.db-body [aria-busy="true"]')).toHaveCount(0, { timeout: 30_000 });
    };

    await make('Everything', catalog.widgets);
    await page.goto('/workspace');
    await expect(page.locator('.db-widget')).toHaveCount(catalog.widgets.length, { timeout: 30_000 });
    await scrollThrough();
    await shot(page, 'everything', true);
    expect(await page.locator('.db-widget .form-error').allInnerTexts()).toEqual([]);
    console.log('API answers of 400 or more while drawing every widget:', [...new Set(failed)]);
    expect(errors).toEqual([]);
    expect(await accessibilityProblems(page)).toEqual([]);

    for (const count of [5, 10, 20, 30]) {
      await make(`Perf ${count}`, catalog.widgets.slice(0, count));
      let requests = 0;
      const counter = (request: { url: () => string; method: () => string }) => { if (request.url().includes('/api/v1/') && request.method() === 'GET') requests += 1; };
      page.on('request', counter);
      const started = Date.now();
      await page.goto('/workspace');
      await expect(page.locator('.db-widget')).toHaveCount(count, { timeout: 30_000 });
      await expect(page.locator('.db-body [aria-busy="true"]')).toHaveCount(0, { timeout: 30_000 });
      console.log(`${count} widgets: first screen settled in ${Date.now() - started} ms with ${requests} API reads`);
      page.off('request', counter);
    }

    for (const [width, height] of [[320, 640], [375, 700], [390, 844], [430, 900], [768, 1024], [1024, 800], [1440, 900], [1920, 1080]]) {
      await page.setViewportSize({ width, height });
      await page.goto('/workspace');
      await expect(page.locator('.db-widget')).toHaveCount(30, { timeout: 30_000 });
      expect(await sidewaysOverflow(page), `${width}px`).toBeLessThanOrEqual(1);
      const clipped = await page.locator('.db-widget').evaluateAll((nodes) => nodes.filter((node) => node.getBoundingClientRect().right > window.innerWidth + 1).length);
      expect(clipped, `${width}px`).toBe(0);
    }

    await api(page, 'PUT', `${ws}/dashboards/home`, { dashboardId: original });
    const stored = JSON.stringify((await home(page, ws)).layout);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/workspace');
    await expect(widget(page, 'Quick note')).toBeVisible({ timeout: 30_000 });
    expect(await accessibilityProblems(page)).toEqual([]);
    await shot(page, 'phone', true);
    await page.getByRole('button', { name: 'Customise dashboard' }).click();
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    expect(JSON.stringify((await home(page, ws)).layout), 'looking on a phone changes nothing').toBe(stored);
    await page.getByRole('button', { name: 'Customise dashboard' }).click();
    expect(await accessibilityProblems(page)).toEqual([]);
    await option(page, 'Quick note', await widget(page, 'Quick note').evaluate((node) => (node === node.parentElement!.querySelector('.db-widget') ? 'Move later' : 'Move earlier')));
    await saved(page);
    await shot(page, 'phone-edit');
    await page.setViewportSize({ width: 820, height: 1000 });
    await shot(page, 'tablet-edit');
  });
});
