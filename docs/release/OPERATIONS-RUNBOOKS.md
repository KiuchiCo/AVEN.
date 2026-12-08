# AVEN. operations runbooks

Written by Agent 1, 7 December 2026. Provider-neutral. Every command below exists in this repository or is a standard tool; nothing here has been run against a production host, because there is none yet (see "What is not proven"). Values in angle brackets are for the person running the command to fill in. Paths are relative to the repository root.

Names used: the API image `aven-api:<release>`, the migration image `aven-api-migrate:<release>`, the web image `aven-web:<release>` (see `deploy/Dockerfile.api`, `deploy/Dockerfile.web`, `docker-compose.production.example.yml`). The API listens on `API_PORT` (default 4000), the web app on 3000. Probes: `GET /api/v1/health` (liveness, never touches the database), `GET /api/v1/health/ready` (database plus the `jobs` list), `GET /api/v1/metrics` (needs `Authorization: Bearer <METRICS_TOKEN>`).

## 1. Deploy

Before you start: you have the new release's commit, the production env file on the server (never in Git), and a person who can answer the owner-only questions in section 9.

1. **Validate the environment file** (prints names and advice, never values):
   `npm run build --workspace @aven/api && npm run check:env -- /path/to/.env.production`
   Fix every `ERROR`. Read every `WARNING`: some are acceptable (for example payments off), none should surprise you.
2. **Back up first.** `DATABASE_URL=<url> STORAGE_DIR=<dir, if uploads are on disk> BACKUP_GPG_RECIPIENT=<key> OFFSITE_COMMAND='<copy command>' scripts/backup.sh /var/backups/aven`. Write the two file names it prints into the deployment record. Without `OFFSITE_COMMAND` the backup exists only on that machine: the script says so.
3. **Build images from the commit being released** (from the repository root):
   - `docker build -f deploy/Dockerfile.api --target runtime -t aven-api:<release> .`
   - `docker build -f deploy/Dockerfile.api --target migrate -t aven-api-migrate:<release> .`
   - `docker build -f deploy/Dockerfile.web --target runtime -t aven-web:<release> --build-arg NEXT_PUBLIC_API_BASE_URL=<https api address>/api/v1 --build-arg NEXT_PUBLIC_SITE_URL=<https web address> --build-arg NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=<publishable key> --build-arg NEXT_PUBLIC_APP_RELEASE=<release> .`
   Keep the previous release's tags. (The Dockerfiles are written and linted by reading, but have never been built: see section 9.)
4. **Check the schema is in step.** On the build machine with a scratch database: `cd apps/api && DATABASE_URL=<scratch url> npx prisma migrate deploy && DATABASE_URL=<scratch url> npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code`. Exit code 0 is required (CI runs the same check).
5. **Migrate production** with the migration image, once: `docker run --rm -e DATABASE_URL=<production url> aven-api-migrate:<release>`. It runs `prisma migrate deploy` only. Never `migrate dev`, never `migrate reset`. If it fails, stop and go to section 2(b).
6. **Start the API, then the web app.** With the example compose file: `docker compose -f docker-compose.production.yml --env-file .env.production up -d api web`. For several API instances see section 5.
7. **Verify** (section 7 gives the alert names):
   - `curl -fsS https://<api host>/api/v1/health` returns `{"status":"ok"...}`.
   - `curl -fsS https://<api host>/api/v1/health/ready` returns `"status":"ready"`; every entry in `jobs` has `"failed":false`. A job with `lastRunSecondsAgo: null` has simply not had its first run yet (calendar sync 20 s, storage sweep 30 s after start).
   - Sign in on the web app, open a workspace, create and delete a task.
   - `curl -fsS -H "Authorization: Bearer <METRICS_TOKEN>" https://<api host>/api/v1/metrics | head` shows metrics.
8. Record the release tag, the migration names applied, and the backup file names.

## 2. Rollback

Decide which of three cases you are in.

**(a) The new code is bad, the database is fine** (no migration in this release, or only additive ones such as new tables or indexes). Redeploy the previous tags: set the image tags back and `docker compose -f docker-compose.production.yml --env-file .env.production up -d api web`. The previous code ignores a new table or index. This is why migrations are written "expand, then contract": additive first, removals in a later release.

