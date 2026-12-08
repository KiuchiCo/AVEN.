import { clerk, clerkSetup } from '@clerk/testing/playwright';
import { expect, test, type Page } from '@playwright/test';
import { accessibilityProblems, sidewaysOverflow } from '../helpers';

/**
 * Signed-in journeys against a real Clerk DEVELOPMENT instance. They are skipped unless E2E_CLERK_USER_EMAIL names an existing user of that instance, and they refuse to run
 * against a production Clerk key. Sign-in uses Clerk's own testing support (@clerk/testing): the helper asks Clerk's backend API for a one-time sign-in ticket for that user,
 * so no password is typed or stored anywhere. Nothing here weakens the app's authentication: the app is signed into by Clerk exactly as in production.
 *
 *   E2E_CLERK_USER_EMAIL         an existing user of the dev instance (use a throwaway test user)
 *   E2E_CLERK_PUBLISHABLE_KEY / E2E_CLERK_SECRET_KEY    the dev instance's keys (read from the root .env by `npm run test:e2e`)
 *
 * `npm run test:e2e` creates and deletes a throwaway test user automatically (see e2e/run.mjs and AVEN_GUIDE.txt, Part B4).
 */
const email = process.env.E2E_CLERK_USER_EMAIL;
const production = (process.env.E2E_CLERK_PUBLISHABLE_KEY ?? '').startsWith('pk_live_') || (process.env.E2E_CLERK_SECRET_KEY ?? '').startsWith('sk_live_');
test.skip(!email || production, production ? 'refusing to run signed-in tests against a production Clerk instance' : 'needs E2E_CLERK_USER_EMAIL (an existing user of a Clerk development instance)');
test.use({ bypassCSP: true });
test.describe.configure({ mode: 'serial' });

async function signIn(page: Page) {
  await page.goto('/sign-in'); // a page that is not protected but loads Clerk
  await clerk.signIn({ page, emailAddress: email! });
  await page.goto('/workspace');
  await expect(page.getByRole('link', { name: 'Inbox' }).first()).toBeVisible({ timeout: 45_000 });
}

test.beforeAll(async () => { await clerkSetup(); });

test.describe('signing in and out', () => {
  test('signed out, protected pages and data are closed; signed in, the workspace opens; signing out closes it again', async ({ page, request }) => {
    expect((await request.get(`http://127.0.0.1:${process.env.E2E_API_PORT ?? '4100'}/api/v1/session/me`)).status()).toBe(401);
    await page.goto('/workspace/projects');
    await expect.poll(() => new URL(page.url()).pathname, { timeout: 30_000 }).toMatch(/sign-in/);
    await signIn(page);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await clerk.signOut({ page });
    await page.goto('/workspace');
    await expect.poll(() => new URL(page.url()).pathname, { timeout: 30_000 }).toMatch(/sign-in/);
  });
});

const screens = ['/workspace', '/workspace/tasks', '/workspace/projects', '/workspace/documents', '/workspace/databases', '/workspace/calendar', '/workspace/messages', '/workspace/files', '/workspace/inbox', '/workspace/knowledge', '/workspace/whiteboards', '/workspace/automations', '/workspace/intelligence', '/workspace/analytics', '/workspace/settings', '/workspace/settings/connections', '/workspace/members'];
for (const [width, height] of [[1440, 900], [768, 1024], [390, 844], [320, 568]] as const) {
  test.describe(`every screen at ${width} × ${height}`, () => {
    test.use({ viewport: { width, height } });
    for (const path of screens) {
      test(`${path}: loads, does not scroll sideways, and has no WCAG 2.2 AA violations`, async ({ page }) => {
        await signIn(page);
        const response = await page.goto(path); expect(response?.status()).toBeLessThan(400);
        await page.waitForLoadState('load'); await page.waitForTimeout(1500);
        expect(await sidewaysOverflow(page), 'sideways overflow in px').toBeLessThanOrEqual(1);
        expect(await accessibilityProblems(page)).toEqual([]);
      });
    }
  });
}

