# AVEN. owner actions

Everything here needs an account, a payment, an approval, a device or a decision that only the owner has. Written by Agent 6 on 12 December 2026 for commit `1e6df78`. Until items 1 to 10 are done and verified as written, the status stays NOT PRODUCTION-READY (`PRODUCTION-READINESS-CERTIFICATION.md`).

Never paste secrets into chat, tickets or the repository. Keep them in the host's secret store and in `.env.production` on the server. `.env.production.example` lists every name; `npm run check:env -- <file>` checks a file and prints names and advice, never values. Detailed commands are in `docs/release/OPERATIONS-RUNBOOKS.md` (sections 1 to 9).

Order matters: 1 to 5 create what 6 to 10 need.

## Required before the first real user

### 1. Choose hosting and region
- **Do:** pick a provider and region for the API, the web app and Postgres (managed Postgres 17 is recommended; the images use `node:24-bookworm-slim`). Decide one API instance for now.
- **Why it blocks:** criteria 19 and 21; nothing can be deployed, rolled back or load-checked without a host.
- **Verify:** `curl -fsS https://<api>/api/v1/health` returns `ok`; `/api/v1/health/ready` returns `"status":"ready"` with every job `failed:false`.

### 2. Domains, TLS and the reverse proxy
- **Do:** register or choose the app and API domains, install certificates, use `deploy/nginx.example.conf` as the starting point (needs websocket upgrade for collaborative editing and the security headers the app sets). Set `WEB_ORIGIN`, `API_PUBLIC_URL`, `NEXT_PUBLIC_SITE_URL` and `NEXT_PUBLIC_API_BASE_URL` (this one ends in `/api/v1`) with real https addresses; production refuses localhost and plain http.
- **Why it blocks:** the API refuses to start otherwise; CORS, calendar callbacks and email links use these addresses.
- **Verify:** `npm run check:env -- .env.production` reports no ERROR; open the app over https and edit a document in two browsers (live collaboration works behind the proxy, which I could not test).

### 3. Create the production Clerk instance
- **Do:** create a production instance, add the app domain, set `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` (a `pk_live_` key), `CLERK_SECRET_KEY`, `CLERK_ISSUER` (and `CLERK_JWT_KEY` if you verify offline). Turn on email verification: the API refuses anyone whose primary email is not verified. The web image bakes the publishable key in at build time, so build the image after the key exists.
- **Why it blocks:** criterion 19; the development instance must not be used for real people. Without a key the web app now redirects `/workspace` and `/portal` to sign-in (fail closed), so it cannot run in production without one.
- **Verify:** register a new person on the real domain (a person is needed, the hosted screens cannot be scripted); `/workspace` loads after sign-in; signed out, `/workspace/tasks` redirects to `/sign-in`.

### 4. Live Stripe
- **Do:** create the Stripe account and the Plus, Pro and Business prices (monthly and yearly) in AUD; set `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and the six `STRIPE_PRICE_*` names; register the webhook endpoint `https://<api>/api/v1/billing/webhook` for `checkout.session.completed`, the `customer.subscription.*` events and the `invoice.*` events the code handles (`apps/api/src/billing/billing.service.ts`). Never change a price without telling Agent 5's pricing copy.
- **Why it blocks:** criterion 13. Everything was proven with signed test events only; no real card, refund, hosted checkout or customer portal page was seen.
- **Verify:** in Stripe test mode first: upgrade a throwaway workspace with a test card, see the plan change; send a duplicate event and see one effect; cancel and see the plan drop with data kept. Then once in live mode with a small real charge and a refund.

### 5. Production database and the environment file
- **Do:** create Postgres with a strong password (no development password, `sslmode=require`), set `DATABASE_URL`, generate `TOKEN_ENCRYPTION_KEY` (`openssl rand -base64 32`), `METRICS_TOKEN` (24 or more random characters), set `RATE_LIMIT_STORE=postgres`, `REALTIME_BUS=postgres`, `TRUST_PROXY=1`, choose storage (`STORAGE_DRIVER=s3` with a bucket, or a persistent volume for `STORAGE_DIR`).
- **Why it blocks:** criterion 19; the API refuses unsafe values.
- **Verify:** `npm run check:env -- .env.production`; run the migration image once (`aven-api-migrate`), a second run says "No pending migrations".

### 6. Error tracking
- **Do:** create the error-tracking project and set `ERROR_TRACKING_DSN` and `ERROR_TRACKING_ENVIRONMENT=production`, or run a collector and set `ERROR_REPORT_URL` and `ERROR_REPORT_TOKEN`. Set `APP_RELEASE` to the commit. Choose who is on call and the alert routes (`OPERATIONS-RUNBOOKS.md` 7).
- **Why it blocks:** criterion 16; the hook was proven against a fake endpoint only.
- **Verify:** stop the database for a few seconds on a staging copy and see the scrubbed report arrive (route pattern and request id, no tokens or tenant text).

### 7. Off-site backups
- **Do:** choose the target (a second region, another provider or a bucket with versioning), set `OFFSITE_COMMAND` and `BACKUP_GPG_RECIPIENT` for `scripts/backup.sh`, schedule it (`deploy/backup-schedule.example.md`), and store the key off the host.
- **Why it blocks:** criterion 15; the drill copied locally.
- **Verify:** restore the newest off-site copy into a scratch database with `scripts/restore.sh`, compare row counts, start the API on it and see `ready`. Do this once before launch and then every quarter.