**(b) A migration failed part-way.** `prisma migrate deploy` stops at the failed migration and records it as failed.
1. Keep the API on the previous release (do not start the new one).
2. `cd apps/api && DATABASE_URL=<production url> npx prisma migrate status` names the failed migration.
3. Inspect what part of it was applied (`psql`). Most failures are data that breaks a new constraint.
4. Repair on a restored copy first (section 6 restore into a scratch database, apply the fix there, time it).
5. Put the production database in the state it had before that migration, by hand or by restore (case c), then `DATABASE_URL=<url> npx prisma migrate resolve --rolled-back <migration name>` and deploy again.

**(c) Data was changed wrongly, or a migration cannot be undone** (it dropped or rewrote data). Application rollback is not enough.
1. Stop the API (the web app then shows its offline page).
2. Create a NEW empty database and restore the backup from step 2 of the deploy into it: `TARGET_DATABASE_URL=<new url> scripts/restore.sh <db backup> [<files backup> <empty dir>]`. `restore.sh` refuses a non-empty target. Never restore over the live database.
3. Point `DATABASE_URL` at the new database, start the previous release, run the verification in deploy step 7.
4. Keep the damaged database untouched until you are sure: it holds work done after the backup, which has to be reconciled by hand.

**(d) A migration must be rolled forward, not back.** Use this when the migration is already applied and used by new data, so going back would lose that data, or when only the database is wrong and the code is fine.
1. Never edit or delete an applied migration folder (checksums are recorded; `migrate deploy` would refuse).
2. Write the correction as a new, later migration: change `apps/api/prisma/schema.prisma` to the desired state, then `cd apps/api && DATABASE_URL=<scratch url at the previous state> npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script > /tmp/fix.sql`. Read the SQL line by line, remove anything that is not the intended fix, put it in `prisma/migrations/<timestamp>_<name>/migration.sql`. Prefer additive steps (add a column, backfill, switch the code, drop in a later release).
3. Rehearse: restore the latest backup into a scratch database, `prisma migrate deploy`, `migrate diff --exit-code`, run the integration tests against it, note how long it took.
4. Deploy it as a normal release (section 1). Never use `prisma migrate dev` or `migrate reset` on production, or on a database whose data you want.

## 3. Incident response

1. **Declare and record.** Note the time, who is on it, and a one-line symptom. One person leads; one person writes the log.
2. **Triage in this order** (each is one command):
   - Is the API alive? `curl -fsS https://<api host>/api/v1/health`. No: restart it, read its last logs (they are JSON, one line per request, with a request id and no content).
   - Is the database reachable? `curl -fsS https://<api host>/api/v1/health/ready`: a 503 "The database is not reachable" means the database or the network to it; nothing in AVEN fixes that.
   - Are background jobs stuck? In the same response, `jobs[].late` or `jobs[].failed` true. `jobs[].lastRunSecondsAgo` shows the age.
   - Is it one request? Take the request id from the user's error or the logs and search the logs for it. The error tracker (if configured) carries the same id.
3. **Contain** before fixing: roll back (section 2a) if the cause is the latest release; switch a feature off by its documented environment switch (`WORKFLOWS_DISABLED=true`, `CALENDAR_SYNC_DISABLED=true`, `EMAIL_DISABLED=true`, `PUSH_DISABLED=true`) and restart; stop the API for a data-corruption suspicion (section 2c).
4. **Security incident** (suspected leak, stolen key, cross-tenant exposure): contain first, rotate the affected secrets (section 4), keep logs and the database as they are, and take a backup before changing anything. Who must be told and within what time is a legal and policy decision for the owner; this repository does not decide it.
5. **After:** write what happened, the timeline, the cause, what detected it and what should have, and the test or alert that now covers it. Add a regression test for any code defect.

## 4. Secret and key rotation

General: change the value at its source, update the production env file or secret store, restart (`up -d` recreates containers), verify (deploy step 7). Never put a value in Git, in a ticket, in a log, or in a command line that other users of the machine can see. If a secret leaked, rotate first and investigate afterwards.

