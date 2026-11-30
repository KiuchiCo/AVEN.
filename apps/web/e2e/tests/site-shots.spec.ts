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
  await call(page, 'PATCH', `/session/workspaces/${w}`, { name: 'Mayu’s workspace' }).catch(() => null);
  const me = idOf(await call(page, 'GET', '/session/me'));

  // One example person, matching the homepage: a university student with a group report, two other subjects and a freelance client.
  const report = idOf(await call(page, 'POST', `/workspaces/${w}/projects`, { name: 'Marketing group report', description: 'Group assignment with Leo and Priya: survey 40 students about how they plan their study.', status: 'IN_PROGRESS', startAt: at(-10), dueAt: at(9, 17) }));
  const stats = idOf(await call(page, 'POST', `/workspaces/${w}/projects`, { name: 'Statistics', description: 'Weekly problem sets and the end-of-term exam.' }));
  const psych = idOf(await call(page, 'POST', `/workspaces/${w}/projects`, { name: 'Psychology essay', description: '2,000 words on memory and sleep.' }));
  const cafe = idOf(await call(page, 'POST', `/workspaces/${w}/projects`, { name: 'Harbour Café menu redesign', description: 'Freelance job: a new menu and a specials board.' }));
  for (const [title, days] of [['Outline agreed', -3], ['Draft to the group', 5], ['Hand in', 9]] as const) await call(page, 'POST', `/workspaces/${w}/projects/${report}/milestones`, { title, dueAt: at(days).slice(0, 10) }).catch(() => null);
  const tasks: [string, string, string, string, number][] = [
    ['Finish the literature review', report, 'IN_PROGRESS', 'HIGH', 0], ['Write survey results', report, 'TODO', 'HIGH', 3], ['Check referencing', report, 'TODO', 'MEDIUM', 7],
    ['Final read-through', report, 'TODO', 'MEDIUM', 8], ['Agree the survey questions', report, 'COMPLETED', 'MEDIUM', -4], ['Collect 40 survey responses', report, 'COMPLETED', 'HIGH', -1],
    ['Statistics problem set 4', stats, 'TODO', 'MEDIUM', 2], ['Revise chapters 5 and 6', stats, 'TODO', 'LOW', 6], ['Plan the psychology essay', psych, 'TODO', 'MEDIUM', 4],
    ['Send menu drafts to Harbour Café', cafe, 'IN_REVIEW', 'HIGH', 1], ['Invoice Harbour Café', cafe, 'TODO', 'MEDIUM', 5], ['Renew library books', '', 'TODO', 'LOW', 2],
  ];
  for (const [title, projectId, status, priority, days] of tasks) {
    await call(page, 'POST', `/workspaces/${w}/tasks`, { title, ...(projectId ? { projectId } : {}), status, priority, dueAt: at(days, 17), ...(me ? { assigneeId: me } : {}) });
  }
  for (const [title, day, start, end] of [['Marketing lecture', 0, 9, 10], ['Group meeting', 0, 16, 17], ['Statistics tutorial', 1, 11, 12], ['Psychology lecture', 2, 10, 11], ['Call with Harbour Café', 3, 14, 14.5], ['Library study session', 4, 10, 12], ['Netball', 5, 10, 11]] as const) {
    await call(page, 'POST', `/workspaces/${w}/events`, { title, startsAt: weekday(day, Math.floor(start), (start % 1) * 60), endsAt: weekday(day, Math.floor(end), (end % 1) * 60) });
  }
  const blocks = [
    { id: 'b', type: 'PARAGRAPH', text: 'Our Marketing group report is due in nine days. This page is where we agree who writes what, and what is left before we hand it in.' },
    { id: 'c', type: 'CALLOUT', text: 'Decision: we survey 40 students instead of interviewing 10, so we have numbers to chart.' },
    { id: 'd', type: 'HEADING_2', text: 'Who writes what' },
    { id: 'k', type: 'TABLE', text: '', rows: [['Section', 'Who', 'Draft by'], ['Literature review', 'Mayu', 'Today'], ['Method', 'Leo', 'Friday'], ['Survey results', 'Mayu', 'Thursday'], ['Discussion', 'Priya', 'Next Monday']] },
    { id: 'g', type: 'HEADING_2', text: 'Before we hand in' },
    { id: 'h', type: 'TODO', text: 'Survey responses collected', checked: true }, { id: 'i', type: 'TODO', text: 'Referencing checked', checked: false }, { id: 'j', type: 'TODO', text: 'Final read-through', checked: false },
  ];
  const doc = idOf(await call(page, 'POST', `/workspaces/${w}/documents`, { title: 'Report plan', content: JSON.stringify({ format: 'aven-doc-v1', blocks }) }));

  await page.goto('/workspace'); await expect(page.getByText('Finish the literature review').first()).toBeVisible({ timeout: 30_000 }); await shot(page, 'home');
  await page.goto('/workspace/tasks'); await expect(page.getByText('Write survey results').first()).toBeVisible({ timeout: 30_000 }); await shot(page, 'tasks');
  await page.goto(`/workspace/projects/${report}`); await expect(page.getByText('Marketing group report').first()).toBeVisible({ timeout: 30_000 }); await shot(page, 'projects');
  await page.goto('/workspace/calendar');
  await page.getByText('Week', { exact: true }).first().click();
  await expect(page.getByText('Statistics tutorial').first()).toBeVisible({ timeout: 30_000 }); await shot(page, 'calendar');
  await page.goto(`/workspace/documents/${doc}`); await expect(page.getByText('Who writes what').first()).toBeVisible({ timeout: 30_000 }); await shot(page, 'documents');

  // A real question to the assistant; skipped (no file written) when no AI key is configured for the test API.
  await page.goto('/workspace/intelligence');
  const box = page.getByRole('textbox').last();
  if (await box.isVisible().catch(() => false)) {
    await box.fill('What is due this week?');
    await box.press('Enter');
    if (await page.getByText(/literature review/i).first().waitFor({ timeout: 90_000 }).then(() => true).catch(() => false)) await shot(page, 'intelligence');
  }
});
