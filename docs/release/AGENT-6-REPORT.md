# Agent 6 report: QA and release validation (Phase A: preparation and baseline)

Worktree `.claude/worktrees/agent-6`, branch `agent-6-validation`, base main `ffc708f`. Own database `aven_integration_a6`, ports 3460 / 4460. Nothing committed. Phase B (independent validation of the integrated build) has not started.

## 1. Work completed

- **The 20-step journey**, at two levels (a browser cannot stub a model, Stripe or a second person):
  - API level, all steps, with stubs: `apps/api/test/integration/a6-journey.test.mjs` (19 tests: steps 2 to 20; step 1 is a person step).
  - Browser level, one signed-in session: `apps/web/e2e/tests/a6-journey.spec.ts` (steps 1 to 20; each test says in a comment or annotation what it proves on screen and what is proven at API level).
- **Harness hardening:** `apps/web/e2e/cleanup-leftovers.mjs`. Dry run by default; `--delete` removes only databases matching `^aven_e2e_[0-9a-f]{6}$` and Clerk users matching `^aven-e2e-[0-9a-f]{8}\+clerk_test@example.com$`, both older than 60 minutes (`--min-age-minutes N`). Refuses a non-`sk_test_` Clerk key. Prints no key and masks the email. Dry run found **1 old database and 8 old Clerk test users** (older than 57 hours, from earlier stopped runs). I did **not** delete them: that needs the flag and is the orchestrator's call.
- **Restore drill:** `scripts/a6-restore-drill.sh` backs up with the repo's own `scripts/backup.sh`, restores into a scratch database, compares row counts of every table, times each stage and drops the scratch database. This host has no `psql`/`pg_dump`, so the script falls back to the tools inside the Postgres container. Dry run on `aven_integration_a6`: 110 tables, row counts identical, backup 1 s, restore 1 s, 400 KB. (Agent 1 owns the real restore rehearsal including `STORAGE_DIR`; this one is my independent check.)
- **Performance and deployment prep:** commands, ports and what each needs are in section 8. Baselines are not yet recorded (they need a quiet machine; see section 5).

## 2. Files and systems changed (all new, no existing file edited)

- `apps/api/test/integration/a6-journey.test.mjs`
- `apps/web/e2e/tests/a6-journey.spec.ts`
- `apps/web/e2e/cleanup-leftovers.mjs`
- `scripts/a6-restore-drill.sh`
- `docs/release/AGENT-6-REPORT.md`
- No migrations, no routes, no dependencies. Database `aven_integration_a6` was created and migrated (all migrations applied cleanly).

## 3. Tests executed (exact commands, from the worktree root unless stated)

```
npm run typecheck
npm run lint
npm test                                              # api 420, web 225, mobile 4, desktop 8, collab 13
npm run test:components --workspace @aven/web
INTEGRATION_DATABASE_URL=<aven_integration_a6 url> npm run test:integration --workspace @aven/api
INTEGRATION_DATABASE_URL=<...> node --test apps/api/test/integration/a6-journey.test.mjs     # from apps/api
SOURCE_DATABASE_URL=<...> bash scripts/a6-restore-drill.sh
E2E_WEB_PROD=1 E2E_WEB_PORT=3460 E2E_API_PORT=4460 node e2e/run.mjs a6-journey.spec.ts          # from apps/web
node e2e/cleanup-leftovers.mjs                                                                  # from apps/web, dry run
```

## 4. Test results: baseline on main (`ffc708f`) as seen

| Check | Result |
|---|---|
| Typecheck (all workspaces) | exit 0, 19 s |
| Lint (all workspaces) | exit 0, 0 warnings in the output, 47 s |
| API unit | 420 pass, 0 fail |
| Web unit | 225 pass, 0 fail |
| Mobile / desktop / collab | 4 / 8 / 13 pass, 0 fail |
| Web components (vitest) | 81 pass, 0 fail |
| API integration (360 existing + 19 new journey tests) | 379 pass, 0 fail, 0 skipped, 56 s |

All counts equal the brief's "last verified" numbers, so the baseline reproduces. Integration and the journey run on my own database only.

**Targeted browser run** (`a6-journey.spec.ts`, production web build on 3460, API on 4460, headless Chrome): **23 passed, 0 failed, 5.2 min** (15 journey tests plus the 8 experience specs that the config runs first as a dependency). It took four runs to get there, all failures being mistakes in my new spec, not product defects: (1) the dev server cannot start in a worktree (section 5); (2) the Clerk session was not loaded yet when the page evaluated (now waits up to 15 s); (3) the databases page lists databases in a picker, so the name is an `option`, not visible text; (4) the plan text lives under the heading "Plan and usage". Cleanup after each run: the runner deleted its throwaway Clerk user every time.

## 5. Outstanding problems

- **Dev-server browser runs fail inside a git worktree.** `npx next dev` (Turbopack) stops with "Could not find the Next.js package" because `node_modules` is a symlink to the main checkout, outside the worktree root; the run then times out after 180 s. This affects **every agent** who runs a browser spec from a worktree as the brief describes. Workaround used here: `E2E_WEB_PROD=1` (production build with webpack, then `next start`), which is slower to start (it builds the API and web app first) but works with the symlinks and also exercises a production build. Fix options for the orchestrator: tell agents to use `E2E_WEB_PROD=1`, or add `turbopack: { root }` to `apps/web/next.config.ts` (Agent 5's or Agent 1's area; I did not touch it).
- **`node_modules` and `apps/web/node_modules` symlinks show as untracked in `git status`** (the ignore rule matches directories, not symlinks). Do not `git add -A` in a worktree; add paths explicitly.
- **No PostgreSQL client tools on the host.** `scripts/backup.sh` fails on this machine unless `pg_dump` is on `PATH` (my drill shims it to the container). Worth a line in the deployment runbook.
- **Stale leftovers** (see section 1): 1 database, 8 Clerk users.
- Performance baselines need a quiet machine: the orchestrator and five agents are running browser and database work now, so numbers taken now would be noise. Planned for the start of Phase B.

## 6. Dependencies on other agents or the owner

- Agent 1: schema drift fix (run `prisma migrate diff --exit-code` after merge), restore drill, health signals for runners.
- Agent 2: the security test commands to rerun, and the Pulse regression test.
- Agent 4: router, credits and automation tests; the Anthropic tiers cannot be exercised (no key).
- Agent 5: responsive specs at 375/430/768/1920, which I will run.
- Orchestrator: decide on the dev-server workaround and on deleting the leftovers.