test.describe('working journeys', () => {
  test('a task with no project can have its labels edited on its own page, at phone width too', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page); await page.goto('/workspace/tasks');
    const title = `E2E standalone ${Date.now()}`;
    await page.locator('#quick-add-task').fill(title); await page.locator('#quick-add-task').press('Enter');
    await page.getByRole('link', { name: title }).first().click();
    await page.getByRole('button', { name: 'Edit labels' }).click();
    await page.getByRole('textbox', { name: 'Labels' }).fill('Errands, home');
    await page.getByRole('button', { name: 'Save labels' }).click();
    await expect(page.getByText('#errands', { exact: true }).first()).toBeVisible({ timeout: 15_000 });
    await page.reload(); await expect(page.getByText('#home', { exact: true }).first()).toBeVisible({ timeout: 15_000 }); // saved, not just shown
    expect(await sidewaysOverflow(page), 'sideways overflow in px').toBeLessThanOrEqual(1);
    expect(await accessibilityProblems(page)).toEqual([]);
  });

  test('create a project, see it in the list, and open it', async ({ page }) => {
    await signIn(page); await page.goto('/workspace/projects');
    const name = `E2E project ${Date.now()}`;
    await page.getByRole('button', { name: /new project/i }).first().click();
    await page.getByRole('dialog').getByLabel(/name/i).first().fill(name);
    await page.getByRole('dialog').getByRole('button', { name: /create project/i }).click();
    await expect(page.getByText(name).first()).toBeVisible({ timeout: 20_000 });
  });

  test('settings: the data card downloads a copy, and the delete dialog explains itself and can be cancelled without deleting anything', async ({ page }) => {
    await signIn(page); await page.goto('/workspace/settings');
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /download my data/i }).click()]);
    expect(download.suggestedFilename()).toBe('aven-my-data.json');
    await page.getByRole('button', { name: /delete my account/i }).click();
    const dialog = page.getByRole('dialog', { name: /delete my account/i });
    await expect(dialog.getByRole('listitem')).toHaveCount(6);
    await expect(dialog.getByRole('button', { name: /delete my account permanently/i })).toBeDisabled();
    await page.keyboard.press('Escape'); await expect(dialog).toBeHidden();
    await page.goto('/workspace'); await expect(page.getByRole('link', { name: 'Inbox' }).first()).toBeVisible(); // still signed in, still there
  });

  test('settings: theme choice is remembered and applied', async ({ page }) => {
    await signIn(page); await page.goto('/workspace/settings');
    await page.getByRole('radio', { name: /dark/i }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.reload(); await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.getByRole('radio', { name: /light/i }).click();
  });

  test('dock: the everyday places, then More apps with every other app beside the projects; keys move along it, and Left or Right is saved on the account', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page); await page.goto('/workspace');
    const app = page.locator('.workspace-app');
    const dock = page.getByRole('navigation', { name: 'Workspace navigation' });
    const more = dock.getByRole('button', { name: 'More apps' });
    const panel = page.getByRole('dialog', { name: 'More apps' });
    await expect(app).toHaveAttribute('data-dock', 'bottom');
    await expect.poll(() => dock.locator('.dock__items').getByRole('link').evaluateAll((links) => links.map((link) => link.textContent?.trim()))).toEqual(['Home', 'Inbox', 'Tasks', 'Calendar', 'Projects', 'Documents', 'AI', 'Messages']);
    // After More apps: a line, then the projects.
    const projects = dock.getByRole('list', { name: 'Projects' });
    await expect(projects.getByRole('link', { name: /^E2E project / }).first()).toBeInViewport();
    expect((await projects.boundingBox())!.x).toBeGreaterThan((await more.boundingBox())!.x + (await more.boundingBox())!.width);
    expect((await projects.getByRole('link').first().boundingBox())!.width).toBeLessThanOrEqual(90); // a long name is cut, not widening its tile
    await expect(dock).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: testInfo.outputPath('dock-projects-bottom.png') });
    await expect(dock.getByRole('button', { name: 'Show more destinations' })).toBeHidden(); // it all fits: nothing to scroll
    await expect(more).toBeInViewport({ ratio: 1 }); await expect(more).toHaveAttribute('aria-expanded', 'false');

    await more.click();
    await expect(panel).toBeVisible(); await expect(more).toHaveAttribute('aria-expanded', 'true');
    for (const name of ['Whiteboards', 'Files', 'Databases', 'Knowledge', 'Pulse', 'Focus', 'Planner', 'Workload', 'Meetings', 'Decisions', 'Intake', 'People', 'Automations', 'Approvals', 'Analytics', 'Activity', 'Task Labels', 'Search', 'Settings']) await expect(panel.getByRole('link', { name, exact: true })).toHaveCount(1);
    await expect(panel.getByRole('link', { name: /^E2E project / }).first()).toBeVisible(); // the project made earlier, beside the apps
    await expect(panel).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: testInfo.outputPath('more-apps-bottom.png') });
    await expect(panel.getByRole('searchbox')).toBeFocused();
    await page.keyboard.type('know'); await expect(panel.getByRole('link', { name: 'Whiteboards', exact: true })).toHaveCount(0);
    await page.keyboard.press('Enter'); await page.waitForURL(/\/workspace\/knowledge$/);
    await expect(panel).toBeHidden(); // following a link closes it
    await expect(more).toHaveClass(/is-active/); // the current page is behind More apps
    await expect(dock.locator('[aria-current="page"]')).toHaveCount(0);
    await more.click(); await expect(panel.getByRole('link', { name: 'Knowledge', exact: true })).toHaveAttribute('aria-current', 'page');
    await page.keyboard.press('ArrowDown'); await expect(panel.getByRole('link').first()).toBeFocused();
    await page.keyboard.press('Escape'); await expect(panel).toBeHidden(); await expect(more).toBeFocused();
    await more.click(); await page.mouse.click(40, 300); await expect(panel).toBeHidden(); // a click elsewhere closes it

    await page.goto('/workspace/knowledge/review'); await expect(more).toHaveClass(/is-active/); // a nested page lights its parent's place
    await page.goto('/workspace/projects'); await expect(dock.getByRole('link', { name: 'Projects', exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(more).not.toHaveClass(/is-active/);
    await dock.getByRole('link', { name: 'Projects', exact: true }).focus(); await page.keyboard.press('ArrowRight');
    await expect(dock.getByRole('link', { name: 'Documents', exact: true })).toBeFocused();
    await page.keyboard.press('End'); await expect(projects.getByRole('link').last()).toBeFocused();
    await more.click(); await panel.getByRole('link', { name: '+ New project' }).click();
    await page.waitForURL(/\/workspace\/projects\?new=1$/); await expect(page.getByRole('dialog', { name: 'New project' })).toBeVisible();
    await page.keyboard.press('Escape'); await page.waitForURL(/\/workspace\/projects$/); await expect(page.getByRole('dialog', { name: 'New project' })).toBeHidden();

    await page.goto('/workspace/settings');
    const saved = page.waitForResponse((response) => response.url().endsWith('/session/me') && response.request().method() === 'PATCH');
    await page.locator('label.dock-choice').filter({ hasText: 'Left' }).click();
    await expect(app).toHaveAttribute('data-dock', 'left'); expect((await saved).ok()).toBe(true);
    await expect(page.getByRole('radio', { name: /^Left/ })).toBeChecked();
    await page.reload(); await expect(page.locator('.workspace-app')).toHaveAttribute('data-dock', 'left'); // from the account, not this page
    expect(await sidewaysOverflow(page), 'sideways overflow in px').toBeLessThanOrEqual(1);
    await expect(dock).toBeInViewport({ ratio: 1 }); await expect(dock.getByRole('list', { name: 'Projects' })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('dock-projects-left.png') });
    await more.click(); await expect(panel).toBeInViewport({ ratio: 1 });
    expect((await panel.boundingBox())!.x).toBeGreaterThan((await dock.boundingBox())!.x + (await dock.boundingBox())!.width); // beside the dock, not over it
    await page.screenshot({ path: testInfo.outputPath('more-apps-left.png') });
    await page.keyboard.press('Escape');
    await page.locator('label.dock-choice').filter({ hasText: 'Bottom' }).click(); await expect(page.locator('.workspace-app')).toHaveAttribute('data-dock', 'bottom');
  });

  test('dock on phones: four everyday places and More apps, which holds the rest as a sheet above the bar, at 390 and 320 px', async ({ page }, testInfo) => {
    await signIn(page);
    for (const [width, height] of [[390, 844], [320, 568]]) {
      await page.setViewportSize({ width, height }); await page.goto('/workspace');
      const dock = page.getByRole('navigation', { name: 'Workspace navigation' });
      await expect.poll(() => dock.getByRole('link').evaluateAll((links) => links.map((link) => link.textContent?.trim()))).toEqual(['Home', 'Inbox', 'Tasks', 'Calendar']);
      const more = dock.getByRole('button', { name: 'More apps' });
      await expect(more).toBeInViewport({ ratio: 1 });
      await more.click();
      const panel = page.getByRole('dialog', { name: 'More apps' });
      for (const name of ['Projects', 'Documents', 'Intelligence', 'Messages', 'Knowledge', 'Settings']) await expect(panel.getByRole('link', { name, exact: true })).toHaveCount(1);
      const box = (await panel.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(width + 1); expect(box.y).toBeGreaterThanOrEqual(0);
      expect(await sidewaysOverflow(page), `sideways overflow at ${width}px`).toBeLessThanOrEqual(1);
      await page.screenshot({ path: testInfo.outputPath(`more-apps-${width}.png`) });
      await panel.getByRole('link', { name: 'Documents', exact: true }).click(); await page.waitForURL(/\/workspace\/documents$/);
      await expect(more).toHaveClass(/is-active/);
    }
  });
});

const dayKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
async function dragBetween(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y); await page.mouse.down();
  await page.mouse.move(from.x + 8, from.y + 8, { steps: 3 }); await page.mouse.move(to.x, to.y, { steps: 10 }); await page.mouse.up();
}
const centre = async (locator: import('@playwright/test').Locator) => { const box = (await locator.boundingBox())!; return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; };

test.describe('phase 7 journeys', () => {
  test('messages: react to a message, see who reacted, and take it back', async ({ page }) => {
    await signIn(page); await page.goto('/workspace/messages');
    await page.getByRole('button', { name: 'Add a channel' }).click();
    const channelName = `e2e-${Date.now().toString(36)}`;
    await page.getByLabel('New channel').fill(channelName); await page.getByLabel('New channel').press('Enter');
    // Wait for the new channel's composer: the old channel's composer is still on screen for a moment and would take the message.
    const composer = page.getByRole('textbox', { name: `Message # ${channelName}` });
    await composer.fill('Reaction test'); await composer.press('Enter');
    const message = page.locator('.msgs-message', { hasText: 'Reaction test' });
    await expect(message).toBeVisible({ timeout: 20_000 });
    await message.hover(); await message.locator('summary.msgs-reaction--add').click();
    await page.getByRole('button', { name: 'Celebrate', exact: true }).click();
    const chip = message.getByRole('button', { name: /^Celebrate: 1, from you$/ });
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: 'Celebrate', exact: true })).toBeHidden(); // the picker closed
    await page.reload(); await page.getByRole('button', { name: `# ${channelName}` }).click(); // a reload opens the first channel, which is not this one when others exist
    await expect(page.locator('.msgs-message', { hasText: 'Reaction test' }).getByRole('button', { name: /^Celebrate: 1/ })).toBeVisible({ timeout: 20_000 }); // saved
    await page.locator('.msgs-message', { hasText: 'Reaction test' }).getByRole('button', { name: /^Celebrate: 1/ }).click();
    await expect(page.locator('.msgs-message', { hasText: 'Reaction test' }).getByRole('button', { name: /^Celebrate/ })).toHaveCount(0);
  });

  test('calendar: drag an event to another day, undo it, and lengthen it by dragging its edge', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await signIn(page); await page.goto('/workspace/calendar');
    const today = new Date(); const other = new Date(today); other.setDate(today.getDate() + (today.getDay() === 0 ? -1 : 1)); // stays in this Monday–Sunday week
    await page.getByRole('button', { name: 'New event' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Event title').fill('E2E drag');
    await dialog.getByLabel(/^Ends/).fill(`${dayKey(today)}T10:00`);
    await dialog.getByRole('button', { name: 'Add to calendar' }).click(); await expect(dialog).toBeHidden();

    await page.getByRole('button', { name: 'Week', exact: true }).click();
    const chip = page.locator('.aven-calendar__week-event', { hasText: 'E2E drag' });
    await expect(page.locator(`section[data-cal-date="${dayKey(today)}"]`).getByText('E2E drag')).toBeVisible();
    // Earlier specs leave many events on today, so the chip can sit below the window or under the dock: scroll it to the middle, then drop on the other day at the same height.
    await chip.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    const chipAt = await centre(chip); const target = (await page.locator(`section[data-cal-date="${dayKey(other)}"]`).boundingBox())!;
    await dragBetween(page, chipAt, { x: target.x + target.width / 2, y: chipAt.y });
    await expect(page.locator(`section[data-cal-date="${dayKey(other)}"]`).getByText('E2E drag')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('dialog')).toHaveCount(0); // a drag does not also open the event
    await page.getByRole('status').filter({ hasText: 'Moved “E2E drag”' }).getByRole('button', { name: 'Undo' }).click();
    await expect(page.locator(`section[data-cal-date="${dayKey(today)}"]`).getByText('E2E drag')).toBeVisible({ timeout: 15_000 });

    await page.getByRole('button', { name: 'Day', exact: true }).click();
    const event = page.locator('.aven-calendar__timeline-event', { hasText: 'E2E drag' });
    await expect(event).toContainText(/10:00/);
    const handle = event.locator('.aven-calendar__resize'); const row = (await page.locator('.aven-calendar__hour').first().boundingBox())!;
    await handle.evaluate((element) => element.scrollIntoView({ block: 'center' })); // same as above: a crowded day pushes the edge below the window
    const from = await centre(handle); await dragBetween(page, from, { x: from.x, y: from.y + row.height });
    await expect(event).toContainText(/11:00/, { timeout: 15_000 });
    await page.reload(); await page.getByRole('button', { name: 'Day', exact: true }).click();
    await expect(page.locator('.aven-calendar__timeline-event', { hasText: 'E2E drag' })).toContainText(/11:00/, { timeout: 20_000 }); // saved
  });
});

