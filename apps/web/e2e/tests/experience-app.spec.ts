import { clerk, clerkSetup } from '@clerk/testing/playwright';
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';

/**
 * The Adaptive Experience inside the signed-in app. Same rules as authenticated.spec.ts: a Clerk DEVELOPMENT user only, skipped
 * without one. It changes that user's experience profile and dashboards, so run it on its own with the throwaway user and database.
 */
const email = process.env.E2E_CLERK_USER_EMAIL;
const production = (process.env.E2E_CLERK_PUBLISHABLE_KEY ?? '').startsWith('pk_live_') || (process.env.E2E_CLERK_SECRET_KEY ?? '').startsWith('sk_live_');
test.skip(!email || production, 'needs E2E_CLERK_USER_EMAIL, a user of a Clerk development instance');
test.use({ bypassCSP: true, viewport: { width: 1440, height: 900 } });
test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => { await clerkSetup(); });

const evidence = `${__dirname}/../../../../docs/adaptive-experience/evidence/`;
const apiBase = `http://127.0.0.1:${process.env.E2E_API_PORT ?? '4100'}/api/v1`;
const base = { primaryRole: null, secondaryRoles: [] as string[], industries: [] as string[], subcategories: [] as string[], objectives: [] as string[], knowledgeLevel: null as string | null, languageStyle: null, featureInterests: [] as string[] };
const profiles = {
  student: { ...base, primaryRole: 'student', objectives: ['studies', 'assignments'], knowledgeLevel: 'beginner' },
  professional: { ...base, primaryRole: 'professional', objectives: ['organise_work', 'productivity'] },
  entrepreneur: { ...base, primaryRole: 'entrepreneur', objectives: ['grow_business', 'decisions'] },
  business_owner: { ...base, primaryRole: 'business_owner', objectives: ['business_operations', 'coordinate_teams'] },
  construction: { ...base, primaryRole: 'construction', industries: ['construction'], objectives: ['manage_projects', 'track_deadlines'] },
  freelancer: { ...base, primaryRole: 'freelancer', objectives: ['manage_projects', 'track_deadlines'] },
};
type Answer = { profile: null | { primaryRole: string | null; secondaryRoles: string[]; navOrder: string[] }; config: { navOrder: string[] }; content: Record<string, { title?: string }> };

async function signIn(page: Page) {
  await page.goto('/sign-in');
  await clerk.signIn({ page, emailAddress: email! });
  await page.goto('/workspace');
  await expect(page.locator('.dock__items .dock__item').first()).toBeVisible({ timeout: 45_000 });
}

/** The API as the signed-in person, for setting up a profile and reading back what was really saved. */
const api = async <T>(page: Page, path: string, method = 'GET', body?: unknown) => {
  // Clerk's script finishes loading a little after the page is drawn.
  await page.waitForFunction(() => Boolean((window as unknown as { Clerk?: { session?: unknown } }).Clerk?.session));
  return page.evaluate(async ([url, verb, payload]) => {
  const token = await (window as unknown as { Clerk: { session: { getToken: () => Promise<string> } } }).Clerk.session.getToken();
  const response = await fetch(url!, { method: verb!, headers: { Authorization: `Bearer ${token}`, ...(payload ? { 'Content-Type': 'application/json' } : {}) }, body: payload ?? undefined });
  return { status: response.status, body: await response.json().catch(() => null) };
  }, [`${apiBase}${path}`, method, body === undefined ? null : JSON.stringify(body)]) as Promise<{ status: number; body: T }>;
};

const hrefs = (page: Page, selector: string) => page.locator(selector).evaluateAll((links) => links.map((link) => link.getAttribute('href')!));
const dock = (page: Page) => hrefs(page, '.dock__items a.dock__item');
async function everyPlace(page: Page) {
  const core = await dock(page);
  await page.locator('.dock__more').click();
  await expect(page.locator('#dock-more-apps .more-apps__app').first()).toBeVisible();
  const rest = await hrefs(page, '#dock-more-apps .more-apps__app');
  await page.keyboard.press('Escape');
  return [...core, ...rest].sort();
}
async function open(page: Page, path: string) {
  const loaded = page.waitForResponse((response) => response.url().endsWith('/experience/profile') && response.request().method() === 'GET');
  await page.goto(path); await loaded;
}

