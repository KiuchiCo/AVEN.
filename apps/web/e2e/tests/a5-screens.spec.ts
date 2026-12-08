import { clerk, clerkSetup } from '@clerk/testing/playwright';
import { expect, test, type Page } from '@playwright/test';
import { accessibilityProblems, sidewaysOverflow } from '../helpers';

/**
 * Agent 5, Phase A part 2: the rest of the signed-in screens at six sizes, the dock and its panels, dark mode and forced colours,
 * empty / error / offline states, and screenshots of the Intelligence pages. Skips without a Clerk development user.
 */
const email = process.env.E2E_CLERK_USER_EMAIL;
const production = (process.env.E2E_CLERK_PUBLISHABLE_KEY ?? '').startsWith('pk_live_') || (process.env.E2E_CLERK_SECRET_KEY ?? '').startsWith('sk_live_');
test.skip(!email || production, 'needs E2E_CLERK_USER_EMAIL (a Clerk development user)');
test.use({ bypassCSP: true });
test.beforeAll(async () => { await clerkSetup(); });

const screens = ['', '/inbox', '/tasks', '/projects', '/documents', '/databases', '/calendar', '/messages', '/files', '/whiteboards', '/knowledge', '/analytics', '/automations', '/approvals', '/settings', '/settings/experience', '/members', '/search'].map((p) => `/workspace${p}`);
const sizes = [[320, 640], [375, 812], [768, 1024], [1024, 768], [1440, 900], [1920, 1080]] as const;

async function signIn(page: Page) {
  await page.goto('/sign-in'); await clerk.signIn({ page, emailAddress: email! }); await page.goto('/workspace');
  await expect(page.getByRole('link', { name: 'Inbox' }).first()).toBeVisible({ timeout: 45_000 });
}
async function open(page: Page, path: string) { await page.goto(path); await page.waitForLoadState('load'); await page.waitForTimeout(1200); }

const smallTargets = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea')].filter((el) => {
  const r = el.getBoundingClientRect(); const s = getComputedStyle(el);
  return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && (r.height < 24 || r.width < 24) && !(el as HTMLInputElement).disabled && !(el.tagName === 'INPUT' && ['checkbox', 'radio'].includes((el as HTMLInputElement).type) || (el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'file' && el.closest('label'))) && !el.closest('.cl-rootBox, .cl-component, nextjs-portal, .sr-only')
    && !(el.tagName === 'A' && el.closest('p') && (el.closest('p')!.textContent ?? '').trim().length > (el.textContent ?? '').trim().length + 5);
}).map((el) => `${el.tagName}.${String(el.className).slice(0, 40)}:${(el.textContent ?? el.getAttribute('aria-label') ?? '').trim().slice(0, 20)}`));

for (const [width, height] of sizes) {
  test(`screens at ${width}: no sideways scroll, targets of 24px or more, axe clean`, async ({ page }) => {
    test.setTimeout(900_000);
    await page.setViewportSize({ width, height });
    await signIn(page);
    const problems: string[] = [];
    for (const path of screens) {
      await open(page, path);
      const wide = await sidewaysOverflow(page); if (wide > 1) problems.push(`${path} overflows by ${wide}px`);
      const small = await smallTargets(page); if (small.length) problems.push(`${path} small targets: ${small.slice(0, 6).join(', ')}`);
      const axe = await accessibilityProblems(page); if (axe.length) problems.push(`${path} axe: ${axe.join(' | ')}`);
    }
    expect(problems).toEqual([]);
  });
}