// Registration, email verification, password reset and multi-factor happen inside Clerk's own screens. Clerk's testing support signs in an existing user but cannot drive those:
// run them by hand against the development instance with a "+clerk_test" address (Clerk accepts the fixed code 424242 for those), as listed in AVEN_GUIDE.txt, Part B4.

test.describe('decision and commitment graph', () => {
  test('record a decision from a project, link a task, change it, review the impact and supersede it', async ({ page }) => {
    test.setTimeout(120_000);
    await signIn(page);
    const stamp = Date.now().toString(36);
    // A project with a task to link.
    await page.goto('/workspace/projects');
    const projectName = `Decision project ${stamp}`;
    await page.getByRole('button', { name: /New project/i }).first().click();
    await page.getByRole('textbox', { name: 'Project name' }).fill(projectName);
    await page.locator('form').filter({ has: page.getByRole('textbox', { name: 'Project name' }) }).locator('button[type="submit"]').click();
    await expect(page.getByRole('heading', { name: projectName })).toBeVisible({ timeout: 30_000 });
    await page.getByRole('link', { name: 'Record a decision' }).click();
    await page.getByLabel('Title').fill(`Launch on the 17th ${stamp}`);
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('heading', { name: `Launch on the 17th ${stamp}` })).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.dc-links').getByRole('link', { name: new RegExp(projectName) })).toBeVisible(); // linked
    await expect(page.locator('.dc-facts').getByRole('link', { name: projectName })).toBeVisible(); // and shown as the source
    // Change the title: the linked project is offered for review, and nothing is changed for us.
    await page.getByRole('button', { name: 'Edit' }).click();
    await page.getByLabel('Title').fill(`Launch on the 24th ${stamp}`);
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('heading', { name: 'Impact review' })).toBeVisible();
    await expect(page.locator('.dc-impacts')).toContainText('title changed from');
    await page.locator('.dc-impacts').getByRole('button', { name: 'Not affected' }).first().click();
    await expect(page.getByRole('heading', { name: 'Impact review' })).toBeHidden();
    // Supersede: the replacement opens and points back at the original.
    await page.getByRole('button', { name: 'Supersede' }).click();
    await page.getByLabel('Title').fill(`Launch on the 31st ${stamp}`);
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('heading', { name: `Launch on the 31st ${stamp}` })).toBeVisible({ timeout: 30_000 });
    await page.getByRole('link', { name: `Launch on the 24th ${stamp}` }).first().click();
    await expect(page.locator('.dc-banner')).toContainText('Replaced by');
    expect(await accessibilityProblems(page)).toEqual([]);
  });
});

