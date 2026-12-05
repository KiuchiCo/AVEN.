# AVEN. Adaptive Experience: final report (5 Dec 2026)

Work is on branch `adaptive-experience` in `.claude/worktrees/adaptive-experience`. Nothing is committed, pushed or deployed.

## Status by section

| § | Area | Status | Notes |
|---|---|---|---|
| 1 | Existing architecture | — | No role, industry or objective model existed. See ARCHITECTURE.md. |
| 2 | What was built | Implemented but partially tested | One Experience Profile drives the website, app, dashboard suggestions and AI prompt. Signed-in journeys now run in Chrome; admin screen and in-app setup dialog have not been driven. |
| 3 | Database | Implemented and verified | Five new tables, migration 20261220090000_adaptive_experience. Applied only to throwaway databases. |
| 4 | API | Implemented and verified | public/experience, experience, experience/admin and workspace recommendations. Integration tests. |
| 5 | Profile | Implemented and verified | Versioned, strictly validated, in data export and removed on account deletion. API tests. |
| 6 | Onboarding (six steps) | Implemented but partially tested | Visitor flow verified by keyboard. Saving website choices to an account verified signed in. The in-app setup dialog was not stepped through. |
| 7 | Personalisation engine | Implemented and verified | Deterministic, no model calls. Unit tests. |
| 8 | Content registry | Implemented and verified | Draft, approve, publish, roll back, disable: API tests. English copy only. |
| 9 | Website adaptation | Implemented and verified | Home, feature, pricing, product pages in Chrome. Teams page built, not compared. Other pages: menu order and footer button only. |
| 10 | App adaptation (empty states, guidance, offers) | Implemented and verified | Setup offer (not forced), consent before saving website choices, adaptive empty states, guidance that stays dismissed: signed-in browser. No calendar empty state; English only. |
| 11 | Navigation ordering | Implemented and verified | A profile reorders the dock but the same eight main apps stay on it. An order the person makes in Settings wins and may bring others on. Every destination stays reachable; switching off restores the default: unit and signed-in browser tests. |
| 12 | Dashboard recommendations | Implemented and verified | Reasons shown; “Add” appends without moving existing widgets: API and signed-in browser. Accept and add tested; no separate customise step beyond the dashboard’s own. |
| 13 | Admin screens | Implemented but partially tested | API tested; a non-admin gets no link and a 403. The admin screen itself was not driven in a browser. |
| 14 | AI | Implemented but partially tested | Profile adds a prompt section; suggestions from text are keyword rules, not a model. No live model call was made. |
| 15 | Analytics | Partially implemented | Aggregate events only. No trial, student-verification, sign-up-click or return-visit events. |
| 16 | Security and privacy | Implemented and verified | A profile grants nothing; admin is an allowlist, closed by default: API tests. |
| 17 | Responsive | Implemented but partially tested | Public pages and dialog at 320–1920 px. Existing app screens pass at 1440, 768 and 390 px. The experience settings and admin screens were not checked for width. |
| 18 | Accessibility | Implemented but partially tested | Automated WCAG check on four public pages and the dialog’s first step; keyboard onboarding. No screen-reader test. |
| 19 | Browser comparisons | Implemented and verified | Public and signed-in comparisons below. |
| 20 | Typecheck | Implemented and verified | Web tsc clean; API builds. |
| 21 | Lint | Implemented but partially tested | Web eslint clean. The API has no lint setup, so it was not linted. |
| 22 | Build | Implemented and verified | Production web build and API build succeeded. |
| 23 | Tests | Implemented and verified | Rebased on cc285ac: web 225/225, components 81/81, API unit 408/408, integration 337/337, existing signed-in specs 68/68, public experience 4/4, signed-in experience 4/4. Performance spec 3/3 on 148889d, not repeated after the dock commit. Older public-site specs last ran before the rebase (90 passed, 3 timeouts under load that passed on rerun). |

## Signed-in comparison (rendered)

Throwaway Clerk development user (deleted after each run) and throwaway database. Every profile kept the same eight apps on the dock and the same set of destinations.

