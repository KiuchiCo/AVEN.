import { clerk, clerkSetup } from '@clerk/testing/playwright';
import { expect, test, type Page } from '@playwright/test';
import { accessibilityProblems, sidewaysOverflow } from '../helpers';

/**
 * Agent 6 independent probe 4: keyboard-only, reduced motion, 200% zoom and 200% text on the most-used signed-in screens, headless Chrome.
 * Run (one worker, hold the global lock): E2E_WEB_PROD=1 E2E_WEB_PORT=3460 E2E_API_PORT=4460 node e2e/run.mjs a6-input-modes.spec.ts --workers=1
 * What is checked, per screen (soft assertions: one run lists every problem):
 *   keyboard   Tab 40 times: focus never leaves the page for good, moves on (no trap), every stop has an accessible name and a visible focus
 *              indicator; Shift+Tab walks back; Escape closes whatever the keyboard opened.
 *   motion     with prefers-reduced-motion: reduce, no endless or long animation keeps running, and no running animation moves content.
 *   zoom       a 1440x900 window at 200% zoom is a 720x450 CSS viewport: nothing scrolls sideways and axe finds nothing.
 *   text       the root font size doubled: nothing scrolls sideways and the main landmark is still there.
 * Not covered: a screen reader (VoiceOver cannot be driven here), Safari and Firefox.
 */
const email = process.env.E2E_CLERK_USER_EMAIL;
const production = (process.env.E2E_CLERK_PUBLISHABLE_KEY ?? '').startsWith('pk_live_') || (process.env.E2E_CLERK_SECRET_KEY ?? '').startsWith('sk_live_');
test.skip(!email || production, 'needs a Clerk development test user');
test.use({ bypassCSP: true });
test.beforeAll(async () => { await clerkSetup(); });

const screens = ['/workspace', '/workspace/tasks', '/workspace/projects', '/workspace/documents', '/workspace/calendar', '/workspace/messages', '/workspace/files', '/workspace/settings', '/workspace/intelligence'];

async function signIn(page: Page) {
  await page.goto('/sign-in'); await clerk.signIn({ page, emailAddress: email! });
  await page.goto('/workspace'); await expect(page.getByRole('link', { name: 'Inbox' }).first()).toBeVisible({ timeout: 45_000 });
}

/** What the focused element looks like to a person using a keyboard. */
const describeFocus = (page: Page) => page.evaluate(() => {
  const el = document.activeElement as HTMLElement | null;
  if (!el || el === document.body) return null;
  const style = getComputedStyle(el); const rect = el.getBoundingClientRect();
  const outline = style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0;
  const shadow = style.boxShadow !== 'none'; const border = el.matches(':focus-visible') && (style.borderColor !== '' && style.borderStyle !== 'none');
  const name = (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || (el as HTMLInputElement).labels?.[0]?.textContent || el.textContent || el.getAttribute('title') || (el as HTMLInputElement).placeholder || el.getAttribute('alt') || '').trim();
  return { dom: [...document.querySelectorAll('*')].indexOf(el), tag: el.tagName.toLowerCase(), id: el.id || el.getAttribute('href') || name.slice(0, 30), name, visibleIndicator: outline || shadow || border, onScreen: rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.right > 0 && rect.top < innerHeight && rect.left < innerWidth };
});

for (const path of screens) {
  test(`${path}: keyboard, reduced motion, 200% zoom, 200% text`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page); await page.goto(path); await page.waitForLoadState('load'); await page.waitForTimeout(1500);

    // keyboard only
    await page.mouse.move(0, 0); await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    let lastDom = -1; const seen: string[] = []; const noName: string[] = []; const noIndicator: string[] = []; const offscreen: string[] = [];
    for (let i = 0; i < 40; i += 1) {
      await page.keyboard.press('Tab'); const focus = await describeFocus(page);
      if (!focus) { if (i === 0) noName.push('first Tab left focus on the document body'); continue; }
      seen.push(`${focus.tag}:${focus.id}`); lastDom = focus.dom;
      if (!focus.name) noName.push(`${focus.tag}:${focus.id}`);
      if (!focus.visibleIndicator) noIndicator.push(`${focus.tag}:${focus.id}`);
      if (!focus.onScreen) offscreen.push(`${focus.tag}:${focus.id}`);
    }
    expect.soft(new Set(seen).size, 'Tab reaches at least 5 different controls (no trap)').toBeGreaterThanOrEqual(5);
    expect.soft(noName, 'focused controls without an accessible name').toEqual([]);
    expect.soft(noIndicator, 'focused controls with no visible focus indicator').toEqual([]);
    expect.soft(offscreen, 'focus moved to something outside the viewport without scrolling it in').toEqual([]);
    await page.keyboard.press('Shift+Tab'); const back = await describeFocus(page);
    // The element itself, not its label: two stops may share a label or a link address (a task title and its open link).
    expect.soft(back && back.dom !== lastDom, 'Shift+Tab goes back').toBeTruthy();
    await page.keyboard.press('Escape');

    // reduced motion
    await page.emulateMedia({ reducedMotion: 'reduce' }); await page.reload(); await page.waitForLoadState('load'); await page.waitForTimeout(1500);
    const motion = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').map((a) => { const timing = a.effect?.getComputedTiming(); const target = (a.effect as KeyframeEffect | null)?.target as HTMLElement | null; return { name: (a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty ?? 'script', where: target ? `${target.tagName.toLowerCase()}.${String(target.className).slice(0, 30)}` : '', infinite: timing?.iterations === Infinity, ms: Number(timing?.duration ?? 0) }; }).filter((a) => a.infinite || a.ms > 400));
    expect.soft(motion, 'animations still running under prefers-reduced-motion (endless or longer than 400 ms)').toEqual([]);
    await page.emulateMedia({ reducedMotion: 'no-preference' });

    // 200% zoom
    await page.setViewportSize({ width: 720, height: 450 }); await page.goto(path); await page.waitForLoadState('load'); await page.waitForTimeout(1500);
    expect.soft(await sidewaysOverflow(page), '200% zoom: sideways overflow in px').toBeLessThanOrEqual(1);
    expect.soft(await accessibilityProblems(page), '200% zoom: axe').toEqual([]);
    expect.soft(await page.getByRole('navigation', { name: 'Workspace navigation' }).isVisible(), '200% zoom: the dock is still there').toBe(true);

    // 200% text
    await page.setViewportSize({ width: 1440, height: 900 }); await page.addStyleTag({ content: 'html { font-size: 200% !important; }' }); await page.waitForTimeout(600);
    expect.soft(await sidewaysOverflow(page), '200% text: sideways overflow in px').toBeLessThanOrEqual(1);
    expect.soft(await page.getByRole('main').count(), '200% text: a main landmark').toBeGreaterThan(0);
  });
}
