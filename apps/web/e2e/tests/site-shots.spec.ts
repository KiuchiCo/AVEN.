import { clerk, clerkSetup } from '@clerk/testing/playwright';
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

/**
 * Captures the product screenshots used on the public website (public/site/workspace), from the real app in the throwaway e2e workspace,
 * filled with demo content through the API. Runs only with `npm run capture:site` (E2E_CAPTURE=1); ordinary test runs skip it.
 */
const email = process.env.E2E_CLERK_USER_EMAIL;
test.skip(process.env.E2E_CAPTURE !== '1' || !email, 'captures the website screenshots only when E2E_CAPTURE=1 (npm run capture:site)');
test.use({ bypassCSP: true, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: 'light' });

const out = `${process.cwd()}/public/site/workspace/`; // Playwright runs from apps/web
const api = `http://127.0.0.1:${process.env.E2E_API_PORT ?? '4100'}/api/v1`;
type Json = Record<string, unknown> | null;
const idOf = (value: Json): string => (typeof value?.id === 'string' ? value.id : (Object.values(value ?? {}).find((item) => item && typeof item === 'object' && 'id' in (item as object)) as { id: string } | undefined)?.id ?? '');

async function call(page: Page, method: string, path: string, body?: unknown): Promise<Json> {
  return page.evaluate(async ({ api, method, path, body }) => {
    const clerk = () => (window as unknown as { Clerk?: { session?: { getToken: () => Promise<string> } } }).Clerk;
    for (let i = 0; i < 100 && !clerk()?.session; i += 1) await new Promise((resolve) => setTimeout(resolve, 100)); // Clerk loads after the page
    const token = await clerk()!.session!.getToken();
    const response = await fetch(api + path, { method, headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${(await response.text()).slice(0, 200)}`);
    return response.status === 204 ? null : response.json();
  }, { api, method, path, body });
}

const at = (days: number, hour = 9, minute = 0) => { const date = new Date(); date.setDate(date.getDate() + days); date.setHours(hour, minute, 0, 0); return date.toISOString(); };
/** A day of the current Monday-to-Sunday week, so the calendar's week view shows the demo events whatever day the capture runs. */
const weekday = (index: number, hour: number, minute = 0) => at(index - ((new Date().getDay() + 6) % 7), hour, minute);
const shot = async (page: Page, name: string) => { await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' }); await page.waitForTimeout(1500); await page.screenshot({ path: `${out}${name}.jpg`, type: 'jpeg', quality: 86 }); };

test.beforeAll(async () => { await clerkSetup(); });

test('capture the website screenshots from the real app', async ({ page }) => {
  test.setTimeout(300_000);
  mkdirSync(out, { recursive: true });
  await page.goto('/sign-in');
  await clerk.signIn({ page, emailAddress: email! });
  await page.goto('/workspace');
  await expect(page.getByRole('link', { name: 'Inbox' }).first()).toBeVisible({ timeout: 45_000 });

  const listed = await call(page, 'GET', '/session/workspaces');
  const workspaces = (Array.isArray(listed) ? listed : (listed?.workspaces as { id: string }[] | undefined) ?? []) as { id: string }[];
  const w = workspaces[0].id;
  await call(page, 'PATCH', `/session/workspaces/${w}`, { name: 'Northwind Studio' }).catch(() => null);
  const me = idOf(await call(page, 'GET', '/session/me'));

  const launch = idOf(await call(page, 'POST', `/workspaces/${w}/projects`, { name: 'Autumn product launch', description: 'Launch the new planning app to existing customers and the press.' }));
  const site = idOf(await call(page, 'POST', `/workspaces/${w}/projects`, { name: 'Website refresh', description: 'New pricing pages and help articles.' }));
  await call(page, 'POST', `/workspaces/${w}/projects`, { name: 'Hiring: design lead', description: 'Interview loop and offer.' });
  for (const [title, days] of [['Beta ready for testers', 3], ['Press briefing', 10], ['Public launch', 17]] as const) await call(page, 'POST', `/workspaces/${w}/projects/${launch}/milestones`, { title, dueAt: at(days).slice(0, 10) }).catch(() => null);
  const tasks: [string, string, string, string, number][] = [
    ['Finalise launch announcement', launch, 'IN_PROGRESS', 'HIGH', 0], ['Review onboarding emails', launch, 'IN_REVIEW', 'MEDIUM', 1], ['Prepare press kit', launch, 'TODO', 'HIGH', 3],
    ['Record product walkthrough', launch, 'TODO', 'MEDIUM', 5], ['Brief the support team', launch, 'TODO', 'LOW', 6], ['Collect beta feedback', launch, 'COMPLETED', 'MEDIUM', -2],
    ['Draft new pricing page', site, 'IN_PROGRESS', 'MEDIUM', 2], ['Write five help articles', site, 'TODO', 'MEDIUM', 4], ['Choose hero photography', site, 'COMPLETED', 'LOW', -1],
    ['Book venue for team offsite', '', 'TODO', 'URGENT', 1],
  ];
  for (const [title, projectId, status, priority, days] of tasks) {
    await call(page, 'POST', `/workspaces/${w}/tasks`, { title, ...(projectId ? { projectId } : {}), status, priority, dueAt: at(days, 17), ...(me ? { assigneeId: me } : {}) });
  }
  for (const [title, day, start, end] of [['Weekly planning', 0, 9, 10], ['Launch review', 0, 14, 15], ['Design critique', 1, 14, 15.5], ['Customer interview', 2, 11, 12], ['Team lunch', 3, 12, 13], ['Press rehearsal', 4, 15, 16.5], ['Offsite walk', 5, 10, 12]] as const) {
    await call(page, 'POST', `/workspaces/${w}/events`, { title, startsAt: weekday(day, Math.floor(start), (start % 1) * 60), endsAt: weekday(day, Math.floor(end), (end % 1) * 60) });
  }
  const blocks = [
    { id: 'b', type: 'PARAGRAPH', text: 'We launch the new planning experience to existing customers first, then to the press a week later. This page is the single source of truth for dates and owners.' },
    { id: 'c', type: 'CALLOUT', text: 'Decision: the public launch moves to the 17th so the press briefing can happen in person.' },
    { id: 'd', type: 'HEADING_2', text: 'Goals' },
    { id: 'e', type: 'BULLET', text: 'Every existing customer hears about the launch from us first' }, { id: 'f', type: 'BULLET', text: 'Two in-depth reviews in the week of launch' },
    { id: 'g', type: 'HEADING_2', text: 'Before launch' },
    { id: 'h', type: 'TODO', text: 'Beta feedback collected and triaged', checked: true }, { id: 'i', type: 'TODO', text: 'Press kit approved', checked: false }, { id: 'j', type: 'TODO', text: 'Support team briefed', checked: false },
    { id: 'k', type: 'TABLE', text: '', rows: [['Moment', 'Owner', 'Date'], ['Customer email', 'Mayu', 'Week 1'], ['Press briefing', 'Sam', 'Week 2'], ['Public launch', 'Mayu', 'Week 3']] },
  ];
  const doc = idOf(await call(page, 'POST', `/workspaces/${w}/documents`, { title: 'Autumn launch plan', content: JSON.stringify({ format: 'aven-doc-v1', blocks }) }));

  await page.goto('/workspace'); await expect(page.getByText('Finalise launch announcement').first()).toBeVisible({ timeout: 30_000 }); await shot(page, 'home');
  await page.goto('/workspace/tasks'); await expect(page.getByText('Prepare press kit').first()).toBeVisible({ timeout: 30_000 }); await shot(page, 'tasks');
  await page.goto(`/workspace/projects/${launch}`); await expect(page.getByText('Autumn product launch').first()).toBeVisible({ timeout: 30_000 }); await shot(page, 'projects');
  await page.goto('/workspace/calendar');
  await page.getByText('Week', { exact: true }).first().click();
  await expect(page.getByText('Design critique').first()).toBeVisible({ timeout: 30_000 }); await shot(page, 'calendar');
  await page.goto(`/workspace/documents/${doc}`); await expect(page.getByText('Goals').first()).toBeVisible({ timeout: 30_000 }); await shot(page, 'documents');

  // A real question to the assistant; skipped (no file written) when no AI key is configured for the test API.
  await page.goto('/workspace/intelligence');
  const box = page.getByRole('textbox').last();
  if (await box.isVisible().catch(() => false)) {
    await box.fill('What is due this week in the Autumn product launch?');
    await box.press('Enter');
    if (await page.getByText(/press kit/i).first().waitFor({ timeout: 90_000 }).then(() => true).catch(() => false)) await shot(page, 'intelligence');
  }
});
