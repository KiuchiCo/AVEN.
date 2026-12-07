import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { accessibilityProblems, sidewaysOverflow } from '../helpers';

/** The same public pages under each Experience Profile, read back from the rendered DOM. Evidence goes to docs/adaptive-experience/evidence. */
const evidence = `${__dirname}/../../../../docs/adaptive-experience/evidence/`;
const webPort = process.env.E2E_WEB_PORT ?? '3100';
const base = { primaryRole: null, secondaryRoles: [], industries: [], subcategories: [], objectives: [] as string[], knowledgeLevel: null, languageStyle: null, featureInterests: [] };
const profiles = {
  none: null,
  student: { ...base, primaryRole: 'student', objectives: ['studies', 'assignments'] },
  professional: { ...base, primaryRole: 'professional', objectives: ['organise_work', 'productivity'] },
  entrepreneur: { ...base, primaryRole: 'entrepreneur', objectives: ['grow_business', 'decisions'] },
  business_owner: { ...base, primaryRole: 'business_owner', objectives: ['business_operations', 'coordinate_teams'] },
  construction: { ...base, primaryRole: 'construction', industries: ['construction'], objectives: ['manage_projects', 'track_deadlines'] },
  freelancer: { ...base, primaryRole: 'freelancer', objectives: ['manage_projects', 'track_deadlines'] },
};
const pages = ['/', '/features/projects', '/pricing', '/product', '/features/automations'];

const choose = async (page: Page, profile: object | null) => {
  await page.context().clearCookies({ name: 'aven-experience' });
  if (profile) await page.context().addCookies([{ name: 'aven-experience', value: encodeURIComponent(JSON.stringify(profile)), url: `http://127.0.0.1:${webPort}` }]);
};

