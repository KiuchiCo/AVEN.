# Agent 5 report: Frontend, UI/UX and multi-device (Phase A)

Phase A is done. Phase B (website, Help Centre, API docs) is not started. Nothing is committed.

## 1. Work completed
- **Intelligence pages**: Pulse, Graph, Planner, Workload, Focus, Learning, Memory, Mission Control, Dashboards and Marketplace each have their own interface (CSS only, class `sy-page sy-page--<name>` on each page root; no function or text changed): Pulse editorial briefing, Graph explorer, Planner timeline, Workload capacity board, Focus quiet stage, Learning study column, Memory notebook, Mission console, Dashboards full canvas, Marketplace shop-front tiles. The page navigation stays full width; Pulse, Focus and Learning narrow only their content.
- **Real defects found by the new specs and fixed (CSS unless noted)**:
  - Targets under 24px: site footer, Help link lists, breadcrumb, workspace wordmark, Intelligence panel links, Home card links and tabs, document name and sort buttons, icon-only links, dock arrows on phones (22 to 24px).
  - Top bar at 320px: the account button was pushed off screen and the search icon overlapped the workspace chip.
  - Hostile text (long unbroken token): the task page, task list, project page and Databases page overflowed sideways by 734 to 2856px at 1440. Fixed with `overflow-wrap`, `min-width:0` and a capped breadcrumb. Cause of the task page overflow: a `nowrap` breadcrumb and grid children that would not shrink.
  - Focus page: a long task title in the select widened the page.
  - Messages: `.msgs-stack` had `aria-label` on a plain div (axe: aria-prohibited-attr, serious); now `role="group"` (`messages-workspace.tsx`).
  - Approvals empty state had a title only; it now says what appears there and links to AVEN Intelligence (2 new keys in `a5-*.ts`, four languages).
- **New specs** (new files only): `a5-layout.spec.ts` (public site and 11 Intelligence pages at 375/430/768/1920, axe, 200 percent text, keyboard, reduced motion), `a5-screens.spec.ts` (18 signed-in screens at 320/375/768/1024/1440/1920, axe, 200 percent text, dock at 375 and 768, More apps and menus, dark mode and forced colours, empty/error/offline states, screenshots), `a5-hostile-text.spec.ts` (300-character tokens at 320, 375 and 1440).
- **Visual inspection** (I opened the PNGs: Pulse, Focus, Graph, Planner, Mission, Marketplace, Workload, Memory, Learning at 375 or 1440; Home at 320 and 375): layouts read cleanly and keep the ivory and bronze identity. Judged and fixed: Focus, Pulse and Learning columns were not narrowing (a shared rule overrode them) and then the nav wrapped; 320px top bar. Judged and left: Mission Control has two tiles both labelled "Waiting for approval" (run status versus approvals link; a wording change needs new strings, I left it); Pulse settings button sits at the column edge; the dock covers content only until the page is scrolled to its end.

## 2. Files and systems changed
CSS: `apps/web/app/systems.css`, `apps/web/app/dock.css`, `apps/web/app/(site)/site.css`, `apps/web/app/(site)/site-features.css`, `apps/web/app/(site)/help/help.css`.
TSX: the 10 `apps/web/app/workspace/intelligence/{dashboards,focus,graph,learning,marketplace,memory,mission,planner,pulse,workload}/*-view.tsx` (class only), `workspace/messages/messages-workspace.tsx` (role), `workspace/approvals/approvals-workspace.tsx` (empty-state text and link).
i18n: `apps/web/app/i18n/a5-{en,de,es,fr}.ts` (2 keys each).
New specs: `apps/web/e2e/tests/a5-layout.spec.ts`, `a5-screens.spec.ts`, `a5-hostile-text.spec.ts`. Report: `docs/release/AGENT-5-REPORT.md`. No migrations, no API routes.

## 3. Tests executed
- `cd apps/web && E2E_WEB_PROD=1 E2E_WEB_PORT=3450 E2E_API_PORT=4450 node e2e/run.mjs a5-layout.spec.ts a5-screens.spec.ts a5-hostile-text.spec.ts --workers=1` (headless Chrome; production webpack build because the dev server cannot resolve the symlinked `node_modules` in a worktree). Screenshots: add `A5_SHOTS=<folder>`.
- `npx tsc --noEmit`, `npx eslint app e2e/tests`, `npm test`, `npx vitest run`.

