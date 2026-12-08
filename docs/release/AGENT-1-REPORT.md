# Agent 1 report: core platform, architecture and database

Status of this work: uncommitted in the worktree. Own database `aven_integration_a1`, ports 3410/4410. Scratch databases `aven_a1_scratch` and `aven_a1_restore` were created and dropped. Nothing was deployed, pushed or committed. No `.env` value appears in this report.

> Updated after the second pass: see section 10 for the audit fix, database review, job leases, Clerk tests, web build and in-flight shutdown. Where section 5/8/9 below still say "not done" for those items, section 10 supersedes them.

## 1. Work completed

- **Schema drift fixed with no DDL.** The difference was only that `schema.prisma` said `@default(uuid())` and the default foreign-key `ON UPDATE CASCADE`, while the migrations created `DEFAULT gen_random_uuid()` and `ON UPDATE NO ACTION` on `task_comments`, `task_checklist_items`, `task_followers`. I made the schema match the database (`@default(dbgenerated("gen_random_uuid()"))`, `onUpdate: NoAction` on the nine relations of those three models), so no migration is needed and nothing is applied anywhere. This follows the brief's "safe direction"; the orchestrator's note asked for "one additive migration", but none is required, so none was added (my `20261221…` window is unused). CI now fails on any future drift.
- **Background-job health.** New `observability/job-health.ts`: each runner registers when its timer starts (disabled ones never appear), records every finished run, and failures flow in through the existing `reportJobFailure`. Exposed in `GET /api/v1/health/ready` (`jobs`: name, interval, last-run age, failures, last-failure age, `late`; no secrets, no tenant data, no error text) and in `/api/v1/metrics` (`background_job_last_run_timestamp_seconds`, `background_job_lag_seconds`, plus the existing `background_job_failures_total`). Late is reported, not fatal to readiness (a stuck runner must not drop a server that still serves traffic). Runners covered: workflow-runner, agent-teams, calendar-sync, storage-sweep, push, email-summary, retention. Learning and Scenario are command-handler registrations, not runners. No shared claim/retry/dead-letter helper was added (see Outstanding).
- **Production configuration validation.** Production now refuses start-up unless `API_PUBLIC_URL` is set, public and https, and every `WEB_ORIGIN` is public https (no localhost fallback). Invalid config exits 1 with a clear message (existing behaviour, now broader).
- **Backup, restore, off-site.** `scripts/backup.sh` now also archives `STORAGE_DIR`, encrypts both with `BACKUP_GPG_RECIPIENT` if set, and runs a provider-neutral `OFFSITE_COMMAND` per file (non-zero exit if it fails). New `scripts/restore.sh` restores into an empty database only (refuses otherwise) and optionally the files into an empty directory. `deploy/backup-schedule.example.md` has cron and systemd examples.
- **Deployment artefacts:** `deploy/Dockerfile.api` (runtime and one-shot `migrate` targets, non-root, exec-form CMD so SIGTERM reaches node, healthcheck), `deploy/Dockerfile.web` (build args refuse a missing, non-https or local API address), `docker-compose.production.example.yml`, `.env.production.example` (names and comments only; `.gitignore` exception added), `deploy/nginx.example.conf` (HTTPS redirect, TLS, HSTS, SSE-safe proxying, metrics and readiness restricted), `.dockerignore`, CI `images` job.
- **CI:** schema-drift step (`migrate diff --exit-code --script`) after `migrate deploy`; an `images` job that builds the three image targets.
- **Native shells:** reviewed and tested (below).

## 2. Files and systems changed

- `apps/api/prisma/schema.prisma` (three models; no migration).
- `apps/api/src/observability/job-health.ts` (new); `error-reporter.ts`, `observability.controller.ts`, `health.controller.ts`; runner hooks in `workflows/workflow-runner.service.ts`, `push/push.service.ts`, `email/notification-emailer.service.ts`, `mission/team-runner.service.ts`, `governance/governance.service.ts`, `files/storage-sweep.runner.ts`, `calendar-sync/calendar-sync.runner.ts`.
- `apps/api/src/config/api-environment.ts`.
- Tests: `apps/api/test/job-health.test.mjs` (new), `api-environment.test.mjs` (+1), `proxy-trust.test.mjs` (fixture now supplies the two new production variables).
- `scripts/backup.sh`, `scripts/restore.sh` (new), `.github/workflows/ci.yml`, `.gitignore`, `.dockerignore`, `deploy/*`, `docker-compose.production.example.yml`, `.env.production.example`.
- New routes: none. `/health/ready` response gained a `jobs` array (additive).

## 3. Tests executed (exact commands)

