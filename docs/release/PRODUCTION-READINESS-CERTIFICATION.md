# AVEN. production readiness certification

Author: Agent 6 (independent QA and release validation). Date: 12 December 2026. Commit certified: `1e6df78f86be582066a55b93bc755c02fdb89ad9` (main).

## Status: NOT PRODUCTION-READY

The product build is in good shape, but production readiness needs things only the owner can provide: a host, production Clerk, live Stripe, error tracking, off-site backups, an email domain and an Anthropic key. Acceptance criteria 15 (off-site part), 16, 19 and 21 are blocked by those, and criteria 11, 13 and 18 are partly blocked. The status changes only when `OWNER-ACTIONS.md` is done and each item is verified. Nothing in this file is a statement that anything has been deployed.

## How to read this file

Every row has exactly one classification:

| Class | Meaning |
|---|---|
| **V** verified independently | I ran or read it myself, on this build or one named in the evidence, and the result is stated |
| **C** completed, not independently verified | Another agent, the Director or CI reports it done and passing; I did not reproduce it at this commit |
| **B** blocked by an external dependency | Needs an account, a host, a person or a device that only the owner has |
| **N** not completed | Not built, not tested or not examined |

"Independent" means I executed it, not that I read another agent's report. CI run results are evidence, but I did not execute them, so they count as C unless I also reproduced the claim.

Evidence names. Logs are in the scratchpad `/private/tmp/claude-502/s/850386693794/scratchpad/` (called `scratch/` below). `CI-1e6` is the GitHub CI run https://github.com/KiuchiCo/AVEN./actions/runs/48878796578 (attempt 2, commit 1e6df78, jobs `verify` and `images`, both success; the first attempt on the same commit was also green per the Director). `CI-6a5` is https://github.com/KiuchiCo/AVEN./actions/runs/48513274549 (commit 6a56655, attempt 3, success). Earlier failed runs `48508780500` (27b8af1) and others are listed in section 19.

## What I ran on 1e6df78 for this certification (all targeted, no full suite)

| Check | Command | Result | Log |
|---|---|---|---|
| Type check | `npm run typecheck` | exit 0 | `scratch/final-typecheck.log` |
| Lint | `npm run lint` | exit 0 | `scratch/final-lint.log` |
| Production dependency audit | `npm audit --omit=dev --audit-level=high` | 0 vulnerabilities | `scratch/final-audit.log` |
| Secret scan, working tree | `node scripts/secret-scan.mjs working` | no findings (the whole-history scan is a CI step and passed there) | `scratch/final-secret.log` |
| Stray files | `find . -name "*.orig"` | none | (inline) |
| 13 API integration files, fresh build, own database `aven_integration_a6` | `node --test` on `pulse-privacy`, `visibility-matrix`, `auth-coverage`, `security-sweep`, `isolation`, `a2-isolation`, `a4-ai-guards`, `a3-plan-limits`, `a3-billing-states`, `a6-journey`, `a6-route-matrix`, `a6-malformed`, `a6-concurrency` | **217 of 217 pass**, 0 skipped | `scratch/final-targeted.log` |
| No-Clerk-key production build (the CI condition) | `E2E_WEB_PROD=1 node e2e/run.mjs --project=main --no-deps` on the 5 failing CI tests, no `.env`, on 27b8af1 plus the fix that became 6a56655 | 5 of 5 pass (before the fix 3 failed) | `scratch/ci-prod.log`, `scratch/ci-prod2.log` |

My last full browser run was on `c123a11` (338 pass, 7 fail, 26 not run, `scratch/leak.log`). The 358-pass run on a later tree is in `scratch/browser-full4.log` (358 passed, 3 failed, 5 skipped). The Director reports 372 of 372 on `a9c34d5`. I did not run the full browser suite on `1e6df78`; see section 11.

## The 19 sections

### 1. Verdict and scope