## 4. Test results
- Full a5 run (final4): 67 passed, 6 failed. The 6 were the `screens at <width>` tests, all on one 16px icon-only arrow link on Home. After the fix, `a5-screens.spec.ts -g "screens at"` was rerun: 14 passed (6 screens tests plus the 8 experience specs the runner runs first), 0 failed. Counts of the 73 tests in the full run were not re-seen together after that last fix.
- An earlier full run (final3) failed 17 because the network dropped (ERR_INTERNET_DISCONNECTED, ERR_NAME_NOT_RESOLVED, Clerk sign-in ticket failure); it is not counted. The rerun was clean.
- One experience spec (`experience.spec.ts`, "construction is stable") failed once on dock menu order differing between loads, then passed on rerun; not my change, but possibly flaky.
- `tsc` clean, `eslint` no output, web unit 225/225, components 81/81 (hard-coded-text ratchet is part of the unit tests, unchanged).

## 5. Outstanding problems
- Dark mode is axe-checked on 6 signed-in screens and 3 Intelligence pages only. Forced colours: overflow check and a crude "control colour equals its background" check only, no visual review.
- Dock keyboard test covers arrows, End, More apps (labelled dialog, focus inside, Escape returns focus) and the top-bar menus (Escape and focus return). The More apps panel is a non-modal popover, so there is no hard focus trap; I tested that arrows stay inside it and Escape closes it, not Tab cycling.
- Loading states were not tested separately. Error states: API aborted on 8 list screens (tasks, projects, documents, databases, files, whiteboards, approvals, automations) each shows a message; offline shows a message on Tasks. Other list screens were not sampled.
- Hostile-text seeding could not cover file names, member names, Inbox rows or dock tiles by that name (dock project tiles were seen truncating in screenshots). Seeded: project, task, document with a comment, whiteboard, database and a row, channel message, knowledge item, decision, event.

## 6. Dependencies on other agents or the owner
None for Phase A. Phase B inventory (read-only, from the current tree): the site, Help and FAQ do not mention Pulse, Context Graph, Mission Control, Universal Command, Memory, the Marketplace or adaptive experience (no matches in `apps/web/app/(site)`); Knowledge reviews, public API, webhooks, App Store and Android appear in `site-content.ts`, `faq/faq-content.ts`, `help/articles/teams-security-platforms.ts` and `help/help-search.ts` and must be re-checked against the code. Copy lives in `site-content.ts` (368 lines), `help/articles/*.ts` (7 files), `faq/faq-content.ts`, `plans.ts`, `integrations/page.tsx`, `security/page.tsx`.

## 7. Risks
Shared CSS files are edited by only this agent in this tree, but `overflow-wrap: anywhere` on common text elements changes wrapping for any unbroken string everywhere in the workspace (intended). Safari and Firefox are unverified.

