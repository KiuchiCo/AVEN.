import { mkdirSync } from 'node:fs';
import { clerk, clerkSetup } from '@clerk/testing/playwright';
import { expect, test, type Page } from '@playwright/test';

/**
 * Motion must never leave the workspace broken: every signed-in screen settles fully visible, with nothing invisible left over the page,
 * at full motion and with the system's reduce-motion setting. MOTION_SHOTS=<dir> also saves a few screenshots there.
 */
const email = process.env.E2E_CLERK_USER_EMAIL;
const production = (process.env.E2E_CLERK_PUBLISHABLE_KEY ?? '').startsWith('pk_live_') || (process.env.E2E_CLERK_SECRET_KEY ?? '').startsWith('sk_live_');
test.skip(!email || production, 'needs E2E_CLERK_USER_EMAIL (a Clerk development user)');
test.use({ viewport: { width: 1440, height: 900 } });

const shots = process.env.MOTION_SHOTS;
async function shot(page: Page, name: string) { if (shots) { mkdirSync(shots, { recursive: true }); await page.screenshot({ path: `${shots}/${name}.jpg`, type: 'jpeg', quality: 55, scale: 'css' }); } }

async function signIn(page: Page) {
  await page.goto('/sign-in'); await clerk.signIn({ page, emailAddress: email! }); await page.goto('/workspace');
  await expect(page.getByRole('link', { name: 'Inbox' }).first()).toBeVisible({ timeout: 45_000 });
}

async function api<T>(page: Page, method: string, path: string, body?: unknown): Promise<T> {
  return page.evaluate(async ({ method, path, body, port }) => {
    const clerk = () => (window as unknown as { Clerk?: { session?: { getToken: () => Promise<string> } } }).Clerk;
    for (let i = 0; i < 100 && !clerk()?.session; i += 1) await new Promise((resolve) => setTimeout(resolve, 100));
    const response = await fetch(`http://127.0.0.1:${port}/api/v1${path}`, { method, headers: { Authorization: `Bearer ${await clerk()!.session!.getToken()}`, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
    const text = await response.text(); return text ? JSON.parse(text) : null;
  }, { method, path, body, port: process.env.E2E_API_PORT ?? '4100' }) as Promise<T>;
}
async function workspacePath(page: Page) {
  const value = await api<{ id: string }[] | { workspaces: { id: string }[] }>(page, 'GET', '/session/workspaces');
  return `/workspaces/${(Array.isArray(value) ? value : value.workspaces)[0].id}`;
}

/** Waits for the page to be drawn and for every animation that ends to have ended. */
async function settle(page: Page) {
  await page.waitForLoadState('load');
  await expect(page.locator('main#workspace-content > *').first()).toBeVisible({ timeout: 45_000 });
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => undefined); // the message stream may never go idle
  // Data can arrive late and start entrances of its own, so wait for a quiet half second. An entrance that keeps restarting never gets one and is reported.
  await page.waitForFunction(() => {
    const state = window as unknown as { quietSince?: number };
    if (document.getAnimations().some((a) => a.playState === 'running' && a.effect?.getComputedTiming().endTime !== Infinity)) { state.quietSince = undefined; return false; }
    state.quietSince ??= performance.now(); return performance.now() - state.quietSince > 500;
  }, undefined, { timeout: 10_000, polling: 100 }).catch(() => undefined);
  await page.evaluate(() => { delete (window as unknown as { quietSince?: number }).quietSince; });
}

/** What is wrong with a settled page: faded content, an animation stuck, a full-window layer in the way, a heading that cannot be hit. */
const problemsOn = (page: Page) => page.evaluate(() => {
  const out: string[] = [];
  const name = (el: Element) => `${el.tagName.toLowerCase()}.${String(el.getAttribute('class') ?? '').slice(0, 50)}`;
  const main = document.querySelector<HTMLElement>('main#workspace-content')!;
  if (main.getBoundingClientRect().height < 20) out.push('main has no height');
  for (const el of [main, ...main.querySelectorAll<HTMLElement>(':scope > *, :scope > * > *, h1, h2')]) {
    const box = el.getBoundingClientRect(); if (!box.width || !box.height || el.closest('.sr-only, .visually-hidden, [hidden]')) continue;
    let opacity = 1; for (let node: Element | null = el; node; node = node.parentElement) opacity *= Number(getComputedStyle(node).opacity);
    if (opacity < 0.99) out.push(`faded (${opacity.toFixed(2)}): ${name(el)}`);
  }
  for (const a of document.getAnimations()) if (a.playState === 'running' && a.effect?.getComputedTiming().endTime !== Infinity) out.push(`still animating: ${(a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty ?? 'script'}`);
  for (const el of document.querySelectorAll<HTMLElement>('body *')) {
    const style = getComputedStyle(el); if (style.position !== 'fixed' || style.pointerEvents === 'none' || style.visibility === 'hidden' || style.display === 'none') continue;
    const box = el.getBoundingClientRect(); if (box.width >= window.innerWidth * 0.9 && box.height >= window.innerHeight * 0.9) out.push(`layer over the page: ${name(el)} opacity ${style.opacity}`);
  }
  for (const el of document.querySelectorAll('[data-state="closing"]')) out.push(`left closing: ${name(el)}`);
  const title = main.querySelector('h1'); const box = title?.getBoundingClientRect();
  if (title && box && box.width && box.top >= 0 && box.bottom <= window.innerHeight) {
    const hit = document.elementFromPoint(box.left + Math.min(box.width / 2, 40), box.top + box.height / 2);
    if (!hit || !(title === hit || title.contains(hit) || hit.contains(title))) out.push(`heading covered by ${hit ? name(hit) : 'nothing'}`);
  }
  return out;
});

function watch(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`${new URL(page.url()).pathname} pageerror: ${error.message}`));
  // The test account is on the Free plan and is not a content admin: those pages are refused by design.
  const gated = /status of 40[23] .*\/(analytics|audit|experience\/admin)/;
  page.on('console', (message) => { if (message.type() === 'error' && !gated.test(`${message.text()} ${message.location().url}`)) errors.push(`${new URL(page.url()).pathname} console: ${message.text().slice(0, 300)} ${message.location().url}`); });
  return errors;
}

