# AVEN. Production Mission: shared brief for Agents 1 to 6

Written 7 December 2026 by the lead orchestrator. Every agent reads this whole file, then does only its own section.
The product overview (what exists, what is incomplete) is at `/Users/Business/AVEN./AVEN./docs/AVEN-COMPLETE-OVERVIEW.md`. It is not in your worktree: read it by that absolute path. The technical guide is `AVEN_GUIDE.txt` in your worktree. **The code is the source of truth when they disagree.**

## 0. Start-up checklist (every agent, in order)

1. Confirm your base: `git merge-base --is-ancestor a2b91b5 HEAD && echo ok`. If it does not print `ok`, **stop and report**. Do not work on the wrong base.
2. Link the shared installs (no `npm install`, ever):
   ```
   ln -s "/Users/Business/AVEN./AVEN./node_modules" node_modules
   ln -s "/Users/Business/AVEN./AVEN./apps/web/node_modules" apps/web/node_modules
   ln -s "/Users/Business/AVEN./AVEN./.env" .env
   npm run db:generate
   ```
3. Your own database and ports (never share, never touch the dev database `aven`, never reset or drop anything you did not create):
   | Agent | Database to create | Web port | API port |
   |---|---|---|---|
   | 1 | `aven_integration_a1` | 3410 | 4410 |
   | 2 | `aven_integration_a2` | 3420 | 4420 |
   | 3 | `aven_integration_a3` | 3430 | 4430 |
   | 4 | `aven_integration_a4` | 3440 | 4440 |
   | 5 | `aven_integration_a5` | 3450 | 4450 |
   | 6 | `aven_integration_a6` | 3460 | 4460 |
   Create with `docker exec aven-postgres-1 createdb -U aven <name>`; migrate with `DATABASE_URL=<its url> npx prisma migrate deploy` (from `apps/api`; the URL is the one in `.env` with the database name swapped). Integration tests: `INTEGRATION_DATABASE_URL=<its url> npm run test:integration --workspace @aven/api`. Ports 3000, 3100, 3200 and 3300 belong to other work: stay off them.
4. Browser tests are heavy and the machine is already loaded. Run **targeted specs only** (`E2E_WEB_PORT=<yours> E2E_API_PORT=<yours> node e2e/run.mjs <spec>.spec.ts` from `apps/web`), headless, one at a time. A failing test is rerun once on its own before you report it. Only Agent 6 and the orchestrator run the whole suite. Never kill a browser run midway (it orphans a throwaway database and Clerk user); let it finish.

## 1. Rules for everyone