| Secret | Where it lives | Rotate | Effect while you do it |
|---|---|---|---|
| Clerk secret key (`CLERK_SECRET_KEY`) | env (web and API) | In the Clerk dashboard create a new secret key, set it, restart web and API, then revoke the old one | None if both restart before the old key is revoked |
| Clerk JWT public key (`CLERK_JWT_KEY`) / issuer (`CLERK_ISSUER`) | env (API) | Copy the new PEM public key from the Clerk dashboard, set it, restart the API | Sessions signed by the old key are refused until restart; people sign in again |
| Clerk publishable key | web **build argument** | Needs a new web image build (it is compiled into the browser code) | Rebuild and redeploy the web image |
| Stripe API key (`STRIPE_SECRET_KEY`) | env (API) | Create a new restricted key in the Stripe dashboard, set it, restart, delete the old one | Payment calls fail between delete and restart; do the restart first |
| Stripe webhook secret (`STRIPE_WEBHOOK_SECRET`) | env (API) | Roll the endpoint secret in Stripe, set the new one, restart | Webhooks signed with the other secret are rejected until the restart; Stripe retries failed deliveries, and the API processes events idempotently by event id (billing events are ordered; rehearse in Stripe test mode first) |
| Calendar token encryption key (`TOKEN_ENCRYPTION_KEY`) | env (API) | Rotation without disconnecting anyone: see "Rotating the calendar token key" below. Tokens are AES-256-GCM, format `v1.<iv>.<tag>.<data>`. | Skipping the procedure (just replacing the key) makes every connected calendar stop syncing until each person reconnects. Rotate only if the key leaked or on your schedule. |
| AI key (`GOOGLE_AI_API_KEY` / `ANTHROPIC_API_KEY`) | env (API) | Create a new key at the provider, set it, restart, delete the old key | Assistant calls fail between delete and restart |
| Email key (`EMAIL_API_KEY`), `METRICS_TOKEN`, `ERROR_REPORT_TOKEN` | env (API) | New value at the source, set, restart | Email, scraping or reporting pauses briefly |
| Database password | database service and `DATABASE_URL` | Create the new credential, update `DATABASE_URL`, restart API and the migration image's env, then remove the old credential | Connections using the old one fail after removal |
| Backup GPG key | the backup machine | Generate a new key, set `BACKUP_GPG_RECIPIENT`, **keep the old private key** as long as any old backup must be restorable | Old backups need the old key |
| Public API keys and share links | the product (per workspace) | Owners revoke and recreate them in the app | By design |

## 5. Scaling and several API instances

- The API is stateless apart from three things you must configure for more than one instance: `RATE_LIMIT_STORE=postgres` and `REALTIME_BUS=postgres` (otherwise limits and live updates are per instance; `check:env` warns), and a shared place for uploads (`STORAGE_DRIVER=s3`, or one volume mounted by every instance).
- Timer-driven jobs: push, email-summary, calendar-sync, storage-sweep and retention take a lease in the `job_leases` table, so only one instance runs each at a time; workflow-runner and agent-teams claim each run with `FOR UPDATE SKIP LOCKED` and may run on every instance. A job that keeps failing backs off to at most 15 minutes and shows `failed: true` in `/health/ready`. Verified with two simulated instances on one database (`apps/api/test/integration/job-lease.test.mjs`); not verified with two real API processes.
- Put a load balancer or the reverse proxy in front with the probe on `/api/v1/health` (liveness) and `/api/v1/health/ready` (readiness). `stop_grace_period: 30s` in the example compose gives in-flight requests time to finish after SIGTERM (proven in `apps/api/test/shutdown-drain.test.mjs`).
- The database is the shared bottleneck. Connection pool size and the managed database's connection limit are yours to size; AVEN does not set a limit for you. Before a large workspace goes live, run `apps/api/test/perf/scale-bench.mjs` against a copy.
- Live editing sessions and live messages: one instance holds a document's editing session in memory; I did not test several instances editing the same document and make no claim about it.

## 6. Backup and restore schedule

