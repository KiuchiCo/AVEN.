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

  for (const code of codes) {
    test(`workspace page in ${code}: phrases are the chosen language, one language downloaded, no console errors`, async ({ page }) => {
      test.setTimeout(120_000);
      const problems = watch(page);
      const downloaded: string[] = [];
      page.on('response', (response) => { if (/\/_next\/static\/chunks\/.*\.js/.test(response.url())) downloaded.push(response.url()); });
      await page.goto('/sign-in');
      await clerk.signIn({ page, emailAddress: email! });
      await page.goto('/workspace/settings');
      await expect(page.locator('#language-select')).toBeVisible({ timeout: 45_000 });
      // Save the language on the account through the API (what the language card does), then open the page fresh.
      await page.waitForFunction(() => Boolean((window as unknown as { Clerk?: { session?: unknown } }).Clerk?.session), undefined, { timeout: 30_000 });
      const token = await page.evaluate(() => (window as unknown as { Clerk: { session: { getToken: () => Promise<string> } } }).Clerk.session.getToken());
      const saved = await page.request.patch(`http://127.0.0.1:${process.env.E2E_API_PORT ?? '4100'}/api/v1/session/me`, { headers: { Authorization: `Bearer ${token}` }, data: { language: code === 'en' ? null : code } });
      expect(saved.ok()).toBe(true);
      downloaded.length = 0;
      await page.goto('/workspace/tasks');
      const expected = dictionaries[code]['nav.tasks'];
      await expect(page.getByRole('heading', { level: 1, name: expected })).toBeVisible({ timeout: 45_000 });
      await expect(page.locator('html')).toHaveAttribute('lang', code);
      if (code !== 'en') expect(expected).not.toBe(en['nav.tasks']);
      expect(ours(problems)).toEqual([]);
      // Only this language's file came down: each non-English dictionary has a phrase that is unique to it.
      const bodies = await Promise.all([...new Set(downloaded)].map(async (url) => (await page.request.get(url)).text()));
      const has = (dictionary: typeof de, text: string) => bodies.some((body) => body.includes(JSON.stringify(dictionary['nav.projects']).slice(1, -1)) && body.includes(text));
      const marker = (language: 'de' | 'es' | 'fr') => has(dictionaries[language], JSON.stringify(dictionaries[language]['nav.projects']).slice(1, -1));
      for (const other of ['de', 'es', 'fr'] as const) if (other !== code && dictionaries[other]['nav.tasks'] !== en['nav.tasks']) expect(marker(other), `${other} must not be downloaded for ${code}`).toBe(false);
    });
  }
});