test('website choices are only saved to the account when the person says so, and an unset account is offered setup, not forced', async ({ page }) => {
  await signIn(page);
  await api(page, '/experience/profile', 'DELETE');
  await open(page, '/workspace');
  await expect(page.getByText('Tell AVEN. what you do')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const cookie = { name: 'aven-experience', value: encodeURIComponent(JSON.stringify(profiles.freelancer)), url: new URL(page.url()).origin };
  await page.context().addCookies([cookie]);
  await open(page, '/workspace');
  await expect(page.getByText('Save the choices you made on the website')).toBeVisible();
  expect((await api<Answer>(page, '/experience/profile')).body.profile).toBeNull();
  await page.getByRole('button', { name: 'Save to my account' }).click();
  await expect.poll(async () => (await api<Answer>(page, '/experience/profile')).body.profile?.primaryRole).toBe('freelancer');
  expect((await api(page, '/experience/admin/content')).status).toBe(403);
  await open(page, '/workspace/settings/experience');
  await expect(page.getByRole('link', { name: 'Manage website copy' })).toHaveCount(0);
});

test('each profile orders the dock, words the empty screens and keeps every place', async ({ page }) => {
  test.setTimeout(420_000);
  mkdirSync(`${evidence}screenshots`, { recursive: true });
  await signIn(page);
  await api(page, '/experience/profile', 'DELETE');
  await open(page, '/workspace');
  const standard = await dock(page);
  const places = await everyPlace(page);
  const rows: Record<string, unknown> = { none: { dock: standard } };
  for (const [name, profile] of Object.entries(profiles)) {
    await api(page, '/experience/profile', 'DELETE');
    expect((await api(page, '/experience/profile', 'PUT', { ...profile, complete: true })).status).toBe(200);
    await open(page, '/workspace');
    const { config, content } = (await api<Answer>(page, '/experience/profile')).body;
    // The main apps stay on the dock; the profile only changes their order.
    const first = config.navOrder.find((href) => standard.includes(href) && href !== '/workspace' && href !== '/workspace/inbox');
    await expect.poll(async () => (await dock(page))[2], { message: `${name} dock` }).toBe(first);
    const order = await dock(page);
    expect([...order].sort(), `${name} keeps the main apps on the dock`).toEqual([...standard].sort());
    expect(await everyPlace(page), `${name} keeps every place`).toEqual(places);
    await page.screenshot({ path: `${evidence}screenshots/app-home--${name}.png` });
    const empty: Record<string, string> = {};
    for (const section of ['projects', 'tasks', 'documents']) {
      const title = content[`empty.${section}`]?.title;
      if (!title) { empty[section] = '(standard text: no approved variant)'; continue; }
      await open(page, `/workspace/${section}`);
      await expect(page.getByRole('heading', { name: title }).or(page.getByText(title, { exact: true })).first(), `${name} ${section}`).toBeVisible();
      empty[section] = title;
    }
    rows[name] = { dock: order, empty };
  }
  writeFileSync(`${evidence}app-comparison.json`, JSON.stringify(rows, null, 2));
});

test('guidance stays dismissed, widget suggestions explain themselves and only append', async ({ page }) => {
  await signIn(page);
  await api(page, '/experience/profile', 'DELETE');
  await api(page, '/experience/profile', 'PUT', { ...profiles.student, complete: true });
  await open(page, '/workspace/automations');
  const guide = page.getByRole('complementary', { name: 'What an automation can do' }).or(page.getByRole('complementary', { name: 'What is an automation?' }));
  await expect(guide).toBeVisible();
  await guide.getByRole('button', { name: 'Dismiss' }).click();
  await expect(guide).toHaveCount(0);
  await open(page, '/workspace/automations');
  await expect(guide).toHaveCount(0);

  const asked = page.waitForResponse((response) => response.url().includes('/experience/recommendations'));
  await open(page, '/workspace/settings/experience');
  const answer = await asked;
  const workspace = answer.url().match(/workspaces\/([^/]+)/)![1];
  const suggested = ((await answer.json()) as { recommendations: { widget: string; reason: string }[] }).recommendations;
  expect(suggested.length).toBeGreaterThan(1);
  expect(suggested.every((item) => item.reason)).toBe(true);
  const panel = page.getByRole('region', { name: 'Suggested for you' });
  await expect(panel.getByText(suggested[0].reason).first()).toBeVisible();
  type Boards = { dashboards: { id: string; layout: { id: string; widget: string; x: number; y: number }[] }[] };
  const boards = async () => (await api<Boards>(page, `/workspaces/${workspace}/dashboards`)).body.dashboards.flatMap((board) => board.layout);
  const start = (await boards()).length;
  await panel.getByRole('button', { name: 'Add to dashboard' }).first().click();
  await expect(panel.getByRole('status')).toHaveText('Added to your dashboard.');
  const first = await boards();
  expect(first.length).toBe(start + 1);
  await open(page, '/workspace/settings/experience');
  await panel.getByRole('button', { name: 'Add to dashboard' }).first().click();
  await expect(panel.getByRole('status')).toHaveText('Added to your dashboard.');
  const second = await boards();
  expect(second.length).toBe(first.length + 1);
  for (const item of first) expect(second.find((other) => other.id === item.id), 'existing widgets do not move').toMatchObject({ widget: item.widget, x: item.x, y: item.y });
});

test('a manual order wins over later profile changes, and switching adaptation off restores the standard dock', async ({ page }) => {
  await signIn(page);
  await api(page, '/experience/profile', 'DELETE');
  await open(page, '/workspace');
  const standard = await dock(page);
  await api(page, '/experience/profile', 'PUT', { ...profiles.construction, complete: true });
  await open(page, '/workspace/settings/experience');
  const before = await dock(page);
  await page.getByRole('region', { name: 'Navigation order' }).getByRole('button', { name: /^Move .* up$/ }).nth(2).click();
  await expect.poll(() => dock(page)).not.toEqual(before);
  const mine = await dock(page);
  await api(page, '/experience/profile', 'PUT', { primaryRole: 'student', objectives: ['studies'] });
  await open(page, '/workspace/settings/experience');
  await expect.poll(() => dock(page)).toEqual(mine);
  await page.getByRole('button', { name: 'Use the suggested order' }).click();
  await expect.poll(() => dock(page)).not.toEqual(mine);
  // The box changes once the account has saved it.
  const adapt = page.getByLabel('Adapt AVEN. to my profile');
  await adapt.click(); await expect(adapt).not.toBeChecked();
  await expect.poll(() => dock(page)).toEqual(standard);

  // Described in words: nothing changes until it is applied.
  await page.getByRole('textbox', { name: 'Describe your work' }).fill('I am a freelancer and I need to track client deadlines');
  await page.getByRole('button', { name: 'Suggest changes' }).click();
  await expect(page.getByRole('button', { name: 'Apply changes' })).toBeVisible();
  expect((await api<Answer>(page, '/experience/profile')).body.profile?.primaryRole).toBe('student');
  await page.getByRole('button', { name: 'Apply changes' }).click();
  // An existing main role is kept: the new one is added beside it.
  await expect.poll(async () => (await api<Answer>(page, '/experience/profile')).body.profile?.secondaryRoles).toEqual(['freelancer']);
  expect((await api<Answer>(page, '/experience/profile')).body.profile?.primaryRole).toBe('student');
});