- **Schedule:** daily (cron or systemd timer examples in `deploy/backup-schedule.example.md`), keep 14 days locally (`KEEP_DAYS`), and push every file off-site with `OFFSITE_COMMAND`. Choice of provider is the owner's.
- **Encrypt** with `BACKUP_GPG_RECIPIENT`. Unencrypted backups hold every workspace's content.
- **Restore drill:** monthly, and after any change to the backup scripts: restore into a scratch database with `scripts/restore.sh`, compare row counts per table with the source, start a scratch API on the copy and call `/api/v1/health/ready`. Record the timings. The 7 December 2026 drill (local PostgreSQL 17 container, 110 tables, 8,723 rows): backup 1 s, restore 3 s, counts identical, API ready on the copy. That is a laptop-scale number; measure again at real size.
- **Alert** when the newest backup is older than 26 hours, or `backup.sh` exits non-zero.
- Not proven: restoring from a real off-site location, restoring an encrypted backup in a clean environment (the script supports it; the drill ran unencrypted because no GPG key was set up).

## 7. Health, metrics and alerts to set up

Everything below comes from `GET /api/v1/metrics` (Prometheus text) or `/api/v1/health/ready`. **The thresholds are my recommended starting points, not measured production baselines; tune them after a week of real traffic.**

| Alert | Signal | Starting threshold | Why |
|---|---|---|---|
| API down | liveness probe `/api/v1/health` fails | 3 consecutive failures (about 1.5 minutes) | process dead or hung |
| Not ready | `/api/v1/health/ready` returns 503 | 2 minutes | database unreachable; `db_connection_failures_total` rising |
| Errors | `sum(rate(http_requests_total{status="5xx"}[5m])) / sum(rate(http_requests_total[5m]))` | above 2 percent for 10 minutes | users are getting failures |
| Slow | `histogram_quantile(0.95, rate(http_request_duration_seconds_bucket[5m]))` | above 1 s for 10 minutes | the repository's perf notes show typical reads well under 200 ms |
| Database slow | `db_ping_seconds` (set by each readiness check) | above 0.25 s for 5 minutes | |
| Job late | `background_job_lag_seconds{job}` | above 3 times the job's interval (push and workflows 15 s, email and calendar 60 s, storage sweep 300 s, retention 21600 s) | the job stopped |
| Job failing | `increase(background_job_failures_total[15m])` per job, or `jobs[].failed` in readiness | any job with 5 or more | `FAILED` means 5 failures in a row |
| Skipped leases | `background_job_lease_skipped_total{job}` | informational | many skips are normal with several instances |
| Auth wave | `rate(auth_failures_total[5m])` | 10 times the usual rate | token problems or probing |
| Rate limiting | `rate_limit_rejections_total`; `rate_limit_store_failures_total` | any increase in store failures | shared store trouble |
| Integrations | `integration_failures_total{integration}` | above 5 in 15 minutes per integration | Stripe, AI, email, calendar |
| AI | `ai_request_failures_total` | above 10 percent of requests | |
| Error reporting broken | `error_reports_total{sent="failed"}` or `{sent="dropped"}` | any increase | reports are being lost |
| Disk | uploads volume and backup directory free space | below 20 percent | uploads and backups fill disks |
| Backup age | newest backup file | older than 26 hours | |
| Certificate | TLS expiry | under 14 days | |

Logs are structured JSON in production, with a request id on every line and no request bodies, emails or tokens. Errors can go to a Sentry-compatible tracker (`ERROR_TRACKING_DSN`) or to any HTTPS endpoint you operate (`ERROR_REPORT_URL`, optional `ERROR_REPORT_TOKEN`): one JSON POST per error with type, scrubbed message and stack, route pattern, status and request id, never a body or token. Both are off unless set. No error-tracking account exists yet (owner).

## 8. Quick reference

| Task | Command |
|---|---|
| Check an env file | `npm run check:env -- <file>` |
| Apply migrations | `docker run --rm -e DATABASE_URL=<url> aven-api-migrate:<release>` |
| Schema drift check | `cd apps/api && npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` |
| Back up | `scripts/backup.sh <dir>` |
| Restore | `TARGET_DATABASE_URL=<empty db url> scripts/restore.sh <db backup> [<files backup> <empty dir>]` |
| Migration status | `cd apps/api && npx prisma migrate status` |

## 9. What is not proven, and what only the owner can do

