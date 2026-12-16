# AVEN. security review, December 2026

A defensive review and hardening pass on the monorepo, done to protect people's private data. Branch `worktree-agent-a720556c6b4df4dde`, on top of `main` at `4f41063` with the unreleased branch `hidden-files-and-privacy` merged in (team-only file leaks, account-deletion email cleanup, billing read throttle).

This review does not make the service "hack proof", and nobody can honestly promise that. It lists what was checked, what was found and fixed, what is still open, and what could not be checked.

## Scope and method

- **Code read:** the API (`apps/api/src`: auth guard, rate limiter, every public or signed-out controller, sharing, invitations, portal, public API keys, workflow webhooks, push, files and storage, exports, the error filter and logging, environment checks); the web app's server-side code (`proxy.ts`, `csp.ts`, `next.config.ts`, the `/api` route handlers, server components that call the API, the service worker); the desktop shell (`apps/desktop/src`); the mobile shell config; CI, Dockerfiles, compose files and the nginx example.
- **Earlier work was not redone.** Agents 2 and 6 had already covered a lot (`docs/release/AGENT-2-REPORT.md`, `AGENT-6-REPORT.md`): the cross-workspace route sweep (391 routes), the five-role sweep, the visibility matrix, hostile input (2,597 requests), stored XSS in a browser, the CSP on a production build, account export and deletion coverage, Stripe webhook replay, invitation and share-token guessing limits, and log contents. Those tests still pass (see Results); this review looked for what they did not cover.
- **Tests only against local code.** Abuse ("brute force") was tested with request loops against the integration harness (`apps/api/test/integration/harness.mjs`), which runs the real API on a throwaway local database that I created and dropped myself. Nothing outside this machine was probed. The only outside requests were `npm ci` (package registry, to install the worktree) and `npm audit`.
- **Each finding confirmed before fixing:** a test that failed on the old code, or, where that wasn't practical, an exact code path. Each fix has its own commit.

Note on the harness: `boot()` does not install `main.ts`'s security headers, global rate limiter, trust-proxy setting or CORS. Tests that need those set them up themselves (for example `test/proxy-trust.test.mjs` and `test/hardening.test.mjs`); the harness was left as it is.

## Findings

| Id | Severity | Area | Status | Commit |
|---|---|---|---|---|
| SR-1 | Medium | Abuse / availability: server-side calls counted every visitor as the web server | Fixed (needs `API_INTERNAL_URL` in production) | `99eec63` |
| SR-2 | Medium | Abuse / cost: unlimited workspaces per person, each with its own AI credits and storage | Fixed (cap 20; the number is an owner decision) | `5186b2e`, `967d3f2` |
| SR-3 | Low-Medium | Abuse: IPv6 clients could rotate addresses for fresh rate-limit allowances | Fixed | `5ecb251` |
| SR-4 | Low | Outbound calls: webhooks and pushes had only an idle timeout | Fixed | `9b45631` |
| SR-5 | Low | Deployment example: nginx without rate limits, with tokens in access logs and a 1-hour read timeout everywhere | Fixed (example not run through `nginx -t`) | `9f1fd0f` |
| SR-6 | Low | Supply chain: `semver` ReDoS advisory (moderate) via `electron-updater` in the desktop app | Open: owner (HARDENING "Needs the owner" 7) | none |
| SR-7 | Low | Desktop and mobile shells let any Clerk development tenant's pages load inside the app window | Open: recommendation | none |
| SR-8 | Info | Wrong public API keys are only slowed by the global per-address limit, not the stricter per-key one | Open: accepted (192-bit keys) | none |

### SR-1: server-side API calls made every visitor look like the web server (Medium, fixed)

- **Where:** `apps/web/app/workspace/layout.tsx` (sign-in bootstrap), `apps/web/app/shared/[token]/page.tsx` (shared links), `apps/web/app/experience/server.ts` and `apps/web/app/api/experience/route.ts` (website choices). All of them call the API from the Next server.
- **Problem:** the API's per-address protections are keyed by `request.ip`. In the documented deployment (nginx overwrites `X-Forwarded-For` with the connecting address), those calls arrive as the web server's address. Consequences:
  - The share-link miss lockout (30 wrong links in 10 minutes per address, `sharing.service.ts`) applied to all visitors at once. A few dozen bad `/shared/...` page loads from one person made every share link answer "too many attempts" for everyone for ten minutes, and this could be repeated.
  - The 120-per-minute limit on shared documents became a site-wide cap.
  - Nest runs global guards before route guards, so the global limiter never knows the user and always counts per address. The bootstrap of every signed-in page load for all users shared one budget of 600 per minute.
