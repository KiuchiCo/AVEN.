# Motion overhaul: independent QA audit

Performance and accessibility measurements are in `MOTION-PERFORMANCE.md`. This file records what was checked in a real browser.

## What was run

- The existing browser suite plus `apps/web/e2e/tests/motion.spec.ts`: Google Chrome, headless, production build, one worker.
- Screenshots in `motion-evidence/`. They were compared by eye with the commit before the overhaul (2183833) for home, projects, settings and calendar, which look the same at rest. Other screens have no "before" picture. `nav-frame-*` are deliberately caught mid-transition, so they look half drawn. `navigation.webm` is one dock sequence (Home, Tasks, Calendar, Projects, Documents, Home, More apps), checked here only as frames two per second.

Result of the last full run, with the fixes below: **382 passed, 0 failed, 5 skipped** (the 372 tests of the previous commit's baseline plus 10 new ones).

One failure seen in the first run did not come back and was not investigated further: the public website's header menu order differed between first load and reload (`experience.spec.ts`).

## What "Pass" means below

The route was opened at full motion and with the system's reduce-motion setting. After settling: main content at opacity 1, no finite animation still running, no full-window layer over the page, the heading (when on screen) receives the pointer, and no console errors.

It does **not** mean the movement itself was watched. Nobody has judged how any animation looks or feels.

The sweep opens each page with little data: most lists are empty or hold one item. The test account is on the Free plan, so analytics and the audit log show their upgrade notice (HTTP 402) and the experience admin page is refused (403). Those console lines are ignored in the spec; their charts and tables were not exercised.

## Everywhere

| What moves | Verified how | Status |
|---|---|---|
| Page content fades in; longer entrance once per browser session | Sweep | Pass |
| Press and hover feedback on buttons, tabs and cards | Not exercised visually | Not verified |
| Dock: sliding highlight, icon lift | Highlight position under the active item: bottom, left, phone width, after resize | Pass (position only). Right-hand dock and lift not verified |
| Create menu (animates out), More apps panel, project and event dialogs | Open and close, then the next click lands | Pass |
| Rapid dock switching | 24 fast clicks, then page whole and highlight correct | Pass |
| Setting Full / Balanced / Minimal | Saved, applied as `data-motion`, survives reload; reduce-motion and Minimal zero the movement tokens | Pass |

## Route by route (`/workspace` prefix)

| Route | What moves | Verified how | Status |
|---|---|---|---|
| `/` | Column stagger, numbers count, tiles lift, progress bars grow, priority tasks glide; dashboard cards stagger and glide | Sweep, screenshot, dashboard pointer drag (full and reduced) | Pass |
| `/activity` | Rows arrive | Sweep | Pass |
| `/analytics` | Numbers count, charts grow and draw | Sweep (upgrade notice only) | Charts not verified |
| `/approvals` | Cards and notices arrive | Sweep | Pass |
| `/automations` | Workflow rows stagger, switches slide, running badge pulses | Sweep | Pulse and runs not verified |
| `/calendar` | Period slides, today pops, new event enters, filters press | Sweep, screenshot, dialog, week-view drag (full and reduced); the existing suite covers undo and resize | Pass. Slide not watched |
| `/databases` | Rows and cards glide on reorder, month slides | Sweep (one empty database) | Glide not verified |
| `/decisions`, `/decisions/[id]` | Cards and sections arrive | Sweep | Pass |
| `/documents` | Library items glide, view fades | Sweep, screenshot | Glide not verified |
| `/documents/[id]` | Toolbar, menus, save state (nothing inside the text) | Sweep | Pass |
| `/documents/[id]/intelligence` | Page fade | Sweep | Pass |
| `/files` | Cards arrive, usage bar grows | Sweep | Upload states not verified |
| `/inbox` | Rows arrive, unread marks pop | Sweep, screenshot | Pass |
| `/intake`, `/labels`, `/members`, `/search` | Cards and rows arrive | Sweep | Pass |
| `/intelligence` | Numbers count, tabs fade, assistant messages enter | Sweep, screenshot | Streaming not verified (no AI provider) |
| `/intelligence/dashboards` | As the dashboard on Home | Sweep | Pass |
| `/intelligence/focus`, `graph`, `learning`, `marketplace`, `mission`, `planner`, `workload` | Cards and rows arrive | Sweep | Pass |
| `/intelligence/memory`, `pulse` | Cards arrive and glide | Sweep | Glide not verified |
| `/knowledge`, `/knowledge/review` | Cards arrive | Sweep | Pass |
| `/meetings`, `/meetings/[id]` | Cards and sections arrive | Sweep | Pass |
| `/messages` | New messages enter, menus and pickers pop, title fades | Sweep, screenshot; the existing suite sends and reacts | Pass. Two-person live arrival not verified |
| `/offline` | Status fades | Sweep | Pass |
| `/projects` | Numbers count, cards stagger and glide on sort | Sweep, screenshot, re-sort does not replay the entrance | Pass (fixed here) |
| `/projects/[id]` | Numbers count, celebration on completion | Sweep | Celebration not verified |
| `/projects/[id]/files`, `milestones` | Rows glide; milestone celebration | Sweep | Glide and celebration not verified |
| `/projects/[id]/tasks` | Board and list glide, calendar month slides | Sweep | Drag between columns not verified here |
| `/projects/[id]/settings`, `team` | Page fade, bars grow | Sweep | Pass |
| `/settings`, `connections`, `integrations`, `governance`, `audit` | Cards and notices arrive, choices highlight | Sweep, screenshot (`/settings`), motion setting | Pass. Audit table not verified (plan) |
| `/settings/experience`, `experience/admin`, `security` | Page fade | Sweep (admin page is refused for this account) | Pass; admin content not verified |
| `/tasks` | Rows and cards glide, new task enters, strikethrough fades, celebration | Sweep, screenshot; the existing suite adds tasks | Glide, strikethrough and celebration not verified visually |
| `/tasks/[id]` | Status celebration | Sweep | Celebration not verified |
| `/whiteboards`, `/whiteboards/[id]` | Board cards arrive and lift; the editor only fades | Sweep | Pass |

## Defects found

Fixed in this pass:

- Re-sorting projects (and memory and pulse cards, which use the same code) restarted their CSS entrance on the cards React moved, so they flashed while gliding. `motion/use-flip.ts` now finishes that entrance before the glide.
- Dashboards narrower than a desktop (Home on phones and tablets, `/intelligence/dashboards`) glided their cards in from the 12-column positions on every load, leaving cards off screen and the page up to 233 px wider than the window while they moved. A change of column count is now recorded without animating (`use-flip.ts`, `board.tsx`). Two existing tests caught it.

Found, not fixed because it predates the overhaul (2183833):

- Inferred from the code, not reproduced on 2183833: very fast page switching late in a test run got HTTP 429 from the billing read the shell makes on every page change. The page stayed whole; the plan name in the shell is just not refreshed.
- Confirmed in the screenshot of 2183833: on the calendar, task deadlines are drawn at 45% opacity with the class `is-dragging`: `connected-records.tsx` compares `drag?.eventId === item.eventId`, and both are undefined for a task when nothing is being dragged.

## Not verified

- How the motion looks and feels; frame rate and jank. The one short video covers navigation only and was not watched at full speed.
- Safari, Firefox, real phones, touch gestures, a screen reader.
- Dark mode and forced colours with motion (the existing suite checks them at rest).
- Balanced level beyond the setting being saved and applied.
- The client portal's fade.