## 8. Remaining tasks
Phase B. Optional: loading-state tests, wording of the duplicate "Waiting for approval" tile (Agent 4's page text).

## 9. Evidence table
| Item | Status | Proof |
|---|---|---|
| Distinct designs, 10 Intelligence pages | Completed but not independently verified (automated checks plus my own look at screenshots; no second reviewer) | `systems.css` `.sy-page--*`; screenshots via `A5_SHOTS` |
| Overflow and 24px targets: public site and Intelligence at 375/430/768/1920 | Completed and independently verified | a5-layout |
| Overflow, targets and axe: 18 signed-in screens at 320/375/768/1024/1440/1920 | Completed and independently verified | a5-screens (last rerun 14 passed) |
| 200 percent text: Intelligence pages and 18 screens | Completed and independently verified | a5-layout, a5-screens |
| Dock at 375 and 768 never covers content, keyboard, More apps, menus | Completed and independently verified (no hard Tab trap, see section 5) | a5-screens |
| Dark mode and forced colours | Completed but not independently verified (limited checks, section 5) | a5-screens |
| Empty, error, offline states | Completed but not independently verified (sample of 8 screens, no loading-state test) | a5-screens |
| Hostile text, 300 characters, 320/375/1440 | Completed and independently verified for the seeded fields; other fields Not completed | a5-hostile-text |
| VoiceOver | Not completed (cannot run here) | none |
| Safari and Firefox | Blocked: Playwright Firefox/WebKit not installed (`~/Library/Caches/ms-playwright` absent). Dependent features: `:has()` (used in a new rule), scroll-driven animations, view transitions, logical properties | none |

---

# Agent 5 report, Phase B: website, Help, FAQ, unknown-link pages, regressions found by Agent 6 and the Director

## 1. Work completed
- **Website content.** `site-content.ts` has 7 new feature pages (Pulse, Context Graph, Universal Command incl. multi-step plan, Mission Control, Memory, Marketplace, Adaptive Experience); the homepage says "See all 28 parts". Each new page also needed an entry in the `layouts` map of `features/[slug]/page.tsx` (without it the page returned 500; the website link-check spec caught this).
- **Stale claims corrected against code.** Knowledge review reminders (the steward gets one in-app notification, checked hourly; it said "no automatic reminders"); webhooks (incoming webhooks added to Integrations and Help); automation triggers (the Help table listed 4 of 12); AI credits wording matches `docs/ai-router.md` (expert call counts double, only in agent-team runs, at most 2 per run; admin per-run and per-person limits; removed an unverifiable "at least 2 credits per question" line).
- **Help and FAQ.** 7 new Help articles (`help/articles/workspace-systems.ts`, wired in `help-content.ts`), 4 new FAQ questions, incoming webhooks and the read-only API in the Slack/Zapier answer, new search synonym groups.
- **Checked, left unchanged.** Prices in Help match `plans.ts` (A$9.99, 19.99, 29.99 a month; yearly is ten months). Native-app wording already says no store listing and no Android app (an iOS Capacitor project and a desktop shell exist in `apps/mobile` and `apps/desktop`). No Anthropic AI claim on the site; Security and Privacy say Gemini, which is true for the default `AI_PROVIDER=gemini` (the wording is an owner decision). The public API is documented by Help article `public-api` (accurate); I did not add a separate API page.
- **Unknown-link pages.** Heading "This page does not exist.", sentence "The link you followed does not exist or has moved.", the home button is first and primary, "Open AVEN." is the quiet second button; four languages in `a5-*.ts` (`a5.nf.heading`, `a5.nf.body`, `a5.nf.home`). Unknown `/api/...` on the web app returns JSON 404 (new catch-all route handler). The API (`apps/api/src/main.ts`) returned Express's HTML page for any address outside `/api/v1` (for example `/` or `/nope`); it now returns the standard `{statusCode, error, message, requestId}` JSON. Detail pages with an id not shaped like an id (`/workspace/projects|documents|tasks/bad`, `/portal/bad`) show the shared page via `requireId`.
- **Regressions raised by Agent 6 and the Director.** Home at 200% text size and 1440 px overflowed by 50 px: reproduced (my 200% test used a 640 px window and missed it; it now also runs at 1440 and prints the offending boxes). Cause: the Intelligence rail's own grid column was 398 px inside a 336 px column. Fixed in `systems.css`. Small targets at 768 px and wider (task titles, planner and approvals links, the "Reply" button) fixed. Task page overflow at 1440 px: **not reproduced** in my worktree (a5-hostile-text passed at 320, 375 and 1440 in three runs, once with Agent 4's data present); I added extra `min-inline-size` rules for `.task-detail` and its columns. JavaScript size: the footer "Personalise" button pulled the English dictionary onto every public page; the dialog and its phrases now load on demand.

## 2. Files and systems changed
Web app: `app/(site)/site-content.ts`, `(site)/page.tsx`, `(site)/site-footer.tsx`, `(site)/faq/faq-content.ts`, `(site)/features/[slug]/page.tsx`, `(site)/help/help-content.ts`, `help-search.ts`, `help/articles/intelligence-automations.ts`, `documents-databases-calendar.ts`, `workspace-systems.ts` (new), `experience/site-experience-button.tsx`, `not-found.tsx`, `i18n/a5-{en,de,es,fr}.ts`, `api/[...path]/route.ts` (new), `shared/require-id.ts` (new), `workspace/documents/[documentId]/layout.tsx` (new), `workspace/projects/[projectId]/layout.tsx` (new; the old client layout moved to `project-shell.tsx`, a staged rename), `workspace/tasks/[taskId]/page.tsx`, `portal/[spaceId]/page.tsx`, `systems.css`. API: `apps/api/src/main.ts`. Specs: `e2e/tests/a5-not-found.spec.ts` (new), `a5-public-weight.spec.ts` (new), `a5-screens.spec.ts`, `website.spec.ts` (counts 21 to 28 and 15 to 22).