const fixed = ['', '/activity', '/analytics', '/approvals', '/automations', '/calendar', '/databases', '/decisions', '/documents', '/files', '/inbox', '/intake',
  '/intelligence', '/intelligence/dashboards', '/intelligence/focus', '/intelligence/graph', '/intelligence/learning', '/intelligence/marketplace', '/intelligence/memory', '/intelligence/mission', '/intelligence/planner', '/intelligence/pulse', '/intelligence/workload',
  '/knowledge', '/knowledge/review', '/labels', '/meetings', '/members', '/messages', '/offline', '/projects', '/search', '/settings', '/settings/audit', '/settings/connections', '/settings/experience', '/settings/experience/admin', '/settings/governance', '/settings/integrations', '/settings/security', '/tasks', '/whiteboards'].map((p) => `/workspace${p}`);
const nested: string[] = [];
const made: string[] = []; // API paths to delete afterwards

test.beforeAll(async ({ browser }) => {
  await clerkSetup();
  const page = await browser.newPage();
  try {
    await signIn(page);
    const ws = await workspacePath(page);
    const create = async (kind: string, body: unknown) => (await api<{ id: string }>(page, 'POST', `${ws}/${kind}`, body)).id;
    const project = await create('projects', { name: 'Motion project' }); made.push(`${ws}/projects/${project}`);
    const task = await create('tasks', { title: 'Motion task', projectId: project, dueAt: new Date(Date.now() + 86_400_000).toISOString() });
    const document = await create('documents', { title: 'Motion document', content: JSON.stringify({ format: 'aven-doc-v1', blocks: [{ id: 'a', type: 'PARAGRAPH', text: 'A short page.' }] }) });
    const decision = await create('decisions', { title: 'Motion decision', status: 'DRAFT' });
    const meeting = await create('meetings', { title: 'Motion meeting' });
    const board = await create('whiteboards', { name: 'Motion board' }); made.push(`${ws}/whiteboards/${board}`);
    await create('databases', { name: 'Motion database' });
    nested.push(...['', '/files', '/milestones', '/settings', '/tasks', '/team'].map((tab) => `/workspace/projects/${project}${tab}`),
      `/workspace/tasks/${task}`, `/workspace/documents/${document}`, `/workspace/documents/${document}/intelligence`, `/workspace/decisions/${decision}`, `/workspace/meetings/${meeting}`, `/workspace/whiteboards/${board}`);
  } finally { await page.close(); }
});

test.afterAll(async ({ browser }) => {
  const page = await browser.newPage();
  try {
    await signIn(page);
    await api(page, 'PATCH', '/session/me', { motionLevel: null, dockPosition: null });
    for (const path of made) await api(page, 'DELETE', path).catch(() => undefined);
  } finally { await page.close(); }
});