test('200 percent text: nothing overflows sideways on any screen', async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page);
  const problems: string[] = [];
  // 640: a 1280 px window at 200 percent zoom. 1440: a wide window whose text alone is doubled (the browser's "text size" setting).
  for (const width of [640, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of screens) {
      await open(page, path); await page.addStyleTag({ content: 'html { font-size: 200% !important; }' }); await page.waitForTimeout(400);
      const wide = await sidewaysOverflow(page);
      if (wide > 1) {
        const culprits = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('body *')].filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1 && getComputedStyle(el).position !== 'fixed').slice(0, 5).map((el) => `${el.tagName}.${String(el.className).slice(0, 40)}`));
        // The widest box that sticks out and the boxes above it, with their left and right edges and column definition: enough to see which one is too wide.
        const chain = await page.evaluate(() => { const out: string[] = []; let el = [...document.querySelectorAll<HTMLElement>('body *')].find((node) => node.getBoundingClientRect().right > window.innerWidth + 1 && getComputedStyle(node).position !== 'fixed') ?? null; for (let i = 0; el && i < 8; i += 1, el = el.parentElement) { const r = el.getBoundingClientRect(); out.push(`${el.tagName}.${String(el.className).slice(0, 24)}[${Math.round(r.left)}-${Math.round(r.right)}${getComputedStyle(el).display === 'grid' ? ' cols ' + getComputedStyle(el).gridTemplateColumns.slice(0, 40) : ''}]`); } return out.join(' < '); });
        console.log(`${path} at ${width}: ${chain}`);
        problems.push(`${path} at ${width} overflows by ${wide}px: ${culprits.join(', ')}`);
      }
    }
  }
  expect(problems).toEqual([]);
});

for (const [width, height] of [[375, 812], [768, 1024]] as const) {
  test(`dock at ${width}: never covers content, stays reachable, works by keyboard; More apps panel and menus trap, close and return focus`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width, height });
    await signIn(page);
    for (const path of ['/workspace', '/workspace/tasks', '/workspace/settings', '/workspace/intelligence/pulse']) {
      await open(page, path);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(400);
      const covered = await page.evaluate(() => {
        const dock = document.querySelector('nav.dock')?.getBoundingClientRect(); if (!dock || dock.width === 0) return ['no dock'];
        // Content that sits under the dock when scrolled to the end: any visible control or text block whose box meets the dock box.
        return [...document.querySelectorAll<HTMLElement>('main a[href], main button, main input, main select, main textarea, main p, main h1, main h2, main h3')].filter((el) => {
          const r = el.getBoundingClientRect(); const s = getComputedStyle(el);
          return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && !el.closest('nav.dock') && !el.closest('details:not([open]) > :not(summary)') && getComputedStyle(el).position !== 'fixed' && r.bottom > dock.top + 1 && r.top < dock.bottom && r.right > dock.left && r.left < dock.right;
        }).map((el) => `${el.tagName}:${(el.textContent ?? '').trim().slice(0, 20)}`).slice(0, 5);
      });
      expect(covered, `${path}: content under the dock at the end of the page`).toEqual([]);
    }
    await open(page, '/workspace');
    // keyboard: tab into the dock, arrows move, Home and End work
    const first = page.locator('nav.dock .dock__item').first();
    await first.focus();
    await page.keyboard.press('ArrowRight');
    expect(await page.evaluate(() => document.activeElement?.closest('nav.dock') !== null)).toBe(true);
    await page.keyboard.press('End');
    expect(await page.evaluate(() => document.activeElement?.classList.contains('dock__more') || document.activeElement?.classList.contains('dock__item'))).toBe(true);
    // More apps: labelled dialog, focus goes inside, Escape closes and focus returns to the button
    const more = page.locator('nav.dock .dock__more');
    await more.focus(); await page.keyboard.press('Enter');
    const panel = page.getByRole('dialog', { name: /more/i });
    await expect(panel).toBeVisible();
    expect(await page.evaluate(() => document.activeElement?.closest('.more-apps') !== null)).toBe(true);
    for (let i = 0; i < 6; i += 1) await page.keyboard.press('ArrowDown');
    expect(await page.evaluate(() => document.activeElement?.closest('.more-apps') !== null), 'arrows keep focus inside the panel').toBe(true);
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    expect(await page.evaluate(() => document.activeElement?.classList.contains('dock__more'))).toBe(true);
    // every menu button in the top bar: opens, Escape closes it and focus comes back
    const menus = page.locator('.workspace-topbar button[aria-expanded]');
    const count = await menus.count();
    for (let i = 0; i < count; i += 1) {
      const button = menus.nth(i); if (!(await button.isVisible())) continue;
      await button.focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(250);
      if ((await button.getAttribute('aria-expanded')) !== 'true') continue;
      await page.keyboard.press('Escape'); await page.waitForTimeout(250);
      expect(await button.getAttribute('aria-expanded'), `menu ${i} closes on Escape`).not.toBe('true');
      expect(await button.evaluate((el) => el === document.activeElement), `menu ${i} returns focus`).toBe(true);
    }
  });
}