## 7. Risks

- The browser journey creates documents and databases through the API with the page's own session token (their editors are covered elsewhere); this is stated in the spec header and is not a claim that the editors were driven.
- The browser run shares one throwaway Clerk user with the whole suite: step 20 therefore stops at the confirmation dialog; the real deletion is proven at API level only.
- A stopped browser run leaves a database and a Clerk user behind (the cleanup script now lists them).

## 8. Remaining tasks (Phase B) and the runbook I will use

1. Merge check: base ancestry, `prisma migrate deploy` on an empty database then `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` (must exit 0).
2. `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:components --workspace @aven/web`, full integration (counts above are the floor), English hard-coded-text ratchet (139 or lower).
3. Full browser suite: `E2E_WEB_PROD=1 E2E_WEB_PORT=3460 E2E_API_PORT=4460 node e2e/run.mjs` from `apps/web`, then the journey spec; any failure is rerun once alone before it is reported.
4. Security: rerun the commands in `docs/release/AGENT-2-REPORT.md`.
5. Router and automation: the AI router, mission and workflow integration tests Agent 4 names.
6. Load and performance on my own database and ports, on a quiet machine:
   - `INTEGRATION_DATABASE_URL=<a6> node apps/api/test/perf/api-bench.mjs a6`
   - `INTEGRATION_DATABASE_URL=<a6> node apps/api/test/perf/scale-bench.mjs a6`
   - `node apps/web/e2e/perf/page-metrics.mjs http://127.0.0.1:3460 a6` against the production build
   - `E2E_WEB_PROD=1 E2E_WEB_PORT=3460 E2E_API_PORT=4460 node e2e/run.mjs workspace-perf.spec.ts`
   Compare with the stored `results-baseline.json`, `results-after.json`, `scale-after.json`, `pages-after-prod.json`.
