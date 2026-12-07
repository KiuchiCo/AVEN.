import { clerk, clerkSetup } from '@clerk/testing/playwright';
import { expect, test, type Page } from '@playwright/test';

/** A capture made offline that the server later refuses is not dropped silently: the person is told and can copy the text. Runs like authenticated.spec.ts (Clerk development instance only). */
const email = process.env.E2E_CLERK_USER_EMAIL;
const production = (process.env.E2E_CLERK_PUBLISHABLE_KEY ?? '').startsWith('pk_live_') || (process.env.E2E_CLERK_SECRET_KEY ?? '').startsWith('sk_live_');
test.skip(!email || production, production ? 'refusing to run signed-in tests against a production Clerk instance' : 'needs E2E_CLERK_USER_EMAIL (an existing user of a Clerk development instance)');
test.use({ bypassCSP: true });
test.beforeAll(async () => { await clerkSetup(); });

async function signIn(page: Page) {
  await page.goto('/sign-in');
  await clerk.signIn({ page, emailAddress: email! });
  await page.goto('/workspace');
  await expect(page.getByRole('link', { name: 'Inbox' }).first()).toBeVisible({ timeout: 45_000 });
}

test('a refused offline capture is shown with its text, then dismissed', async ({ page, context }) => {
  test.setTimeout(120_000);
  await signIn(page);
  const text = `A3 refused idea ${Date.now().toString(36)}`;
  await page.goto('/workspace/intake');
  await expect(page.getByRole('button', { name: 'Capture', exact: true })).toBeVisible();
  // Once back online the server refuses the capture, as it would for a person who lost access in the meantime.
  await page.route('**/captures', (route) => (route.request().method() === 'POST' ? route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ message: 'Not allowed' }) }) : route.continue()));
  await context.setOffline(true);
  await page.getByRole('textbox', { name: /What needs doing/ }).fill(text);
  await page.getByRole('button', { name: 'Capture', exact: true }).click();
  await expect(page.getByText(/so this is kept on this device/)).toBeVisible();
  await context.setOffline(false);
  const alert = page.getByRole('alert').filter({ hasText: 'were refused by the server' });
  await expect(alert).toBeVisible({ timeout: 30_000 });
  await expect(alert.getByText(text)).toBeVisible();
  await alert.getByRole('button', { name: 'Dismiss' }).click();
  await expect(alert).toBeHidden();
  await page.reload();
  await expect(page.getByRole('link', { name: 'Inbox' }).first()).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'were refused by the server' })).toHaveCount(0);
});