test('dark mode and forced colours on the six most used screens: axe clean, no overflow', async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page);
  const six = ['/workspace', '/workspace/tasks', '/workspace/projects', '/workspace/documents', '/workspace/calendar', '/workspace/messages'];
  const problems: string[] = [];
  await page.emulateMedia({ colorScheme: 'dark' });
  for (const path of six) {
    await open(page, path); await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; }); await page.waitForTimeout(500);
    const axe = await accessibilityProblems(page); if (axe.length) problems.push(`${path} dark axe: ${axe.join(' | ')}`);
  }
  await page.emulateMedia({ colorScheme: 'light', forcedColors: 'active' });
  for (const path of six) {
    await open(page, path);
    const wide = await sidewaysOverflow(page); if (wide > 1) problems.push(`${path} forced-colors overflow ${wide}px`);
    const invisible = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('nav.dock .dock__item, .workspace-topbar button, .workspace-topbar a')].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && getComputedStyle(el).color === getComputedStyle(el.closest('nav, header') ?? document.body).backgroundColor; }).length);
    if (invisible) problems.push(`${path} forced-colors: ${invisible} controls the same colour as their background`);
  }
  expect(problems).toEqual([]);
});

test('empty, error and offline states: list screens say what happened and what to do next', async ({ page, context }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page);
  const sample = ['/workspace/tasks', '/workspace/projects', '/workspace/documents', '/workspace/databases', '/workspace/files', '/workspace/whiteboards', '/workspace/approvals', '/workspace/automations'];
  const problems: string[] = [];
  const state = (path: string) => page.evaluate(() => { const main = document.querySelector('main') ?? document.body; return { text: (main.textContent ?? '').trim().length, actions: main.querySelectorAll('a[href], button').length, alerts: main.querySelectorAll('[role="alert"], .form-error, [class*="error"], [class*="empty"]').length }; }).then((s) => ({ path, ...s }));
  // 1. real (probably empty) data: not a blank panel, and something to do next
  for (const path of sample) { await open(page, path); const s = await state(path); if (s.text < 20 || s.actions < 1) problems.push(`${path} looks blank: ${JSON.stringify(s)}`); }
  // 2. the API fails: a message, not a blank panel
  await page.route(/\/api\/v1\/workspaces\//, (route) => route.abort());
  for (const path of sample) {
    await open(page, path);
    const s = await state(path);
    const message = await page.evaluate(() => /could(n.t| not)|unable|failed|error|try again|offline|connection|went wrong|not connected/i.test((document.querySelector('main') ?? document.body).textContent ?? ''));
    if (s.text < 20 || !message) problems.push(`${path} shows no error message when the API is unreachable: ${JSON.stringify(s)}`);
  }
  await page.unroute(/\/api\/v1\/workspaces\//);
  // 3. offline after load: the app says so
  await open(page, '/workspace/tasks');
  await context.setOffline(true); await page.waitForTimeout(2500);
  const offlineMessage = await page.evaluate(() => /offline|no connection|not connected|reconnect/i.test(document.body.textContent ?? ''));
  await context.setOffline(false);
  if (!offlineMessage) problems.push('going offline shows no message anywhere on /workspace/tasks');
  expect(problems).toEqual([]);
});

test('screenshots of the Intelligence pages at 375 and 1440 (for a person to look at)', async ({ page }) => {
  test.setTimeout(300_000);
  const dir = process.env.A5_SHOTS;
  test.skip(!dir, 'set A5_SHOTS to a folder to save the screenshots');
  await signIn(page);
  for (const [width, height] of [[320, 640], [375, 812], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    await open(page, '/workspace'); await page.screenshot({ path: `${dir}/${width}-home.png` });
    for (const path of ['', '/pulse', '/graph', '/planner', '/workload', '/focus', '/learning', '/memory', '/mission', '/dashboards', '/marketplace']) {
      await open(page, `/workspace/intelligence${path}`);
      await page.screenshot({ path: `${dir}/${width}-${path.replace('/', '') || 'assistant'}.png`, fullPage: false });
    }
  }
});