| Item | Class | Evidence |
|---|---|---|
| Status is NOT PRODUCTION-READY because criteria 15, 16, 19 and 21 (and parts of 11, 13, 18) depend on the owner | V | Section 20 below; `OWNER-ACTIONS.md`; I verified that no hosting, production Clerk, live Stripe, DSN or off-site target exists |
| Certification covers the web app, API, database, desktop and mobile source as they exist in the repository; it does not cover any deployment | V | no host exists |

### 2. Build identity

| Item | Class | Evidence |
|---|---|---|
| Certified commit `1e6df78`, 292 commits of history, working tree clean (only untracked evidence screenshots) | V | `git log`, `git status` in the worktree |
| CI green on that commit (attempt 1 per the Director, attempt 2 verified through `gh run view`: `verify` and `images` success) | C | `CI-1e6` |
| Artefacts that can be built: API runtime and migrate images, web image (CI `images` job builds them, nothing pushed) | C | `CI-1e6` job `images` |
| Web Docker image rebuilt by me on the final tree | N | not run; Agent 1 built all three images once on an earlier integrated tree (`docs/release/PRODUCTION-SIMULATION.md`) |

### 3. Architecture and database

| Item | Class | Evidence |
|---|---|---|
| Migrations apply to an empty database; schema equals migrations (no drift) | V | `prisma migrate deploy` on a fresh DB, `migrate diff --exit-code` exit 0 on an earlier integrated build (Agent 6 report 13.1); on 1e6df78 `migrate deploy` on `aven_integration_a6` printed "No pending migrations" and the CI step `Schema matches migrations` passed in `CI-1e6` |
| Database job health and `/health/ready` job signals | V | seen in the production-mode start (Agent 6 report 12) and in Agent 1's simulation |
| Index review with `EXPLAIN` for the 107 models | N | Agent 1 report 5: not done, no index added |
| Several API instances: background loops (storage sweep, calendar sync, retention, push) run in every instance | N | documented gap (Agent 1 report 5, runbook 5); only workflow and team runners claim rows safely |

### 4. Migrations and recovery

| Item | Class | Evidence |
|---|---|---|
| Restore drill: backup, restore into a scratch database, equal row counts on 110 or 111 tables, API started on the restored copy answers `/health/ready` | V | `scripts/a6-restore-drill.sh` run (Agent 6 report section 12) and Agent 1's container drill (`PRODUCTION-SIMULATION.md`) |
| Application rollback to the previous build on a real host | B | no host; code-only rollback rehearsed locally (Agent 1) |
| Off-site backup copy to a real target | B | the drill used a local copy; the target is the owner's (`OWNER-ACTIONS.md` 7) |
| Backup schedule running on a real host | B | `deploy/backup-schedule.example.md` is an example only |

### 5. Security

| Item | Class | Evidence |
|---|---|---|
| No unresolved critical or high security finding in what I probed: route authentication matrix (416 routes classified, none unclassified), cross-workspace and role refusals, IDOR sweep (576 calls), hostile input sweep (2,597 requests, 0 server errors, no stack traces, nothing persisted on refusal) | V | `a6-route-matrix`, `a6-malformed`, `security-sweep`, `isolation`, `auth-coverage` all pass in `scratch/final-targeted.log`; the 0-500 count is from the integrated-build run (Agent 6 report 13.1) |
| Production dependency audit: 0 high or critical | V | `scratch/final-audit.log` |
| Secret scan | V | `scratch/final-secret.log`; the whole-history scan passed in `CI-1e6` (C) |
| Signed-out visitors cannot see the app or client spaces when the web app runs without a Clerk key (fail closed) | V | before 6a56655 `/workspace/*` returned 200 with a setup page; fixed in `apps/web/proxy.ts`; after the fix 5 of 5 CI tests pass with no Clerk env (`scratch/ci-prod2.log`); also in `CI-6a5` and `CI-1e6` |
| Content-Security-Policy: no unsafe-inline or unsafe-eval script in production; style-src keeps `unsafe-inline` by design | V | `public.spec.ts` script-policy test passes on the production build; the dev server allows unsafe-eval, so CI now builds for production |
| Agent 2's reviewed-only items (items it marked "reviewed", not tested) | C | `docs/release/AGENT-2-REPORT.md` section 5 and the audited-surface checklist; I re-ran only the tested ones |
| AI prompt-injection and log-content scan by me | N | not written by me; Agent 2 and Agent 4 hold tests (`ai.test.mjs`, `approvals.test.mjs`, `a4-ai-guards`); Agent 1's log scan of 700 lines found no secrets (C) |
| Penetration test by a third party | N | not done |

