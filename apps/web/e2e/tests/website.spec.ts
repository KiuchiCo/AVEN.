import { expect, test } from '@playwright/test';
import { accessibilityProblems, sidewaysOverflow } from '../helpers';

/** The public website: every page, its links, menus, forms and search-engine files. Signed out throughout. */
const pages = ['/', '/product', '/features/tasks', '/features/projects', '/features/calendar', '/features/documents', '/features/databases', '/features/whiteboards', '/features/knowledge', '/features/files', '/features/intelligence',
  '/features/messages', '/features/automations', '/features/analytics', '/features/workspaces',
  '/features/decisions', '/features/meetings', '/features/project-radar', '/features/capture', '/features/ai-approvals', '/features/offline', '/features/knowledge-confidence', '/features/client-spaces', '/integrations', '/pricing', '/teams', '/security', '/enterprise', '/about', '/contact', '/faq', '/help', '/help/getting-started', '/help/topics/plans-billing', '/help/plans-and-billing', '/help/permission-model', '/help/what-ai-can-access', '/legal/privacy', '/legal/terms'];

test.describe('every website page', () => {
  for (const [width, height] of [[1440, 900], [390, 844], [320, 568]] as const) {
    test(`loads with one heading, a title and description, no WCAG 2.2 AA violations and no sideways scroll at ${width} px`, async ({ page }) => {
      test.setTimeout(480_000); // 35 pages, each checked for accessibility
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: 'reduce' }); // contrast is checked on content at rest, not halfway through a scroll reveal
      const errors: string[] = []; page.on('pageerror', (error) => errors.push(error.message));
      for (const path of pages) {
        const response = await page.goto(path);
        expect(response?.status(), path).toBe(200);
        await expect(page.locator('h1'), path).toHaveCount(1);
        expect(await page.title(), path).toMatch(/AVEN/);
        expect(await page.locator('meta[name="description"]').getAttribute('content'), path).toBeTruthy();
        expect(await page.locator('link[rel="canonical"]').getAttribute('href'), path).toBeTruthy();
        expect(await sidewaysOverflow(page), path).toBe(0);
        expect(await accessibilityProblems(page), path).toEqual([]);
      }
      expect(errors).toEqual([]);
    });
  }

  test('every link on the website leads somewhere that exists', async ({ page, request }) => {
    test.setTimeout(300_000);
    const seen = new Set<string>();
    for (const path of pages) {
      await page.goto(path);
      for (const href of await page.locator('a[href^="/"]').evaluateAll((links) => links.map((link) => link.getAttribute('href')!))) seen.add(href.split('#')[0]);
    }
    const broken: string[] = [];
    for (const href of seen) {
      const response = await request.get(href, { maxRedirects: 0 });
      if (response.status() >= 400) broken.push(`${href} → ${response.status()}`);
    }
    expect(broken).toEqual([]);
  });
});

test.describe('website navigation', () => {
  test('the Product menu opens and closes with the keyboard and returns focus', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const button = page.getByRole('button', { name: 'Product' });
    await button.focus(); await page.keyboard.press('Enter');
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#site-product-menu').getByRole('link', { name: /^Calendar/ })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(button).toBeFocused();
    await button.click(); await page.locator('#site-product-menu').getByRole('link', { name: /^Documents/ }).click();
    await expect(page).toHaveURL(/\/features\/documents$/);
    await expect(page.locator('#site-product-menu')).toBeHidden();
  });

  test('on a phone everything is in one menu, including sign-in', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Product' })).toBeHidden();
    await page.getByRole('button', { name: 'Open menu' }).click();
    const menu = page.locator('#site-mobile-menu');
    await expect(menu.getByRole('link', { name: 'Sign in' })).toBeVisible();
    await menu.getByText('Features').click();
    await menu.getByRole('link', { name: 'Whiteboards' }).click();
    await expect(page).toHaveURL(/\/features\/whiteboards$/);
    await expect(menu).toBeHidden();
  });

  test('sign-in and sign-up entry points open Clerk, and the app stays protected', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'Start free' }).first().click();
    await expect(page).toHaveURL(/\/sign-up/);
    await page.goto('/');
    await page.getByRole('link', { name: 'Sign in' }).first().click();
    await expect(page).toHaveURL(/\/sign-in/);
    await page.goto('/workspace/tasks');
    await expect.poll(() => new URL(page.url()).pathname, { timeout: 30_000 }).toMatch(/sign-in/);
  });

  test('the iPhone and iPad app opens the app, not the website', async ({ request }) => {
    const response = await request.get('/', { headers: { 'user-agent': 'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 AVEN-iOS' }, maxRedirects: 0 });
    expect(response.status()).toBe(307);
    expect(response.headers().location).toMatch(/\/workspace$/);
  });
});

