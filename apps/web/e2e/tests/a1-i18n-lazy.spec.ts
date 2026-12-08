import { clerk, clerkSetup } from '@clerk/testing/playwright';
import { expect, test, type Page } from '@playwright/test';
import { de } from '../../app/i18n/de';
import { en } from '../../app/i18n/en';
import { es } from '../../app/i18n/es';
import { fr } from '../../app/i18n/fr';

/**
 * Only the active language's phrases are downloaded (English is always there). Each page must still render complete in each of the four languages, with no console
 * errors (a hydration mismatch is a console error) and no page errors.
 */
const dictionaries = { en, de, es, fr } as const;
const codes = ['en', 'de', 'es', 'fr'] as const;

function watch(page: Page) {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  page.on('console', (message) => { if (message.type() === 'error') problems.push(`console: ${message.text()}`); });
  return problems;
}
// Clerk's development instance logs a few notices on its own; they are not about languages.
const ours = (problems: string[]) => problems.filter((line) => !/clerk|Failed to load resource|favicon|ERR_|net::/i.test(line));

for (const code of codes) {
  test(`public pages render in ${code} with no console errors`, async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: 'aven-lang', value: code, url: baseURL! }]);
    const problems = watch(page);
    for (const path of ['/', '/pricing', '/help/permission-model']) {
      const response = await page.goto(path); expect(response?.status(), path).toBeLessThan(400);
      await expect(page.locator('main, [role="main"]').first()).toBeVisible();
      await page.waitForLoadState('networkidle');
      await expect(page.locator('html')).toHaveAttribute('lang', code);
    }
    expect(ours(problems)).toEqual([]);
  });
}

const email = process.env.E2E_CLERK_USER_EMAIL;
test.describe('the workspace in each language', () => {
  test.skip(!email, 'needs the throwaway Clerk test user that `node e2e/run.mjs` creates');
  test.use({ bypassCSP: true });
  test.beforeAll(async () => { await clerkSetup(); });

  // The signed-in test account is shared by every spec and these run in parallel, so this spec never changes the account's saved language (that leaked into other specs).
  // With no saved language the workspace follows this device's choice, the `aven-lang` cookie, which belongs to this test's own browser context only.
  for (const code of codes) {
    test(`workspace page in ${code}: phrases are the chosen language, one language downloaded, no console errors`, async ({ page, context, baseURL }) => {
      test.setTimeout(120_000);
      await context.addCookies([{ name: 'aven-lang', value: code, url: baseURL! }]);
      const problems = watch(page);
      const downloaded: string[] = [];
      page.on('response', (response) => { if (/\/_next\/static\/chunks\/.*\.js/.test(response.url())) downloaded.push(response.url()); });
      await page.goto('/sign-in');
      await clerk.signIn({ page, emailAddress: email! });
      downloaded.length = 0;
      await page.goto('/workspace/tasks');
      const expected = dictionaries[code]['nav.tasks'];
      await expect(page.getByRole('heading', { level: 1, name: expected })).toBeVisible({ timeout: 45_000 });
      await expect(page.locator('html')).toHaveAttribute('lang', code);
      if (code !== 'en') expect(expected).not.toBe(en['nav.tasks']);
      expect(ours(problems)).toEqual([]);
      // Only this language's file came down: each non-English dictionary has a phrase that is unique to it.
      const bodies = await Promise.all([...new Set(downloaded)].map(async (url) => (await page.request.get(url)).text()));
      const marker = (language: 'de' | 'es' | 'fr') => bodies.some((body) => body.includes(JSON.stringify(dictionaries[language]['nav.projects']).slice(1, -1)));
      for (const other of ['de', 'es', 'fr'] as const) if (other !== code && dictionaries[other]['nav.tasks'] !== en['nav.tasks']) expect(marker(other), `${other} must not be downloaded for ${code}`).toBe(false);
    });
  }
});