- **Confirmed by:** reading the request path end to end: no visitor address is forwarded, nginx overwrites the header, and the limiter and miss counter use `request.ip`. No end-to-end test of the proxied topology was possible here (no nginx).
- **Fix:** a small server-only helper (`apps/web/app/server-api.ts`). Server-side calls use `API_INTERNAL_URL` (a private address straight to the API) when it is set, and send the visitor's address as `X-Forwarded-For`. That is the last entry of the header the web server received: the proxy writes or appends it, and Next only fills it in when it is missing. Entries further left come from the client and are ignored, the same one-hop rule the API applies. With `TRUST_PROXY=1` the API trusts exactly that one hop, so it counts visitors again. `.env.production.example` and the compose example set `API_INTERNAL_URL=http://api:4000/api/v1`, and the nginx example exempts internal callers from its own zones. Unit test: `apps/web/tests/server-api.test.mjs`. Behaviour is unchanged when `API_INTERNAL_URL` is not set.
- **Remaining:** this depends on the web and API ports not being reachable except through the proxy (HARDENING §1). Without `API_INTERNAL_URL` in production the problem stays.

### SR-2: one person could create workspaces without limit (Medium, fixed)

- **Where:** `AuthService.createWorkspace` (`apps/api/src/auth/auth.service.ts`).
- **Problem:** the monthly AI credits and the storage quota are per workspace (`billing/plans.ts`, `systems/ai-budget.service.ts`), and creating workspaces had no limit. One free account could multiply both without end: direct AI-provider cost and disk use.
- **Confirmed by:** `apps/api/test/integration/security-review.test.mjs`. On the old code, 25 creations in a row all returned 201.
- **Fix:** a person may own at most 20 non-personal workspaces (`MAX_OWNED_WORKSPACES`). The count runs under a per-person advisory lock, so parallel requests cannot get past the cap. The 21st attempt gets 403 with a plain message. Workspaces handed over to someone else stop counting.
- **Remaining:** several accounts, or deleting and recreating workspaces, still multiply free credits. Pooling free AI credits per person, and the number 20 itself, are owner decisions (HARDENING "Needs the owner" 3).

### SR-3: rate limits counted single IPv6 addresses (Low-Medium, fixed)

- **Where:** `clientAddress` in `apps/api/src/common/rate-limit.guard.ts`, and the share-link miss counter.
- **Problem:** one IPv6 host usually controls a whole /64 (2^64 addresses). Counting each address on its own meant a fresh allowance for every request on the signed-out routes (share links, invitations, contact form, webhook tokens).
- **Confirmed by:** a new test in `apps/api/test/proxy-trust.test.mjs`. On the old code, a third address in the same /64 was not refused.
- **Fix:** `clientNetwork()` counts IPv6 per /64. IPv4 and IPv4-mapped addresses are counted as before.

### SR-4: outgoing webhooks had no overall time limit (Low, fixed)

- **Where:** `sendWebhook` in `apps/api/src/workflows/webhook.ts` (used by workflow webhook steps and browser push).
- **Problem:** the `timeout` option only fires on an idle socket. A receiving server that trickled a byte every few seconds kept the call open indefinitely and held a runner slot.
- **Confirmed by:** a new test in `apps/api/test/webhook.test.mjs`: a server dripping a byte every 50 ms was still connected after 3 s with a 300 ms limit.
- **Fix:** a total deadline of `timeoutMs` per call. The time-out is marked as worth retrying, like the existing one.

### SR-5: deployment example (Low, fixed in the example)

- **Problem in `deploy/nginx.example.conf`:** no request or connection limits. The default `combined` access log records full request lines, so secret share, invitation and webhook paths and query strings would be logged. `proxy_read_timeout 3600s` applied to every API path. The 64 MB body limit applied to every API path. Dotfiles and source maps were not blocked.
- **Fix:** see `docs/security/HARDENING.md` §2. Per-address zones are tuned so they do not undercut the API's own design (live typing, share images, streams). A masked log format replaces the default. Timeouts and body sizes are set per path, and internal callers are exempt. The compose example also drops all Linux capabilities.
- **Not verified:** no nginx binary was available, and pulling one would be an outside request. Run `nginx -t` before use.

### SR-6: `semver` advisory in the desktop updater (Low, open)

`npm audit --omit=dev` reports 2 moderate issues, both GHSA-rfgr-cjwv-66j6 (ReDoS in `semver` range parsing), reached only through `electron-updater` in `apps/desktop`. It parses version strings from AVEN.'s own update feed, so an attacker would need to control that feed. `npm audit fix --force` would downgrade `electron-updater` (a breaking change), so it was not run. An `overrides` entry is suggested for the next desktop release. No high or critical issues.

### SR-7: Clerk development hosts allowed in the app shells (Low, open)