### 6. Privacy and data governance

| Item | Class | Evidence |
|---|---|---|
| The Pulse leak (team-only project data in briefings) is closed and its test fails on the old code | V | reverted-and-failed on `ffc708f`, passes now (`pulse-privacy`, `visibility-matrix` in `scratch/final-targeted.log`) |
| One visibility policy table, applied to Graph, Command, Planner, Search, AI tools, notifications, push, decisions, Mission Control run output | C | `docs/release/AGENT-2-REPORT.md`, `AGENT-3-REPORT.md`, `AGENT-4-REPORT.md`; I re-ran `visibility-matrix`, `pulse-privacy`, `a3-notification-visibility`-class files only in part |
| Account export and deletion cover the data; deletion transaction limit raised to 60 s | C | commit `27b8af1`; the export/deletion tests pass in CI; **the 500 that motivated the 60 s limit was never reproduced, so the fix is unverified** (section 19, U-3) |
| Retention and privacy policy wording, who may read Mission Control run output, Pulse digest retention | B | owner decisions (`OWNER-ACTIONS.md` 14) |

### 7. Tenant isolation and permissions

| Item | Class | Evidence |
|---|---|---|
| Cross-workspace access refused on every `:id` route sampled, Member refused on 7 admin routes, guests read-only (15 write attempts all 403) | V | `a6-route-matrix`, `isolation`, `a2-isolation` pass; guest test is Agent 3's `a3-invitations` (C for that file) |
| A five-role access matrix for every module | N | not written by me; Agent 2 audited per module (C) |
| Moderator and administrator allowlists configured for production (`EXPERIENCE_ADMIN_IDS`, `MARKETPLACE_MODERATOR_EMAILS`) | B | production values are the owner's (`OWNER-ACTIONS.md` 13) |

### 8. Functional completeness