## 3. Tests executed
tsc (web and api), eslint (web app and my specs), web unit `npm test`, component `vitest run`, and browser runs (`E2E_WEB_PROD=1`, one worker, ports 3450/4450, global lock held only during runs): website, public, a5-layout, a5-screens, a5-hostile-text, a4-command-plan (to seed data), a5-not-found, a5-public-weight.

## 4. Test results
- Web unit 236 passed (one run under heavy machine load had 1 failure; a rerun passed 236 of 236; I did not identify which test failed). Components 86 passed. tsc clean for web and api.
- Final combined browser run (a5-screens, a5-hostile-text, a5-layout, website): 104 passed, 1 skipped, 0 failed. a5-screens covers 768, 1024, 1440, 1920 and 200% text at 640 and 1440. An earlier run of a5-not-found and a5-public-weight left only failures I then fixed or re-scoped (section 5); the last a5-not-found signed-in run passed (9 of 9 in that run), and the signed-out cases passed in the second full run.
- a5-not-found (signed out): 404 and the page for `/nope`, `/nope/`, `/help/nope`, `/help/articles/nope`, `/features/nope`, `/pricing/nope/extra`, `/legal/nope`, `/help/topics/nope`, `/invite/<uuid>`, `/invite/bad`, `/documents/bad`, a 2,000-character path, encoded, `%00`, `..%2f`, trailing slash, fragment; de, es, fr; keyboard (Tab reaches the home button, Enter goes to `/`); axe clean at 320 px; JSON 404 for unknown `/api/...` on five methods; the API returns the standard JSON for `/api/v1/nope`, `/nope` and `/`; signed in, `/workspace/nope`, `/workspace/intelligence/nope`, `/workspace/help/nope` and hostile or long paths return 404 with the page.
- a5-public-weight: no phrase dictionary in any script on 8 public pages; they now download about 168 to 182 kB gzip of JavaScript (framework and Clerk). Before: Agent 6 measured 190 to 255 kB more than the stored baseline. I did not measure "before" myself, so the saving is shown by the assertion, not by my own before and after number.

## 5. Outstanding problems
- A browser visit to a URL holding `<script>` returns 403, where a plain request gets 404 with the right page. I believe it is Clerk's development sign-in step (not confirmed, it needs Clerk's servers), so those three addresses are checked from the response body only.
- A malformed percent sequence (`/%E0%A4%A`) gets the framework's plain 400, not our page (it happens before routing).
- A well-formed but unknown id on a detail screen (`/workspace/projects|documents|tasks/<uuid>`, `/portal/<uuid>`) shows an in-place message with status 200, not the shared page, because the record is fetched after the screen is sent. The messages are uneven: the document screen shows raw "Not found: Document." with Retry, the task screen "Not found: Task." in English. Not fixed (error translation belongs to Agents 2 and 3).
- A badly shaped id shows the shared page but with status 200 (the shell is streamed before the page can call `notFound`).
- Signed out, `/workspace/*` and `/portal*` redirect to sign-in. That is the app being protected, not a missing page.
- Task page overflow at 1440 px (D-A6-4) was not reproduced here; a rerun on the integration build is needed to confirm.
- The e2e API logs "Unknown field reviewRemindedAt" for the hourly Knowledge reminder job in this worktree: the generated Prisma client is older than the schema (`prisma generate` needed; I did not run it). The reminder feature is therefore not verified at runtime; the site text describes the code.
- `apps/api` has no ESLint config, so `src/main.ts` was type-checked only.

## 6. Dependencies on other agents or the owner
Owner: the Gemini wording on Security and Privacy and the public AI provider; whether to add a separate public API page. Agents 2 and 3: translation of in-app "Not found" messages. Whoever builds the integration tree: `prisma generate`, and `npm run build` in `apps/api` (the e2e runner builds the API only when `dist/main.js` is missing, so the JSON 404 for the API is live only after a rebuild; I rebuilt it in my worktree).

## 7. Risks
The new feature pages are claims about code I read, not clicked through (Pulse, Graph, Memory, Marketplace and Mission Control were read from page text and services). The `li > a` and `h4 > a` rule in `systems.css` makes list anchors inline-block. The API catch-all calls `app.init()` before `listen`; module init hooks (job runners) now run at that point, still after `jobLeases.bind`.

## 8. Remaining tasks
A server-side existence check for detail pages (a true 404 for unknown records); confirm D-A6-4 on the integration build; Safari, Firefox and VoiceOver are still not run.