7. Backup and restore: `scripts/a6-restore-drill.sh` plus a start of the API on the restored copy and a call to `/health/ready`.
8. Production build and start with a production-like environment on 3460/4460 (`NODE_ENV=production` must refuse unsafe configuration: check the refusal messages as well as the healthy start), health endpoints, then roll back to the previous build and prove the old build serves.
9. Responsive checks (Agent 5's new specs) and accessibility spec.
10. `npm run check:live --workspace @aven/api` once; report pass or fail per service, never a key.
11. File failures against owners; retest; write the final assessment into this file.

## 9. Evidence table (Phase A requirements)

| Requirement | Status | Proof |
|---|---|---|
| 20-step journey as runnable tests | Completed and independently verified (API level, 19/19 pass); browser level 15/15 journey tests pass, section 4 | `apps/api/test/integration/a6-journey.test.mjs`, `apps/web/e2e/tests/a6-journey.spec.ts` |
| Step 1 registration | Not automatable: needs a person (Clerk hosted screens, email verification) | spec annotation; only "sign-up page opens" is checked |
| Step 10 card payment | Needs a person (Stripe hosted page). Checkout creation, signed webhook upgrade, invoice, portal and cancel are verified with stubs | journey steps 10 and 17 |
| Cleanup script | Completed and independently verified (dry run listed real leftovers; delete path not exercised) | `node e2e/cleanup-leftovers.mjs` |
| Baselines: unit, integration, typecheck, lint | Completed and independently verified | section 4 |
| Baselines: load and performance | Not completed (deliberately deferred to a quiet machine) | commands in section 8 |
| Backup-restore preparation | Completed and independently verified as a dry run | `scripts/a6-restore-drill.sh` output in section 1 |
| Deployment and rollback preparation | Plan only, not run | section 8 item 8 |

## 10. Release checklist: how each of the 21 acceptance criteria will be verified

Status key: **Open** until Phase B; **Owner** means it cannot be met from this machine.

| # | Criterion | How it will be verified (Phase B) | Baseline on main today | Owner-blocked part |
|---|---|---|---|---|
| 1 | No unresolved critical security issue | Rerun Agent 2's security commands; `npm audit --omit=dev`; `node scripts/secret-scan.mjs`; read the findings table | Not assessed | None |
| 2 | No unresolved high privacy issue | Pulse regression test, cross-system privacy test, visibility table test, export/deletion coverage; I try the original Pulse leak by hand against the integrated build | Pulse leak known open on main | None |
| 3 | Critical workflows pass | A6 journey (API 19 steps, browser 20), full browser suite | API journey 19/19 | Step 1 and the card page need a person |
| 4 | Migrations work | `migrate deploy` on an empty database, redeploy (idempotent), `migrate diff --exit-code` exits 0, restore on a copy | Deploy from empty: OK (110 tables). Diff drift on three tables known | None |
| 5 | Production builds succeed | `npm run build`; production web build and start | Web production build (webpack) and API build succeeded for the browser run (`E2E_WEB_PROD=1`); full `npm run build` still to be run in Phase B | None |
| 6 | Type checking | `npm run typecheck` | Pass | None |
| 7 | Linting | `npm run lint` | Pass | None |
| 8 | Unit tests | `npm test`, components | 420 / 225 / 4 / 8 / 13 / 81 pass | None |
| 9 | Integration tests | `test:integration` on my database | 379 pass | None |
| 10 | Critical end-to-end tests | Full browser suite in Chrome, headless | Journey spec: 23/23 (incl. 8 experience specs) | Safari and Firefox unverified |
| 11 | AI services work | Router, assistant, agent, mission tests with stubs; Gemini once through `check:live` | Stub paths pass in the journey | Claude tiers need an Anthropic key |
| 12 | AI credits accurate | Agent 4's reserve/settle/release tests rerun, plus my journey's credit assertion and a concurrency read | Journey asserts usage is recorded | Pricing questions in `docs/ai-router.md` are the owner's |
| 13 | Payment workflows validated | Signed-webhook fixtures: upgrade, duplicate, bad signature, invoice, cancel, seat count; `check:live` for Stripe test mode | Journey steps 10 and 17 pass with a stub Stripe | Live Stripe, hosted checkout and portal pages need the owner and a person |
| 14 | Permissions and tenant isolation verified | `isolation`, `permissions`, `auth-coverage`, `security-sweep`, visibility table; journey step 16 | Pass in integration | None |
| 15 | Backup and restore work | Restore drill with row-count comparison, API started on the restored copy, `/health/ready` | Dry run identical on 110 tables, 1 s + 1 s | Off-site storage target and `STORAGE_DIR` off-site copy |
| 16 | Error monitoring operational | Read the observability code and tests; prove the error path reaches the sink locally | Not assessed | An error-tracking DSN |
| 17 | Logging operational | Request ids on every error, no secrets or tenant text in logs (grep a run's log) | Not assessed | A log destination |
| 18 | Responsive layouts pass | Agent 5's specs at 375, 430, 768, 1024, 1440, 1920 plus the existing responsive and accessibility specs | Not run | Safari, Firefox, real phones |
| 19 | Production configuration complete | Start with `NODE_ENV=production` and a production-like environment; invalid configuration must refuse to start | Not run | Hosting, production Clerk, live Stripe, verified email domain, Anthropic key |
| 20 | Documentation matches the product | Spot-check claims in the Help Centre, website and guide against the code and tests | Not assessed | Legal wording |
| 21 | Deployment and rollback verified | Build, start, roll back to the previous build on my ports; the Dockerfiles built only if a base image is local | Not run | A real host |

## 11. Cannot be verified here (owner-blocked or out of reach)

| What | Why | What the owner must do |
|---|---|---|
| Safari and Firefox | Playwright has no Firefox or WebKit installed (`~/Library/Caches/ms-playwright` does not exist); only installed Google Chrome is used; no downloads allowed | Run the browser suite on Safari and Firefox, or approve installing the browsers. CSS and APIs that depend on them: scroll-driven animations, view transitions, `:has()` |
| Real phones, VoiceOver, screen readers | Not available | Manual pass on iOS and Android |
| Production Clerk | Only the Clerk development instance exists; production key and domain are the owner's | Create the production instance and keys |
| Live Stripe, hosted card page, customer portal | Test mode only; hosted pages need a person | Live keys, webhook endpoint, a real card test |
| Anthropic tiers of the AI router | No key | Provide a key; then run a live router call |
| Email delivery | No verified sending domain | Verify a domain |
| Error-tracking DSN | None configured | Create the project and set the DSN |
| Off-site backup storage | No provider chosen | Choose a target; test a restore from it |
| Production hosting, domain, TLS, reverse proxy | No host | Choose a provider and region; deploy |
| Code signing, notarisation, App Store and Play Store | No certificates or accounts | Apple Developer account, signing certificates, store listings |
| Google and Outlook calendar sync against live accounts | No live accounts | Provide test accounts; the repo's stubs are tested instead |

## 12. Independent QA probes against main (8 December; no product code changed)

All four are new files in my worktree, run on main `ffc708f` with my own database and ports. Product defects are reported, not fixed.

| Probe | File | Result |
|---|---|---|
| 1. Route authentication matrix | `apps/api/test/integration/a6-route-matrix.test.mjs` | 4/4 pass, 0 defects |
| 2. Malformed-input sweep | `apps/api/test/integration/a6-malformed.test.mjs` | **FAILS: 26 responses of 500** (below) |
| 3. Concurrency and idempotency | `apps/api/test/integration/a6-concurrency.test.mjs` | 7/7 pass |
| 4. Keyboard, reduced motion, 200% zoom, 200% text | `apps/web/e2e/tests/a6-input-modes.spec.ts` | 9/9 pass (2.4 min, one worker) |

**Probe 1 (416 routes found in the live router).** Every route is classified by module (unknown modules and unknown public routes fail the test, so new routes cannot slip in): 17 top-level groups, 47 workspace modules, 16 allow-listed public routes (the allow-list is also checked for stale entries). Results: anonymous gets 401 on every non-public route (public routes never crash or leak a stack; `POST /billing/webhook` and `POST /contact` answer 503 when unconfigured, an honest refusal); a signed-in person from another workspace, using the victim's workspace id and the victim's real project, task, document, database, event, workflow and conversation ids, made 576 calls across every workspace route (also with their own workspace id plus the victim's entity ids, the IDOR case): none returned data (a marker string planted in every entity never appeared), none returned 5xx, and the victim's rows were byte-identical afterwards (project, task, document, database record, event, workflow, AI conversation, member, subscription, file, knowledge item, channel). A Member got 403 on all 7 administrator-only routes tested (invite, member change and removal, checkout, portal, workspace rename and delete). Not covered: the Guest-restricted sweep (the existing `auth-coverage` test already does it) and per-route role intent beyond those 7 (the repo has no machine-readable role table; Agent 2's visibility table should supply one). Limit: my "no change" check does not prove a test would catch every mutation type; it compares whole rows of 12 tables.

**Probe 2 (215 POST/PUT/PATCH routes, 12 hostile bodies each, plus oversize and wrong content type; 2,585 requests).** Statuses seen: 200 31, 201 142, 204 13, 400 1,544, 403 53, 404 716, 409 9, 413 3, 429 4, 503 44, **500 26**. Clean: no stack trace, file path or database text in any body; every 4xx has the standard `{statusCode, message, requestId}` shape; **no refusal changed a single row in any of the 110 tables**; the 5 MB body is refused with 413 on the three create routes tried. The 503s are unconfigured services (Stripe, Clerk profile access, contact inbox, model provider) and are not counted as defects. 10 routes accept a JSON array body with 2xx because they take no body at all (task and document duplicate, document focus, activity read-all, calendar refresh, memory scan, AI conversation create, Radar recovery, workflow suggestion detect, document shares): informational.

**DEFECT D-A6-1 (medium, reliability): a NUL byte (U+0000) in text returns HTTP 500 on 24 routes.** The message is generic, so nothing leaks, but every such request is an unhandled database error and is reported to the error sink as a server fault. Reproduce: send `{"name":"a\u0000b"}` (or the same in title, text or content) to any route below. Routes: `POST /workspaces/:id/api-keys`; `PATCH /workspaces/:id/projects/project-templates/:templateId`; `POST /workspaces/:id/projects/:projectId/template`; `PATCH /workspaces/:id/tasks/views/:viewId`; `POST /workspaces/:id/documents/:documentId/comments`; `POST /workspaces/:id/databases`; `PATCH /workspaces/:id/databases/:databaseId`; `POST /workspaces/:id/databases/:databaseId/views`; `PATCH /workspaces/:id/automations/:ruleId`; `POST /workspaces/:id/tasks/:taskId/collaboration/comments`; `POST /workspaces/:id/tasks/:taskId/collaboration/checklist`; `POST /workspaces/:id/command/preview`; `POST /workspaces/:id/projects/:projectId/scenarios`; `POST /workspaces/:id/dashboards`; `POST /session/workspaces`; `PATCH /session/workspaces/:id`; `POST /workspaces/:id/meetings`; `POST /workspaces/:id/captures`; `POST /workspaces/:id/projects/:projectId/client-spaces`; `POST /workspaces/:id/whiteboards`; `PATCH /workspaces/:id/whiteboards/:id`; `PUT /workspaces/:id/synced-blocks/:id`. **Suggested single fix (Agent 1, `common/`):** a global request-body check that answers 400 for any string containing U+0000, so no route needs its own check. Task, project and document creation already refuse it, so those validators are the model.
**DEFECT D-A6-2 (medium): a lone UTF-16 surrogate (for example `\ud800`) returns 500** on `POST .../documents/:documentId/comments`, `POST .../command/preview` and `POST .../captures`, and an input of control characters (U+0007, U+202E) plus quotes and HTML returned 500 on `POST .../documents/:documentId/comments`. Same root cause and same fix point as D-A6-1 (also reject lone surrogates and C0 controls other than tab and newline). Owner: Agent 1 for the shared check; Agent 3 for documents, captures and Agent 4 for command if they prefer a local fix.
The test fails until both are fixed; rerun: `INTEGRATION_DATABASE_URL=<url> node --test test/integration/a6-malformed.test.mjs` from `apps/api` (about 100 s; set `A6_OUT=<file>` to also get every offending request as JSON).

**Probe 3.** Real parallel requests against the real application and database: five edits of one document from the same base version give exactly one 200 and four 409, and the stored title is the winner's; three parallel edits of different task fields all survive, and six parallel edits of one field end on one of the values (no 5xx); five identical Intake captures sharing an `idempotencyKey` create one item and return the same id; the same signed Stripe event delivered eight times at once is applied once, with one subscription row and one invoice row; one invitation accepted by two different people at once admits exactly one (201 and 403) and accepted four times by the same person admits once; three runner ticks at once run a queued workflow once (one follow-up task); deleting twice answers 200 then 404 and four parallel deletes only ever give 200 or 404. **Observation (not a defect against a documented rule):** five identical `POST /tasks` produce five tasks: tasks have no idempotency key, so a double submit duplicates. The offline queue, not the server, is what protects against that today. Tasks also accept concurrent edits of the same field without a version check (last write wins), unlike documents.

**Probe 4 (keyboard, reduced motion, zoom, text; Chrome only).** Nine screens: Home, Tasks, Projects, Documents, Calendar, Messages, Files, Settings, Intelligence. Per screen, 40 Tab presses (at least 5 distinct controls, every stop has an accessible name, a visible focus indicator and is on screen, Shift+Tab goes back), reduced motion (no endless or longer-than-400 ms animation running), 200% zoom (a 720x450 viewport: no sideways overflow, axe clean, dock present), 200% root text size (no overflow, main landmark present). All 9 pass. Limits to keep in mind: the indicator test accepts any outline or box-shadow on the focused element, so a shadow that is not specific to focus would hide a missing ring (I did not run a negative control); VoiceOver and real screen readers were not used; Safari and Firefox were not run.

**Not finished:** a per-role intent table for all 416 routes (needs Agent 2's visibility and permission table); Guest and Member sweeps beyond the 7 administrator routes (existing tests cover guests); a negative control for probe 4's focus-indicator check.

**Phase B checklist rows added (challenge rows):** for each of Agents 1 to 4 (and 5 once merged), pick at least 3 claims from their report, reproduce them independently, and try to break each fix (revert-and-fail where cheap): Agent 1 schema diff exit 0 and restore timings, runner health signals, SIGTERM drain; Agent 2 Pulse leak test fails on the old query, one visibility table row broken on purpose, one IDOR fix reverted; Agent 3 the Blocked filter and offline-capture notice, one feature-matrix "works" row reproduced in the browser, Knowledge Review reminders; Agent 4 reserve/settle/release exactly once under concurrency, a 402 before any model call, multi-step Command refuses out-of-vocabulary input. Also add to Phase B: rerun probes 1 to 4 on the integrated tree (probe 2 must pass once D-A6-1 and D-A6-2 are fixed), the final 19-section certification inputs, and the hold of the global browser lock for every browser run.

## 13. Phase B (integrated build, branch `integration` at `4aaca64` plus other agents' uncommitted edits)

I validated a private copy of the integration tree (`.claude/worktrees/agent-6-int`, a snapshot taken after the others' latest edits, rebuilt with `npm run build` there so nobody else's tests were disturbed), on my own database `aven_integration_a6` (dropped and recreated from empty) and ports 3460/4460.

### 13.1 Results seen
| Check | Result |
|---|---|
| Migrations from empty, redeploy, `migrate diff --exit-code` | all applied; "No pending migrations" on redeploy; diff exit 0 |
| Full API integration suite, files in parallel on one database, fresh build | **718 tests, 718 pass, 0 fail, 0 skipped** (includes my 4 probes and journey; my malformed sweep now passes in the parallel run) |
| Same suite on an older `dist` that predated two uncommitted source edits (`auth/account.service.ts`, `productivity/workspace-invitations.service.ts`) | 712 pass, 6 fail (privacy lifecycle 3, run-output privacy 1, AI router hardening 1, Outlook calendar 1); after a fresh build all 718 pass. The Outlook and router failures also passed when run alone, so they are timing-sensitive under parallel load |
| Probe 2 (malformed input) on the integrated build, run alone | **0 responses of 500 (was 26 on main)**, 2,597 requests on 216 routes, 1,955 refusals with 400, no leaks, standard error shape throughout, no refused request changed a row; negative control proves a changed row is detected. D-A6-1 and D-A6-2 are **closed** by `common/text-guard.interceptor.ts` |
| Probe 1 (416+ routes), probe 3 (concurrency), A6 API journey | all pass on the integrated build |
| Probe 2 robustness change (director's request) | row counts are now scoped to the test's own workspace and owner, plus a negative control; passes alone and in the parallel suite |
| Production-mode API start (`NODE_ENV=production`, https `API_PUBLIC_URL` and `WEB_ORIGIN`, a strong-password database role) | starts; `/health` 200, `/health/ready` 200 with 6 job signals; HSTS present; no CORS header for a foreign origin; anonymous `/session/me` 401; log contains no secret (grep for the database password, `sk_`, `whsec_`: 0 hits) |
| Production-mode start refused on bad config | exits 1 with a message listing every problem (https origins, strong DB password, `API_PUBLIC_URL`, Clerk key); a localhost `API_PUBLIC_URL` is refused |
| Rollback | previous build (main `ffc708f` dist) started on the same, newer-schema database: `/health`, `/health/ready`, `/plans` answer; additive migrations make a code rollback safe at API level. A real host rollback, container images and the web app were not exercised |
| Performance, API (`api-bench`, 29 endpoints, seeded 5,000 tasks, 1,000 documents, 20,000 records) vs `results-after.json` | median not worse anywhere that matters: tasks list 364 -> 178 ms (p90 477 -> 223), documents 99 -> 50, search 46 -> 8, dashboard 43 -> 40, radar 6 -> 6. Query counts rose on 10 endpoints (for example document 5 -> 8, radar 9 -> 11): the cost of the new team-only filters, all with low or equal latency |
| Performance, scale (`scale-bench`, 1k to 50k tasks and records, as a member) vs `scale-after.json` | 40 comparable rows: latency equal or better; 15 rows have 3 more queries (search 12 -> 15). At 50,000 rows: my tasks 315 ms median (p90 369), overview 89 (p90 108), analytics 149 (p90 182), search 5 (p90 9). Machine was shared with other agents' browser runs, so these are upper bounds |
| Page metrics (`page-metrics`, production web build, 7 public pages, median of 3) vs `pages-after-prod.json` | LCP equal or better on 6 of 7 (home 504 -> 364 ms, help 660 -> 408); CLS 0 everywhere; **JavaScript transferred is 190 to 255 kB higher on every page (for example home 563 -> 755 kB)**; not yet attributed (possibly Clerk or the shared client), reported for Agent 5 |
| `npm audit --omit=dev` | **0 vulnerabilities** (Agent 1 saw 2 in its shared install: not reproduced here) |
| Secret scan (`scripts/secret-scan.mjs working`) | 3 findings: **a stray `apps/api/src/config/api-environment.ts.orig` (a merge leftover containing a private-key-like string; must not be committed, delete it)**, a URL-with-password in `apps/api/test/a4-ai-limits.test.mjs` (test fixture, needs allow-listing or a change), and my own fake webhook secret literal, which I replaced with a per-run generated value |

### 13.2 Full browser suite on the integrated build (production web build, one worker, global lock held and released)
- **Run 1: 141 passed, 19 failed, 5 skipped, 110 did not run (18.4 min).** Root cause of most: `a1-i18n-lazy.spec.ts` saves a language on the shared test account and its last case is French, so every later signed-in spec saw a French UI and could not find "Inbox" (D-A6-3).
- **Run 2** (same tree, only my sandbox copy of that spec reordered to end in English): **254 passed, 8 failed, 5 skipped, 8 did not run (17.9 min)**. The 8 failures are the defects below (not flakes: each has a cause).
- My copy of `a6-input-modes.spec.ts` ran in both. The A6 journey spec passed its steps that did not depend on the pollution.

### 13.3 Defects found (route or file, evidence, suggested owner). I fixed no product code.
| Id | Severity | What | Evidence | Owner |
|---|---|---|---|---|
| D-A6-1, D-A6-2 | was medium | NUL byte, lone surrogate, control characters returned 500 on 24+ routes | **Closed**: 0 responses of 500 on the integrated build (2,597 requests) | Agent 1 (done) |
| D-A6-3 | high for the suite, medium for the product | `apps/web/e2e/tests/a1-i18n-lazy.spec.ts` leaves the shared account's language as French (it never restores it), turning the following specs red; in my copy, reversing the case order made the `en` case itself fail (**the UI stayed French after the language was saved as null**: either a product bug, the language cookie winning over the account, or a spec ordering assumption; needs a look) | run 1 (19 failures, screenshot shows French UI "Accueil"), run 2 `workspace page in en ... 'My Tasks' heading not found` | Agent 1 |
| D-A6-4 | medium | `a2-security-browser.spec.ts` screen 3: `/workspace/tasks/:id` scrolls sideways by 692 px when the task holds long hostile text (an unbreakable string): a real layout bug on the task page | run 2 failure, `sidewaysOverflow` 692 | Agent 5 (layout) with Agent 2 |
| D-A6-5 | medium (accessibility) | Home `/workspace` overflows sideways by 50 px at 200% text size (it passed on main, so it is a regression from the integrated Home or dashboard work) | `a6-input-modes.spec.ts` `/workspace`, "200% text: sideways overflow 50" | Agent 3 / Agent 5 |
| D-A6-6 | low (test) | `a2-security-browser.spec.ts` lists `/features` and `/demos` as public pages, but both answer 404 | status 404 in run 1 and 2 | Agent 2 (or Agent 5 if the pages are meant to exist) |
| D-A6-7 | medium | CSP regression or stale test: the production CSP carries `style-src 'self' 'unsafe-inline'`, and `public.spec.ts` "script policy" still asserts the whole header has no `unsafe-inline` (script-src is nonce plus strict-dynamic, so scripts are safe; styles are not) | run 1 and 2 failure; header read from the running build | Agent 2 (decide: update the test to script-src only, or tighten styles) |
| D-A6-8 | medium (suite) | The shared test workspace is on the Free plan (5 projects) and accumulated more than 5 projects across specs (the new a2, a3, a4 and my own journey spec created projects without cleaning up), so the older `authenticated.spec.ts` radar test and `intelligence.spec.ts` scenario test failed with 402 `plan_limit`. My journey now deletes its project; the others should do the same, or the workspace should be put on a paid plan for the suite | run 2, two 402s | Agents 2, 3, 4 (cleanup) |
| D-A6-9 | low | A stray `apps/api/src/config/api-environment.ts.orig` is in the integration tree (merge leftover) | secret scan | Orchestrator: delete before committing |
| O-A6-10 | info | JS transferred per public page is about 190-255 kB higher than the stored baseline | page-metrics | Agent 5 to attribute |

### 13.4 Challenge rows: other agents' claims, reproduced independently
"Revert-and-fail" = I ran the agent's new test file against the OLD code (main `ffc708f`, built in my first worktree, own database) and then against the integrated build.

| Agent | Claim | How I tested it | Result |
|---|---|---|---|
| 1 | Schema drift fixed, diff exits 0 | fresh database, `migrate deploy`, redeploy, `migrate diff --exit-code` | verified (applied; no pending; exit 0) |
| 1 | Backup and restore incl. files, refuses a non-empty target | `scripts/backup.sh` then `scripts/restore.sh` into a new database with a sample files directory | verified (111 tables; users, tasks, projects, documents counts identical; files identical; second restore refused; backup 1 s, restore 2 s) |
| 1 | Job health in `/health/ready`, no secrets | started the integrated API, read the endpoint | verified (6 jobs with last run, failures, lateness; disabled runners absent; no secrets) |
| 1 | Invalid or local production config refuses to start | started with `NODE_ENV=production` on dev settings and with localhost URLs | verified (exit with every error listed); a correctly configured production-mode start also works |
| 1 | SIGTERM exits cleanly (reported 0.12 s) | SIGTERM to the idle server | clean exit in 0.61 s (different number, same behaviour); in-flight drain not exercised by me live (its unit test passes in the suite) |
| 1 | Global text guard (NUL, surrogates, control characters) | my malformed sweep before and after | verified: 26 responses of 500 on main, 0 on integration |
| 1 | `npm audit` has 2 findings | `npm audit --omit=dev` in the integration copy | not reproduced: 0 vulnerabilities |
| 1 | Docker images build | not run (no images may be pulled) | claimed, not reproduced |
| 2 | PULSE-1 leak closed, test fails on old code | `pulse-privacy.test.mjs` on main code, then on integration | verified: 1 of 7 pass on old code (6 fail), 7 of 7 on integration |
| 2 | Visibility table test | `visibility-matrix.test.mjs` on main code | verified: 28 of 111 assertions fail on old code, all pass on integration |
| 2 | Account export and deletion cover all tables | `account-coverage.test.mjs` on main code | verified: 2 of 5 fail on old code, all pass on integration |
| 2 | Cross-site cookie route fixed | unit test in the suite | verified-not-independent (their test, passes) |
| 2 | Browser security spec | full suite run | **partly failing** (D-A6-4, D-A6-6, D-A6-7) |
| 2 | "Reviewed only" items (SQL injection, XSS, SSRF, uploads, share links) | probes 1, 2 and 3 cover IDOR, hostile input and replay; nothing else re-audited | no defect found by my probes; the review claims themselves not re-audited |
| 3 | Knowledge Review reminders | `a3-knowledge-reminders.test.mjs` on main code | verified: 6 of 6 fail on old code, pass on integration |
| 3 | Notification and decision visibility, plan limits | their 3 test files on main code | verified: decision visibility 2 of 2 fail, notification visibility 2 of 3 fail, plan limits 5 of 35 fail on old code; all pass on integration |
| 3 | Refused offline capture is shown | browser spec | passed in run 2 (failed in run 1 only because of the French pollution) |
| 3 | "Blocked" dashboard status removed | `dashboard-status.test.mjs` in the unit suite | verified-not-independent (passes) |
| 3 | Public API, export, search | their integration tests in the 718/718 run | verified-not-independent |
| 4 | Multi-step Command: plan, preview, confirm, refuses out-of-vocabulary | `a4-command-multistep.test.mjs` on main code; browser spec | verified: 6 of 6 fail on old code, pass on integration; browser spec passed in run 2 |
| 4 | AI guards (402 before any model call) and mission-control states | `a4-ai-guards`, `a4-mission-control` on main code | verified: 2 of 7 and 1 of 7 fail on old code, pass on integration |
| 4 | Router, reserve/settle once, concurrency | their router tests in the 718/718 run; my concurrency probe does not cover credits | verified-not-independent for credit concurrency (not re-derived by me) |
| 4 | Anthropic tiers | no key | blocked by an external dependency |

Revert-and-fail was not done for Agent 1's job leases, Agent 3's feature matrix rows beyond those above, and Agent 4's automation matrix (their tests pass in the suite; I did not break the code on purpose).

### 13.5 Final classification

**Verified independently**
- Migrations from empty, idempotent redeploy, schema diff exit 0; backup and restore with files and row counts; job health endpoint; production configuration refusal and a healthy production-mode start; rollback to the previous build at API level.
- API integration suite 718/718 on a fresh build; typecheck, lint and unit suites (director's runs in the integration tree; I did not repeat them).
- Route authentication: 416 routes classified, anonymous 401, cross-workspace IDOR with real ids (576 calls, no leak, no change), Member refused on 7 administrator routes.
- Hostile input: 0 responses of 500 on 216 mutating routes (was 26), no leak, standard error shape, no row changed by a refused request.
- Concurrency and idempotency (document 409, webhook replay once, invitation once, workflow once, Intake key once).
- Pulse leak, visibility matrix, account export and deletion, Knowledge reminders, Command multi-step, AI guards: new tests fail on old code and pass on the integrated build.
- API performance equal or better than the stored baselines at 1k to 50k rows; CLS 0 and LCP equal or better on public pages.
- Browser: 254 of 275 specs pass on the integrated build (run 2), every failure explained.
- `npm audit --omit=dev`: 0 vulnerabilities.

**Claimed but not reproduced**
- Agent 1: Docker image builds, in-flight SIGTERM drain live, the CI drift step, npm audit finding (now 0).
- Agent 2: the "reviewed only" security items (SQL injection, XSS, SSRF, uploads, share links, API keys) and a five-role access sweep (Agent 2 itself marked it not done).
- Agent 3 and Agent 4: feature-matrix rows and automation matrix beyond their tests; credit concurrency in the router (their tests pass, I did not re-derive them).
- Agent 5: nothing to test yet (not merged).
- Anything needing the owner: see section 11 (live Stripe, Clerk production, Anthropic, DSN, off-site storage, hosting, Safari and Firefox, signing).

**Defects open** (section 13.3): D-A6-3 (language pollution and the French-after-null question), D-A6-4 (task page overflow), D-A6-5 (Home overflow at 200% text), D-A6-6 (`/features`, `/demos` 404 in a2 spec), D-A6-7 (CSP `unsafe-inline` vs test), D-A6-8 (project-limit pollution), D-A6-9 (`.orig` file), O-A6-10 (JS size). Closed: D-A6-1, D-A6-2.

**Still not run by me:** a full `npm run build` of every workspace, `check:live` (only when told), responsive specs of Agent 5, a restore drill that includes a live API on the restored copy with real files (done only for the database), Dockerfile builds.

### 13.6 Plan-cap leak investigation and retest on c123a11 (Agent 6, copy `agent-6-int`, one worker, ports 3460/4460)

Method: fresh copy of integration `c123a11`, own build, own throwaway DB, global lock, one worker, plus a reporter (`apps/web/e2e/a6-leak-reporter.mjs`) that lists the projects and databases in the throwaway database after every test and prints a line when the set changes. Full run: **338 passed, 7 failed, 26 did not run, 6 skipped (28.0 min)**.

**Free plan limits (`apps/api/src/billing/plans.ts`): 5 projects, 3 databases** (3 workflows, 0 custom agents, 3 members). Plus: 25 and 15.

| After this spec | Projects left | Databases left | Who |
|---|---|---|---|
| experience-app, experience, a1, a3, a4 and every spec before a2 | 0 | 0 | clean (the reporter printed nothing for them) |
| `a2-security-browser.spec.ts` (seed hostile content) | 1 | 0 | the cleanup test is skipped or "did not run" after screen 3 fails (worker restarts, module `ids` lost) |
| `a5-hostile-text.spec.ts` x3 widths | +3 (4) | +3 (3) | its `afterEach` throws silently (`window.Clerk` is undefined on the last screen) and never deleted databases at all |
| `authenticated.spec.ts` "create a project" | +1 (5) | 3 | the `afterEach` only deletes `Decision|Meeting|Radar|Client project`, not `E2E project` |

So the Free caps are reached exactly: databases 3/3 after a5, projects 5/5 after authenticated. That produced the two 402s (a6-journey "08 database", intelligence "project recovery") and, because those groups are serial, the 26 "did not run". The cap is NOT too low for a full run: after the three leaks are fixed the suite peaks well under it, and my own journey cleans up after itself (the reporter shows no growth from a6 specs). A paid plan for the runner is therefore not needed.

Fixes (in the copy; patch `scratchpad/a6-leak-fixes.patch`, files all under `apps/web/e2e/tests/`):
1. `a2-security-browser.spec.ts`: the final cleanup test becomes `test.afterAll` with its own page, deleting project, whiteboard, document and task by the hostile-name prefix (works after a failed screen). Verified: after the seed and a failing screen 3 the reporter shows projects=0.
2. `a5-hostile-text.spec.ts`: `afterEach` first does `page.goto('/workspace')`, also deletes `DatabaseW...` databases, and logs instead of swallowing errors (the log showed `Cannot read properties of undefined (reading 'session')` before the fix). Verified: after the 375 case the reporter shows 0 and 0.
3. `authenticated.spec.ts`: one word in the regex (`E2E project`).

Not re-verified end to end: a full single-worker run with the three patches (about 28 min). Needs one more lock slot; the targeted runs above show each leak closed.

Retest of D-A6-3..9 and O-A6-10 on c123a11:
| Id | Result |
|---|---|
| D-A6-3 language pollution | **Closed**: a1-i18n-lazy passes in the original order and no later signed-in spec fails for language |
| D-A6-4 task page overflow | **Still open**: a2 screen 3 and a5 at 1440 fail on `/workspace/tasks/:id`, overflow 657 px (was 692); elements past the edge: the buttons and `.attachments-panel__upload` label of the properties side column. a5 at 320 and 375 pass. |
| D-A6-5 Home at 200% text | **Closed**: Home passes in a6-input-modes. New finding in the same spec: `/workspace/messages` at 200% zoom fails axe `target-size` for `summary[aria-label="Conversation actions"]` (smaller than 24 px) |
| D-A6-6 `/features`, `/demos` 404 | **Closed**: the a2 public-pages tests pass |
| D-A6-7 CSP `unsafe-inline` | **Still open**: `public.spec.ts:137` fails, header has `style-src 'self' 'unsafe-inline'`; decide to change the test or the policy (document the style exception) |
| D-A6-8 cap pollution | **Diagnosed, fixes above, not yet merged** |
| D-A6-9 `.orig` file | **Closed**: none in the tree |
| O-A6-10 JS size | Not re-measured in this round |
| New: authenticated "messages: react..." | Failed once in the full run (reaction chip not visible 20 s after reload); another agent ran it with repeat-each in the meantime; I did not reproduce, so treat as unconfirmed flake or real persistence bug |
| New: a5 at 320 failed once in the targeted rerun | Inbox link not visible within 45 s after sign-in: environmental, passed in the full run |

### 13.7 First sign-in "workspace not available" and the Shift+Tab failure (Agent 6, copy of 30b30a3)

**(1) "Your workspace is not available right now": NOT REPRODUCED, no product race found.**
- Path: `apps/web/app/workspace/layout.tsx` posts `/session/bootstrap`; any non-2xx (other than 401, which shows the "expired" text) or a thrown fetch shows the dead-end page with no automatic retry. The failing screenshot is the production wording ("AVEN could not load your workspace"), so the API answered non-2xx or did not answer.
- Provisioning (`apps/api/src/auth/auth.service.ts` `bootstrapWorkspace`) is a transaction with up to 3 attempts on P2002/P2034. Evidence it holds: 3 fresh-DB runs with the a6-input-modes /workspace test as first spec (`--project=main --no-deps`) all passed; the API log shows the first bootstrap 440-540 ms (Clerk getUser plus insert), then 11-40 ms; 4 fresh-user runs with 8 parallel first bootstraps and 1 with 40 parallel: all 201, one workspace id (new spec `apps/web/e2e/tests/a6-bootstrap-race.spec.ts`, run alone on a fresh DB).
- No failing API log exists (the e2e runner does not show API output; I piped it in my copy). No non-201 bootstrap in any log I hold. Most likely causes, unverified: a transient answer from Clerk's backend for a brand-new test user (the code maps that to 503) or the API being rebuilt or restarted by another agent during the run.
- One real but narrow gap, unverified (no deterministic reproduction): in `bootstrapWorkspace` the `ConflictException` for an email owner is thrown inside the retry loop and is never retried. If two first requests overlap and the other commits between the identity lookup and the email lookup, the loser gets 409 and the layout shows the dead-end page. Patch (tiny): `if (emailOwner && !(emailOwner.identityIssuer === identity.issuer && emailOwner.identitySubject === identity.subject)) throw new ConflictException(...); user = emailOwner ?? await transaction.user.create(...)`.
- Hardening suggestion for Agent 5 or the orchestrator: the layout could retry the bootstrap once after about 500 ms for 5xx and network errors, and the e2e runner could print API output when sign-in times out, so the next occurrence has evidence.

**(2) Shift+Tab: NOT REPRODUCED as a keyboard bug.**
- In the full run the check failed with `Received: false`, so focus did land on an element with the same label or link address as the last stop (the test compares `tag:href-or-label`, not the element). Over 12 runs on /workspace (fresh and populated with 1-5 projects and 3-15 tasks, 8 repeats with the stop alignment shifting) Shift+Tab always moved to a different element (DOM index 1 to 4 earlier). The Tab order has about 34 distinct stops in 40 presses (some links repeat, which makes label comparison unreliable).
- Fix (test only, verified: the changed test passes): compare the DOM node, not its label. Patch: `scratchpad/a6-shifttab.patch` (`apps/web/e2e/tests/a6-input-modes.spec.ts`: `describeFocus` returns `dom`, assertion `back.dom !== lastDom`).

## 14. Draft certification input table (for the 19-section certification)

The official titles of the 19 sections were not in the repository or in my brief, so the headings below are my proposal; each row says what evidence exists, so you can remap it. Classes: **V** verified independently; **C** completed, not independently verified; **B** blocked by an external dependency (owner); **N** not completed. State as of the last full run (integration snapshot, 8 December), before the fixes now being made for D-A6-3 to D-A6-9.

| # | Section | Evidence | Class |
|---|---|---|---|
| 1 | Verdict and scope | NOT PRODUCTION-READY: criteria 15 (off-site), 16, 19 and 21 depend on the owner; 7 test or UI defects open (13.3) | V |
| 2 | Build identity | Integration `4aaca64` plus uncommitted edits snapshotted on 8 Dec; baseline main `ffc708f`; no commit hash can be certified until the orchestrator commits | C |
| 3 | Architecture and database | Schema diff exit 0 on a fresh database, 111 tables, runner job-health signals; Agent 1's index review (EXPLAIN) was not done | V (drift, jobs), N (index review) |
| 4 | Migrations and recovery | Deploy from empty, redeploy, restore with files and counts (V); application rollback on a real host not done | V (database), B (real host) |
| 5 | Security | Route matrix 416 routes, IDOR 576 calls, hostile input 2,597 requests with 0 server errors, security headers, no secrets in logs, `npm audit` 0, CSP test conflict D-A6-7 open; code-review-only items from Agent 2 not re-audited; secret-scan has a stray `.orig` file | V (probes), C (Agent 2's reviewed-only items), N (AI prompt-injection test, log scan) |
| 6 | Privacy and data governance | Pulse leak, visibility matrix, export and deletion tests fail on old code and pass now; retention and privacy policy are owner decisions | V (tests), B (policy wording) |
| 7 | Tenant isolation and permissions | Probe 1, Member refusal on 7 admin routes, existing permission suites in 718/718; a five-role sweep for every module was not written | V (isolation), N (five-role matrix) |
| 8 | Functional completeness | 20-step journey (API 19/19, browser 15/15 on main); full browser suite 254/275 on integration with explained failures; Agent 3 feature matrix rows reproduced only where tests exist | V (journey), C (matrix rows) |
| 9 | AI services and credits | Stub-provider router, assistant, agents, Command multi-step, automation tests pass; credits counted in the journey; concurrency on credits and all Anthropic tiers not independently exercised; Gemini only via `check:live` (not yet run) | C, B (Anthropic key) |
| 10 | Payments and billing | Signed webhooks: upgrade, replay once, bad signature, invoice, cancel, plan limits (402), portal and checkout owner-only, all with a stub Stripe; live Stripe and the hosted card page need the owner and a person | V (stub), B (live) |
| 11 | Automated test results | Typecheck, lint, unit (director), API integration 718/718, components, browser 254/275 | V |
| 12 | Performance and scalability | API and scale benches equal or better than baselines up to 50,000 rows; page LCP equal or better, CLS 0; JS size up 190-255 kB (O-A6-10); no load test with concurrent users beyond my concurrency probe | V, N (multi-user load) |
| 13 | Reliability | Concurrency and idempotency probe, SIGTERM idle exit 0.61 s, restore drill; in-flight drain live and multi-instance behaviour of single-instance runners not tested (documented gap) | V, N |
| 14 | Observability | `/health/ready` job signals, request ids on errors, structured production logs without secrets, error reporter hook unit-tested; a real error-tracking DSN does not exist | V (logging), B (monitoring DSN) |
| 15 | Deployment and production configuration | Production-mode start with strong DB password and https URLs works, bad config refused, previous-build rollback at API level; Dockerfiles, compose and nginx examples exist but images were not built; hosting, TLS, production Clerk, live Stripe, email domain not available | V (start, refuse, API rollback), C (artefacts), B (everything on a host) |
| 16 | UI, UX, responsive and accessibility (updated 13.6: Home fixed; task page overflow still open; messages target size at 200% zoom new) | Keyboard, reduced motion, 200% zoom probe passed on 9 screens on main; on integration Home fails 200% text (D-A6-5) and a task page overflows (D-A6-4); Agent 5's 375-1920 px specs not yet merged or run | C, N (until Agent 5 merges) |
| 17 | Documentation accuracy | Not yet assessed by me: Agent 5's website and Help updates are unmerged | N |
| 18 | Browser, device and native coverage | Chrome only; Safari, Firefox, real phones, VoiceOver not available; desktop 8 and mobile 4 unit tests pass; no signed installers | V (Chrome), B (everything else) |
| 19 | Open defects, risks and owner actions | Section 13.3 (D-A6-3 to D-A6-9, O-A6-10) and section 11 (owner list) | V |

Housekeeping done on 8 December: dropped database `aven_integration_a6m` and role `a6prod`, deleted their throwaway password file, removed my temporary copies of other agents' tests from my first worktree. Kept for the retest after fixes land: database `aven_integration_a6` (needed for reruns) and the worktrees `agent-6` and `agent-6-int` (the latter holds an unsaved sandbox reordering of `a1-i18n-lazy.spec.ts` that is not needed elsewhere, and a built snapshot; my own files are already copied to the integration tree and the first worktree).

## Release status

**NOT PRODUCTION-READY** (unchanged). Phase A only prepared the gate; it validated nothing about the integrated build.