| Item | Class | Evidence |
|---|---|---|
| 20-step user journey: API 19 of 19, browser journey spec; step 1 (registration through Clerk's hosted screens) and the hosted card page need a person | V (API, browser steps) | `a6-journey` in `scratch/final-targeted.log`; browser journey passes in `scratch/browser-full4.log` |
| Registration with real Clerk hosted screens | B | needs a person on a real instance |
| Feature matrix (Agent 3): one row per feature with proof | C | `docs/release/AGENT-3-REPORT.md`; I reproduced rows that have a test and a sample of rows by running that test; legacy `.doc` and `.xls` reading is not built |
| Full browser suite on the final commit | C | Director reports 372 of 372 on `a9c34d5`; my `scratch/browser-full4.log` shows 358 passed, 3 failed (all three since fixed or explained: dock, dashboard, input-modes Shift+Tab) |

### 9. AI services and credits

| Item | Class | Evidence |
|---|---|---|
| Router tiers, reserve, settle and release once, concurrency on one workspace, refusals at the allowance, per-plan refusal | V | `a4-ai-guards`, `a3-plan-limits`, `a3-billing-states` pass (`scratch/final-targeted.log`); my `a6-concurrency` reads credits after parallel calls |
| Assistant, agents, Mission Control, Command multi-step, automation matrix with stub providers | C | `docs/release/AGENT-4-REPORT.md`; not rerun by me beyond `a4-ai-guards` |
| Gemini live call | C | Agent 4's `a4-live-provider` run, off unless `A4_LIVE=1`; I did not run `check:live` (see section 11) |
| Anthropic tiers (fast, main, expert) against a real model | B | no key; never run live (`docs/ai-router.md` item 10) |
| Credit weights, charging policy, rollover, escalation limits, fallback across providers | B | ten owner decisions in `docs/ai-router.md`; `OWNER-ACTIONS.md` 12 |

### 10. Payments and billing

| Item | Class | Evidence |
|---|---|---|
| Plan limits per plan (402 with the plan named), downgrade keeps data, cancellation, past due and failed payments through signed webhook fixtures, duplicate webhook once, bad signature refused, checkout and portal owner-only | V | `a3-plan-limits`, `a3-billing-states`, `a6-journey`, `a6-concurrency` pass (`scratch/final-targeted.log`) |
| Real card charge, refund, hosted checkout and customer portal pages, live webhook endpoint | B | needs live Stripe and a person (`OWNER-ACTIONS.md` 4) |
| Public API on plans: today keys exist on every plan | B | owner decision, `OWNER-ACTIONS.md` 15 (Agent 3 report) |

### 11. Automated test results

| Item | Class | Evidence |
|---|---|---|
| Type check, lint | V | exit 0 each (`scratch/final-typecheck.log`, `scratch/final-lint.log`) |
| Targeted integration (13 files) | V | 217 of 217 |
| Whole API integration suite on a fresh database | C | CI: 719 tests (`CI-1e6`); Director: 719 of 719 serial; my last whole-suite pass was 718 of 718 on `4aaca64` (Agent 6 report 13.1) |
| Unit and component suites | C | `CI-1e6` steps `npm test` and `Component tests` |
| Whole browser suite | C | see section 8; not run by me on 1e6df78 |
| Intermittent integration tests (workflow-runner claims shared between files, Outlook sync wait) | C | fixed in `f557361` and `1e6df78`; the Director verified parallel loops; the final CI attempt is green on the same commit; I did not run a loop |
| `npm run check:live` (live Gemini, Stripe test mode, Clerk) | N | I was asked to run it only when told, once; it has not been run by me |
| Docker image builds | C | `CI-1e6` job `images` |

### 12. Performance and scalability

| Item | Class | Evidence |
|---|---|---|
| API and scale benchmarks equal to or better than the stored baselines up to 50,000 rows; page LCP equal or better, CLS 0 | V | `api-bench`, `scale-bench`, `page-metrics` on the integrated build (Agent 6 report 13.1); not repeated on 1e6df78 |
| Public-page JavaScript weight (+190 to +255 kB over baseline on the integrated build) | N | not re-measured after the later changes (open item O-A6-10) |
| Concurrent multi-user load test | N | only my concurrency probe (parallel edits, replays); no load test |
| Container memory and CPU limits | N | not tested (Agent 1 "Not proven here") |

### 13. Reliability

| Item | Class | Evidence |
|---|---|---|
| Idempotency and races: document edit conflict (409), Intake idempotency key, webhook replay x8, invitation race, workflow tick, retries | V | `a6-concurrency` 7 of 7 pass |
| First bootstrap of a brand-new person, 1, 8 and 40 parallel requests all succeed with one workspace | V | `a6-bootstrap-race.spec.ts` (new, runs on a fresh database); report 13.7 |
| Idle SIGTERM exit 0.61 s; in-flight request drained at SIGTERM (13.4 s in a container) | V (idle), C (in flight) | Agent 6 report 12; `PRODUCTION-SIMULATION.md` |
| "Workspace not available right now" dead end on a first sign-in seen by Agent 5 and in my full run | N | not reproduced (3 fresh-database runs, 5 race runs); mitigated by `4560b28` (the workspace load retries the bootstrap once on a server or network error); the mitigation is unverified (section 19, U-2) |

### 14. Observability

| Item | Class | Evidence |
|---|---|---|
| Request ids on errors, structured logs, no secrets in a 700-line container log scan, metrics behind a token | C | `PRODUCTION-SIMULATION.md`; I checked request-id and log shape locally (Agent 6 report 12) |
| Error reporter hook delivers scrubbed reports (route pattern, release, request id) | C | `PRODUCTION-SIMULATION.md` against a fake endpoint |
| A real error-tracking account receiving errors | B | no DSN (`OWNER-ACTIONS.md` 6) |
| Alert routing and on-call | B | owner (`OPERATIONS-RUNBOOKS.md` 7 and 9) |

### 15. Deployment and production configuration

| Item | Class | Evidence |
|---|---|---|
| Production mode refuses unsafe configuration and starts with a good one; `check:env` | V | Agent 6 report 12 (production-mode start, refusal messages, rollback at API level) |
| Runbooks: deploy, rollback, incident, key rotation, scaling, backup, health, owner list | C | `docs/release/OPERATIONS-RUNBOOKS.md`; commands exist in the repository; none was run against a host |
| Dockerfiles, compose and nginx examples | C | built by Agent 1 once and by CI on each push; behaviour behind a real nginx (headers, websocket upgrade for collaboration) not tested (N for that part) |
| Hosting, domain, TLS, production Clerk, live Stripe, email domain, Anthropic key, off-site storage | B | `OWNER-ACTIONS.md` |

### 16. UI, UX, responsive and accessibility

| Item | Class | Evidence |
|---|---|---|
| Keyboard, reduced motion, 200% zoom and 200% text on 9 screens | V | `a6-input-modes.spec.ts`; Home fixed, messages target size fixed; at the last run I saw only the Shift+Tab test weakness (fixed in the test, `835d1bb`, I verified the changed test passes) |
| Task page sideways overflow with hostile text (was 657 px) | C | Agent 5's fix `attachments panel wraps long names`; at `c123a11` I saw it still open; the later runs (358 and 372 pass) include the two specs that failed on it, but I did not rerun them at 1e6df78 |
| Widths 375 to 1920 px, dark mode on 6 screens and 3 Intelligence pages, forced colours (crude check only), touch targets | C | `docs/release/AGENT-5-REPORT.md`; specs run in the full browser suite |
| Loading states tested separately; every list screen's error state | N | Agent 5 report 5: 8 list screens sampled only |
| Screen readers (VoiceOver, NVDA, TalkBack) | B | not available |

### 17. Documentation accuracy

| Item | Class | Evidence |
|---|---|---|
| Website, Help Centre and FAQ describe the finished product (Agent 5, phase B) | C | `docs/release/AGENT-5-REPORT.md`; I spot-checked pricing against the plan catalogue through the seat calculator test (`website.spec.ts`, passes on the production build, `scratch/ci-prod2.log`) and the 404 pages; I did not read every article |
| Legal wording (privacy policy, terms), Gemini wording on the Security page | B | owner or counsel (`OWNER-ACTIONS.md` 15) |
| Localisation of server-originated text in de, es and fr | N | inventory only (Agent 3 fifth task): 961 exceptions and about 99 stored activity sentences remain English |

### 18. Browser, device and native coverage

| Item | Class | Evidence |
|---|---|---|
| Google Chrome (installed), headless | V | all browser runs |
| Safari and Firefox | B | Playwright browsers not installed; no download allowed; features that depend on them: scroll-driven animations, view transitions, `:has()` |
| Real iPhone, iPad, Android; VoiceOver | B | no device |
| Desktop (Electron) and mobile (Capacitor) apps: unit tests pass; signed installers, store listings | C (unit tests), B (signing, stores) | `apps/desktop`, `apps/mobile` tests in `CI-1e6`; no certificates or accounts |

### 19. Open defects, risks and owner actions

See the register below and `OWNER-ACTIONS.md`.

## Open defects, unverified items and risks (every one)

| Id | Item | State | Class | Evidence or next step |
|---|---|---|---|---|
| U-1 | Public-page JavaScript is 190 to 255 kB heavier than baseline (O-A6-10) | not re-measured | N | rerun `page-metrics` on the final build; Agent 5 to attribute |
| U-2 | First-sign-in "Your workspace is not available right now" | not reproduced; mitigated by one retry of the bootstrap (`4560b28`); a tiny unapplied hardening of `bootstrapWorkspace` (email-owner conflict inside the retry loop) remains optional | N (reproduction), C (retry) | `AGENT-6-REPORT.md` 13.7; a log of the next occurrence is now printed by the e2e runner |
| U-3 | Account deletion returned 500 under some condition; the 60 s transaction limit (`27b8af1`) is the fix; never reproduced, so the cause is unconfirmed | open | C | run a deletion of a large workspace on a database the size of the scale bench and confirm the time |
| U-4 | Shift+Tab test compared labels, not elements | fixed in the test (`835d1bb`); no keyboard defect found in 12 runs | V (test fix) | `a6-shifttab.patch` / report 13.7 |
| U-5 | Intermittent integration tests: workflow runners claiming each other's runs, Outlook sync timing | fixed (`f557361`, `1e6df78`) | C | Director's parallel loops; CI attempt 2 green |
| U-6 | Web Docker image not rebuilt by me on the final tree | open | N | `docker build -f deploy/Dockerfile.web ...` (command in the runbook section 1) |
| U-7 | Task page overflow (D-A6-4) closed by Agent 5's layout fix; I last saw it open at `c123a11` | closed by report only | C | rerun `a2-security-browser` and `a5-hostile-text` |
| U-8 | Dev server only: CI used `next dev`, which adds `unsafe-eval` and compiles slowly; CI now builds production | fixed (`6a56655`) | V | `scratch/ci-prod2.log`; `CI-6a5`, `CI-1e6` |
| U-9 | Web app without a Clerk key rendered a setup page for `/workspace/*` instead of refusing | fixed (`6a56655`); production also refuses to start without Clerk (`check:env`) | V | `scratch/ci-prod2.log` |
| U-10 | Plan-cap pollution in the shared test workspace (three leaking specs) | fixed (`30b30a3` area) | C | report 13.6; no leak shown after the fixes in the targeted runs |
| U-11 | Index review, multi-instance background loops, in-flight shutdown drain with several instances | not done | N | `AGENT-1-REPORT.md` 5; run one API instance until fixed |
| U-12 | Legacy `.doc` and `.xls` reading | not built | N | `AGENT-3-REPORT.md` 5 |
| U-13 | Server-originated text is English for de, es and fr users | not built (inventory delivered) | N | `AGENT-3-REPORT.md` 5 |
| U-14 | A malformed id on a detail screen shows an in-place message with status 200 and uneven wording | accepted, not fixed | C | `AGENT-5-REPORT.md` 5 |
| U-15 | Pulse digest titles saved earlier remain visible to a person who later loses access (P-3); workflow trigger task existence probe by a UUID (P-4) | accepted, low | C | `AGENT-2-REPORT.md` 5 |
| U-16 | `check:live` not run | open | N | one run against Gemini, Stripe test mode and Clerk development when authorised |
| U-17 | Legacy dark-mode coverage limited to 6 signed-in screens and 3 Intelligence pages | accepted | C | `AGENT-5-REPORT.md` 5 |
| U-18 | A browser visit to a URL holding `<script>` gets 403 from the Clerk development sign-in step | not confirmed (needs Clerk's servers) | N | `AGENT-5-REPORT.md` 5 |
| CI history | Failed CI runs before the green ones, all for the causes above: `47785879303` (ffc708f), `48508780500` (27b8af1, the 5 browser failures), `48516898483` (bc2a5df) and `48518660880` (f557361, integration test timing and the signature-check fetch error) | closed | V for the 27b8af1 diagnosis; C for the others | `gh run list` |

## The 21 acceptance criteria

| # | Criterion | Class | Evidence |
|---|---|---|---|
| 1 | No unresolved critical security issue | V | section 5; audit 0; probes pass; fail-closed fix verified |
| 2 | No unresolved high privacy issue | V | section 6; Pulse test fails on old code, passes now; policy wording is the owner's (B, not a privacy defect) |
| 3 | Critical workflows pass | V | journey API 19 of 19 on 1e6df78; browser journey in the full run; registration and card page need a person |
| 4 | Migrations work | V | section 3 |
| 5 | Production builds succeed | C | `npm run build` and the production web build pass in `CI-1e6`; I ran the production web build for the browser runs on 27b8af1; the full `npm run build` of all workspaces by me on 1e6df78 was not run |
| 6 | Type checking | V | exit 0 |
| 7 | Linting | V | exit 0 |
| 8 | Unit tests | C | `CI-1e6` |
| 9 | Integration tests | C | CI 719 pass; I ran 217 targeted tests (V for those) |
| 10 | Critical end-to-end tests | C | Director 372 of 372 on `a9c34d5`; mine 358 pass; Chrome only |
| 11 | AI services work | B | stub providers V/C; Anthropic tiers never run live |
| 12 | AI credits accurate | V | reserve/settle/release tests and my concurrency read pass; pricing decisions are the owner's |
| 13 | Payment workflows validated | B | stub Stripe V; live Stripe, hosted pages need the owner and a person |
| 14 | Permissions and tenant isolation | V | section 7 |
| 15 | Backup and restore | B | local drill V; off-site target the owner's |
| 16 | Error monitoring operational | B | hook C; no DSN |
| 17 | Logging operational | C | structured logs, request ids, no secrets in a container log scan (Agent 1); log destination is the owner's |
| 18 | Responsive layouts pass | C | Agent 5's specs in the suite at 375 to 1920 px; Safari, Firefox and real devices B |
| 19 | Production configuration complete | B | start and refusal V; hosting, production Clerk, live Stripe, email domain, Anthropic key missing |
| 20 | Documentation matches the product | C | section 17 |
| 21 | Deployment and rollback verified | B | local API rollback and images C; a real host is needed |

## Challenge notes (claims I did not copy)

- "Account deletion fixed with a 60 second limit": I could not reproduce the failure, so I report the fix as unverified, not as closed.
- "First-sign-in dead end mitigated with a retry": I could not reproduce the dead end in 8 attempts, so the mitigation is a precaution, not a proven fix.
- "Browser suite 372 of 372": the numbers I observed are 338 (with 7 failures all since explained) and 358 (3 failures since fixed); I did not rerun at the final commit.
- "Intermittent integration tests fixed": CI is green twice on the final commit, which supports but does not prove a flake fix; I did not run a loop.
- The CI failures on 27b8af1 were not "Clerk missing": three of five were a real product gap (no fail-closed redirect without a key), and two were `next dev` against production-only assertions. Verified by reproducing without Clerk env.
- Agent 5 wrote that signed-out `/workspace/*` redirects to sign-in ("the app being protected"); that was true only with a Clerk key. Without a key it was not, until 6a56655.

## Conditions to change this status

1. Everything in `OWNER-ACTIONS.md` items 1 to 10 done and verified as written there.
2. A full browser suite, the whole integration suite and the Docker web image build on the exact commit to be deployed, run once by someone other than the author.
3. `check:live` run once (U-16), `page-metrics` re-measured (U-1), account deletion on a large workspace timed (U-3).
4. This file regenerated for the deployed commit, with every B row re-evaluated.
