# Security audit and hardening

Date: 2026-11-29. Scope: the whole repository at `2867a93` plus the changes below (uncommitted).

Environment: local development only.
- Integration tests run against an isolated test database (`aven_integration`) with stand-ins for Stripe and the AI provider.
- Nothing was deployed, no real payment was made, and no credential was rotated or printed.

## Executive summary

AVEN. already had strong, layered controls from earlier hardening phases:
- **Authentication:** Clerk tokens are verified on the server.
- **Workspace isolation:** one membership check, applied on every workspace route.
- **Guests:** blocked from every route that changes data.
- **Billing:** pricing and entitlements are decided on the server, and webhooks are signed and deduplicated.
- **Uploads:** file types are sniffed from the content and downloads are sandboxed.
- **Outbound requests:** SSRF-safe webhooks.
- **Browser:** a strict nonce-based CSP.
- **AI:** cannot change anything without a person's approval.

This audit found **no critical or high-severity vulnerability**. It found and fixed:
- three medium issues (a late billing event could reactivate a cancelled plan, AI credits could be overspent with parallel requests, and one AI policy switch didn't cover every AI path);
- two low issues.

It also added an automated sweep that calls **every** API route as an outsider holding real record IDs from another workspace. That sweep found no cross-workspace leak.

AVEN. is not "fully secure", and some things cannot be checked from the code. See [Limitations](#limitations) and [Recommendations](#recommendations).

## Architecture and trust boundaries

| Boundary | How it is enforced |
| --- | --- |
| Browser → API | Bearer token from Clerk, verified on every request (`ClerkAuthGuard`: signature, issuer, allowed origins; pending sessions refused). Cookies are not used for API auth, so CSRF does not apply to the API. CORS allows only `WEB_ORIGIN`. |
| User → workspace | `requireWorkspaceMember` resolves the identity, requires membership (404 for non-members), and refuses guests on writes. Every service starts with it. |
| Member → team-only project | `visibleProjectWhere` / `hiddenLinksFor` keep team-only projects, their tasks, and links to them out of reads, search, feeds and AI tools. |
| Owner/admin → privileged actions | Roles are read from `workspace_members` on the server. There is no client-supplied role. Billing, roles, the AI policy and workspace settings require owner or administrator. |
| Outside person → client space | Not a workspace member. `/api/v1/portal/*` checks an accepted, unrevoked place in an open space on every request, and serves only the listed items still in the project. |
| Payment provider → API | `POST /billing/webhook`: HMAC-SHA256 signature with a 5-minute replay window. Each event ID is stored in the same transaction as its effect. Now also ordered (fix 1). |
| AI model → data | The model only gets tools from a fixed server list, narrowed by role and workspace policy. Reads go through the same visibility rules. Writes are proposals that a person approves; approval re-checks policy and staleness. |
| API → outside URLs | Only automation webhooks fetch user-supplied URLs. They require https, block private, link-local, metadata and IPv6-mapped ranges, pin the resolved address at connect time (no DNS rebinding), and follow no redirects. Every other outbound call goes to a fixed provider endpoint. |
| Uploads → browsers | Type is sniffed from content. Only PNG, JPEG, GIF, WebP, PDF and plain text are shown inline. Everything else (SVG, HTML) is a download. Downloads carry `Content-Security-Policy: sandbox` and `nosniff`. |

## Findings

### Fixed and verified

#### 1. A late subscription event could reactivate a cancelled plan — Medium
- **Component:** `apps/api/src/billing/billing.service.ts` (webhook `apply`).
- **Root cause:** events were deduplicated by ID but not ordered. Stripe retries failed deliveries for days and doesn't promise order.
- **Impact:** after cancelling, a retried older `customer.subscription.updated` (status active) would set the workspace back to ACTIVE. The workspace would keep paid features without paying. Exploiting it needs a delivery failure, not an attacker action, but the financial effect is real.
- **Remediation:**
  - new column `subscriptions.providerEventAt` (migration `20261213170000_billing_event_order`) records the creation time of the newest applied event;
  - an older event for that subscription is recorded as processed but changes nothing;
  - covers `checkout.session.completed` and all `customer.subscription.*` events.
- **Verification:** regression test "a late, older subscription event never brings back a cancelled plan" in `test/integration/billing.test.mjs`. Billing suite 13/13.

#### 2. AI credits could be overspent with parallel requests — Medium
- **Component:** `apps/api/src/ai/ai.controller.ts` (chat stream and writing assistant).
- **Root cause:** the monthly credit check happens before a run starts. The route allows 90 requests a minute per person, so many parallel requests could all pass the check with one credit left.
- **Impact:** AI provider spend well beyond the plan's allowance (each run can take up to 6 model steps).
- **Remediation:** `RunSlots` (`src/ai/run-slots.ts`) allows at most 2 concurrent AI runs per person and 6 per workspace. Further requests get 429 until one finishes. Slots are released on success, error, or the client disconnecting.
- **Verification:** unit test `test/run-slots.test.mjs`. AI integration tests still pass.
- **Remaining:** the limit is counted per API instance. With several instances the bound multiplies by the instance count.

#### 3. The AI "read workspace content" switch didn't cover the writing assistant or meeting extraction — Medium
- **Component:** `AiService.assist`, used by document writing actions and meetings' "Find with AI".
- **Root cause:** the policy check was only in the chat tool path.
- **Impact:** an administrator who turned the switch off would still have document text and meeting notes sent to the AI provider. The control did less than it said.
- **Remediation:**
  - `assist` refuses with 403 when the switch is off;
  - the switch's description in the app now names these uses, in all four languages.
- **Verification:** assertion added to `test/integration/approvals.test.mjs` (policy test).

#### 4. Decision list filter: unchecked type, and confirmation of team-only links — Low
- **Component:** `DecisionsService.list` (`GET /decisions?targetType=&targetId=`).
- **Root cause:** `targetType` was passed to the database unchecked, and the filter didn't apply team-only visibility.
- **Impact:**
  - an unknown type caused a 500;
  - a member could confirm which decisions link to a team-only project or task they are outside (decision titles are workspace-wide by design, but the link itself wasn't meant to be visible).
- **Remediation:** the type is checked against the allowed list (400 otherwise). Filtering by a hidden target returns an empty list.
- **Verification:** new test in `test/integration/decisions.test.mjs`.

#### 5. API responses had no cache directive — Low
- **Component:** `apps/api/src/common/security-headers.ts`.
- **Impact:** a browser or misconfigured shared cache could keep private workspace JSON.
- **Remediation:** every API response now defaults to `Cache-Control: private, no-store`. Routes that stream or serve files set their own, which already were no-store or no-cache.
- **Verification:** `test/hardening.test.mjs`.

### Checked with no vulnerability found

- **Tenant isolation, all routes:** new `test/integration/security-sweep.test.mjs`.
  - It creates real records of every major type in workspace A (project, task, milestone, document, event, database and record, knowledge, workflow, file, AI conversation, decision and link, meeting, capture, client space, synced block, member).
  - An outsider then calls **every** registered workspace route, using both their own workspace ID and A's, with A's record IDs.
  - Result: no route succeeded, and A's records were unchanged with no activity by the outsider. The one apparent hit (`PUT /synced-blocks/:id`) was creating a new block in the outsider's own workspace; a block from A is refused (now part of the test).
- **Anonymous and guest access:** the existing route audit (`auth-coverage.test.mjs`) passes. Every route except the documented public ones answers 401 without sign-in, and guests are refused on every write route, including all new client-space routes.
- **Raw SQL:** 23 raw queries, all tagged templates (parameterised). There is no `$queryRawUnsafe` or `$executeRawUnsafe`. Dynamic sort keys in database views are allow-listed.
- **XSS:**
  - React escaping throughout;
  - the only HTML injection points are the theme and time-zone scripts (static, with a nonce), JSON-LD (escaped), KaTeX (`trust: false`) and Mermaid (`securityLevel: 'strict'`, which diagrams cannot override);
  - user links pass through `safeHref` on the server or client, and knowledge source URLs must be http(s);
  - strict CSP: per-request nonce, `strict-dynamic`, no `unsafe-inline` scripts, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`.
- **Payments:**
  - the plan is chosen from a server allow-list, and Enterprise can't be bought;
  - the Stripe price is checked against the displayed amount, currency and interval before checkout;
  - seats are counted on the server;
  - the plan comes from configured price IDs;
  - customer mismatches are ignored;
  - only owners can open checkout or the billing portal.
- **Webhooks:** signature with constant-time compare, a 5-minute replay window, and idempotency by event ID (concurrent duplicates hit a unique key).
- **Quotas and races:**
  - storage quota is checked under a per-workspace advisory lock;
  - member limits are checked and the invite saved in one step;
  - capture, client-space requests and offline document creates are idempotent;
  - approving an AI proposal claims it under a row lock (covered by `limits-race`, `concurrency`, `ai` and `approvals` tests).
- **Uploads:** content sniffing, a size limit before and during streaming, a quota, random storage keys, no user-controlled paths, and downloads that are attachments with a sandbox CSP.
- **SSRF:** as described under trust boundaries; no other user-controlled fetch exists.
- **Secrets:**
  - git history and tracked files scanned for Stripe, AWS, Google, Anthropic, Resend, Tavily, GitHub and Slack key patterns, and private keys. The only matches are a validation message, AWS's published documentation example key, and fake values in a log-redaction test;
  - `.env` and `.env.*` are git-ignored, with only `.env.example` tracked;
  - browser-exposed variables are just the API address, Clerk's publishable key and two sign-in paths;
  - production source maps are off;
  - logs redact tokens and connection strings (`observability.test.mjs`);
  - the metrics endpoint needs a token, compared in constant time.
- **Dependencies:** `npm audit --omit=dev` reports 0 known vulnerabilities.
- **CI:** actions pinned to commit SHAs, explicit `permissions`, no `pull_request_target`.
- **AI:**
  - the model only sees tools from the fixed list (custom agents can't add others);
  - guests get no write tools;
  - read tools apply the same visibility rules;
  - web results are labelled as untrusted data, and non-http links are dropped;
  - writes are proposals that need a person, with re-checks at approval;
  - prompt-injection tests (`ai.test.mjs`) show hostile document or web text can at most create a proposal.
- **Web server routes:** the web app has no server actions. Its one route handler (`/api/active-workspace`) only sets a preference cookie (HttpOnly, SameSite=Lax), and the API still checks membership.

### Informational

- **Team-only projects:** they hide the project, its tasks and links to them, but **documents filed in a team-only project are readable by every workspace member** (only the project name is hidden). This is the documented design; treat team-only as "hide the plan", not "secret documents". The AI follows the same rule.
- **Per-instance limits:** rate limits and the new AI run slots count per API instance unless `RATE_LIMIT_STORE=postgres`. Set it in production if more than one instance runs.
- **Clerk:** Clerk's `__session` cookie is readable by page scripts (Clerk's design). The strict CSP is the main defence against stealing it via XSS.
- **No suspension state:** there is no account "suspended" state. Access ends when a member is removed (checked on every request, and live streams re-check). Deleting an account removes the user row.
- **Synced blocks:** writing a synced block checks the workspace and then upserts. The tiny gap between the two can't be exploited in practice, because block IDs are random and created by the owner's client.

## Remediation implemented

| Change | Files |
| --- | --- |
| Ordered billing events | `billing.service.ts`, `schema.prisma`, migration `20261213170000_billing_event_order` |
| Concurrent AI run limits | `src/ai/run-slots.ts`, `ai.controller.ts` |
| AI policy covers assist and meeting AI | `ai.service.ts`, i18n `ap.p.allowReadHint` (4 languages) |
| Decision filter validation and visibility | `decisions.service.ts` |
| `Cache-Control: private, no-store` default | `security-headers.ts` |
| Route-wide isolation sweep | `test/integration/security-sweep.test.mjs` |

**Setup:** run `cd apps/api && npx prisma migrate deploy`. The one new migration is already applied to the local and integration databases. There are no new environment variables.

## Testing

| Check | Result |
| --- | --- |
| API unit and integration tests (all files, including the new sweep and regression tests) | 627 / 627 pass (the full run passed 623; the sweep's setup used a fixed id an earlier run had taken, was fixed to use a fresh id, and its 4 tests then passed) |
| API typecheck | pass |
| Web lint, typecheck | pass |
| Web unit tests | 206 / 206 pass |
| `npm audit --omit=dev` | 0 vulnerabilities |
| Secret scan (files and history) | no real credentials |

## Limitations

- **Clerk configuration** isn't in the code, so I couldn't check it: MFA requirement, password policy, bot protection, session lifetime, email-verification enforcement and allowed redirect URLs. Review these in the Clerk dashboard.
- **No live services were tested:** Stripe (test stand-in only), the AI providers, email delivery, calendar providers and S3 storage.
- **The sweep's generic request bodies:** on some write routes, validation may reject a request (400) before the record lookup runs. A leak hidden behind validation would not show. The hand-written isolation, guest and module tests cover the main write paths.
- **Not done:** no malware scanning of uploads (no scanner is configured), no browser-based penetration testing, no load or denial-of-service testing, and no infrastructure review (no deployment exists yet).

## Recommendations (by risk)

1. **Before production:**
   - set `RATE_LIMIT_STORE=postgres` and `TRUST_PROXY` correctly;
   - review the Clerk dashboard settings listed above (enable MFA for owners and administrators, and bot protection);
   - use separate Stripe, Clerk and database credentials for production.
2. **Database access:** use a database role without superuser or DDL rights for the running API, and a separate one for migrations.
3. **Upload scanning:** add malware scanning (for example ClamAV or the storage provider's scanner) if files are shared with outside people through client spaces.
4. **Shared AI limits:** move AI run slots to the shared store when running more than one API instance.
5. **Team-only documents:** if teams expect them to be private, extend team-only visibility to documents (a product decision with data-model impact).

## Security status

The application's own controls are consistent and tested across authentication, workspace isolation, roles, billing, uploads, outbound requests, XSS, AI and the new client spaces. No open critical, high or medium issue is known after this pass. The main remaining exposure is configuration outside the code (Clerk, production infrastructure, multi-instance limits) and areas that weren't tested live. AVEN. should not be considered fully secure until those are reviewed and an external penetration test is done against a deployed staging environment.