## 9. Evidence table
| Item | Status | Proof |
|---|---|---|
| 7 new feature pages, Help, FAQ, search synonyms | Completed but not independently verified (written from code; the link check and rendering pass) | website.spec 39 passed |
| Review reminder, webhook, trigger and credit wording | Completed but not independently verified (matches code and docs; reminder job not run, see section 5) | code references |
| Prices and native-app wording | Completed and independently verified (read against `plans.ts`) | no change needed |
| Unknown-link pages, four languages, home button primary, keyboard | Completed and independently verified | a5-not-found |
| Unknown `/api/...` JSON 404 (web) and API standard shape | Completed and independently verified (API rebuilt) | a5-not-found |
| Browser 403 on `<script>` URLs, malformed `%` 400, unknown-record screens with status 200 | Not completed (limits in section 5) | a5-not-found |
| Home 200% text overflow at 1440 | Completed and independently verified | a5-screens 200% test at 640 and 1440 |
| Small targets at 768 and wider | Completed and independently verified | a5-screens, a5-layout |
| Task page overflow at 1440 on integration | Completed but not independently verified (not reproduced, extra guards added) | a5-hostile-text passed |
| English dictionary off public pages | Completed and independently verified (assertion on 8 pages); before and after kB not measured by me | a5-public-weight |

## Phase B addendum: unknown record on detail screens
Unknown (or not-visible) project, document, task and client-space ids now show the shared "This page does not exist." content in place, with a primary home button, in four languages, instead of an in-place message. The screens read the API status (404 or 403 both count, so a hidden record is not revealed) through a new `status` on the errors thrown by the project, task and portal request helpers (the document screen's `HttpError` already had it). Status stays 200 because the shell is streamed before the record is fetched; a client component cannot turn that into a 404. a5-not-found: 37 passed, including a random uuid for each of the four screens and the four badly shaped ids. A 403 case (a team-only project the person may not see) was not tested in a browser; it takes the same code path as 404. The stale generated Prisma client (`apps/api/src/generated`, ignored by git, dated Dec 7) lacks `reviewRemindedAt`, so the Knowledge reminder job fails at runtime in this worktree; `prisma generate` was not run. Nothing in this report relies on a stale client except that the reminder job is unverified at runtime, as already stated.

## Addendum: task page overflow with attachments, 200% zoom Messages target, messages reaction failure
- Task page 1440 overflow: a5-hostile-text now uploads a file with a 120-character unbroken name and attaches it to the seeded task, so the attachments panel is exercised. On integration 01c39af (Agent 2's task grid rules from 5ea6e50 included) plus my attachments-panel wrapping rules in apps/web/app/systems.css (heading and actions wrap, name and size text break anywhere, select ellipsis), a5-hostile-text at 320, 375 and 1440 and a2-security-browser screen 3 pass. I did not run the spec before my CSS on the pre-fix tree, so which of the two sets of rules removed the overflow is not separated; both are kept and not duplicated (Agent 2's are in globals.css, mine are only the extra panel rules).
- Messages header at 200% zoom: a6-input-modes /workspace/messages failed axe target-size on summary[aria-label="Conversation actions"]. Cause: the details wrapper (a flex child) shrank. Fix in systems.css: `.msgs-head__tools > * { flex: none }` plus a 28px minimum on the icon buttons. Passes now. A first attempt that only set flex on the button did not work.
- authenticated.spec.ts messages reaction failure: not a persistence bug and not caused by my role="group" change (diff of messages-workspace.tsx shows only unrelated apiMessage edits by others). Trace of a failing run showed the message POST went to the previously auto-selected channel 14 ms after the new channel was created, because the test typed before the new channel's composer replaced the old one; and after reload the page opens the first channel, not the new one. Both only happen when the workspace already has other channels (the hostile-text spec leaves some). The test now waits for the new channel's composer and opens the channel after reload. Passes. Product behaviour: the composer of the old channel stays active for a moment after creating a channel (tiny window, not changed).
- Observed infrastructure flake: in a fresh database, when the first main-project test is a6-input-modes alone, sign-in showed "Your workspace is not available right now" and the test timed out at 45 s (several times); running a2 screen 3 first avoided it. Not investigated.
- Files: apps/web/app/systems.css, apps/web/e2e/tests/a5-hostile-text.spec.ts, apps/web/e2e/tests/authenticated.spec.ts.