- **No commits, pushes, merges, deploys or branch changes.** Leave your work uncommitted in your worktree. The orchestrator commits and merges. Stay inside your own worktree; never edit the main checkout or another agent's worktree.
- **No new dependencies, no downloads** (no `npm install`, `playwright install`, `docker pull`). Safari and Firefox testing is therefore "unverified" unless the browsers are already installed; say so honestly.
- Do not edit `packages/collab` (the symlinked install resolves to the main checkout's copy).
- **Secrets:** never print, log, copy or commit a key, token or password; never write `.env` values into a file or a report. Stripe is **test mode only**. Do not run `npm run check:live` (Agent 6 runs it once, later). No real customer data anywhere.
- **Owner decisions are not yours to make:** hosting provider and region, production email domain, pricing, legal wording, privacy and retention policy, whether cheaper AI models cost fewer credits (the six open questions in `docs/ai-router.md`). Build provider-neutral pieces, document the exact owner action, and move on. Never claim an external service is connected unless you ran it and saw it work. These stay owner-blocked whatever you build: production hosting, production Clerk, live Stripe, an error-tracking DSN, off-site backup storage, a verified email domain, an Anthropic key.
- **Preserve everything that works.** No rewrites for taste. No fake or placeholder features. If a limit is real, say it in the product plainly.
- **Human approval stays:** AI proposes, a person approves. AI never bypasses workspace permissions. Every route keeps `ClerkAuthGuard`, `requireWorkspaceMember` (or `memberContext`) and the workspace filter.
- **Tests:** every fix or new behaviour gets a test (unit, integration or browser, whichever is the cheapest that proves it). The English hard-coded-text ratchet stays at 139 or lower.
- **Do not hide failures or inflate results.** Report counts you actually saw.

## 2. Who owns which files (so six agents do not collide)

| Area | Owner | Others must |
|---|---|---|
| `apps/api/prisma/schema.prisma` and `prisma/migrations/` | **Agent 1** | Agents 2 to 5 may add a schema change only if essential, additive only, with a migration written from `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` plus review. **Never `prisma migrate dev`** (see section 3 on why). Use your window of migration names: Agent 1 `20261221…`, Agent 2 `20261222…`, Agent 3 `20261223…`, Agent 4 `20261224…`, Agent 5 `20261225…`. Say so in your report. |
| `apps/api/src/pulse/` privacy fix | **Agent 2** | Agent 4 keeps the rest of Pulse (rules, UI wording) and must not touch the query filtering. |
| `apps/api/src/ai/`, `mission/`, `workflows/`, `command/`, `learning/`, `memory/`, `documents-intel/`, `systems/`, `approvals/` | **Agent 4** | Report needed changes to Agent 4. Agent 2 may edit these only for a confirmed security fix, kept minimal. |
| `apps/api/src/auth/`, `common/`, `billing/`, `config/`, `observability/`, `database/`, `health` | **Agent 1** (Agent 2 for confirmed security fixes) | |
| Productivity, decisions, meetings, capture, portal, files, calendar, messaging, whiteboards, analytics, marketplace, experience, dashboards | **Agent 3** | |
| Translation files | One file set each: Agent 2 `a2-*.ts`, Agent 3 `a3-*.ts`, Agent 4 `a4-*.ts`, Agent 5 `a5-*.ts` in `apps/web/app/i18n/` (empty, already wired into the four language files). **Do not edit `en.ts`, `de.ts`, `es.ts`, `fr.ts`.** Every key needs all four languages. |
| Website `(site)/`, `site-content.ts`, Help articles, FAQ, CSS (`globals.css`, `design-system.css`, `redesign.css`, `systems.css`, `dock.css`, `site*.css`) | **Agent 5** | Tell Agent 5 (in your report) what changed so documentation matches. |
| `AVEN_GUIDE.txt`, `docs/release/` index, the certification | **Orchestrator** | Write your own `docs/release/AGENT-<n>-REPORT.md` only. |
| `apps/web/e2e/tests/` | Add new spec files with your own prefix (`a1-…spec.ts`). Do not edit shared specs except to fix a test your own change broke. | |

## 3. Known facts you must start from

- **The schema does not match its migrations.** `prisma migrate diff` shows a difference on three tables (`task_checklist_items`, `task_comments`, `task_followers`): the database has `DEFAULT gen_random_uuid()` on `id` while `schema.prisma` has `@default(uuid())`, and Prisma wants to drop and re-add the foreign keys. **This already exists at the previous main commit `7d90d12`**, so the merge did not cause it. If anyone runs `prisma migrate dev` it will sweep this unrelated DDL into their migration. Agent 1 fixes it first; until then, nobody uses `migrate dev`.
- The AI router (`apps/api/src/ai/router.ts`, `systems/ai-budget.service.ts`, `docs/ai-router.md`) is merged here. There is no Anthropic key and no live router call has ever been made, so its Claude tiers are "blocked by an external dependency", not verified. Gemini works with the free-tier key.
- Pulse leak (Agent 2): in `apps/api/src/pulse/pulse.service.ts`, the Intake (`captureItem`) query selects no `projectId` and is not filtered by `ctx.hidden`, so a Manager outside a team-only project can read its Intake titles in a TEAM or WORKSPACE briefing. The `meetings: events.map(…)` list is not filtered by `ctx.hidden` either, and `visibleEventWhere` may only cover private events. Check every list the briefing returns.
- Dashboard task widget offers a "Blocked" status that tasks do not have (`dashboards/dashboard-rules.ts:111`). An offline capture the server refuses is dropped silently (`workspace/capture-sync.tsx:34`). Both are Agent 3's.
- The overview file lists what is built and what is missing. The website and Help Centre do not yet mention Pulse, Context Graph, Mission Control, Universal Command, Memory or the Marketplace (Agent 5).
- Last verified results on this base: API unit 420, web unit 225, components 81, integration 360, mobile 4, desktop 8, collab 13. Full browser suite: the orchestrator is running it now; Agent 6 owns it afterwards.

## 4. What to deliver, and how to report

Write `docs/release/AGENT-<n>-REPORT.md` in your worktree **and** reply with the same content when you finish (or when you are blocked). Use exactly these headings:

1. Work completed (what, in plain words)
2. Files and systems changed (paths; migrations; new routes)
3. Tests executed (exact commands)
4. Test results (numbers you saw, including failures)
5. Outstanding problems
6. Dependencies on other agents or the owner
7. Risks
8. Remaining tasks
9. **Evidence table:** each requirement from your section as one of: *Completed and independently verified* / *Completed but not independently verified* / *Blocked by an external dependency* / *Not completed*, with the command or file that proves it. A feature is not complete because its screen exists.

Send a short progress note whenever a change affects another agent's area. When your section is done early, say so and list what else you could take; do not stop at the first fix.

---

## Agent 1: Core platform, architecture and database

Goal: a stable, production-grade foundation. Work in this order:

1. **Fix the schema drift** (section 3). Run `migrate diff --script`, read the real SQL. The safe direction is to make `schema.prisma` match the database (`@default(dbgenerated("gen_random_uuid()"))` and the foreign-key actions as the migrations created them) so the diff is empty and **no DDL is applied anywhere**. Only if a real difference remains, add one reviewed additive migration. Prove it: deploy every migration into a fresh scratch database, then `migrate diff … --exit-code` must exit 0. Add a CI step to `.github/workflows/ci.yml` that fails when it does not.
2. **Verify migrations and recovery:** deploy from empty, redeploy (idempotent), and rehearse the documented rollback and the restore (`scripts/backup.sh` into a scratch database and back, compare row counts, then start the API on the restored copy and call `/health/ready`). Extend `scripts/backup.sh` (or add a sibling script) so it also backs up `STORAGE_DIR` and can push both to a configurable off-site target (for example an `rclone` or `aws s3` command read from an environment variable). Do **not** choose a provider; write the schedule as a provider-neutral example (cron and systemd timer). Run the restore drill and record its timings.
3. **Database review:** relationships, indexes, constraints, transactions across all 107 models. Use `EXPLAIN` on the busiest queries with `apps/api/test/perf/api-bench.mjs` and `scale-bench.mjs` (your own database). Add only indexes that a measured query needs, in additive migrations.
4. **Background jobs:** inventory every in-process runner (workflows, agent teams, calendar sync, storage sweep, push, email summary, retention, learning, scenario). Give each a visible health signal: last run, lag and failures in `/api/v1/metrics` and a safe summary in `/health/ready` (no secrets, no tenant data). Add a shared claim/retry/dead-letter helper only if you can do it without destabilising what works; otherwise document the gap.
5. **Startup and shutdown:** SIGTERM test (in-flight requests finish, pools close, runners stop, no orphan work); invalid configuration refuses to start with a clear message. Error handling and logging review (no secrets, no tenant content in logs; every error has a request id).
6. **Build quality:** typecheck, lint, production build, `npm audit --omit=dev`, secret scan, zero warnings that matter. Clerk session and token-expiry behaviour (tests, using the integration harness).
7. **Provider-neutral deployment artefacts:** `Dockerfile` for the API and for the web app, `docker-compose.production.example.yml`, `.env.production.example` (names and comments only), a reverse-proxy example with HTTPS and the required headers, and a deployment and rollback runbook update for `AVEN_GUIDE.txt` (send the text to the orchestrator in your report; do not edit the guide). You may write Dockerfiles but must not pull images; build only if the base image is already local.
8. **Native shells:** run the desktop and mobile tests; check `AVEN_ENV`/`AVEN_APP_URL` production configuration never falls back to localhost; list exactly what the owner must do (signing certificates, Apple Developer account, store listing). Do not claim signed installers, App Store approval or Android.

Done when: schema diff exits 0 on a fresh database; restore drill passes with recorded timings; every runner has a health signal; build, typecheck, lint and all suites you ran are green; Dockerfiles and examples exist and contain no localhost dependency.

## Agent 2: Cybersecurity, privacy and governance

Goal: no unresolved critical or high-severity finding, with tests anyone can rerun.

1. **Pulse fix first** (section 3). Add `projectId` to the capture select, filter with `ctx.hidden`, check every list the briefing returns (meetings from events, follow-ups, decisions, knowledge, failed runs, approvals, memory). The test must be impossible to pass by accident: a Manager outside a team-only project requests the TEAM and WORKSPACE briefings (and PERSONAL), and the test asserts the hidden titles never appear **anywhere in the serialized response**. Put it in `apps/api/test/integration/` (the existing `cross-system-privacy.test.mjs` is the model).
2. **One visibility policy:** the repo has three mechanisms (`visible*Where`, `hiddenLinksFor`, inline filters). Produce a table of every entity type that can belong to a team-only project and every consumer that reads it (Pulse, Graph, Command, Planner, Search, semantic search, AI tools, agent teams, Marketplace payloads, exports, notifications, Activity, Analytics, Dashboards, Memory, Learning, Mission Control, Governance, public API). Add a table-driven integration test that fails when a consumer or entity is missing. Introduce a shared helper only where it safely removes duplication.
3. **Audit and test:** access control for all five roles on every module; IDOR on every `:id` route (extend `auth-coverage` and `security-sweep` style tests); SQL injection (raw SQL such as `Prisma.sql` sites and `ILIKE` search); stored XSS in everything rendered from user text (documents, messages, comments, shared links, client portal, Marketplace listings, Experience copy, the website's published copy); CSRF on the cookie-based routes (`apps/web/app/api/*`); webhook authentication (Stripe signature and replay, workflow incoming-webhook tokens, outgoing SSRF); file upload and download (type sniffing, size, path handling, authorisation on download); public share links (entropy, hashing, rate limits, revocation, expiry); public API keys (hashing, scope, revocation when the creator loses the role); AI access (prompt injection, tool permissions, no data beyond the asker's rights); Command execution and Graph nodes; account deletion and data export **cover every table added since they were written** (experience, memory, API keys, dashboards, marketplace, learning, agent runs…); log and API-response leaks; CSP and security headers; platform-admin allowlists (`EXPERIENCE_ADMIN_IDS`, `MARKETPLACE_MODERATOR_EMAILS`: confirm an email allowlist cannot be abused by an unverified email).
4. Fix every confirmed issue with the smallest change and a regression test. Record each finding: id, severity, how to reproduce, the fix, the test. Unfixable or owner-dependent items are listed separately.
5. `docs/release/AGENT-2-REPORT.md` doubles as the **security and privacy audit**: it must contain the findings table, the audited-surface checklist and the exact commands to rerun every security test.

Done when: Pulse leak closed with a test that fails on the old code (prove it by running the test against the unfixed query once); the visibility table test exists; every item in step 3 is marked tested, reviewed-only or not done, honestly.

## Agent 3: Product functionality and feature completion

Goal: every existing feature works, end to end. Audit with the cheapest real proof (integration test, API call, browser spec). Fix defects you find.

Cover, in this order: Home, dashboard builder (widgets, templates, multiple dashboards), tasks (subtasks, checklists, dependencies, recurrence, bulk, CSV, saved views, comments, offline), projects (templates, milestones, Gantt, team-only visibility, budgets), Radar, forecasting, scenario simulator, calendar (views, drag, recurrence, iCal, sync behaviour), Planner, Workload, Focus, Intake, Meetings; Documents (every block in `block-catalog.ts`, collaboration, comments, versions, offline drafts, sharing, PDF and Word export), Databases (every property type, all seven views, relations, formulas, rollups, CSV, **custom statuses**), Whiteboards (live cards, near-live updates), Files (folders, versions, trash, preview, search, quotas); Search, Knowledge Hub, Knowledge Reviews, Decisions, Context Graph, Memory, Favourites; Messages (channels, DMs, groups, threads, reactions, mentions, live updates), notifications, Client Spaces; Automations UI, Marketplace, Analytics, Governance Centre, Adaptive Experience, Settings, Members and invitations.

For each: buttons do their job, forms validate and submit, modals and dropdowns work, filters and sorting are correct, data persists, empty, loading and error states exist, permissions hold (guest read-only, team-only projects), related modules agree.

Known defects to fix: the "Blocked" status filter in the dashboard task widget; the silently dropped offline capture (tell the person); the Knowledge Reviews "no automatic reminders" gap (send reminders through the existing notification mechanism, if it can be done safely); anything else the overview lists as an unfinished limitation **that fits the existing product scope and needs no new dependency** (legacy `.doc`/`.xls` reading needs a library: report it as not done). Calendar, Outlook and S3 are owner-blocked (no live accounts): test against the stubs the repo already has.

Deliver `docs/release/AGENT-3-REPORT.md` containing a **feature matrix**: one row per feature, columns *works*, *proof*, *known limit*. Never mark a feature complete because its screen exists.

## Agent 4: AVEN Intelligence, AI agents and automation

Goal: reliable AI execution, accurate credits, approvals intact.

1. **The AI router** is merged (`router.ts`, `ai-budget.service.ts`, `docs/ai-router.md`). Review it, then prove with tests (stub providers only; no live calls): tier choice per quality setting; reserve, settle and release happen exactly once (include a concurrency test on one workspace); insufficient credits (402) before any call; an interrupted or cancelled request charges only what was produced; a failed fast or expert call falls back once; expert consultation limits; Business seat pooling; billing-cycle reset windows; the per-run and per-person ceilings. Fix what fails. **Provider fallback:** if one provider is configured and the other keys exist, an optional documented setting may fall back across providers; otherwise document the limit. Do not decide the six open pricing questions in `docs/ai-router.md`.
2. **Assistant:** workspace-aware retrieval, source citations, permission-aware tools, error paths (provider errors, empty answers, timeouts).
3. **Agents and teams:** the four built-in agents, custom agents, agent memory where it exists; Mission Control: delegation, pause, resume, cancel, step, time and credit limits, retry and failure recovery, expert escalation. Tests for each state transition.
4. **Universal Command:** it understands 12 fixed intents. Add **multi-step requests** ("reorganise my week"): the model proposes a plan using only the existing intents, the plan is validated against the same parser and permissions, shown as a preview, and runs only after confirmation through the existing services. The model never executes. Tests for refusal of anything outside the vocabulary.
5. **Pulse, Document Intelligence, Memory, Learning:** verify each (flashcards, quizzes, exams, spaced repetition, citations); fix defects. (Pulse query filtering belongs to Agent 2.)
6. **Automations:** a matrix test proving each of the 12 triggers and each of the 7 step types, conditions and branches, schedules, incoming and outgoing webhooks (SSRF refusal), AI steps (credits charged, plan-gated), run history, versions and restore, failure handling and retries, and the `Cancel` path.
7. Update `docs/ai-router.md` to match reality.

Done when: every item above has a passing test or an honest "not done" in the evidence table. The Anthropic tiers are *blocked by an external dependency* (no key) unless proven.

## Agent 5: Frontend, UI/UX and multi-device experience

Goal: polished, consistent, responsive, accessible; the established identity is preserved (ivory and beige surfaces, Playfair-style serif headings, clean sans-serif interface type, restrained bronze, soft borders, generous space). Light mode is the default; dark mode must keep working.

**Phase A (now):**
1. The Intelligence pages (`apps/web/app/workspace/intelligence/*`: assistant, Pulse, Graph, Planner, Workload, Focus, Learning, Memory, Mission Control, Dashboards, Marketplace) currently share one generic layout. Give **each page its own interface** that suits what it does, using the shared tokens and components, without losing any function.
2. Audit every major signed-in screen and the public website at 375, 430, 768, 1024, 1440 and 1920 px: overflow, overlap, clipped text, broken navigation, spacing and type inconsistencies, floating dock behaviour on phone and tablet, touch targets of 24 px or more, loading and error states. Add 375, 430, 768 and 1920 to the responsive browser coverage (new spec files only).
3. Accessibility: axe on the signed-in Intelligence pages, keyboard-only paths through dialogs, menus and the dock, visible focus, reduced motion, text scaling to 200 percent, accessible names. You cannot run VoiceOver: say so.
4. Browsers: Chrome is available. Check whether Playwright's Firefox and WebKit are already installed (`ls ~/Library/Caches/ms-playwright`); use them only if they are. Otherwise Safari and Firefox are **unverified**; list the CSS and APIs that depend on them (scroll-driven animations, view transitions, `:has()`).

**Phase B (the orchestrator will message you when other agents have finished):** update the public website, product and feature pages, pricing wording (never change a price), security page, integrations page (only what exists), Help Centre, FAQ and onboarding copy so they describe the finished product, including Pulse, Context Graph, Memory, Mission Control, Universal Command, the Marketplace, incoming webhooks and the public API (add an API documentation page for the read-only `/public` routes). Statements must be checked against the code. Do not mention an integration that is not built.

## Agent 6: Quality assurance and release validation

You are the independent gate. Do not rely on other agents' reports: reproduce their claims.

**Phase A (now, while others work):**
1. Write the 20-step user journey as browser and API tests in new files (`e2e/tests/a6-journey.spec.ts` and API tests): registration (Clerk's hosted screens need a person: use sign-in tickets and mark step 1 "needs a person"), authentication, onboarding, workspace, project, tasks, document, database, AI assistant (stub provider), custom agent, agent team, automation, invitations, collaboration, permission enforcement, subscription purchase and management (Stripe test mode, driven by signed webhook fixtures; the hosted card page is a person step), file management, data export, account deletion.
2. Harden the harness: the browser runner sometimes leaves a throwaway database and Clerk test user behind when stopped. Add a cleanup script (`apps/web/e2e/cleanup-leftovers.mjs`) that lists, and only with a flag deletes, leftovers matching `aven_e2e_*` databases and `aven-e2e-*+clerk_test@example.com` users older than an hour. Never delete anything else.
3. Prepare load and performance runs (`api-bench`, `scale-bench`, `page-metrics`, `workspace-perf`) against your own database and record baselines.
4. Prepare the backup-restore and deployment tests (scratch database, production build started with a production-like environment on your own ports, health endpoints, rollback to the previous build).

**Phase B (the orchestrator will message you when the integrated build is ready):** run everything on the integrated product: typecheck, lint, every unit, component and integration suite, the full browser suite, the journey, the security tests (rerun Agent 2's commands), the router and automation tests, load and performance, the restore drill, a production build and start, responsive checks, and `npm run check:live --workspace @aven/api` **once** (it uses the owner's test credentials with synthetic data; report its pass or fail per service and never print a key). File each failure against the responsible agent; the orchestrator routes the fix; you retest. Produce `docs/release/AGENT-6-REPORT.md` with the independent QA report and a release-acceptance assessment against the 21 criteria below.

## 5. The 21 acceptance criteria (a passing test suite alone is not readiness)

1 no unresolved critical security issue · 2 no unresolved high privacy issue · 3 critical workflows pass · 4 migrations work · 5 production builds succeed · 6 type checking · 7 linting · 8 unit tests · 9 integration tests · 10 critical end-to-end tests · 11 AI services work · 12 AI credits accurate · 13 payment workflows validated · 14 permissions and tenant isolation verified · 15 backup and restore work · 16 error monitoring operational · 17 logging operational · 18 responsive layouts pass · 19 production configuration complete · 20 documentation matches the product · 21 deployment and rollback verified.

Criteria 15 (off-site storage), 16 (needs a DSN), 19 (needs hosting and production accounts) and 21 (needs a real host) depend on the owner. The status stays **NOT PRODUCTION-READY** until they are met and independently verified. Say exactly what is left.