- `npm run db:generate`; `DATABASE_URL=<a1> npx prisma migrate deploy` (empty DB, then again) in `apps/api`
- `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` (on the a1 database and on a fresh scratch database after deploy and redeploy)
- `npm test --workspace @aven/api` (builds, then unit tests)
- `INTEGRATION_DATABASE_URL=<a1> npm run test:integration --workspace @aven/api`
- `npm run typecheck --workspace @aven/api`; `npm run lint --workspace @aven/web`
- `npm test --workspace @aven/desktop`; `npm test --workspace @aven/mobile`
- `npm audit --omit=dev --audit-level=high`; `node scripts/secret-scan.mjs working`
- Restore drill: a script that shims `pg_dump`/`psql` through the local postgres container (the host has no client tools), runs `scripts/backup.sh` then `scripts/restore.sh`, compares per-table row counts and the file tree.
- Manual: started `node dist/main.js` on 4410 (a1 database), curled `/api/v1/health/ready`, sent SIGTERM; started with `NODE_ENV=production` and no Clerk settings; started on the restored copy and curled `/health/ready`; `docker compose config -q` on the production example.

## 4. Test results

- Fresh deploy of all migrations: success; redeploy: "No pending migrations"; `migrate diff --exit-code` exit 0 ("No difference detected") on a fresh database. Before the fix it listed 10 DropForeignKey, 3 AlterTable and matching AddForeignKey statements.
- API unit: 422 pass, 0 fail (420 before, +2 mine). Integration: 365 pass, 0 fail, 0 skipped. Typecheck: clean. Web lint: clean. Desktop 8/8, mobile 4/4. Secret scan (working tree): no findings (my first CI placeholder was flagged as high-entropy, replaced).
- Restore drill (local postgres 17 container, 110 tables, 8,723 rows, a 392 KB dump): backup 1 s, restore 3 s; row counts identical in all 110 tables; a two-file sample directory restored identical; the second restore into the non-empty target was refused; API started on the restored copy returned `/health/ready` 200 and `prisma migrate status` reported up to date.
- SIGTERM on an idle server: process exited cleanly in 0.12 s. Invalid production config: exit 1 with the Clerk message.
- `npm audit --omit=dev`: **2 vulnerabilities (1 high dompurify <3.5.0, 1 critical cross-spawn 7.0.0 to 7.1.0)**; `npm ls` shows installed versions are cross-spawn 7.0.6 and dompurify 3.4.18 marked "extraneous" in this shared install, so it is not confirmed whether the lockfile or the shared install is the source. Not fixed (no dependency changes allowed).

## 5. Outstanding problems

- npm audit result above needs a lockfile decision by the orchestrator/owner (`npm audit fix` changes dependencies).
- No shared claim/retry/dead-letter helper. Existing runners claim safely (`FOR UPDATE SKIP LOCKED` in workflows and teams), but storage sweep, calendar sync, retention and push are single-instance "tick" loops; running several API instances duplicates their work. Documented gap.
- `/api/v1/health/ready` timing for in-flight requests on SIGTERM was not tested with a request in flight (only idle shutdown).
- Step 3 (database review with `EXPLAIN` on `api-bench`/`scale-bench`, indexes for all 107 models) was **not done**. No index was added.
- Rollback rehearsal covered the restore path only (AVEN_GUIDE B2 (c)); the application-version rollback needs a real host.
- No API lint script exists (`apps/api` has none); typecheck is the check. Web production build and `Dockerfile.web` build were not run.
- Clerk token-expiry tests (step 6) were not added; existing `clerk-auth-guard` tests were left as they are.
- Off-site copy in the drill was a local `cp`, which proves the hook runs, not any real off-site target.

## 6. Dependencies on other agents or the owner