Not proven (nothing was deployed): the Docker images have never been built here (the base image `node:24-bookworm-slim` is not present locally and pulling was not allowed); the compose file only passes `docker compose config`; the nginx file was not loaded by nginx; no real off-site target, host, TLS certificate, load balancer or second API process was involved.

Owner decisions and accounts: hosting provider and region; domain names and TLS certificates; a production Clerk instance; live Stripe account, prices and webhook; error-tracking account or endpoint; off-site backup storage and its credentials; a verified email sending domain; AI provider keys; privacy and retention policy; who is on call and the alert routing.


## Rotating the calendar token key

The API always writes with `TOKEN_ENCRYPTION_KEY` and can read with it and with `TOKEN_ENCRYPTION_KEY_PREVIOUS`. Nobody has to reconnect.

1. Generate the new key: `openssl rand -base64 32`. Keep the old value.
2. Set `TOKEN_ENCRYPTION_KEY` = new key and `TOKEN_ENCRYPTION_KEY_PREVIOUS` = old key (they must differ; the API refuses to start otherwise). Restart the API. Syncing continues; each connection is rewritten with the new key the next time it is used.
3. Finish the rest in one go (dry run first, it changes nothing): `npm run tokens:reencrypt --workspace @aven/api`, then `npm run tokens:reencrypt --workspace @aven/api -- --apply`. It needs `DATABASE_URL` and both keys in the environment, prints counts only (never a token, key or account name), and is safe to run twice or while the API is running. Exit code 1 means some connections could not be read with either key (those people must reconnect) or changed while running (run again).
4. When the output says `0 would be rewritten`, remove `TOKEN_ENCRYPTION_KEY_PREVIOUS` and restart. If the key leaked, do this the same day: until step 4 the old key still opens old data.
5. If you set a wrong value in step 2, nothing is lost: restore the old value as `TOKEN_ENCRYPTION_KEY` and retry. Rows neither key can read are never modified.


## Releases and rollback (rehearsed in docs/release/PRODUCTION-SIMULATION.md)

Tag every image with a release id and keep the previous one: `docker tag aven-api:<new> ...` and never delete the last good tag.

1. Back up first (`scripts/backup.sh`), then run `migrate` for the new release, then start the new `api` and `web`.
2. **Rolling back code**: point the image tag back to the previous release and `docker compose up -d api web`. This is safe when the new release's migrations were only additive (new tables, new nullable columns, new indexes), because the old code ignores them. Rehearsed: the old image ran against a schema one column ahead.
3. **Never roll the database back by hand** and never run `migrate reset` or `migrate dev` in production. If a migration was wrong, write a new migration that fixes it (roll forward), review it with `prisma migrate diff --exit-code`, and deploy it the same way.
4. A destructive migration (dropping or renaming a column or table) is done in two releases: release A stops using it, release B drops it. Only then is rolling code back to A still safe.
5. If a release must be undone and its migration cannot be undone safely, restore the pre-release backup into a new database (`scripts/restore.sh`), start the previous images on it, and accept losing what was written since the backup. Rehearsed: restore of a backup into a fresh database and the API starting on it.
6. The first release that has a `deploy/` directory is the first that can be rolled back by image; earlier commits (for example `ffc708f`) have no Dockerfiles.


## AI usage limits (optional settings)

All have safe defaults; set them only to change cost or abuse limits, then restart the API.

| Setting | Default | What it limits |
|---|---|---|
| `AI_MONTHLY_CREDITS` | plan allowance | credits per workspace per month |
| `AI_MAX_OUTPUT_TOKENS` | 2048 | longest answer for the fast and standard tiers (maximum 32000) |
| `AI_MAX_OUTPUT_TOKENS_FAST`, `_STANDARD`, `_EXPERT` | 2048, 2048, 4000 | the same limit set per tier (fast and standard follow `AI_MAX_OUTPUT_TOKENS`) |
| `AI_WORKSPACE_REQUESTS_PER_MINUTE` | 600 | AI requests per workspace per minute, all members together; each person also has a personal limit. Answered 429 over the limit. |

An invalid value (not a whole number, or above the maximum) stops the API at start-up with a message naming the setting.