const pictured: Record<string, string> = { '/workspace': 'home', '/workspace/tasks': 'tasks', '/workspace/projects': 'projects', '/workspace/calendar': 'calendar', '/workspace/documents': 'documents', '/workspace/messages': 'messages', '/workspace/analytics': 'analytics', '/workspace/settings': 'settings', '/workspace/intelligence': 'intelligence', '/workspace/inbox': 'inbox' };

for (const motion of ['no-preference', 'reduce'] as const) {
  test(`every screen settles visible and unobstructed, without console errors (reducedMotion ${motion})`, async ({ page }) => {
    test.setTimeout(900_000);
    await page.emulateMedia({ reducedMotion: motion });
    await signIn(page);
    const errors = watch(page);
    const problems: string[] = [];
    for (const path of [...fixed, ...nested]) {
      await page.goto(path);
      await settle(page).catch((error: Error) => problems.push(`${path}: ${error.message.split('\n')[0]}`));
      problems.push(...(await problemsOn(page)).map((problem) => `${path}: ${problem}`));
      if (motion === 'no-preference' && pictured[path]) await shot(page, pictured[path]);
    }
    if (motion === 'reduce') expect(await page.evaluate(() => ['--mo-stagger', '--mo-shift-m', '--mo-scale-from'].map((token) => getComputedStyle(document.documentElement).getPropertyValue(token).trim()))).toEqual(['0ms', '0px', '1']);
    expect([...problems, ...errors]).toEqual([]);
  });

  test(`menus and dialogs leave nothing behind, and the next click lands (reducedMotion ${motion})`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.emulateMedia({ reducedMotion: motion });
    await signIn(page);
    const errors = watch(page);
    await settle(page);
    const hitsItself = (selector: string) => page.locator(selector).first().evaluate((el) => { const box = el.getBoundingClientRect(); const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2); return el === hit || el.contains(hit); });

    const create = page.locator('.workspace-create-button');
    await create.click(); await expect(page.locator('.workspace-create-menu')).toBeVisible();
    if (motion === 'no-preference') await shot(page, 'create-menu');
    await page.keyboard.press('Escape');
    // Straight away, while it may still be on its way out: the next click must land underneath.
    await create.click(); await expect(create).toHaveAttribute('aria-expanded', 'true');
    await page.mouse.click(5, 500); await expect(page.locator('.workspace-create-menu')).toHaveCount(0);
    expect(await hitsItself('.workspace-create-button')).toBe(true);

    const more = page.locator('nav.dock .dock__more');
    await more.click(); await expect(page.locator('.more-apps')).toBeVisible();
    if (motion === 'no-preference') { await page.waitForTimeout(400); await shot(page, 'more-apps'); }
    await page.keyboard.press('Escape'); await expect(page.locator('.more-apps')).toHaveCount(0);
    expect(await hitsItself('nav.dock .dock__more')).toBe(true);
    await settle(page); // the hover and focus transitions of the button just used
    expect(await problemsOn(page)).toEqual([]);

    for (const [path, opener] of [['/workspace/projects', /new project/i], ['/workspace/calendar', /new event/i]] as const) {
      await page.goto(path); await settle(page);
      const button = page.getByRole('button', { name: opener }).first();
      for (let round = 0; round < 2; round += 1) {
        await button.click(); await expect(page.getByRole('dialog')).toBeVisible();
        await page.keyboard.press('Escape'); await expect(page.getByRole('dialog')).toHaveCount(0);
      }
      await button.click(); await expect(page.getByRole('dialog')).toBeVisible();
      if (motion === 'no-preference') { await page.waitForTimeout(500); await shot(page, `dialog-${path.split('/').pop()}`); }
      await page.keyboard.press('Escape'); await expect(page.getByRole('dialog')).toHaveCount(0);
      await page.waitForTimeout(400);
      expect(await problemsOn(page), path).toEqual([]);
    }
    expect(errors).toEqual([]);
  });
}

test('the Minimal setting is saved, applied as data-motion and still there after a reload', async ({ page }) => {
  await signIn(page); await page.goto('/workspace/settings'); await settle(page);
  const app = page.locator('.workspace-app');
  await expect(app).toHaveAttribute('data-motion', 'full');
  const tokens = () => page.evaluate(() => ['--mo-stagger', '--mo-shift-m', '--mo-scale-press'].map((token) => getComputedStyle(document.documentElement).getPropertyValue(token).trim()));
  for (const level of ['balanced', 'minimal'] as const) {
    const saved = page.waitForResponse((response) => response.url().endsWith('/session/me') && response.request().method() === 'PATCH');
    await page.locator('label.dock-choice', { has: page.locator(`input[name="motion-level"][value="${level}"]`) }).click();
    expect((await saved).ok()).toBe(true);
    await expect(app).toHaveAttribute('data-motion', level);
    await page.reload(); await settle(page);
    await expect(app).toHaveAttribute('data-motion', level);
    await expect(page.locator(`input[name="motion-level"][value="${level}"]`)).toBeChecked();
  }
  expect(await tokens()).toEqual(['0ms', '0px', '1']);
  await shot(page, 'settings-minimal');
  await api(page, 'PATCH', '/session/me', { motionLevel: null });
  await page.reload(); await settle(page);
  await expect(app).toHaveAttribute('data-motion', 'full');
});

