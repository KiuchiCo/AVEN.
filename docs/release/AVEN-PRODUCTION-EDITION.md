# AVEN. Production Edition: release description

Build: commit `1e6df78` (main), 12 December 2026. Status: **release candidate, not certified production-ready** (see `PRODUCTION-READINESS-CERTIFICATION.md` and `OWNER-ACTIONS.md`). Nothing has been deployed.

## What is in this build

AVEN. is a connected workspace: one web app and one API on PostgreSQL, with desktop (Electron) and mobile (Capacitor) shells in the repository.

| Area | What exists |
|---|---|
| Accounts and sign-in | Clerk sign-in (email verification required), personal and team workspaces, invitations, workspace roles (owner, administrator, manager, member) and read-only guests, client spaces (portal) |
| Work | Home and dashboards (widgets, templates, several dashboards), tasks (subtasks, checklists, dependencies, recurrence, bulk, CSV, saved views, comments, offline capture), projects (templates, milestones, Gantt, team-only visibility, budgets), calendar with Google and Outlook sync, decisions, knowledge with review reminders, documents (live collaboration, versions, shares), databases, whiteboards, messaging, files |
| AVEN Intelligence | AI assistant with citations and permission-aware tools, AI router (fast, main, expert tiers) with metered credits, Pulse, Context Graph, Planner, Workload, Focus, Learning, Memory, Mission Control with agents and agent teams, Universal Command (including multi-step plans that wait for confirmation), automations (12 triggers, 7 step types), Marketplace, adaptive experience (one profile that personalises the website, app and dock) |
| Plans and billing | Free, Plus, Pro, Business (per seat) and Enterprise; limits on projects, databases, workflows, custom agents, members, storage and AI credits, refused with the plan named; Stripe checkout and portal; signed webhooks |
| Governance | Approvals and AI policies, audit log, retention, data export, account deletion, public API with scoped keys (read only) |
| Website | Public site, pricing with a seat calculator, features, Help Centre, FAQ, security page, localised in English, German, Spanish and French |
| Operations | `/health` and `/health/ready` (with background-job health), metrics behind a token, request ids, structured logs without secrets, error-reporting hook, backup and restore scripts, Dockerfiles for the API (runtime and migrate) and the web app, compose and nginx examples, runbooks |

Changes since the start of the production mission (Agents 1 to 6): hardened input handling and job leases, the Pulse and visibility privacy fixes, one visibility policy across modules, plan-limit and billing-state tests, the AI router review and tests, new Intelligence page layouts and responsive fixes, the web app failing closed without a sign-in key, CI running the browser tests against the production build, and an independent QA gate with journeys and probes.

## How to run it locally

Node 24.15 or newer (`.nvmrc`), Docker Desktop.

```bash
npm install
cp .env.example .env          # add Clerk development keys
npm run db:up && npm run db:migrate:deploy && npm run db:generate
npm run dev:all               # web on :3000, API on :4000
```

Checks: `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:integration` (needs `INTEGRATION_DATABASE_URL`, a migrated database), `npm run test:e2e --workspace @aven/web` (Chrome installed; `E2E_WEB_PROD=1` for the production build, as CI does). Without a Clerk key the app shows the sign-in setup notice and refuses the app pages.

## How to deploy it

The full procedure, with rollback, incident, key rotation, backups and health alerts, is `docs/release/OPERATIONS-RUNBOOKS.md`. In short:

1. Fill `.env.production` from `.env.production.example`; `npm run check:env -- .env.production` must show no ERROR.
2. Back up (`scripts/backup.sh`).
3. Build `aven-api` (runtime), `aven-api-migrate` and `aven-web` from the commit with `deploy/Dockerfile.api` and `deploy/Dockerfile.web`; the web build bakes in `NEXT_PUBLIC_*` (the API address ends in `/api/v1`).
4. Run the migration image once, then start the API and the web app (example: `docker-compose.production.example.yml`).
5. Check `/api/v1/health/ready` and sign in.
6. Roll back by starting the previous image tags; migrations are additive, so roll back code first and fix forward for schema.

Run one API instance until the background-loop gap below is closed.

## Known limits

- **Not verified in production:** no host, production Clerk, live Stripe, error-tracking account, off-site backup target, verified email domain or Anthropic key exists; all of those paths were proven against test instances, stand-ins or fakes only.
- **Browsers:** tested in Google Chrome only. Safari, Firefox, real phones and screen readers are untested.
- **AI:** the Anthropic tiers have never run live. Gemini was validated at small scale. Credit weights and several policies are awaiting owner decisions (`docs/ai-router.md`).
- **Scale:** one API instance recommended (storage sweep, calendar sync, retention and push loops are not safe to run twice). No load test beyond concurrency probes; no index review by `EXPLAIN`.
- **Language:** the interface and public site are localised; server messages, stored activity sentences, rule-generated insight text and starter content stay English for German, Spanish and French users.
- **Files:** legacy `.doc` and `.xls` are not read.
- **Pages:** the public pages carry about 190 to 255 kB more JavaScript than the earlier baseline (not re-measured). A well-formed unknown id on a detail screen shows an in-place message, not the shared not-found page.
- **Open items with reasons:** account deletion on very large workspaces (a 60 second transaction limit was set for a failure that was never reproduced), the rare first-sign-in "workspace not available" page (mitigated by one automatic retry, never reproduced), and the other items in the certification register.