### 8. Email sending domain
- **Do:** verify a sending domain with the email provider, set `EMAIL_API_KEY`, `EMAIL_FROM` and `CONTACT_INBOX`.
- **Why it blocks:** invitations, summaries, reminders and the contact form do nothing without it (the app says so plainly).
- **Verify:** invite a real address and receive the email; submit the contact form and receive it.

### 9. AI keys
- **Do:** create an Anthropic account with billing and a spend limit; set `ANTHROPIC_API_KEY` and `AI_PROVIDER=anthropic` (or `gemini` with `GOOGLE_AI_API_KEY`); set `AI_MONTHLY_CREDITS`.
- **Why it blocks:** criteria 11 and 12. No Claude tier has ever run live. Agent 4 lists what only a live call shows: whether the main tier accepts resent tool turns without thinking blocks, whether a long expert answer is cut off at 4,000 tokens, and how often the expert is used.
- **Verify:** with the keys set run `npm run check:live` once (Gemini and Stripe test mode and Clerk development; read what it prints), then ask the assistant a question that needs a tool and an expert-level question, and check the credit meter moves once per call.

### 10. First deployment, rollback rehearsal and the final gate
- **Do:** deploy by `OPERATIONS-RUNBOOKS.md` section 1 on the real host, then rehearse section 2 (roll back to the previous images, roll forward a migration). Run the full browser suite, the whole integration suite and the Docker web image build on the exact commit, once, by someone other than the author, and re-measure page weight (`page-metrics`) and the time to delete a large account.
- **Why it blocks:** criterion 21 and the open items U-1, U-3, U-6, U-16 in the certification.
- **Verify:** the certification file is regenerated for the deployed commit with every B row re-evaluated.

## Before wider launch

### 11. Browsers and devices
- **Do:** run the browser suite on Safari and Firefox (install the Playwright browsers) and try the app on a real iPhone, iPad and Android phone; run VoiceOver and TalkBack through sign-in, Home, a task and the dock.
- **Why:** criteria 10 and 18 are Chrome-only. Features that depend on newer browser engines: scroll-driven animations, view transitions, `:has()`.
- **Verify:** a written list of failures per browser; none left open on the main paths.

### 12. AI pricing and policy decisions
- **Do:** answer the ten decisions in `docs/ai-router.md` ("Decisions awaiting the owner"): credit weights per tier, charging failed attempts, rollover, escalation limits, quality scope, overshoot, cross-provider fallback, Mission Control run retention, output length and request allowance, Anthropic account. The code works with today's defaults; set the chosen values as `AI_*` environment names and restart.
- **Why:** they change what members are charged and what AVEN absorbs.
- **Verify:** the router test files still pass with the new values; the plan descriptions on the pricing page say the same thing.

### 13. Administrator and moderator lists
- **Do:** set `EXPERIENCE_ADMIN_IDS` and `MARKETPLACE_MODERATOR_EMAILS` in the production environment.
- **Why:** with none, nobody can manage adaptive-experience content or moderate Marketplace listings.
- **Verify:** sign in as a listed person and see the admin controls; as anyone else, see a refusal.

### 14. Privacy and retention policy
- **Do:** decide how long Mission Control run output and Pulse digests are kept and who may read them (options are in `docs/ai-router.md` item 8 and `AGENT-2-REPORT.md` P-3), and the data-retention periods for activity, audit and deleted accounts.
- **Why:** these are policy, not code; today's defaults are documented but not approved.
- **Verify:** the Security and Privacy pages and the governance settings state the same periods.

### 15. Legal wording and plan gating
- **Do:** approve or replace the privacy policy and terms, the wording about the AI provider (Gemini) on the Security and Privacy pages, and decide whether the public API keys belong on every plan or only on Pro and above (`AGENT-3-REPORT.md` fifth task, options a to c).
- **Why:** counsel's wording is not engineering's to write; plan gating is a pricing decision.
- **Verify:** the pages show the approved text; the plan catalogue and the API behave the same way.

### 16. Calendar, push and native apps
- **Do:** create the Google and Microsoft OAuth apps (`GOOGLE_CLIENT_ID` and `_SECRET`, `MICROSOFT_CLIENT_ID`, `_SECRET`, `MICROSOFT_TENANT`); generate push keys with `npm run vapid:generate --workspace @aven/api` and set `VAPID_*`; for the desktop and mobile apps, obtain the Apple Developer account, signing certificates, store listings and the Play Store account.
- **Why:** calendar sync, push and installers were tested against stand-ins only; there are no signing certificates.
- **Verify:** connect a real Google and Outlook calendar and see an event sync both ways; receive a push on a real device; install a signed build.

### 17. Several API instances (only if you scale out)
- **Do:** keep to one API instance until the storage sweep, calendar sync, retention and push loops claim their work safely (Agent 1's documented gap); if you must scale, follow `OPERATIONS-RUNBOOKS.md` 5.
- **Why:** several instances duplicate those loops.
- **Verify:** the job health in `/health/ready` shows one run per interval per instance and no duplicate emails or pushes.

## When all of the above is done

Ask for the certification to be regenerated on the deployed commit. A status of PRODUCTION-READY needs every applicable row in it to be V, or C with an owner-approved reason.