test.describe('website content and forms', () => {
  test('pricing comes from the API catalogue the app bills by', async ({ page, request }) => {
    const { plans } = await (await request.get(`http://127.0.0.1:${process.env.E2E_API_PORT ?? '4100'}/api/v1/plans`)).json();
    await page.goto('/pricing');
    for (const plan of plans.filter((item: { priceCents: number | null }) => item.priceCents)) await expect(page.getByText(`A$${(plan.priceCents / 100).toFixed(2)}`).first()).toBeVisible();
    await expect(page.getByRole('table', { name: /Limits and features/ })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Talk to us' })).toHaveAttribute('href', '/contact?topic=enterprise');
  });

  test('the contact form checks its fields, and says plainly when a message could not be sent', async ({ page }) => {
    await page.goto('/contact?topic=enterprise');
    await expect(page.getByLabel('Topic')).toHaveValue('enterprise');
    await page.getByRole('button', { name: 'Send message' }).click();
    await expect(page.getByLabel('Your name')).toBeFocused(); // the browser's own validation points at the first empty field
    await page.getByLabel('Your name').fill('Mayu Tanaka');
    await page.getByLabel('Email address').fill('mayu@example.com');
    await page.getByLabel('Message').fill('We would like to know more about Enterprise.');
    await page.getByRole('button', { name: 'Send message' }).click();
    // The test API has no CONTACT_INBOX, so the honest outcome is a visible refusal, never a false "sent".
    await expect(page.locator('#contact-error')).toContainText(/not set up/);
    await expect(page.getByText('your message has been sent')).toHaveCount(0);
  });

  test('the Help Centre answers natural questions, ranks results and says when nothing matches', async ({ page }) => {
    await page.goto('/help');
    const box = page.getByRole('searchbox');
    // Typing before hydration is lost, so keep asking until results appear.
    await expect(async () => {
      await box.fill('How do I connect Google Calendar?');
      await expect(page.locator('#help-results li').first()).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 20_000 });
    await expect(page.locator('#help-results li').first()).toContainText('Connect Google Calendar or Outlook');
    await expect(page.locator('#help-results mark').first()).toBeVisible();
    await box.fill('zebra crossing');
    await expect(page.getByText(/No articles match/)).toBeVisible();
    await expect(page.locator('.hc-empty').getByRole('link', { name: 'Troubleshooting' })).toHaveAttribute('href', '/help/topics/troubleshooting');
    await box.fill('');
    await page.getByRole('button', { name: 'How do I cancel?' }).click();
    await expect(page.locator('#help-results li').first()).toContainText('Upgrade, downgrade or cancel');
  });

  test('help topics, article contents, related articles and feedback work', async ({ page }) => {
    await page.goto('/help');
    await page.getByRole('link', { name: /^Troubleshooting/ }).first().click();
    await expect(page).toHaveURL(/\/help\/topics\/troubleshooting$/);
    await page.getByRole('link', { name: /A workspace, project, task or document is missing/ }).click();
    await expect(page).toHaveURL(/\/help\/missing-workspace-or-content$/);
    await page.getByRole('navigation', { name: 'On this page' }).getByRole('link', { name: 'What can be recovered' }).click();
    await expect(page).toHaveURL(/#what-can-be-recovered$/);
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Troubleshooting' })).toHaveAttribute('href', '/help/topics/troubleshooting');
    await expect(async () => {
      await page.getByRole('button', { name: 'No', exact: true }).click({ timeout: 1000 });
      await expect(page.getByRole('link', { name: 'Tell us what was missing' })).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 20_000 });
    expect(await accessibilityProblems(page)).toEqual([]);
  });

  test('the FAQ filters and highlights questions and links to the full guides', async ({ page }) => {
    await page.goto('/faq');
    await expect(async () => {
      await page.getByRole('searchbox').fill('cancel');
      await expect(page.getByText(/questions? match/)).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 20_000 });
    await expect(page.locator('.hc-faq mark').first()).toBeVisible();
    await expect(page.getByText('How do I cancel?')).toBeVisible();
    await expect(page.getByText('What is AVEN.?')).toHaveCount(0);
    await page.getByRole('searchbox').fill('');
    await page.getByText('How do I invite someone?').click();
    await expect(page.locator('details[open]').getByRole('link', { name: 'Invite, manage and remove members' })).toHaveAttribute('href', '/help/workspaces-and-members');
    expect(await accessibilityProblems(page)).toEqual([]);
  });

  test('search engines see the website and not the app', async ({ request }) => {
    const robots = await (await request.get('/robots.txt')).text();
    for (const path of ['/workspace', '/invite', '/shared', '/api']) expect(robots).toContain(`Disallow: ${path}`);
    const sitemap = await (await request.get('/sitemap.xml')).text();
    expect(sitemap).toContain('/features/intelligence'); expect(sitemap).toContain('/pricing'); expect(sitemap).not.toMatch(/\/(workspace|invite|shared)(<|\/)/);
  });
});

test.describe('the interactive demos (nothing is saved)', () => {
  test('the hero: confirming the assistant’s suggestion adds the task and updates the project progress', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const stage = page.getByRole('group', { name: /Interactive preview/ });
    await expect(stage.getByText('2 of 6 tasks done')).toBeVisible();
    await stage.getByRole('button', { name: 'Confirm' }).click();
    await expect(stage.getByRole('status')).toContainText('Added “Write survey results”');
    await expect(stage.getByText('2 of 7 tasks done')).toBeVisible();
    await stage.getByRole('button', { name: 'Finish the literature review' }).click();
    await expect(stage.getByRole('button', { name: 'Finish the literature review' })).toHaveAttribute('aria-pressed', 'true');
    await expect(stage.getByText('3 of 7 tasks done')).toBeVisible();
  });

  test('the ecosystem map shows a part, its connections and a link to its page', async ({ page }) => {
    await page.goto('/product');
    const map = page.getByRole('group', { name: 'Parts of AVEN.' });
    await map.getByRole('button', { name: 'Calendar' }).click();
    await expect(map.getByRole('button', { name: 'Calendar' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.site-eco-panel.is-active').getByRole('heading', { level: 3, name: 'Calendar' })).toBeVisible();
    await expect(page.locator('.site-eco-panel.is-active').getByRole('link', { name: 'Explore Calendar' })).toHaveAttribute('href', '/features/calendar');
    const place = () => page.evaluate(() => [Math.round(document.querySelector('.site-eco-map')!.getBoundingClientRect().top + window.scrollY), document.documentElement.scrollHeight]);
    const before = await place();
    for (const name of ['Documents', 'Knowledge Hub', 'Messages', 'Tasks']) await map.getByRole('button', { name }).click();
    expect(await place(), 'choosing a part never moves the map or changes the page height').toEqual(before);
  });

  test('the board moves cards and the progress follows', async ({ page }) => {
    await page.goto('/features/tasks');
    await expect(page.getByText('1 of 5 done')).toBeVisible();
    await page.locator('.site-board-card', { hasText: 'Finalise launch announcement' }).getByRole('button', { name: /^Done ✓/ }).click();
    await expect(page.getByRole('region', { name: 'Done' }).locator('strong', { hasText: 'Finalise launch announcement' })).toBeVisible();
    await expect(page.getByText('2 of 5 done')).toBeVisible();
  });

  test('the assistant demo answers and asks before it changes anything', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Plan my week' }).click();
    await expect(page.getByText('Proposed change: nothing happens until you confirm')).toBeVisible();
    await page.locator('.site-ai').getByRole('button', { name: 'Confirm' }).click();
    await expect(page.getByText('Added to Friday’s calendar')).toBeVisible();
  });

  test('a workflow runs step by step', async ({ page }) => {
    await page.goto('/features/automations');
    await page.getByRole('button', { name: 'Every Monday at 9:00' }).click();
    await expect(page.getByText(/Run recorded/)).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('.site-flow-step.is-lit')).toHaveCount(4);
  });

  test('a failed run shows which step failed, why, and that later steps did not run', async ({ page }) => {
    await page.goto('/features/automations');
    await page.locator('.site-flow').scrollIntoViewIfNeeded();
    await expect(page.locator('.site-flow-step.is-lit').first()).toBeVisible(); // the automatic first run proves the page is interactive
    await page.getByRole('button', { name: 'A run that fails' }).click();
    await expect(page.locator('.site-flow-step.is-failed')).toContainText('This workspace has used its AI credits for the month.');
    await expect(page.locator('.site-flow-step.is-skipped')).toHaveCount(2);
    await expect(page.getByText(/Run failed at step 2/)).toBeVisible();
  });

  test('the seat calculator multiplies the Business price from the catalogue', async ({ page, request }) => {
    const { plans } = await (await request.get(`http://127.0.0.1:${process.env.E2E_API_PORT ?? '4100'}/api/v1/plans`)).json();
    const business = plans.find((plan: { key: string }) => plan.key === 'BUSINESS');
    await page.goto('/pricing');
    // Typing before React hydrates is overwritten by its first render, so keep setting it until the total follows.
    await expect(async () => {
      await page.getByLabel(/Business for/).fill('3');
      await expect(page.locator('output')).toContainText(`A$${((business.priceCents * 3) / 100).toFixed(2)}`, { timeout: 1000 });
    }).toPass({ timeout: 20_000 });
  });

  test('with reduced motion every page is fully visible', async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    const page = await context.newPage();
    for (const path of ['/', '/features/automations', '/pricing']) {
      await page.goto(path);
      await expect(page.locator('h1')).toBeVisible();
      const hidden = await page.evaluate(() => [...document.querySelectorAll('[data-reveal], .site-line > span, .site-layer')].filter((node) => Number(getComputedStyle(node).opacity) < 1).length);
      expect(hidden, path).toBe(0);
    }
    await context.close();
  });
});

test.describe('feature page demos', () => {
  test('calendar: choosing an event, then clicking anywhere in another day’s box, moves it', async ({ page }) => {
    await page.goto('/features/calendar');
    await page.getByRole('button', { name: /Customer interview/ }).click();
    const thursday = page.locator('.site-cal-day').nth(3);
    const box = (await thursday.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height - 20); // the empty lower part of the box, not the day's name
    await expect(thursday.getByText('Customer interview')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible();
  });

  test('databases: the owner chips filter every view', async ({ page }) => {
    await page.goto('/features/databases');
    await page.getByRole('radio', { name: /Sam/ }).click();
    await expect(page.getByRole('radio', { name: /Sam/ })).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('.site-db-table tbody tr')).toHaveCount(2);
  });

  test('whiteboards: each new sticky note gets a different colour and its own spot', async ({ page }) => {
    await page.goto('/features/whiteboards');
    for (let i = 0; i < 3; i += 1) await page.getByRole('button', { name: '+ Sticky note' }).click();
    const notes = await page.locator('.site-wb-note').evaluateAll((nodes) => nodes.slice(-3).map((node) => [getComputedStyle(node).backgroundColor, (node as HTMLElement).style.left, (node as HTMLElement).style.top].join()));
    expect(new Set(notes.map((note) => note.split('),')[0])).size).toBe(3);
    expect(new Set(notes).size).toBe(3);
  });
});

test.describe('connected-work pages', () => {
  test('each new capability is in the Product menu and its demo responds without saving anything', async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto('/');
    await page.getByRole('button', { name: 'Product' }).click();
    for (const name of ['Decisions', 'Meetings', 'Project Radar', 'Intake', 'AI Approvals', 'Work Offline', 'Knowledge Reviews', 'Client Spaces']) await expect(page.locator('#site-product-menu').getByRole('link', { name })).toBeVisible();
    await page.keyboard.press('Escape');

    // The product page follows one request through Intake, a meeting, a decision and the radar.
    await page.goto('/product');
    await page.getByRole('button', { name: 'Next: discussed' }).click();
    await expect(page.locator('.site-trail-card')).toContainText('Launch review, Tuesday');

    await page.goto('/features/decisions');
    await page.getByRole('button', { name: 'Move the launch a week' }).click();
    await expect(page.getByText(/Change-impact review · 4 to look at/)).toBeVisible();
    await page.getByRole('button', { name: 'Accept: Book the venue' }).click();
    await expect(page.getByText(/3 to look at/)).toBeVisible();

    await page.goto('/features/capture');
    await page.getByPlaceholder(/Try: Urgent/).fill('Urgent @Priya review Website refresh tomorrow');
    await page.getByRole('button', { name: 'Capture', exact: true }).click();
    await expect(page.getByText('Mentions @Priya.')).toBeVisible();
    await expect(page.getByText('high confidence')).toBeVisible();

    await page.goto('/features/ai-approvals');
    await page.getByText('A teammate edits the task before you approve').click();
    await page.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(page.getByText(/Refused: the task changed after this was proposed/)).toBeVisible();

    await page.goto('/features/client-spaces');
    await page.getByRole('radio', { name: 'Jo at Acme' }).click();
    await expect(page.getByText('Pricing notes')).toHaveCount(0);
    await expect(page.getByText('Creative brief')).toBeVisible();
    expect(await accessibilityProblems(page)).toEqual([]);
  });
});