- **Merge-time follow-up (Agent 3's Knowledge Reviews reminder runner):** the code is not in this tree. When merged: (a) move `KNOWLEDGE_REMINDERS_DISABLED` out of direct `process.env` use into `config/api-environment.ts` (validated true/false like the other switches) and into `.env.example`, `.env.production.example` and the guide; (b) in that runner call `registerJob('knowledge-reminders', 3_600_000)` where the timer starts and `markJobRun('knowledge-reminders')` in its `finally` (import from `observability/job-health.js`); failures already count if it calls `reportJobFailure`. That is the general slot for any future runner. Agent 3's migration `20261223…` is in its own window; run `migrate diff --exit-code` after merging.
- Owner: hosting and region, TLS certificates, production Clerk, live Stripe, error-tracking DSN, off-site storage choice and credentials, verified email domain, Anthropic key, registry and base-image digest policy.
- Agent 5: nothing for the website. Agents 2 to 5: `/health/ready` now has a `jobs` field; do not read it as tenant data.

## 7. Risks

- `API_PUBLIC_URL` and https `WEB_ORIGIN` are now mandatory in production; any existing deployment missing them will refuse to start (intended, but call it out in the deploy notes).
- Dockerfiles and the `images` CI job are unverified (base image `node:24-bookworm-slim` is not local and pulls were forbidden). Web runtime keeps the full workspace install because `next.config.ts` needs TypeScript; the image will be large.
- Early-return runners (push without settings, email without a mailer) are not registered, so they correctly do not show; a runner that is registered but idle still reports its run time because the timer ticks.

## 8. Remaining tasks

Database review and measured indexes; job claim/retry helper; in-flight SIGTERM test; Clerk expiry tests; production web build and image builds on a machine with the base image; app rollback rehearsal on a real host; decide the npm audit fix.

## 9. Evidence table

| Requirement | Status | Proof |
|---|---|---|
| Schema drift: diff exits 0 on fresh database | Completed and independently verified | `prisma migrate diff ... --exit-code` exit 0 after `migrate deploy` x2 on scratch DB |
| CI step failing on drift | Completed but not independently verified (workflow not run on GitHub; YAML parses) | `.github/workflows/ci.yml` |
| Migrations from empty, idempotent | Completed and independently verified | deploy then "No pending migrations" |
| Restore drill with timings, row counts, API on restored copy | Completed and independently verified | backup 1 s, restore 3 s, 110 tables identical, `/health/ready` 200 |
| Backup of STORAGE_DIR | Completed and independently verified | drill, files identical |
| Off-site push (provider-neutral hook) | Completed but not independently verified against a real target | hook ran with a local `cp`; real target blocked by owner |
| Cron and systemd schedule examples | Completed but not independently verified | `deploy/backup-schedule.example.md` (not installed) |
| Database review / EXPLAIN / indexes | Completed and independently verified for 17 hot query shapes on 50k tasks; not all 107 models | section 10 (2); migration `20261221090000_task_list_order_indexes` |
| Job health in `/metrics` and `/health/ready` | Completed and independently verified (unit test plus live `/health/ready` showing 7 runners) | `test/job-health.test.mjs` |
| Shared claim/retry/dead-letter helper | Completed and independently verified (helper plus two-instance tests); wiring of the 5 runners typechecked, not run as two processes | `common/job-lease.ts`, `test/integration/job-lease.test.mjs` |
| Invalid configuration refuses to start | Completed and independently verified | exit 1; `api-environment.test.mjs` |
| SIGTERM | Completed and independently verified (in-flight drain on an app configured like main.ts; real idle exit 0.12 s) | `test/shutdown-drain.test.mjs` |
| Typecheck, unit, integration, web lint | Completed and independently verified | section 4 |
| Production build | Completed and independently verified (API `nest build`, web `next build` exit 0) | section 10 |
| `npm audit` clean | Completed and independently verified (0 vulnerabilities after lockfile-only fix; reinstall at merge) | section 10 (1) |
| Secret scan | Completed and independently verified (working tree; history scan left to CI) | no findings |
| Clerk token-expiry and rejected-token tests | Completed and independently verified | `test/clerk-http-session.test.mjs` |
| Dockerfiles, compose, env example, nginx example | Completed but not independently verified (not built; compose `config -q` passes) | `deploy/`, root files |
| Deployment and rollback runbook text | Completed but not independently verified | below |
| No localhost dependency in artefacts | Completed and independently verified by inspection | production env refuses localhost; web build refuses local API address |
| Desktop and mobile tests | Completed and independently verified | 8/8 and 4/4 |
| Native shell production config never falls back to localhost | Completed and independently verified by code and tests | desktop: packaged build with no address shows setup, no localhost (`rules.cjs`); mobile: `AVEN_ENV=production` needs https, public `AVEN_APP_URL`/`AVEN_PRODUCTION_URL` (`capacitor.config.ts`) |
| Signed installers, App Store, Android | Blocked by an external dependency | owner list below |

### Native shells: what the owner must do
Apple Developer account and App Store Connect record; iOS signing certificates and provisioning (project is on automatic signing, "iPhone Developer" identity); APNs key (`APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_PRIVATE_KEY`); store listing, privacy answers, screenshots; build with `AVEN_ENV=production AVEN_APP_URL=<https address>`. Desktop: macOS Developer ID signing and notarisation, Windows code-signing certificate (the publisher name "AVEN." is set), the production `appUrl` in `apps/desktop/config/app.json` or `AVEN_URL`. Android does not exist. No signed installer, notarised app or store approval exists.

### Text for AVEN_GUIDE.txt (orchestrator to place; guide not edited)

Deployment runbook (provider-neutral)
1. Build images from the repository root: `docker build -f deploy/Dockerfile.api --target runtime -t aven-api:<release> .`, the same with `--target migrate -t aven-api-migrate:<release>`, and `deploy/Dockerfile.web` with the three `NEXT_PUBLIC_*` build arguments (https only). Tag with the release; keep the previous tags.
2. Configure from `.env.production.example` (names only) on the server. Production refuses to start without Clerk verification settings, `API_PUBLIC_URL` and https `WEB_ORIGIN`.
3. Back up first: `STORAGE_DIR=... BACKUP_GPG_RECIPIENT=... OFFSITE_COMMAND=... scripts/backup.sh /var/backups/aven`. Note the file names in the deployment record.
4. Migrate: run the `migrate` image once (`prisma migrate deploy`). Never `migrate dev` or `migrate reset`. Then start `api`, then `web`. Put TLS and headers in front (`deploy/nginx.example.conf`).
5. Verify: `/api/v1/health` (liveness), `/api/v1/health/ready` (database plus the `jobs` list; `late: true` means a runner has not finished in three intervals), `/api/v1/metrics` with the bearer token.
6. Rollback: application only: redeploy the previous image tags (safe while migrations were expand-only). Data: stop the API, restore into a NEW empty database with `TARGET_DATABASE_URL=... scripts/restore.sh <db backup> [<files backup> <empty dir>]`, point `DATABASE_URL` at it, redeploy the previous tag, verify as in step 5; keep the damaged database untouched until confirmed.
7. Schedule backups (`deploy/backup-schedule.example.md`) and rehearse the restore on a scratch database regularly. Drill of 7 Dec 2026: 110 tables, 8,723 rows, backup 1 s, restore 3 s, counts identical.
8. Schema changes: never `migrate dev`. Write migrations with `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script`, review, add as a new folder; CI fails if the schema and migrations disagree.

## 10. Second pass (orchestrator follow-ups), all verified unless stated

**(1) Dependency audit.** `npm audit fix --package-lock-only --omit=dev` changed `package-lock.json` only (node_modules untouched): `cross-spawn` 7.0.6 to **7.1.2** and `dompurify` 3.4.18 to **3.5.1**, both minor/patch bumps, no major. `npm audit --omit=dev` now reports **0 vulnerabilities**. Install at merge time with `npm ci` (do not trust the shared install until then). The full unit and integration suites below ran against the old installed copies, so rerun them after the install.

**(2) Database review.** Scratch copy `aven_a1_perf` (dropped afterwards), one workspace seeded with 50,000 tasks, 100,000 channel messages, 100,000 activity rows, 100,000 system events, 100,000 graph links, 30,000 calendar events, 20,000 each of capture items, knowledge items and documents, 10,000 decisions, then `VACUUM ANALYZE`. `EXPLAIN (ANALYZE)` on 17 query shapes written from the code paths (not captured from the running API; they mirror the `where`/`orderBy` of the services):

| Query shape | Plan | Time |
|---|---|---|
| Inbox (capture, status, newest) | index backward scan | 0.2 ms |
| Channel page, activity feed, documents, decisions, calendar range, knowledge list | index or small top-N | 0.06 to 3.6 ms |
| Title search (trigram) | GIN | 1.7 ms |
| Overdue / completed counts, tasks due soon | index (only) scan | 2 to 4.5 ms |
| Pulse system events 7 days | index | 3.6 ms |
| Graph neighbours | bitmap OR of two indexes | 0.05 ms (my first run, 42 ms, was a test artefact: `gen_random_uuid()` is re-evaluated per row) |
| **My open tasks by due date** | bitmap scan + sort of 15,000 rows | **6.0 ms (19.9 cold) to 0.15 ms** |
| **Tasks by workspace, recently updated** | seq scan of 50,000 + sort | **6.0 ms to 0.03 ms** |
| Project tasks newest (a 40,000-task project) | seq scan | 5.8 ms to 0.38 ms (served by the workspace index; no separate index added) |
| Unread activity for a user | parallel seq scan | 18.6 ms, no receipts to test against; left alone |

Result: **one additive migration, `20261221090000_task_list_order_indexes`**: `tasks(workspaceId, updatedAt)` and `tasks(assigneeId, dueAt)`. Applied to the 50k-task copy in under a second. Honest limit: at 50,000 tasks the old plans cost about 6 ms, so the gain is real but small; the benefit grows with workspace size, and each index adds a little write cost on `tasks`. A third index (`projectId, updatedAt`) helped one query but was not kept. I did not run every one of the 107 models, and did not rerun `api-bench`/`scale-bench` (the earlier results in `apps/api/test/perf` stand). Schema diff is empty after the migration.

**(3) Multi-instance safety.** New table `job_leases` (migration `20261221100000_job_leases`, additive) and `common/job-lease.ts` (`jobLeases.run(name, intervalMs, job)`), bound to the database in `main.ts`. Only the instance that wins the job's row runs it: a lease prevents simultaneous runs and expires if the holder crashes; `nextRunAt` (90% of the interval) stops two instances taking turns and running it twice per interval; failures are counted, retries back off (none for the first two, then doubling, capped at 15 minutes), and after 5 failures in a row the row records `failedAt` and a scrubbed reason of at most 200 characters and readiness shows `failed: true`. Retries continue at the capped delay (a job that stopped for ever would need a person). Wired into: **push, email-summary, calendar-sync, storage-sweep, retention**. **workflow-runner and agent-teams are left as they are**: they already claim each run with `FOR UPDATE SKIP LOCKED`, so several instances share the work safely, and a single lease would serialise them. Unbound (unit tests, one instance without the binding) it just runs the job. Behaviour change on one instance: the first interval tick right after a restart can be skipped once (the start-up tick and the interval tick are less than 90% of the interval apart); after that every tick runs as before. Tests (`test/integration/job-lease.test.mjs`, two simulated instances on one database): simultaneous ticks run the job once; the other instance cannot run it inside the interval; a crashed holder's lease expires and the other takes over; failures back off, are scrubbed, reach FAILED at 5, and a success clears them; backoff arithmetic; unbound passthrough. 6/6 pass. Not tested: two real API processes against a real runner (the helper is tested; the wiring is a one-line wrap per runner, typechecked).

**(4a) Clerk sessions.** `test/clerk-http-session.test.mjs`: the real `ClerkAuthGuard` behind a real HTTP server with generated RSA keys. A valid token passes; a token with 1 s left is accepted, then refused after the wait (**Clerk's verifier allows 5 seconds of clock skew**, so an expired token is still accepted for up to 5 s: noted, not changed); rejected with a generic 401 and no echo of the token: missing, expired, not-yet-valid, tampered payload, `alg: none`, wrong issuer, wrong authorised party, pending sign-in step, garbage. 3/3 pass.

**(4b) Web production build.** `npm run build --workspace @aven/web` (`next build --webpack`): exit 0, no warnings in the log.

**(4c) Graceful shutdown with a request in flight.** `test/shutdown-drain.test.mjs` runs a Nest app configured as `main.ts` is (`enableShutdownHooks`, `listen`) in a child process, starts a 1.5 s request, sends SIGTERM mid-request: the request completes with 200, a new connection is refused, the destroy hook runs, and the process then ends (Nest re-raises SIGTERM after closing, so the exit is by signal). It proves the mechanism, not `dist/main.js` itself (real `main.ts` needs Clerk and a slow authenticated route; the earlier manual idle SIGTERM of the real server exited in 0.12 s).

**Counts now:** API unit 426 pass / 0 fail; integration 366 pass / 0 fail / 0 skipped; typecheck clean; web lint clean; web build exit 0; desktop 8/8 and mobile 4/4 from the first pass; secret scan (working tree) no findings; `npm audit --omit=dev` 0 vulnerabilities (with the lockfile change).

**Merge notes:** migrations in my window are `20261221090000_task_list_order_indexes` and `20261221100000_job_leases`; run `migrate deploy` then `migrate diff --exit-code`. Agent 3's reminder runner should use `jobLeases.run('knowledge-reminders', 3_600_000, ...)` as well as `registerJob`/`markJobRun`.

## 11. Third pass (orchestrator tasks 1 to 6)

**Counts now:** API unit 435 pass / 0 fail; integration 367 pass / 0 fail / 0 skipped; typecheck clean; `migrate diff --exit-code` exit 0 on the migrated a1 database (note: it must be given that database's `DATABASE_URL`; the default from `.env` points at the shared dev database, which does not have my two migrations). New files from this pass are listed per item.

1. **First interval tick after a restart: fixed and tested (verified).** `JobLeases.run` takes an optional `spacingMs`. The start-up tick of calendar-sync (20 s) and storage-sweep (30 s) passes 90% of the time left until the first interval tick, so that tick is no longer skipped. Test: `test/integration/job-lease.test.mjs` "a start-up tick does not make the first interval tick after a restart skip" (also keeps the old behaviour as a reference and checks a second instance still cannot run the job inside the spacing). Files: `common/job-lease.ts`, `files/storage-sweep.runner.ts`, `calendar-sync/calendar-sync.runner.ts`.
2. **Operations runbooks: written, not exercised on a host (completed but not independently verified).** `docs/release/OPERATIONS-RUNBOOKS.md`: deploy, rollback in four cases (code only, failed migration, restore into a new database, roll-forward of an applied migration), incident response, secret and key rotation table (Clerk, Stripe, calendar token key, AI key and others), scaling and multi-instance notes, backup and restore schedule with the drill numbers, an alert table with metric names and starting thresholds (recommendations, not measured baselines), and a list of what is not proven. Finding recorded there: `TOKEN_ENCRYPTION_KEY` has no re-encryption tool, so rotating it breaks existing calendar connections until people reconnect (I read the code; I did not test what the product shows).
3. **`npm run check:env -- <file>` (verified).** `scripts/check-env.mjs` and `scripts/check-env-lib.mjs` run the API's own `readApiEnvironment` in production mode plus the web needs (public https API and site addresses, Clerk publishable and secret key shapes), list missing and invalid names with an owner hint, warn on test keys, in-memory shared state, no error tracking, no metrics token. Never prints a value. Needs the API built first. Tests: `apps/api/test/check-env.test.mjs` (5 pass), including that a secret value, a database password and a short token do not appear in the report. Run against `.env.production.example` it reports the expected missing required keys.
4. **Vendor-neutral error reporting hook (verified with a fake endpoint).** `ERROR_REPORT_URL` (https, or http for localhost; no credentials in the URL) and optional `ERROR_REPORT_TOKEN` (bearer). One JSON POST per error with only: event id, time, level, environment, release, type, scrubbed message and stack, area, route pattern, method, status, request id. No request bodies, headers, emails or tokens (the test sends an email address, a bearer token, a password and a body field and checks none arrive). Off unless the URL is set. Same rate cap as the existing tracker (30 a minute), 3 s timeout, never throws into the caller. Plain `fetch`, no dependency. Tests: `apps/api/test/error-report-hook.test.mjs` (4 pass) against a real local HTTP server. The existing Sentry-compatible DSN path is unchanged. Files: `observability/error-reporter.ts`, `config/api-environment.ts`, `main.ts`, `.env.production.example`.
5. **Performance regression check (verified; one flag).** Machine load average was 11 to 19 during the runs, so absolute numbers are noisy. The repository tools report p50 and p90 (not p95).
   - `api-bench` (22 endpoints and cascade deletes, two workspaces of 5,000 tasks) against `results-phase2-after.json`: query counts per request are identical for every endpoint. First run under heavy load was up to 2 to 3 times slower on several endpoints; the **rerun** was within about 10 percent of the baseline (tasks list 166 ms against 153 ms, summary 104 against 94, one project 12 against 12, documents 49 against 43, events 36 against 27, inbox 5 against 4, dashboard 19 against 22, search 6 against 20, task detail 4 against 4). Conclusion: no code regression; the first run was load. Raw files: `apps/api/test/perf/results-a1-pass3.json` (loaded run) and `results-a1-pass3b.json` (rerun).
   - `scale-bench` at 1,000 and 50,000 tasks and records against `scale-after.json`: faster everywhere (50,000 tasks: my tasks overview p50 80 ms against 248 ms, board 75 against 164, tasks summary 266 against 503, search 5 against 12 to 16). Part of this is the new indexes and part is machine variance; I did not separate them. `scale-a1-pass3.json`.
   - `page-metrics` on the production build, public pages, cold loads, median of 3: TTFB 338 to 461 ms (was 326 to 613), FCP 440 to 552 (was 412 to 700), LCP equal to FCP, blocking time 0, layout shift 0: no change in timings. **Flag: JavaScript transferred per public page grew from about 500 to 570 KB to about 1,450 to 1,500 KB, and total page weight from about 1.2 to 1.4 MB to about 2.2 to 2.4 MB.** Cause: one 934 KB chunk (`6147-….js`) is the translation dictionaries (all four languages, with the strings of the newer systems) shipped to every page, public pages included. It is not caused by anything in my area (I changed no web code). It does not show in timings on localhost but will on mobile networks. Recommended fix, owner Agent 5: load only the visitor's language and split the signed-in dictionary keys from the public ones. Result file: `apps/web/e2e/perf/pages-a1-pass3.json`. The signed-in `workspace-perf` spec was not run (needs a Clerk test user and a long browser run; stays with Agent 6).
6. **Native shells (verified locally, unsigned).**
   - Desktop: `CSC_IDENTITY_AUTO_DISCOVERY=false npm run package` in `apps/desktop` built an unpacked `dist/mac-arm64/AVEN.app` (270 MB) on this Mac with the local Electron; `codesign` reports an ad-hoc signature, no team. The `.dmg`, `.zip` and Windows installer targets were not built (they need the disk-image and installer tools and, for Windows, a Windows host or Wine). With no `AVEN_APP_URL` the app asks for the server address on first run; there is no localhost fallback in a packaged app. Tests 8/8.
   - Mobile: `AVEN_APP_URL=https://app.example.invalid node scripts/build-ios.mjs production` ran `cap sync` and `xcodebuild` for the iOS Simulator, Release configuration, `CODE_SIGNING_ALLOWED=NO`: **BUILD SUCCEEDED**; the built app's config holds the https address, no localhost. `AVEN_ENV=production` with `http://localhost:3000` is refused by `cap sync`. Tests 4/4. Nothing was run on a device or the simulator UI; no signing, archive or App Store build was attempted.
   - **Owner checklist (nothing below has been done, and nothing is signed or approved):**
     - Apple: enrol in the Apple Developer Program (organisation or individual); choose the bundle id (currently `app.aven.mobile`; development and staging builds use `.dev` and `.staging`); create the App ID with Push Notifications; create an APNs key and give `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_PRIVATE_KEY` to the API; create the distribution certificate and App Store provisioning profile (the project uses automatic signing with the "iPhone Developer" identity, so set the team in Xcode); archive with `SIGN=1 DEVELOPMENT_TEAM=<team id> AVEN_APP_URL=<https address> node scripts/build-ios.mjs production` is a device build only, so the store archive is made in Xcode (Product, Archive) and uploaded through Xcode or Transporter; create the App Store Connect record (name, subtitle, description, keywords, support URL, privacy policy URL, category, age rating, screenshots for each required device size, App Privacy answers, review notes with a demo account); TestFlight testing; submit for review. Apple, not this repository, decides approval.
     - macOS desktop: Apple Developer ID Application certificate; sign with hardened runtime (already set in `package.json`); notarise with `notarytool` (Apple ID app-specific password or an App Store Connect API key) and staple; then build the `.dmg` and `.zip` with `npm run dist:mac`. Auto-update hosting, if wanted, is a separate owner decision (a publish target is not configured: `--publish never`).
     - Windows desktop: an Authenticode code-signing certificate (an EV certificate avoids SmartScreen warnings), a Windows build machine or CI runner, the publisher name `AVEN.` must match the certificate subject; `npm run dist:win`; optional Microsoft Store listing is separate.
     - Android: does not exist; a decision and a separate project.
     - Both desktop and mobile: set the production web address (`AVEN_APP_URL`, or `AVEN_PRODUCTION_URL` for mobile) at build time; the web app must already be deployed and reachable over https.

**Evidence summary for this pass:** items 1, 3, 4 and the build part of 6: completed and independently verified. Item 2: completed but not independently verified (documentation, nothing run on a host). Item 5: completed and independently verified, with one flagged finding (public-page JavaScript size) owned by Agent 5. Item 6 signing, notarisation, store listing: blocked by an external dependency (owner accounts and certificates).


## 12. Fourth pass: lazy translation dictionaries and token-key rotation

**1. Only the active language loads.** Cause confirmed: one 933,950 byte chunk held all four dictionaries and went to every page (public JS about 1,450 KB against 563 KB at the repo baseline `pages-after-prod.json`).
Change: `apps/web/app/i18n/core.ts` imports only English; `de`/`es`/`fr` are dynamic imports, one chunk each. The server and tests load all four synchronously through `other-languages.ts` (so server rendering is complete on the first pass). In the browser `apps/web/app/i18n/index.tsx` wraps the provider in `Suspense` and a `Gate` component that waits (`use(loadLanguage(language))`, already-finished for English) before the provider with its effect renders; hydration waits while the server-drawn page stays, so there is no flash of English and no mismatch. Splitting the waiting component from the one with hooks is what fixed React error 467 that appeared in the French workspace test with a single component. Language switching: `loadLanguage` is exported and the language card was unchanged. Dictionary contents were not touched.
Chunk sizes (build output, bytes): before one 933,950; after English 210,984 (always shipped, it is the fallback for missing keys) plus de 238,856, es 250,252, fr 234,746 each only when that language is active.
Page metrics (`apps/web/e2e/perf/pages-a1-i18n-final.json`, same tool and 7 pages as the baseline): JS 740 to 794 KB (baseline 501 to 573 KB, broken state about 1,450 KB), total 1,500 to 1,680 KB (baseline 1,223 to 1,360 KB). The remaining +185 to 220 KB over the baseline is the English dictionary. I did not split it by route; that is a larger change in the dictionary files other agents own, and an option for later. LCP/FCP 404 to 524 ms, TBT 0, CLS 0 on all seven.
Browser check, `apps/web/e2e/tests/a1-i18n-lazy.spec.ts`: 16 of 16 pass (8 of mine; the other 8 are the experience specs the runner always runs first). It covers `/`, `/pricing`, `/help/permission-model` in en/de/es/fr with no page errors and no console errors, plus a signed-in workspace page in each of the four languages with the heading in the chosen language and a check that the other languages' chunks were not downloaded. Classification: completed and verified. Parity tests and the hard-coded-text ratchet stay green (web unit 225/225, component tests 81/81, typecheck and lint clean).

**2. Token key rotation.** `TOKEN_ENCRYPTION_KEY_PREVIOUS` (validated: needs the current key, must differ, 32 bytes) is read through `decryptWithAnyKey` (current key first); every write uses the current key only; a connection read with the old key is rewritten opportunistically on use. `apps/api/scripts/reencrypt-tokens.mjs` (`npm run tokens:reencrypt --workspace @aven/api`): dry run by default, `--apply` to write, counts only, rows replaced only if unchanged since read, exit 1 when some are unreadable. Runbook section "Rotating the calendar token key" and `.env.production.example` updated.
Tests: `token-rotation.test.mjs` 4 cases (old key, current key, wrong key, plan, env validation); `integration/token-reencrypt-script.test.mjs` runs the real script against the scratch DB (dry run writes nothing, apply rewrites 1, leaves the current one and the unreadable one untouched, prints no token, key or account name, second run is a no-op). Totals now: API unit 439/439, API integration 368/368 (0 skipped), all on `aven_integration_a1`. Classification: completed and verified. Not verified: running the rotation against a real Google/Microsoft connection (needs live credentials).


## 13. Final phase: integration wiring, images, production simulation, CI, malformed-input check

Full detail and every command: `docs/release/PRODUCTION-SIMULATION.md`.

**A. Wiring (completed and verified).** The Knowledge reminder runner now runs under `jobLeases.run('knowledge-reminders', 3_600_000, ...)` with `registerJob`/`markJobRun` (it appears in `/health/ready`, verified in the running image); `KNOWLEDGE_REMINDERS_DISABLED` is read in `config/api-environment.ts` and documented in `.env.example` and `.env.production.example` (tested). `turbopack.root` set in `apps/web/next.config.ts`. A fresh scratch database: `migrate deploy` applies all 94 migrations and `migrate diff --exit-code` reports no drift.

**B. Docker images (completed and verified).** API runtime 1 GB, migrate 1.29 GB, web 4.49 GB (the web image keeps the full workspace install, a known trade-off noted in its Dockerfile). First build failed (defect 1 below), fixed.

**C. Production simulation (completed and verified against local stand-ins; real accounts blocked by owner).** Signed-in browser smoke 10/10 (sign-in, workspace page, CORS API calls, MinIO upload and download with identical bytes, Stripe test checkout session created and not completed, invitation email to a local fake, readiness with all jobs, no console errors); error-report hook delivered scrubbed reports to a fake endpoint; log scan of five containers found nothing sensitive; backup then restore into a fresh database with equal row counts and the API booting on it; SIGTERM with a request in flight answered it and exited 0 after 13.4 s; rollback rehearsal (code-only; `ffc708f` has no Dockerfiles) and the roll-forward procedure written into the runbook.

**Defects found and fixed.** (1) `Dockerfile.api` could not run `prisma generate` without `DATABASE_URL`. (2) The documented `NEXT_PUBLIC_API_BASE_URL` lacked `/api/v1`, which made every web call a 404 in production; fixed in `.env.production.example`, `Dockerfile.web`, the runbook and CI, and `check:env` now rejects a value without it (unit test). (3) CI's secret scan would have failed on 12 false positives; allow-listed one by one. (4) A CORS test fixture lacked `API_PUBLIC_URL`. (5) The shared a1 integration DB was behind one migration.

**D. CI validated locally (completed; GitHub-only items not proven).** `.github/workflows/ci.yml` parses (jobs `verify`, `images`). Each `verify` step run in order on a fresh scratch database: migrate deploy, drift check, `db:validate`, `db:generate`, `npm audit --omit=dev --audit-level=high` (0 vulnerabilities), secret scan (fixed, now no findings), lint, typecheck, unit tests (api 460/460 after the changes; whole repo about 715), component tests 86/86 (14 files), integration 702/702 with 0 skipped. The `images` job's three builds ran (with the corrected web build argument). **Only GitHub can prove:** `npm ci` on a clean runner (the Docker builds ran it inside the images), `npm audit signatures`, `npm run build` plus the Chrome e2e step (not run by me in the shared tree to avoid disturbing other agents), pinned action SHAs resolving, and the Postgres service container.

**Malformed-input check (D-A6-1/2) (completed and verified).** One global check, `apps/api/src/common/text-guard.interceptor.ts`, registered as an `APP_INTERCEPTOR` in `AppModule`: any JSON body or query string containing U+0000, other C0 control characters (tab, line feed and carriage return are kept), or a lone UTF-16 surrogate is answered `400` with the message "Text contains characters that are not allowed." and code `invalid_characters`, before any handler or database call. Raw bodies (file upload) and the Stripe webhook are not inspected. Unit test `test/text-guard.test.mjs` (3 cases: forbidden characters anywhere including keys, ordinary text such as emoji, other scripts, quotes and HTML passing, and the interceptor behaviour). Agent 6's `a6-malformed.test.mjs` was copied into `apps/api/test/integration/` and passes (it covers every mutating route with 12 hostile payloads). The web app shows the English message for the new code (no dictionary entry added, as dictionaries are not mine to edit).