/** How far the sliding highlight is from the current item, in pixels; null when there is no highlight. */
const highlightOff = (page: Page) => page.locator('.dock__items').evaluate((list) => {
  const item = list.querySelector<HTMLElement>('.dock__item.is-active');
  if (!(list as HTMLElement).dataset.indicator && (list as HTMLElement).dataset.indicator !== '') return null;
  if (!item) return 999;
  const style = getComputedStyle(list, '::before'); const [x, y = '0'] = style.translate.split(' ');
  return Math.max(Math.abs(parseFloat(x) - item.offsetLeft), Math.abs(parseFloat(y) - item.offsetTop), Math.abs(parseFloat(style.width) - item.offsetWidth), Math.abs(parseFloat(style.height) - item.offsetHeight));
});
const underActive = (page: Page) => expect.poll(async () => { const off = await highlightOff(page); return off !== null && off <= 1; }, { message: 'highlight under the active item' }).toBe(true);

test('the dock highlight sits under the current item (bottom, left and phone), and hides when the page is not on the dock', async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page);
  const dock = page.locator('nav.dock');
  for (const layout of ['bottom', 'left', 'phone'] as const) {
    if (layout === 'left') { await api(page, 'PATCH', '/session/me', { dockPosition: 'left' }); await page.reload(); await expect(page.locator('.workspace-app')).toHaveAttribute('data-dock', 'left'); }
    if (layout === 'phone') { await api(page, 'PATCH', '/session/me', { dockPosition: null }); await page.setViewportSize({ width: 390, height: 844 }); await page.reload(); }
    await page.goto('/workspace'); await settle(page); await underActive(page);
    for (const name of layout === 'phone' ? ['Inbox', 'Tasks', 'Calendar', 'Home'] : ['Inbox', 'Tasks', 'Calendar', 'Projects', 'Documents', 'Messages', 'Home']) {
      await dock.locator('.dock__items').getByRole('link', { name: new RegExp(`^${name}`) }).click();
      await underActive(page);
    }
    await settle(page);
    await shot(page, `dock-${layout}`);
    await page.goto('/workspace/knowledge'); await settle(page);
    await expect.poll(() => highlightOff(page)).toBeNull();
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/workspace/tasks'); await settle(page); await underActive(page);
  await page.setViewportSize({ width: 900, height: 800 }); await page.waitForTimeout(600); await underActive(page); // after a resize too
});

test('rapid switching along the dock ends on the last place, whole', async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page); await settle(page);
  const errors = watch(page);
  let billingReads = 0; page.on('request', (request) => { if (/\/workspaces\/[^/]+\/billing$/.test(new URL(request.url()).pathname)) billingReads += 1; });
  const links = page.locator('nav.dock .dock__items').getByRole('link');
  for (let round = 0; round < 3; round += 1) for (let i = 0; i < 8; i += 1) { await links.nth(i).click(); await page.waitForTimeout(round === 0 ? 0 : round === 1 ? 60 : 200); }
  await links.nth(2).click();
  await expect(page).toHaveURL(/\/workspace\/tasks$/);
  await settle(page); await page.waitForTimeout(1000); await underActive(page);
  // The plan is read once a minute at most, not on every page change (73 clicks used to be 73 reads against a limit of 60 a minute).
  expect(billingReads).toBeLessThanOrEqual(2);
  expect([...(await problemsOn(page)), ...errors]).toEqual([]);
  if (shots) { // frames of one navigation, in place of a video
    await links.nth(3).click();
    for (const frame of [1, 2, 3]) { await shot(page, `nav-frame-${frame}`); await page.waitForTimeout(frame * 60); }
  }
});