| Profile | Dock | Moved to More apps | Projects empty state | Tasks | Documents | Result |
|---|---|---|---|---|---|---|
| none | home, inbox, tasks, calendar, projects, documents, intelligence, messages | — | standard | standard | standard | Pass |
| student | home, inbox, tasks, documents, calendar, projects, intelligence, messages | — | Create your first study project | Nothing open. Add your next deadline | Start your first subject notes | Pass |
| professional | home, inbox, tasks, calendar, intelligence, documents, projects, messages | — | Create your first work project | standard (no variant) | standard (no variant) | Pass |
| entrepreneur | home, inbox, projects, intelligence, tasks, calendar, documents, messages | — | Turn your first idea into a project | standard (no variant) | standard (no variant) | Pass |
| business owner | home, inbox, projects, tasks, documents, messages, calendar, intelligence | — | Create your first operational project | Nothing open. Add the next job | standard (no variant) | Pass |
| construction | home, inbox, projects, tasks, calendar, documents, intelligence, messages | — | Create your first job | Nothing open. Add the next site task | Start your first job document | Pass |
| freelancer | home, inbox, projects, tasks, calendar, documents, intelligence, messages | — | Create your first client project | standard (no variant) | standard (no variant) | Pass |

Clarity benchmark (§17): **Not run**. It is a five-persona scored audit, not an automated test. Its personas and scoring were not changed. The default homepage and footer now carry “Make AVEN. yours”, so take a new baseline before comparing.

## 24. Limitations

See “Limits” in ARCHITECTURE.md. Also:
- The first browser run once showed a profile’s homepage unadapted on first load. A swallowed Next.js rendering error was fixed and it has not recurred, but the cause is not proven; a slow API (over 1.5 s) also gives the standard page.
- The “Suggested for you” panel sits above the Home heading and pushes the dashboard down until dismissed.
- Visitors with saved choices and signed-in visitors add API calls per page view. Visitors with neither add none (checked in code, not measured).

## 25. External setup

- Apply the migration to your database when you choose to.
- Set `EXPERIENCE_ADMIN_IDS` to the Clerk user ids allowed to manage copy.

## Merging

Do not commit from the worktree. `adaptive-experience.patch` is built against `main` at cc285ac (two conflicts with the project tiles in `dock.tsx` and `more-apps.tsx` resolved, keeping both). The worktree’s own source files are older than the patch. Apply it in the main folder and commit only the paths in `commit-paths.txt`. The unmerged AI router work will need a rebase over this, or this over it, in `ai.service.ts`, `schema.prisma` and the pricing page.

## Public comparison (rendered text)

Every row also reloads to identical text. Menu and footer links, canonical URL, title and plan prices match the default.