`apps/desktop/src/rules.cjs` and `apps/mobile/capacitor.config.ts` let `*.clerk.accounts.dev` (and `*.clerk.com`) load inside the app window. That includes any other party's Clerk development tenant, which could host a convincing sign-in page in AVEN.'s own window (phishing). The shells are otherwise locked down: sandboxed renderer, context isolation, no Node, navigation and pop-up allow-lists, permission allow-list, and IPC only from the shell's own pages. Recommendation: for production builds, allow only the production Clerk domain (`AVEN_ALLOWED_HOSTS` plus dropping the wildcard defaults). Not changed, because it needs the owner's production Clerk domain and a signed rebuild to verify.

### SR-8: public API key guessing (Info, accepted)

`ApiKeyGuard` runs before the route's strict limiter and refuses bad keys itself, so wrong keys only count against the global 600 per minute per address (per /64 for IPv6). Keys carry 192 random bits, are stored as SHA-256 hashes, and every failure gives the same answer (`a2-config` test), so guessing is not practical. Left as it is.

## Checked and found sound (no change)

- **Clerk token verification** (`clerk-auth.guard.ts`): signature with JWT key or secret, issuer, authorized parties (the web origins), expiry and not-before (library defaults), and pending session status refused. Production refuses to start without issuer and key. A stolen session token works until it expires (Clerk default 60 s). Live streams re-verify through their maximum lifetime and membership re-checks. Unverified primary emails are refused at bootstrap; the profile cache only keeps verified profiles, for 5 minutes.
- **Tokens:** share links, workspace invitations and client-space invitations use 256-bit random tokens; workflow webhooks and API keys use 192 bits. All are stored only as SHA-256 hashes, with uniform "not found" answers and per-address limits. The share miss lockout locks even valid links during a lockout. Request logs and error reports mask the secret path segments and never record query strings or bodies.
- **SSRF:** workflow webhooks and push use one connector. It checks the resolved address at connection time and pins it (DNS-rebinding safe), refuses private, loopback, link-local, metadata, CGNAT, NAT64, 6to4 and Teredo ranges, IPv4-mapped forms and literal IPs, follows no redirects, and caps responses at 64 KB. Production refuses `WORKFLOW_ALLOW_PRIVATE_WEBHOOKS`. Calendar sync calls only fixed provider hosts; AI, Stripe, email and error reporting use environment-set URLs; web search calls the search API only and fetches no result pages. There are no link previews and no iCal import by URL.
- **Injection:** every raw SQL call is a tagged template or `Prisma.sql`; the two `Prisma.raw` uses take hard-coded aliases. The only subprocess (OCR) uses `spawn` without a shell, with a validated language argument and a fixed environment. No mass assignment of request bodies into Prisma `data`. No deep merge of user JSON. The regexes run on user text were reviewed and the suspicious ones timed (no catastrophic backtracking found). Audit CSV cells starting with `= + - @`, tab or CR are neutralised. The contact form refuses line breaks in single-line fields and goes through a JSON email API (no SMTP headers).
- **Files:** storage keys are generated (`workspaceId/uuid`) and the local driver refuses any path outside its root. Types come from content sniffing. Only PNG, JPEG, GIF, WebP, PDF and plain text are ever inline; everything else, including SVG and HTML, downloads as `application/octet-stream`, with `nosniff`, a sandboxing CSP and `no-store`. Share-link images are limited to the four raster types and to images that document actually uses. Size and quota are enforced by the API.
- **Browser:** nonce-based `script-src` with `strict-dynamic` and no `unsafe-inline` or `unsafe-eval` in production. `frame-ancestors 'self'`, `object-src 'none'`, `base-uri`/`form-action 'self'`. The API answers with `default-src 'none'`, `X-Frame-Options: DENY`, `no-referrer`, `no-store` and HSTS in production. CORS is limited to the web origins. The cookie-setting and token-forwarding web routes check same-origin. The active-workspace cookie is `httpOnly`, `sameSite=lax` and `secure` in production. The service worker caches only the offline page, and notification clicks only open same-origin pages. Known exception: `style-src 'unsafe-inline'` (documented in `csp.ts`).
- **Abuse limits:** strict limits on AI, exports, deletion, invitations, uploads, contact and telemetry. A per-person cap on live streams and assistant runs. AI credits are reserved under a per-workspace lock. JSON bodies are limited to 4 MB.
- **Secrets and data exposure:** the error filter never returns stack traces, SQL or database messages. `node scripts/secret-scan.mjs history`: 237,986 added lines scanned, no findings. `.dockerignore` excludes `.env*`, `.git` and `node_modules`; images run as `node`. Calendar tokens are encrypted with AES-256-GCM and a re-encryption script exists. Account export and deletion coverage is tested (`account-coverage`, `a1-account-delete-tx`, plus the merged branch).
- **CI:** `permissions: contents: read`, actions pinned to commits, `persist-credentials: false`, `npm audit --audit-level=high`, `npm audit signatures`, and the history secret scan.
- **Compose:** development Postgres binds to `127.0.0.1` only; the production example publishes no database port.