for (const motion of ['no-preference', 'reduce'] as const) {
  test(`dashboard cards still drag into a new order, and a calendar event still drags to another day (reducedMotion ${motion})`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.emulateMedia({ reducedMotion: motion });
    await signIn(page); await settle(page);
    const ws = await workspacePath(page);
    await page.getByRole('button', { name: 'Customise dashboard' }).click();
    const handle = page.locator('.db-widget .db-handle').last();
    await expect(handle).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(1800); // past the entrance
    type Board = { isHome: boolean; layout: { id: string; x: number; y: number; hidden: boolean }[] };
    const layout = async () => (await api<{ dashboards: Board[] }>(page, 'GET', `${ws}/dashboards`)).dashboards.find((board) => board.isHome)!.layout;
    const card = page.locator('.db-widget').filter({ has: page.locator('.db-handle') }).last();
    const id = (await card.getAttribute('data-widget-id'))!;
    await handle.scrollIntoViewIfNeeded();
    const before = (await layout()).find((item) => item.id === id)!;
    const from = (await handle.boundingBox())!;
    await page.mouse.move(from.x + 5, from.y + 5); await page.mouse.down();
    await page.mouse.move(from.x + 5, from.y - 320, { steps: 12 });
    await expect(page.locator('.db-ghost')).toBeVisible();
    await page.mouse.up();
    await expect.poll(async () => (await layout()).find((item) => item.id === id)!.y, { timeout: 20_000 }).toBeLessThan(before.y);
    await settle(page);
    // Every card ends where its grid cell says, with nothing left shifted.
    expect(await page.locator('.db-widget').evaluateAll((cards) => cards.map((el) => { const s = getComputedStyle(el); return [s.translate, s.transform]; }).filter(([a, b]) => !['none', '0px', '0px 0px'].includes(a) || b !== 'none'))).toEqual([]);
    await page.getByRole('button', { name: 'Done', exact: true }).click();

    await page.goto('/workspace/calendar'); await settle(page);
    const key = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    const today = new Date(); const other = new Date(today); other.setDate(today.getDate() + (today.getDay() === 0 ? -1 : 1));
    const title = `Motion drag ${motion} ${Date.now()}`;
    const start = new Date(today); start.setHours(9, 0, 0, 0);
    const event = await api<{ id: string }>(page, 'POST', `${ws}/events`, { title, startsAt: start.toISOString(), endsAt: new Date(start.getTime() + 3_600_000).toISOString() });
    made.push(`${ws}/events/${event.id}`);
    const due = await api<{ id: string }>(page, 'POST', `${ws}/tasks`, { title: `${title} deadline`, dueAt: `${key(today)}T12:00:00.000Z` }); // a deadline is filed under its UTC date
    made.push(`${ws}/tasks/${due.id}`);
    await page.reload(); await settle(page);
    await page.getByRole('button', { name: 'Week', exact: true }).click(); await page.waitForTimeout(500);
    // A deadline has no event id, which once matched "nothing is being dragged" and faded every one.
    await expect(page.locator('.aven-calendar__week-event', { hasText: `${title} deadline` })).toBeVisible();
    await expect(page.locator('.aven-calendar .is-dragging')).toHaveCount(0);
    const chip = page.locator('.aven-calendar__week-event', { hasText: title }).filter({ hasNotText: 'deadline' });
    await chip.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const at = (await chip.boundingBox())!; const target = (await page.locator(`section[data-cal-date="${key(other)}"]`).boundingBox())!;
    const x = at.x + at.width / 2; const y = at.y + at.height / 2;
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 8, y + 8, { steps: 3 }); await page.mouse.move(target.x + target.width / 2, y, { steps: 10 }); await page.mouse.up();
    await expect(page.locator(`section[data-cal-date="${key(other)}"]`).getByText(title, { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.calendar-drag-ghost')).toHaveCount(0);
    await settle(page);
    await page.evaluate(() => window.scrollTo(0, 0)); // the chip was scrolled into view above, which can leave the heading under the sticky top bar
    expect(await problemsOn(page)).toEqual([]);
    await api(page, 'DELETE', `${ws}/events/${event.id}`).catch(() => undefined);
  });
}

test('re-sorting projects glides the cards without replaying their entrance', async ({ page }) => {
  await signIn(page);
  const ws = await workspacePath(page);
  const extra = (await api<{ id: string }>(page, 'POST', `${ws}/projects`, { name: 'Zzz motion' })).id; made.push(`${ws}/projects/${extra}`);
  await page.goto('/workspace/projects'); await settle(page);
  const cards = page.locator('.pw-card');
  await expect(cards.first()).toContainText('Zzz motion'); // newest first
  await page.locator('label.pw-sort select').last().selectOption('NAME');
  await expect(cards.last()).toContainText('Zzz motion');
  expect(await cards.evaluateAll((list) => list.flatMap((card) => card.getAnimations().filter((a) => a instanceof CSSAnimation && a.playState === 'running').map((a) => (a as CSSAnimation).animationName)))).toEqual([]);
});
