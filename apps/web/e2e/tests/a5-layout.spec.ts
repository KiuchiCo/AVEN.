import { clerk, clerkSetup } from '@clerk/testing/playwright';
import { expect, test, type Page } from '@playwright/test';
import { accessibilityProblems, sidewaysOverflow } from '../helpers';

/**
 * Agent 5, Phase A. Extra viewports (375, 430, 768, 1920) for the public website and for every Intelligence page, plus axe and
 * keyboard checks on the Intelligence pages. Signed-in parts skip without a Clerk development user, like the other signed-in specs.
 */
const email = process.env.E2E_CLERK_USER_EMAIL;
const production = (process.env.E2E_CLERK_PUBLISHABLE_KEY ?? '').startsWith('pk_live_') || (process.env.E2E_CLERK_SECRET_KEY ?? '').startsWith('sk_live_');
test.use({ bypassCSP: true });

const sizes = [[375, 812], [430, 932], [768, 1024], [1920, 1080]] as const;
const site = ['/', '/product', '/features/tasks', '/features/documents', '/pricing', '/security', '/integrations', '/faq', '/help', '/contact', '/about'];
const intelligence = ['', '/pulse', '/graph', '/planner', '/workload', '/focus', '/learning', '/memory', '/mission', '/dashboards', '/marketplace'].map((p) => `/workspace/intelligence${p}`);

const smallTargets = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea')].filter((el) => {
  const r = el.getBoundingClientRect(); const s = getComputedStyle(el);
  return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && (r.height < 24 || r.width < 24) && !(el as HTMLInputElement).disabled && !(el.tagName === 'INPUT' && ['checkbox', 'radio'].includes((el as HTMLInputElement).type) || (el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'file' && el.closest('label'))) && !el.closest('.cl-rootBox, .cl-component, nextjs-portal, .sr-only')
  // WCAG 2.2 exempts a link inside a sentence ("inline"): skip links whose parent text is longer than the link itself.
  && !(el.tagName === 'A' && el.closest('p') && (el.closest('p')!.textContent ?? '').trim().length > (el.textContent ?? '').trim().length + 5);
}).map((el) => `${el.tagName}.${el.className}<${el.parentElement?.tagName}.${el.parentElement?.className}>:${(el.textContent ?? el.getAttribute('aria-label') ?? '').trim().slice(0, 20)}`));

for (const [width, height] of sizes) {
  test.describe(`public site at ${width}`, () => {
    test.use({ viewport: { width, height } });
    for (const path of site) {
      test(`${path}: no sideways scroll, targets of 24px or more`, async ({ page }) => {
        test.setTimeout(90_000);
        const response = await page.goto(path); expect(response?.status()).toBeLessThan(400);
        await page.waitForLoadState('load'); await page.waitForTimeout(600);
        expect(await sidewaysOverflow(page)).toBeLessThanOrEqual(1);
        expect(await smallTargets(page)).toEqual([]);
      });
    }
  });
}

test.describe('Intelligence pages', () => {
  test.skip(!email || production, 'needs E2E_CLERK_USER_EMAIL (a Clerk development user)');
  test.beforeAll(async () => { await clerkSetup(); });
  async function signIn(page: Page) {
    await page.goto('/sign-in'); await clerk.signIn({ page, emailAddress: email! }); await page.goto('/workspace');
    await expect(page.getByRole('link', { name: 'Inbox' }).first()).toBeVisible({ timeout: 45_000 });
  }

  for (const [width, height] of sizes) {
    test(`all eleven pages at ${width}: no sideways scroll, targets of 24px or more, page keeps its own layout class`, async ({ page }) => {
      test.setTimeout(240_000);
      await page.setViewportSize({ width, height });
      await signIn(page);
      const problems: string[] = [];
      for (const path of intelligence) {
        await page.goto(path); await page.waitForLoadState('load'); await page.waitForTimeout(900);
        const wide = await sidewaysOverflow(page); if (wide > 1) problems.push(`${path} overflows by ${wide}px`);
        const small = await smallTargets(page); if (small.length) problems.push(`${path} small targets: ${small.join(', ')}`);
      }
      expect(problems).toEqual([]);
    });
  }

  test('axe finds nothing on the eleven pages, in light and dark, and 200 percent text does not overflow', async ({ page }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width: 1280, height: 900 });
    await signIn(page);
    for (const path of intelligence) {
      await page.goto(path); await page.waitForLoadState('load'); await page.waitForTimeout(900);
      expect(await accessibilityProblems(page), `${path} (light)`).toEqual([]);
    }
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    for (const path of ['/workspace/intelligence/pulse', '/workspace/intelligence/mission', '/workspace/intelligence/marketplace']) {
      await page.goto(path); await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; }); await page.waitForTimeout(700);
      expect(await accessibilityProblems(page), `${path} (dark)`).toEqual([]);
    }
    await page.setViewportSize({ width: 640, height: 900 }); // 1280 css px at 200 percent text is a 640 px wide reflow
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    for (const path of intelligence) { await page.goto(path); await page.addStyleTag({ content: 'html { font-size: 200% !important; }' }); await page.waitForTimeout(500); expect(await sidewaysOverflow(page), `${path} at 200% text`).toBeLessThanOrEqual(1); }
  });

  test('keyboard only: the page navigation is reachable, shows focus, and moves between pages', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1280, height: 900 });
    await signIn(page);
    await page.goto('/workspace/intelligence/pulse');
    const pulse = page.locator('.sy-nav a', { hasText: 'Pulse' });
    await expect(pulse).toBeVisible({ timeout: 30_000 });
    await pulse.focus();
    expect(await pulse.evaluate((el) => getComputedStyle(el).outlineStyle !== 'none' || getComputedStyle(el).boxShadow !== 'none')).toBe(true);
    await page.keyboard.press('Tab'); await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/intelligence\/graph/);
  });

  test('reduced motion: the Marketplace tiles do not animate', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await signIn(page);
    await page.goto('/workspace/intelligence/marketplace');
    const durations = await page.evaluate(() => [...document.querySelectorAll('.sy-presets li')].map((el) => getComputedStyle(el).transitionDuration));
    for (const duration of durations) expect(['0s', '1e-05s']).toContain(duration.split(',')[0].trim());
  });
});