| Page | Profile | Resolved content | Expected adaptation | Result |
|---|---|---|---|---|
| / | none | H1 “Your entire world, organised.” | Page default | Pass |
| / | student | H1 “Your semester. Organised.”; cards: Keep each subject together, Break each assessment into steps; menu starts Tasks, Documents, Calendar | Role headline and objective cards | Pass |
| / | professional | H1 “Your working day, in one clear place.”; cards: Plan today in one list, Spend less time arranging work; menu starts Tasks, Calendar, AVEN Intelligence | Role headline and objective cards | Pass |
| / | entrepreneur | H1 “Build, organise and grow with clarity.”; cards: Turn plans into progress, Record why you chose; menu starts Projects, AVEN Intelligence, Tasks | Role headline and objective cards | Pass |
| / | business owner | H1 “Your entire operation. Connected.”; cards: Run operations from one place, Everyone knows their part; menu starts Projects, Tasks, Documents | Role headline and objective cards | Pass |
| / | construction | H1 “Every project. Every deadline. Under control.”; cards: Run each job to its milestones, Never lose a due date; menu starts Projects, Tasks, Calendar | Role headline and objective cards | Pass |
| / | freelancer | H1 “Every client job, neatly in order.”; cards: See where each project stands, Never lose a due date; menu starts Projects, Tasks, Calendar | Role headline and objective cards | Pass |
| /features/projects | none | H1 “Every project, from first idea to done.” | Page default | Pass |
| /features/projects | student | H1 “Coursework that stays on track.”; menu starts Tasks, Documents, Calendar | Role headline and “For you” points | Pass |
| /features/projects | professional | H1 “Every piece of work, with its next step.”; menu starts Tasks, Calendar, AVEN Intelligence | Role headline and “For you” points | Pass |
| /features/projects | entrepreneur | H1 “Turn an idea into a plan.”; menu starts Projects, AVEN Intelligence, Tasks | Role headline and “For you” points | Pass |
| /features/projects | business owner | H1 “Delivery you can see.”; menu starts Projects, Tasks, Documents | Role headline and “For you” points | Pass |
| /features/projects | construction | H1 “Every job, from first stage to handover.”; menu starts Projects, Tasks, Calendar | Role headline and “For you” points | Pass |
| /features/projects | freelancer | H1 “One project per client job.”; menu starts Projects, Tasks, Calendar | Role headline and “For you” points | Pass |
| /pricing | none | H1 “Start free. Upgrade when you need more”, no note | Page default | Pass |
| /pricing | student | Note: “Choosing a plan as a student”; heading unchanged; menu starts Tasks, Documents, Calendar | Audience note only; plans and prices unchanged | Pass |
| /pricing | professional | Note: “Choosing a plan for your own work”; heading unchanged; menu starts Tasks, Calendar, AVEN Intelligence | Audience note only; plans and prices unchanged | Pass |
| /pricing | entrepreneur | Note: “Choosing a plan while you build”; heading unchanged; menu starts Projects, AVEN Intelligence, Tasks | Audience note only; plans and prices unchanged | Pass |
| /pricing | business owner | Note: “Choosing a plan for a businessCompare member limits, roles and per-seat allowances. Business is priced per person, and guests are free.”; heading unchanged; menu starts Projects, Tasks, Documents | Audience note only; plans and prices unchanged | Pass |
| /pricing | construction | Note: “Choosing a plan for your jobsCount your active projects and who needs to edit, then compare those limits below.”; heading unchanged; menu starts Projects, Tasks, Calendar | Audience note only; plans and prices unchanged | Pass |
| /pricing | freelancer | Note: “Choosing a plan as a freelancer”; heading unchanged; menu starts Projects, Tasks, Calendar | Audience note only; plans and prices unchanged | Pass |
| /product | none | H1 “One workspace for every kind of work” | Page default | Pass |
| /product | student | Start with: Tasks, Documents, Calendar; menu starts Tasks, Documents, Calendar | Same page copy; three features to start with | Pass |
| /product | professional | Start with: Tasks, Calendar, AVEN Intelligence; menu starts Tasks, Calendar, AVEN Intelligence | Same page copy; three features to start with | Pass |
| /product | entrepreneur | Start with: Decisions, Projects, Analytics; menu starts Projects, AVEN Intelligence, Tasks | Same page copy; three features to start with | Pass |
| /product | business owner | Start with: Projects, Workspaces & Roles, Analytics; menu starts Projects, Tasks, Documents | Same page copy; three features to start with | Pass |
| /product | construction | Start with: Projects, Tasks, Calendar; menu starts Projects, Tasks, Calendar | Same page copy; three features to start with | Pass |
| /product | freelancer | Start with: Projects, Tasks, Calendar; menu starts Projects, Tasks, Calendar | Same page copy; three features to start with | Pass |
| /features/automations | none | H1 “Let the routine run itself.” | Page default | Pass |
| /features/automations | student | H1 “Let reminders set themselves up.”; menu starts Tasks, Documents, Calendar | Role headline and “For you” points | Pass |
| /features/automations | professional | H1 “Let the routine run itself.”; menu starts Tasks, Calendar, AVEN Intelligence | Page default (no approved variant); menu order only | Pass |
| /features/automations | entrepreneur | H1 “Let the routine run itself.”; menu starts Projects, AVEN Intelligence, Tasks | Page default (no approved variant); menu order only | Pass |
| /features/automations | business owner | H1 “Routine steps that run themselves.”; menu starts Projects, Tasks, Documents | Role headline and “For you” points | Pass |
| /features/automations | construction | H1 “Let the routine run itself.”; menu starts Projects, Tasks, Calendar | Page default (no approved variant); menu order only | Pass |
| /features/automations | freelancer | H1 “Let the routine run itself.”; menu starts Projects, Tasks, Calendar | Page default (no approved variant); menu order only | Pass |

Evidence: `evidence/console-and-requests.txt` (no console errors or failed requests), `evidence/responsive-and-accessibility.txt`, `evidence/public-comparison.json`, `evidence/screenshots/` (local only).