// The website clarity benchmark (docs/website-clarity-audit/BENCHMARK.md): the first screen says what AVEN. is, who it is for and
// that it is free without a card; every price says what it covers; teams and security each have one page in the header.
test.describe('website clarity essentials', () => {
  test('the first screen says what it is, who it is for and how to start; the header answers team, price, security and help', async ({ page }) => {
    await page.goto('/');
    const hero = page.locator('.site-hero2');
    await expect(hero).toContainText('For students, freelancers and small teams');
    await expect(hero).toContainText('One app for your to-do list, projects, notes, files, calendar and team chat');
    await expect(hero).toContainText('no card needed');
    const nav = page.getByRole('navigation', { name: 'Main' }).first();
    for (const name of ['Teams', 'Pricing', 'Security', 'Help']) await expect(nav.getByRole('link', { name, exact: true })).toBeVisible();
    await hero.getByRole('link', { name: 'See how it works' }).click();
    await expect(page).toHaveURL(/#how$/);
    await expect(page.locator('#how li')).toHaveCount(4);
    await expect(page.getByRole('heading', { name: 'Made for students, freelancers and small teams.' })).toBeVisible();
    // The examples match the audience: a group assignment in the hero, a student who also freelances in the day story.
    await expect(page.getByRole('group', { name: /Interactive preview/ })).toContainText('Marketing group report');
    await expect(page.locator('.site-audiences li', { hasText: 'Students' })).toContainText('Study Coach');
    await expect(page.getByText('An example: Mayu studies marketing')).toBeVisible();
  });

  test('every plan says what its price covers, and AI credits are explained next to the prices', async ({ page }) => {
    await page.goto('/pricing');
    const plans = page.locator('.site-pb-plan');
    await expect(plans).toHaveCount(4);
    for (const [name, unit] of [['Plus', 'whole workspace'], ['Pro', 'whole workspace'], ['Business', 'per person']]) await expect(plans.filter({ has: page.getByRole('heading', { name, exact: true }) })).toContainText(unit);
    await expect(page.getByRole('heading', { name: 'What are AI credits?' })).toBeVisible();
    await expect(page.locator('.site-pricing-hero .site-pricing-facts')).not.toContainText('per workspace');
    await expect(page.locator('[aria-labelledby="ai-credits"]')).toContainText('everyone in the workspace uses one allowance');
    // A practical ceiling per plan, labelled as an upper limit, never an average.
    await expect(page.locator('.site-credit-table tbody tr')).toHaveCount(4);
    await expect(page.locator('.site-credit-table')).toContainText('about 100');
    await expect(page.locator('[aria-labelledby="ai-credits"]')).toContainText('not averages');
    await expect(page.locator('[aria-labelledby="ai-credits"]')).toContainText('only the AI features pause');
  });

  test('on a 1440 × 900 screen, every plan’s price and button are visible without scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/pricing');
    for (const selector of ['.site-pb-price', '.site-pb-plan a']) {
      const boxes = await page.locator(selector).evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().bottom));
      expect(boxes.length).toBe(4);
      for (const bottom of boxes) expect(bottom).toBeLessThanOrEqual(900);
    }
  });

  test('the Product menu shows the six everyday parts first, and still reaches all 21', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await page.getByRole('button', { name: 'Product' }).click();
    const menu = page.locator('#site-product-menu');
    await expect(menu.locator('.site-mega2-start a')).toHaveCount(6);
    await expect(menu.locator('.site-mega2-start')).toContainText('Your to-do list');
    await expect(menu.locator('.site-mega2-more a')).toHaveCount(15);
    const hrefs = await menu.locator('.site-mega2-groups a').evaluateAll((links) => links.map((link) => link.getAttribute('href')));
    expect(new Set(hrefs).size).toBe(21);
  });

  test('the teams and security pages answer roles, outside people, plan size and what is not claimed', async ({ page }) => {
    await page.goto('/teams');
    await expect(page.getByRole('heading', { name: 'Which plan fits your team?' })).toBeVisible();
    for (const name of ['Guests', 'Client spaces', 'Share links']) await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
    await page.goto('/security');
    for (const name of ['Who can see your work', 'What the AI can and can’t do', 'What we don’t claim']) await expect(page.getByRole('heading', { name })).toBeVisible();
  });
});