/** Calls the test API as the signed-in user (the same requests the app makes). */
async function api<T>(page: Page, method: string, path: string, body?: unknown): Promise<T> {
  return page.evaluate(async ({ method, path, body, port }) => {
    const clerk = () => (window as unknown as { Clerk?: { session?: { getToken: () => Promise<string> } } }).Clerk;
    for (let i = 0; i < 100 && !clerk()?.session; i += 1) await new Promise((resolve) => setTimeout(resolve, 100));
    const token = await clerk()!.session!.getToken();
    const response = await fetch(`http://127.0.0.1:${port}/api/v1${path}`, { method, headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    if (!response.ok) throw new Error(`${method} ${path}: ${response.status}`);
    return response.json();
  }, { method, path, body, port: process.env.E2E_API_PORT ?? '4100' }) as Promise<T>;
}

/** Projects made here count against the plan's project cap (Free allows 5); later specs fail with 402 if they stay. */
test.afterEach(async ({ page }) => {
  await cleanProjects(page, /^(Decision|Meeting|Radar|Client) project /);
});
// "E2E project" is made by one test and read by later ones, so it is removed only after the last test, with a page of its own (the Free plan allows 5 projects).
test.afterAll(async ({ browser }) => {
  const page = await browser.newPage();
  try { await page.goto('/sign-in'); await clerk.signIn({ page, emailAddress: email! }); await page.goto('/workspace'); await cleanProjects(page, /^E2E project /); } finally { await page.close(); }
});
async function cleanProjects(page: Page, pattern: RegExp) {
  try {
    const listed = await api<{ id: string }[] | { workspaces: { id: string }[] }>(page, 'GET', '/session/workspaces');
    const ws = `/workspaces/${(Array.isArray(listed) ? listed : listed.workspaces)[0].id}`;
    for (const project of await api<{ id: string; name: string }[]>(page, 'GET', `${ws}/projects`)) if (pattern.test(project.name)) await api(page, 'DELETE', `${ws}/projects/${project.id}`);
  } catch { /* the page may already be closed */ }
}

test.describe('meeting-to-work', () => {
  test('prepare from an event, keep chosen agenda items, turn notes into a reviewed task linked back to the meeting', async ({ page }) => {
    test.setTimeout(120_000);
    await signIn(page);
    const stamp = Date.now().toString(36);
    const { workspaces } = await api<{ workspaces?: { id: string }[] }>(page, 'GET', '/session/workspaces').then((value) => (Array.isArray(value) ? { workspaces: value as { id: string }[] } : value));
    const ws = `/workspaces/${workspaces![0].id}`;
    const project = await api<{ id: string }>(page, 'POST', `${ws}/projects`, { name: `Meeting project ${stamp}` });
    await api(page, 'POST', `${ws}/tasks`, { title: `Venue contract ${stamp}`, projectId: project.id });
    const event = await api<{ id: string }>(page, 'POST', `${ws}/events`, { title: `Launch review ${stamp}`, startsAt: new Date(Date.now() + 86_400_000).toISOString(), endsAt: new Date(Date.now() + 90_000_000).toISOString(), projectId: project.id });
    await page.goto(`/workspace/meetings?eventId=${event.id}`);
    await expect(page.getByRole('heading', { name: `Prepare: Launch review ${stamp}` })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("link", { name: `Venue contract ${stamp}` })).toBeVisible();
    await expect(page.getByText(new RegExp(`Open in “Meeting project ${stamp}”`))).toBeVisible();
    expect(await accessibilityProblems(page)).toEqual([]);
    await page.getByRole('button', { name: 'Start the meeting record' }).click();
    await expect(page.getByRole('heading', { name: `Launch review ${stamp}` })).toBeVisible({ timeout: 30_000 });
    await page.getByRole('textbox', { name: 'Notes or transcript' }).fill(`Discussed the venue.\nAction: confirm catering ${stamp} by 2031-04-01\nWho books the photographer?`);
    await page.getByRole('button', { name: 'Find actions and decisions' }).click();
    await expect(page.getByRole('heading', { name: 'Review before anything is created' })).toBeVisible();
    await expect(page.getByText('guessed').first()).toBeVisible();
    await page.getByRole('button', { name: 'Create task' }).click();
    await expect(page.getByRole('link', { name: new RegExp(`confirm catering ${stamp}`) })).toBeVisible();
    expect(await accessibilityProblems(page)).toEqual([]);
  });
});

test.describe('early-warning project radar', () => {
  test('an overdue task that others wait on shows as a risk with facts, rule and links, and can be dismissed', async ({ page }) => {
    test.setTimeout(120_000);
    await signIn(page);
    const stamp = Date.now().toString(36);
    const listed = await api<{ id: string }[] | { workspaces: { id: string }[] }>(page, 'GET', '/session/workspaces');
    const ws = `/workspaces/${(Array.isArray(listed) ? listed : listed.workspaces)[0].id}`;
    const project = await api<{ id: string }>(page, 'POST', `${ws}/projects`, { name: `Radar project ${stamp}` });
    const late = await api<{ id: string }>(page, 'POST', `${ws}/tasks`, { title: `Sign contract ${stamp}`, projectId: project.id, dueAt: new Date(Date.now() - 4 * 86_400_000).toISOString() });
    const next = await api<{ id: string }>(page, 'POST', `${ws}/tasks`, { title: `Send invitations ${stamp}`, projectId: project.id });
    await api(page, 'POST', `${ws}/tasks`, { title: `Write FAQ ${stamp}`, projectId: project.id });
    await api(page, 'PUT', `${ws}/tasks/${next.id}/dependencies`, { dependsOnTaskIds: [late.id] });
    await page.goto(`/workspace/projects/${project.id}`);
    const card = page.locator('.rr-card', { has: page.getByRole('heading', { name: `“Sign contract ${stamp}” is overdue and holding up other work` }) });
    await expect(card).toBeVisible({ timeout: 30_000 });
    await expect(card.getByText('Facts')).toBeVisible(); await expect(card.getByText('Estimate')).toBeVisible();
    await expect(card.getByRole('link', { name: 'Open the delayed task' })).toHaveAttribute('href', `/workspace/tasks/${late.id}`);
    expect(await accessibilityProblems(page)).toEqual([]);
    await card.getByRole('button', { name: 'Not a risk' }).click();
    await expect(card).toBeHidden();
    await expect(page.getByText(/hidden by your team’s feedback/)).toBeVisible();
  });
});

test.describe('universal capture inbox', () => {
  test('capture a request, see why it was classified, route it to a task and follow the link', async ({ page }) => {
    test.setTimeout(120_000);
    await signIn(page);
    const stamp = Date.now().toString(36);
    await page.goto('/workspace/intake');
    await page.getByRole('textbox', { name: /What needs doing/ }).fill(`Urgent: renew the venue insurance ${stamp} by 2031-06-01`);
    await page.getByRole('button', { name: 'Capture', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Captured.' })).toBeVisible();
    await expect(page.locator('.ci-triage')).toContainText('Uses urgent wording.');
    await expect(page.locator('.ci-triage')).toContainText('Mentions a date: 2031-06-01.');
    expect(await accessibilityProblems(page)).toEqual([]);
    await page.locator('.ci-triage').getByRole('button', { name: 'Route' }).click();
    await expect(page.locator('.ci-triage').getByText(/^Routed to:/)).toBeVisible();
    await page.locator('.ci-triage').getByRole('link', { name: 'New task' }).click();
    await expect(page.getByText(`renew the venue insurance ${stamp}`).first()).toBeVisible({ timeout: 30_000 });
  });
});

test.describe('AI action policies and approvals', () => {
  // A live model is not available to e2e, so the proposal, approval and undo paths are covered by the API integration test (approvals.test.mjs).
  test('the owner sees the approvals queue and the policy, and a policy change is kept', async ({ page }) => {
    test.setTimeout(120_000);
    await signIn(page);
    await page.goto('/workspace/approvals');
    await expect(page.getByRole('heading', { name: 'Approvals', exact: true })).toBeVisible();
    await expect(page.getByText('No proposals waiting')).toBeVisible();
    const proposals = page.getByRole('checkbox', { name: /Propose changes/ });
    await expect(proposals).toBeChecked();
    await expect(proposals).toBeEnabled();
    expect(await accessibilityProblems(page)).toEqual([]);
    await proposals.uncheck();
    await expect(proposals).not.toBeChecked();
    await page.reload();
    await expect(page.getByRole('checkbox', { name: /Propose changes/ })).not.toBeChecked();
    await page.getByRole('checkbox', { name: /Propose changes/ }).check();
    await expect(page.getByRole('checkbox', { name: /Propose changes/ })).toBeChecked();
  });
});

test.describe('knowledge freshness and conflict checks', () => {
  test('set a review schedule and steward, see why an item needs review, and confirm it is current', async ({ page }) => {
    test.setTimeout(120_000);
    await signIn(page);
    const stamp = Date.now().toString(36);
    const { workspaces } = await api<{ workspaces?: { id: string }[] }>(page, 'GET', '/session/workspaces').then((value) => (Array.isArray(value) ? { workspaces: value as { id: string }[] } : value));
    const ws = `/workspaces/${workspaces![0].id}`;
    const created = await api<{ id: string }>(page, 'POST', `${ws}/knowledge`, { title: `Travel policy ${stamp}`, content: 'Book flights 14 days ahead.' });
    await api(page, 'POST', `${ws}/knowledge`, { title: `Travel policy ${stamp} (draft)`, content: 'Book flights 21 days ahead.' });
    await page.goto('/workspace/knowledge/review');
    const card = page.locator('.kf-review > li').filter({ has: page.getByRole('heading', { name: `Travel policy ${stamp}`, exact: true }) });
    await expect(card.getByText('Possible conflict')).toBeVisible();
    await expect(card).toContainText('14 days here, 21 days there');
    expect(await accessibilityProblems(page)).toEqual([]);
    await card.getByLabel('Review').selectOption('30');
    await expect(card.getByLabel('Review')).toHaveValue('30');
    await card.getByRole('button', { name: 'Still current' }).click();
    await expect(card.getByText(/Confirmed current by/)).toBeVisible();
    const view = await api<{ freshness: { state: string }; reviewEveryDays: number }>(page, 'GET', `${ws}/knowledge/${created.id}/freshness`);
    expect([view.freshness.state, view.reviewEveryDays]).toEqual(['REVIEWED', 30]);
  });
});

test.describe('offline workspace', () => {
  test('a capture made offline is kept on the device, sent once on reconnect, and the sync page says what works offline', async ({ page, context }) => {
    test.setTimeout(120_000);
    await signIn(page);
    const stamp = Date.now().toString(36);
    const { workspaces } = await api<{ workspaces?: { id: string }[] }>(page, 'GET', '/session/workspaces').then((value) => (Array.isArray(value) ? { workspaces: value as { id: string }[] } : value));
    const ws = `/workspaces/${workspaces![0].id}`;
    await page.goto('/workspace/offline');
    await expect(page.getByRole('heading', { name: 'Offline and sync' })).toBeVisible();
    await expect(page.getByText('Nothing is waiting on this device.')).toBeVisible();
    expect(await accessibilityProblems(page)).toEqual([]);
    await page.goto('/workspace/intake');
    await expect(page.getByRole('button', { name: 'Capture', exact: true })).toBeVisible();
    await context.setOffline(true);
    await expect(page.getByText(/You’re offline\./)).toBeVisible();
    await page.getByRole('textbox', { name: /What needs doing/ }).fill(`Offline idea ${stamp}`);
    await page.getByRole('button', { name: 'Capture', exact: true }).click();
    await expect(page.getByText(/so this is kept on this device/)).toBeVisible();
    await context.setOffline(false);
    await expect.poll(async () => (await api<{ title: string }[]>(page, 'GET', `${ws}/captures?q=${encodeURIComponent(`Offline idea ${stamp}`)}`)).length, { timeout: 30_000 }).toBe(1);
    await page.waitForTimeout(1_000);
    expect((await api<{ title: string }[]>(page, 'GET', `${ws}/captures?q=${encodeURIComponent(`Offline idea ${stamp}`)}`)).length).toBe(1);
  });
});

test.describe('client and partner spaces', () => {
  // One test account: it invites its own email, so the whole portal path runs; the outsider boundary is covered by portal.test.mjs.
  test('share chosen items in a client space, accept the invitation, and see only those items in the portal', async ({ page }) => {
    test.setTimeout(150_000);
    await signIn(page);
    const stamp = Date.now().toString(36);
    const { workspaces } = await api<{ workspaces?: { id: string }[] }>(page, 'GET', '/session/workspaces').then((value) => (Array.isArray(value) ? { workspaces: value as { id: string }[] } : value));
    const ws = `/workspaces/${workspaces![0].id}`;
    const me = await api<{ email?: string; user?: { email: string } }>(page, 'GET', '/session/me');
    const email = me.email ?? me.user!.email;
    const project = await api<{ id: string }>(page, 'POST', `${ws}/projects`, { name: `Client project ${stamp}` });
    await api(page, 'POST', `${ws}/documents`, { title: `Shared brief ${stamp}`, content: '', projectId: project.id });
    await api(page, 'POST', `${ws}/documents`, { title: `Private notes ${stamp}`, content: '', projectId: project.id });
    await page.goto(`/workspace/projects/${project.id}`);
    await page.getByLabel('New client space').fill(`Acme ${stamp}`);
    await page.locator('form.cs-new').getByRole('button', { name: 'Create', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('checkbox', { name: `Shared brief ${stamp}` }).check();
    await dialog.getByRole('button', { name: 'Save what it shares' }).click();
    await expect(dialog.getByText(/changed what the client space/)).toBeVisible();
    await dialog.getByLabel('Invite by email').fill(email);
    await dialog.getByRole('button', { name: 'Invite', exact: true }).click();
    const link = await dialog.getByLabel('Invitation link').inputValue();
    expect(await accessibilityProblems(page)).toEqual([]);
    await page.goto(new URL(link).pathname + new URL(link).search);
    await page.getByRole('button', { name: 'Accept and open' }).click();
    await expect(page.getByRole('heading', { name: `Acme ${stamp}` })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(`Shared brief ${stamp}`)).toBeVisible();
    await expect(page.getByText(`Private notes ${stamp}`)).toHaveCount(0);
    expect(await accessibilityProblems(page)).toEqual([]);
    await page.getByLabel('What do you need?').fill(`Please add the logo ${stamp}`);
    await page.getByRole('button', { name: 'Send request' }).click();
    await expect(page.getByText('Sent. The team will review it.')).toBeVisible();
    await expect.poll(async () => (await api<{ channel: string }[]>(page, 'GET', `${ws}/captures?q=${encodeURIComponent(`logo ${stamp}`)}`)).filter((item) => item.channel === 'PORTAL').length).toBe(1);
  });
});