## Results (exact counts, this branch)

| Check | Result |
|---|---|
| Baseline before any change: API integration suite, fresh database | 722 passed, 0 failed |
| `npm run typecheck` (all workspaces) | passed |
| `npm run lint` (all workspaces) | passed, no problems |
| `npm test` | collab 13, api 464, desktop 8, mobile 4, web 247: 736 passed, 0 failed |
| Web component tests (`npx vitest run --testTimeout=30000`) | 15 files, 88 tests passed |
| API integration suite on a new database (`aven_sec_final`, at `4c7c819`) | 723 passed, 0 failed (722 earlier tests plus 1 new) |
| Browser suite (`E2E_WEB_PROD=1`, ports 3700/4700, one worker, at `4c7c819`, no Clerk key) | 199 passed, 188 skipped (signed-in), 0 failed |
| `npm audit --omit=dev` | 2 moderate (SR-6), 0 high, 0 critical |
| `node scripts/secret-scan.mjs history` | 237,986 lines, no findings |

Tests that failed on the old code and pass now: `test/webhook.test.mjs` (trickling peer), `test/proxy-trust.test.mjs` (IPv6 /64), `test/integration/security-review.test.mjs` (workspace cap). New tests for new behaviour: `apps/web/tests/server-api.test.mjs`.

After these runs, two commits changed code: `84ef6c1` (the visitor-address helper now takes the last forwarded entry) and the documentation commits. `84ef6c1` changes one pure function, and its unit test passes along with web typecheck and lint for the changed files. The browser and integration suites were not rerun for it.

## Not checked, or only partly

- **The deployed topology:** nginx, a CDN, TLS and the internal API URL were never run together (no nginx and no host). SR-1's fix is covered by a unit test and by reading the code, not by an end-to-end run.
- **Signed-in browser flows:** the browser suite ran without a Clerk key or test user (creating one would contact Clerk, which this review excluded). Its 188 signed-in tests were skipped, including the workspace bootstrap path changed in SR-1. The shared-document pages, which also changed in SR-1, did run and passed. The API side of every flow is covered by the integration suite.
- **Live third parties:** Clerk production settings, Stripe, email, AI providers, Google and Microsoft calendar, APNs and web push were not exercised; stand-ins only.
- **AI prompt contents:** not re-audited beyond Agent 2's stub-provider injection and visibility tests. What personal data goes to the model provider is governed by the same visibility rules as the rest of the app, but the provider's own retention is a policy question for the owner.
- **Every id-only update after a scoped read:** about 160 `update/delete({ where: { id } })` sites exist. They were spot-checked, and the cross-workspace sweeps cover them through the URL, but not every request body field that carries an id was traced by hand.
- **Desktop and mobile:** reviewed by reading only. No Electron binary (install scripts were skipped) and no simulator run.
- **Safari and Firefox:** not run.

## Residual risk (honest summary)

The codebase showed consistent care: tenancy and visibility checks, hashed secrets, an SSRF-safe connector, strict file serving and a nonce CSP. Earlier tests prove much of this. The weaknesses found here were about **abuse and deployment shape** rather than direct data leaks: per-address limits defeated by the proxy topology (SR-1) and by IPv6 (SR-3), unlimited free resources (SR-2), and slow outbound peers (SR-4). These are fixed in code. SR-1 also needs `API_INTERNAL_URL` set when deploying.

The biggest remaining risks are outside the code:
- production configuration (Clerk settings, `TRUST_PROXY`, `API_INTERNAL_URL`, closed ports, database network rules);
- multi-account abuse of free AI credits;
- the in-app Clerk host allow-list in the shells;
- that the hardened nginx file has not yet been validated.

See `docs/security/HARDENING.md` for the operator checklist and the owner-only items.

## Re-running

```
# unit tests (API + web)
npm test
# component tests
cd apps/web && npx vitest run --testTimeout=30000
# integration, on a fresh local database you create (see docs/release/AGENT-2-REPORT.md for the URL form)
cd apps/api && npm run build && INTEGRATION_DATABASE_URL=... node --test --test-concurrency=1 --test-timeout=300000 test/integration/*.test.mjs
# focused: this review's tests
node --test test/webhook.test.mjs test/proxy-trust.test.mjs
INTEGRATION_DATABASE_URL=... node --test test/integration/security-review.test.mjs
cd ../web && node --experimental-strip-types --test tests/server-api.test.mjs
```