const read = (page: Page) => page.evaluate(() => {
  const text = (node: Element | null | undefined) => (node?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const all = (selector: string) => [...document.querySelectorAll(selector)].map((node) => text(node));
  const main = document.querySelector('main')!;
  return {
    h1: document.querySelector('main h1')?.getAttribute('aria-label') ?? text(document.querySelector('main h1')),
    lead: text(main.querySelector('.site-lead, .site-hero2-lead')),
    kicker: text(main.querySelector('.site-kicker')),
    cta: text(main.querySelector('.site-actions a')),
    goals: all('[aria-labelledby="goals-title"] h3'),
    everyday: all('.site-core strong'),
    menu: all('#site-product-menu .site-mega2-start strong'),
    menuLinks: [...document.querySelectorAll('#site-product-menu a[href^="/features/"]')].map((a) => a.getAttribute('href')!).sort(),
    footerLinks: document.querySelectorAll('.site-footer a').length,
    audiences: all('.site-audiences h3'),
    forYou: all('[aria-label="For you"] li'),
    startWith: all('[aria-labelledby="for-you-title"] h3'),
    pricingNote: text(document.querySelector('[aria-labelledby="for-you"]')),
    plans: all('.site-table, .site-pricing-board-section'),
    canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? '',
    title: document.title,
    // The existing automation demo plays itself on scroll, so its status line is timing, not content.
    mainText: text(main).replace(text(main.querySelector('.site-flow-log')) || '\0', ''),
  };
});

test.describe.configure({ mode: 'serial' });

test('the same pages differ by profile, identically each time, and nothing disappears', async ({ page }) => {
  test.setTimeout(420_000);
  // Entrance animations off, so each screenshot shows the finished page.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  mkdirSync(`${evidence}screenshots`, { recursive: true });
  const problems: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') problems.push(`console ${page.url()}: ${message.text()}`); });
  page.on('response', (response) => { if (response.status() >= 400) problems.push(`HTTP ${response.status()} ${response.url()}`); });
  const results: Record<string, Record<string, Awaited<ReturnType<typeof read>>>> = {};
  for (const path of pages) {
    results[path] = {};
    for (const [name, profile] of Object.entries(profiles)) {
      await choose(page, profile);
      await page.goto(path);
      results[path][name] = await read(page);
      await page.screenshot({ path: `${evidence}screenshots/${path === '/' ? 'home' : path.slice(1).replace(/\//g, '-')}--${name}.png` });
      await page.reload();
      expect(await read(page), `${path} ${name} is stable`).toEqual(results[path][name]);
    }
  }
  writeFileSync(`${evidence}public-comparison.json`, JSON.stringify(results, null, 2));
  writeFileSync(`${evidence}console-and-requests.txt`, problems.join('\n') || 'No console errors and no failed requests.');

  const names = Object.keys(profiles).filter((name) => name !== 'none');
  const home = results['/'];
  expect(new Set(names.map((name) => home[name].h1)).size).toBe(6);
  expect(new Set(names.map((name) => results['/features/projects'][name].h1)).size).toBe(6);
  expect(new Set(names.map((name) => results['/pricing'][name].pricingNote)).size).toBe(6);
  expect(home.none.goals).toEqual([]);
  expect(home.none.h1).toBe('Your entire world, organised.');
  expect(home.student.h1).toBe('Your semester. Organised.');
  for (const name of names) {
    expect(home[name].menuLinks, `every feature stays in the menu for ${name}`).toEqual(home.none.menuLinks);
    expect([...home[name].everyday].sort()).toEqual([...home.none.everyday].sort());
    expect(home[name].footerLinks).toBe(home.none.footerLinks);
    expect(results['/pricing'][name].plans, `prices are the same for ${name}`).toEqual(results['/pricing'].none.plans);
    for (const path of pages) {
      expect(results[path][name].canonical).toBe(results[path].none.canonical);
      expect(results[path][name].title).toBe(results[path].none.title);
    }
  }
});

test('without a profile, and for a search engine, the page is the default', async ({ page, request }) => {
  await page.goto('/');
  expect((await read(page)).h1).toBe('Your entire world, organised.');
  const html = await (await request.get('/', { headers: { 'user-agent': 'Googlebot/2.1' } })).text();
  expect(html).toContain('Your entire world, organised.');
  expect(html).not.toContain('Your semester. Organised.');
});

test('a visitor sets up an experience without an account, by keyboard, and the page adapts', async ({ page, context }) => {
  await page.goto('/');
  const opener = page.getByRole('button', { name: 'Make AVEN. yours' }).first();
  await opener.focus(); await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'What best describes you?' })).toBeVisible();
  await expect(dialog.getByLabel('Student')).toBeVisible();
  expect(await accessibilityProblems(page)).toEqual([]);
  await dialog.getByLabel('Student').focus(); await page.keyboard.press('Space');
  // Closing and opening again keeps the choice.
  await page.keyboard.press('Escape'); await expect(dialog).toBeHidden();
  await opener.click(); await expect(dialog.getByRole('checkbox', { name: 'Student' })).toBeChecked();
  await dialog.getByRole('button', { name: 'Next' }).click();
  await dialog.getByLabel('Education').check();
  await dialog.getByRole('button', { name: 'Next' }).click();
  await dialog.getByLabel('Organise studies').check();
  await dialog.getByRole('button', { name: 'Next' }).click();
  await dialog.getByLabel('Beginner').check();
  await dialog.getByRole('button', { name: 'Next' }).click();
  await dialog.getByRole('button', { name: 'Next' }).click();
  await expect(dialog.getByText('Shown first for you')).toBeVisible();
  await dialog.getByRole('button', { name: 'Save my experience' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Your semester. Organised.' })).toBeVisible();
  expect((await context.cookies()).some((cookie) => cookie.name === 'aven-experience')).toBe(true);
});

test('adapted pages and the dialog fit eight widths and pass the accessibility check', async ({ page }) => {
  test.setTimeout(240_000);
  const rows: string[] = [];
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await choose(page, profiles.construction);
  for (const width of [320, 375, 390, 430, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ['/', '/features/projects', '/pricing']) {
      await page.goto(path);
      const over = await sidewaysOverflow(page); rows.push(`${width}px ${path}: sideways overflow ${over}px`);
      expect(over, `${path} at ${width}`).toBeLessThanOrEqual(0);
    }
    await page.goto('/');
    await page.getByRole('button', { name: 'Make AVEN. yours' }).first().click();
    const box = (await page.getByRole('dialog').boundingBox())!;
    rows.push(`${width}px dialog: ${Math.round(box.x)} to ${Math.round(box.x + box.width)}`);
    expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(Math.abs(box.x - (width - box.x - box.width)), `dialog is centred at ${width}`).toBeLessThanOrEqual(16);
    if (width === 320) await page.screenshot({ path: `${evidence}screenshots/dialog--320.png` });
  }
  for (const path of ['/', '/features/projects', '/pricing', '/product']) {
    await page.goto(path);
    const found = await accessibilityProblems(page); rows.push(`axe ${path}: ${found.join('; ') || 'no problems'}`);
    expect(found, path).toEqual([]);
  }
  writeFileSync(`${evidence}responsive-and-accessibility.txt`, rows.join('\n'));
});
