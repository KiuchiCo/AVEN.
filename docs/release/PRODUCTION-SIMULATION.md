# Production simulation (Agent 1)

A local, production-like run of the real images. Nothing was deployed anywhere, no image was pushed, and every credential is a test or sandbox one (Clerk development instance, Stripe `sk_test_`). Items that need a real account are marked **blocked by owner**.

## Setup

| Part | What ran |
|---|---|
| Images (built from the integrated tree, official `node:24-bookworm-slim` base from Docker Hub, nothing else downloaded) | `aven-api` runtime 1 GB; `aven-api-migrate` 1.29 GB; `aven-web` 4.49 GB (3.53 GB in the first build, before the API address fix; see "Defects found") |
| Database | `postgres:17-alpine` container, fresh volume |
| File storage | MinIO (`bitnamilegacy/minio`, already on the machine) as the S3 store, bucket created at start |
| Edge | A small Node TLS stand-in for `deploy/nginx.example.conf` (self-signed certificate, routing by name `app.aven.test` / `api.aven.test`, published on 127.0.0.1:8443). The web container trusts that certificate through `NODE_EXTRA_CA_CERTS` (verification stays on). Production mode refuses http and localhost addresses, so https names were needed. |
| Environment | 40 names generated into an uncommitted file outside the repository; `npm run check:env` on it: "No blocking problems found" (warnings only: Clerk and Stripe are test keys, AI is off). The Resend and Gemini keys in the repository `.env` are not clearly test values, so they were not used; email goes to a local fake endpoint and AI stays off. |
| Compose | The example production compose adapted with prebuilt images (uncommitted override file outside the repository), database and MinIO on the internal network, API/web published on loopback only |

## Commands and results

| Step | Command (abridged) | Result |
|---|---|---|
| Build API runtime, migrate, web | `docker build -f deploy/Dockerfile.api --target runtime ...`, `--target migrate`, `docker build -f deploy/Dockerfile.web --target runtime --build-arg ...` | All three build. First attempt failed (see defect 1). **Verified.** |
| Environment check | `npm run check:env -- <env file>` | No blocking problems. **Verified.** |
| Migrate the way the runbook says | `docker compose ... run --rm migrate` | "All migrations have been successfully applied" (94 migrations); a second run: "No pending migrations to apply". **Verified.** |
| Start | `docker compose ... up -d api web` | api and web report healthy. **Verified.** |
| Health and readiness | `GET /api/v1/health`, `/health/ready` | `ok`; `ready` listing the jobs email-summary, storage-sweep, calendar-sync, knowledge-reminders, ... each with last run, failures and `late`. **Verified.** |
| Metrics need the token | `curl /api/v1/metrics` | 401 without, 200 with the token. **Verified.** |
| Signed-in browser smoke (real Chrome, throwaway Clerk test user, deleted afterwards) | `smoke.mjs`: sign in through Clerk, open the workspace page, call the API from the page | **10 of 10 passed**: home page, sign-in and workspace page ("My Tasks"), `/session/me` with a real Clerk token through CORS (200), a workspace exists (200), file upload (201) and download with identical bytes (200) through MinIO, Stripe test-mode checkout session created (200, `checkout.stripe.com`, not completed), invitation (201), readiness, no page or console errors from AVEN. code. **Verified.** |
| Email path | The invitation above, `EMAIL_BASE_URL` pointing at a local fake | The fake received the POST to `/email/emails`. `EMAIL_DISABLED` was not exercised in this run (it is unit-tested). **Verified against a fake, not against a real mail provider; real sending is blocked by owner (verified sending domain).** |
| Error-report hook | Stopped the database for 3 s, called routes | The fake `ERROR_REPORT_URL` received scrubbed reports with the route pattern (`/api/v1/invitations/:token`, never the token), status, release, request id, and the background job error; the bearer header was sent. After the database came back, readiness was `ready`. **Verified.** |
| Structured logs scan | `docker logs` of api, web, edge, postgres, minio (about 700 lines) searched for the values of 10 secrets, JWTs, bearer tokens, Stripe/Clerk key shapes and email addresses | Nothing sensitive found in any of them. Health-check lines dominate the API log. **Verified for this run's traffic** (it is a scan of what happened, not proof for every path). |
| Backup | `scripts/backup.sh` run in a `postgres:17` container, plus a tar of the MinIO volume | 32,570 byte database dump and 7,867 byte object archive. `STORAGE_DIR` mode of the script was not used here (S3 storage), covered by the earlier drill. **Verified.** |
| Restore | `scripts/restore.sh` into a new empty database, then the API image started on it | "Database restored: 111 tables"; row counts equal to the live database (1 user, 1 workspace, 1 file); the API on the restored database answered `ok` and `ready`. **Verified.** |
| Graceful stop | A POST with a half-sent body in flight, `docker kill --signal=SIGTERM` the API, rest of the body sent 3 s later | The in-flight request was answered (503, the contact form is not set up in this environment), the container exited with code 0 after 13.4 s (grace period 30 s). A new connection 3 s after SIGTERM was still accepted by the published port, which proves nothing about the process (Docker's port forwarder accepts first); not claimed. **Verified for the in-flight request.** |
| Rollback rehearsal | The previous release (`ffc708f`) has no `deploy/` directory, so there is no earlier image to rebuild from it. Rehearsed as code-only: image `v1` tagged, `v2` built from the current tree, roll forward, additive schema change applied ahead, roll back | v1: a request with a NUL byte to `/contact` answered 503; v2 answered 400 (the new request check); back on v1 against the newer schema: 503 and health 200. The scratch column was dropped afterwards. **Verified for the procedure; the cross-release image rollback is not possible for ffc708f (documented).** |
| Roll-forward-a-migration procedure | See the runbook ("Releases and rollback" below) | Procedure written from this rehearsal. **Verified as far as the rehearsal went; no destructive migration exists to rehearse.** |

## Defects found by running it (all fixed in the tree, uncommitted)

1. `deploy/Dockerfile.api` failed at `prisma generate`: `prisma.config.ts` now requires `DATABASE_URL` even though generate never connects. Fixed with a placeholder on that one command only (not stored in the image).
2. **The documented `NEXT_PUBLIC_API_BASE_URL` was wrong.** `.env.production.example`, the Dockerfile comment, the runbook and the CI image step gave a bare host (`https://api.example.com`), but the web app appends only the route, so every call was a 404 ("Your workspace is not available right now"; the API log showed `/session/bootstrap` with 404). The value must end with `/api/v1`. Fixed in all four places; `npm run check:env` now flags a value without `/api/v1`, with a unit test.
3. CI would have failed on `node scripts/secret-scan.mjs history`: 12 findings, all false positives (documentation examples and made-up values in tests, checked one by one); added to `scripts/secret-scan-allow.json`.
4. `apps/api/test/api-environment.test.mjs` (another agent's CORS test) lacked `API_PUBLIC_URL` in its production fixture after the production URL checks; added.
5. The stale shared integration database `aven_integration_a1` lacked migration `20261223000000` and produced false 500s on the knowledge routes; migrated.

## Not proven here

- Real Clerk production instance, real Stripe live mode and webhooks from Stripe to a public address, real email delivery, real domains and TLS certificates, a managed Postgres, off-site backup copies: **blocked by owner**.
- Behaviour behind a real nginx (headers, websocket upgrade for collaborative editing): not tested; the stand-in only routes by name.
- Load, and memory limits of the containers.
