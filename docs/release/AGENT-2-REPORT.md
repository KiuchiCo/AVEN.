# Agent 2 report: cybersecurity, privacy and governance (also the security and privacy audit)

Worktree base `a2b91b5` confirmed. Database `aven_integration_a2` (created, migrated, used for every integration run). Ports 3420/4420 were not needed (no browser run). Nothing committed. No schema change, no migration, no new dependency, no translation keys added (`a2-*.ts` untouched).

## 1. Work completed

1. **Pulse leak closed.** Intake, the meetings list, meeting records, follow-ups and task blockers in a Pulse briefing are now filtered by what the reader may see. A Manager outside a team-only project no longer sees its Intake titles, meetings, meeting-record follow-ups or blocker task titles in PERSONAL, TEAM or WORKSPACE briefings. A second bug found on the way: the PERSONAL meetings query spread `visibleEventWhere` and a second `OR` into one object, so the second `OR` replaced the private-calendar-event filter. It is now an `AND` list.
2. **Visibility matrix.** One table-driven integration test seeds every entity type that can belong to a team-only project, then calls 82 reader routes as a Manager, a Member and a Guest outside the project and asserts the marker appears nowhere in any response. It also fails when a model with a `projectId` or a new workspace GET route is not listed.
3. **Whiteboard link probe closed (W-1).** A whiteboard card could point at a team-only task or project the author cannot see (server only checked the workspace). Now such a link is "not found" for people outside the project; cards already on the board are not re-checked, so saving someone else's board still works.
4. **Account export and deletion cover newer tables (A-1).** Deletion now also removes native push device tokens, personal memory, Pulse preferences, feedback and digests, work preferences, schedule plans, focus sessions, command history, study progress, dashboard home, message reactions and AI runs. The data export now carries the person's own memory, Pulse settings, work preferences, plans, focus sessions, command history, AI runs and counts (never device tokens). A schema-scan test fails when a new model with a per-person column is not classified.
5. **CSRF on the cookie route (C-1).** `POST /api/active-workspace` (web) now requires a same-origin `Origin` header like `PUT /api/experience`; both share `app/api/same-origin.ts`, which also stops `Origin: null` from causing a 500.
6. Audit of the remaining step 3 surfaces (table in section 9). Everything not listed as a finding was reviewed and found sound.

## 2. Files and systems changed

- `apps/api/src/pulse/pulse.service.ts` (the fix; Agent 4 must not touch the query filtering)
- `apps/api/src/whiteboards/whiteboards.service.ts`
- `apps/api/src/auth/account.service.ts`
- `apps/web/app/api/same-origin.ts` (new), `apps/web/app/api/active-workspace/route.ts`, `apps/web/app/api/experience/route.ts`
- New tests: `apps/api/test/integration/pulse-privacy.test.mjs`, `visibility-matrix.test.mjs`, `account-coverage.test.mjs`; `apps/web/tests/same-origin.test.mjs`
- Migrations: none (window `20261222…` unused). New routes: none.

## 3. Tests executed (rerun commands)

```
# once per shell: INTEGRATION_DATABASE_URL = the .env URL with the database name swapped to aven_integration_a2
cd apps/api && DATABASE_URL=$INTEGRATION_DATABASE_URL npx prisma migrate deploy
INTEGRATION_DATABASE_URL=... npm run build
INTEGRATION_DATABASE_URL=... node --test test/integration/pulse-privacy.test.mjs
INTEGRATION_DATABASE_URL=... node --test test/integration/visibility-matrix.test.mjs
INTEGRATION_DATABASE_URL=... node --test test/integration/account-coverage.test.mjs test/integration/account.test.mjs
INTEGRATION_DATABASE_URL=... node --test test/integration/cross-system-privacy.test.mjs test/integration/auth-coverage.test.mjs test/integration/security-sweep.test.mjs test/integration/remediation-security.test.mjs test/integration/hidden-links.test.mjs test/integration/isolation.test.mjs test/integration/permissions.test.mjs test/integration/phase11-permissions.test.mjs
INTEGRATION_DATABASE_URL=... node --test --test-concurrency=2 test/integration/*.test.mjs   # whole suite
cd apps/api && npm test          # API unit
cd apps/web && npm test          # web unit (includes same-origin.test.mjs)
```

## 4. Test results (seen)

- Pulse test against the **unfixed** query (HEAD copy of `pulse.service.ts`): 6 failed, 1 passed (the positive control). Against the fix: 7 of 7 pass.
- Visibility matrix: 92 of 92 pass (after the seed titles were corrected, see section 7).
- Account coverage: 3 of 3 pass, plus the existing `account.test.mjs` 3 of 3.
- Whole integration suite on `aven_integration_a2`: **462 tests, 462 pass, 0 fail** (baseline 360 plus 102 new).
- API unit: 420 of 420. Web unit: 226 of 226 (225 plus 1).
- Typecheck was clean for the web app (`npx tsc --noEmit`) and the API (`tsc -p tsconfig.build.json`). Not run: lint; no browser specs; the new whiteboard assertion was not run against the unfixed code.

## 5. Outstanding problems

- **P-1 (medium, now fixed, see section 10):** Documents, Knowledge items and calendar events that carry a team-only `projectId` are readable by everyone in the workspace; only the project and task link is stripped (`unlinkHidden`). Universal Command and Memory hide such documents and knowledge entirely, so the product is inconsistent. Owner or Agent 3 must pick one rule. The matrix test documents the current behaviour (those seeds carry neutral titles and only the project name is asserted hidden).
- **P-2 (low):** Pulse failed-run insights name workflows to everyone in a lead scope. Workflows are workspace-wide objects, not project-bound, so no project data is shown.
- **P-3 (low):** Stored Pulse digests keep insight titles; if a person later loses access to a team-only project, the old digest `history` still shows titles they saw while they had access. Retention is an owner decision.
- **P-4 (low):** `workflows.service.ts:107` checks only that a trigger task is in the workspace, not that the author can see it (existence probe of a hidden task id by a workflow author). Not changed (workflows are Agent 4's area); id-guessing needs a UUID.
- **P-5:** Decisions are workspace-visible by design; a decision's own title that names a hidden project is the author's choice.

## 6. Dependencies on other agents or the owner

- Agent 3: P-1 (documents, knowledge, events of a team-only project). Agent 4: P-4; do not change the Pulse query filters. Agent 5: no site wording changed; the security page may mention that a team-only project's Intake, meetings and follow-ups stay out of Pulse briefings.
- Owner: privacy and retention policy for P-3; moderator and admin allowlists must be set in the production environment (`EXPERIENCE_ADMIN_IDS`, `MARKETPLACE_MODERATOR_EMAILS`).

## 7. Risks

- The matrix proves absence of the marker in the listed responses for seeded data. It cannot prove the absence of leaks through data it does not seed (agent memory, mission runs, learning packs, uploaded file bodies, notifications emails). Those are reviewed by reading code only.
- During the matrix work the first run flagged documents, knowledge, events and echoed search text; those were design (P-1) or echo of the person's own query, not new leaks. Queries now use a partial token (`ZQXSEC`) so an echo cannot be mistaken for a leak.
- `REVIEWED` in the matrix (49 routes) was classified by route name and a code skim, not by seeded data; the report is the place where that is stated.
- Deleting `AgentRun` rows on account deletion also removes the run history of team runs that person started.

## 8. Remaining tasks

Not done (see evidence table): live Stripe replay window test at HTTP level, upload fuzzing, header/CSP assertions on a production build, an AI prompt-injection test with a stub provider, API-key revocation on role loss (read, existing coverage unchecked), browser XSS payload run, and a per-route IDOR sweep of the 49 reviewed routes. Also free for taking: P-1 fix once a rule is chosen.

## 9. Evidence table

Findings (id, severity, reproduce, fix, test):

| Id | Severity | Reproduce | Fix | Test |
|---|---|---|---|---|
| PULSE-1 | High (privacy) | Manager outside a TEAM project requests `/pulse?scope=TEAM` or `WORKSPACE`: Intake titles, project meetings, meeting-record follow-ups and blocker task titles of the project appear | Filter by `ctx.hidden` in the queries and drop hidden rows in the map; blockers use `visibleTaskWhere` | `pulse-privacy.test.mjs` (fails 6 of 7 on old code) |
| PULSE-2 | Medium | PERSONAL meetings: the `OR` of the personal branch overwrote `visibleEventWhere`, so another person's private calendar event attached to a project the reader belongs to could appear | `AND: [visibleEventWhere, …]` | `pulse-privacy.test.mjs`, `cross-system-privacy.test.mjs` (existing, pass); no dedicated old-code failure shown for this one |
| WB-1 | Low | POST a whiteboard with a card entity of a hidden task: 201 vs 400 reveals it exists | Members/visibility check in `assertEntities` | `visibility-matrix.test.mjs` whiteboard test (not run on old code) |
| ACC-1 | Medium (privacy/GDPR) | Delete account: native push tokens, personal memory, Pulse data, plans, focus, command history, study state, AI runs remained; export omitted them | Added to `deleteAccount` and `exportData` | `account-coverage.test.mjs` |
| CSRF-1 | Low | Cross-site form POST to `/api/active-workspace` changes the active workspace cookie | Same-origin check | `apps/web/tests/same-origin.test.mjs` |

Requirement checklist:

| Requirement | Status | Proof |
|---|---|---|
| Pulse leak closed, test fails on old code | Completed and independently verified (I ran old and new) | `pulse-privacy.test.mjs` |
| Pulse: every list checked (meetings, follow-ups, decisions, knowledge, runs, approvals, memory) | Completed and independently verified for tasks, projects, events, meeting records, captures, knowledge; decisions, runs, approvals, memory reviewed (P-2, P-5), approvals are own-only, memory counts only | pulse test and code review |
| Visibility table and table-driven test | Completed and independently verified | `visibility-matrix.test.mjs` (ENTITIES, CONSUMERS, REVIEWED, schema and route scans) |
| One shared helper | Not completed (three mechanisms remain; no duplication removed safely) | n/a |
| Visibility in Search, semantic, Graph, Command, Planner, Memory, Mission, Governance, Analytics, Dashboards, Activity, notifications inbox, exports (`audit/export`, `governance/export`), Marketplace listings | Completed and independently verified for seeded entities | matrix |
| AI tools (permission-aware), agent teams | Reviewed only (code uses `visibleTaskWhere`/`visibleProjectWhere`; no stub-provider run) | `ai/ai.service.ts` |
| Public API | Reviewed only: hashed keys, revoked or non-admin creator gives 401, read-only, paged; existing `auth-coverage` covers guards | `productivity/public-api.ts` |
| Access control all five roles per module | Not completed (existing `permissions`, `phase11-permissions`, `security-sweep` pass; no new five-role sweep written) | whole suite green |
| IDOR on `:id` routes | Partly tested: 20 id routes in the matrix for outsiders; 49 other routes reviewed by name only | matrix |
| SQL injection | Reviewed only: every raw query is a tagged template or `Prisma.sql`; `Prisma.raw` only receives hard-coded aliases; ILIKE input escaped | grep of all `$queryRaw` sites |
| Stored XSS | Reviewed only: React escaping; the three `dangerouslySetInnerHTML` sites are KaTeX (`trust:false`), Mermaid (`strict`) and JSON-LD escaped; links pass `safeHref` on server and client; nonce CSP | `block-views.tsx`, `export/inline.ts` |
| CSRF on cookie routes | Completed and independently verified (unit); cookie route fixed | `same-origin.test.mjs` |
| Webhook authentication, replay, SSRF | Reviewed only plus existing tests: Stripe signature and event-id dedupe, incoming workflow tokens hashed, outgoing private addresses refused | `billing.test.mjs`, `webhook.test.mjs`, `phase3-systems.test.mjs` |
| File upload and download | Reviewed only: content sniffing, attachments gated by `reachable()`; library files are workspace-visible by design | `files.service.ts`, `files.test.mjs` |
| Public share links | Reviewed only: hashed token, expiry, revoke, rate limit | `sharing.service.ts`, `sharing.test.mjs` |
| API-key revocation when creator loses role | Reviewed only (checked on every call) | `public-api.ts` `authenticate` |
| AI prompt injection | Not done (no stub-provider injection test written) | n/a |
| Account deletion and export cover all tables | Completed and independently verified | `account-coverage.test.mjs` |
| Log and API-response leaks | Not completed (no scan beyond the matrix) | n/a |
| CSP and security headers | Reviewed only (`next.config.ts`, `proxy.ts`); no check against a running production build | n/a |
| Platform-admin allowlists | Reviewed only: `EXPERIENCE_ADMIN_IDS` matches Clerk subject ids; marketplace moderators match the stored email, which the sign-in code only sets from a verified primary email, so an unverified address cannot be used | `experience.service.ts`, `auth.service.ts`, `marketplace.service.ts` |
| Findings table, checklist, rerun commands | Completed (this file) | this file |

Unfixable or owner-dependent: P-1 (decision), P-3 (retention policy), production allowlist values, error-tracking DSN (out of scope).

---

## 10. Second round (orchestrator decisions applied)

**Decision (a) done: team-only means hidden for documents, Knowledge items, calendar events and files.**
- New `apps/api/src/productivity/project-link.guard.ts` (`ProjectLinkGuard`, after `ClerkAuthGuard`) answers "not found" for any `:documentId`, `:itemId` or `:eventId` route when the item belongs to a team-only project the caller is outside. Wired into the documents, Knowledge, calendar, freshness, sharing, export and document-intelligence controllers (one line each).
- List and read filters (`visibleTaskWhere`, same shape as for tasks) added to: documents list, calendar list, search (documents, Knowledge, events), Knowledge list/tags/links, dashboard recents, intelligence briefing, document folder counts, favourites, semantic search results, Knowledge review, the assistant's `get_document` tool and document questions, file attachments. Graph Knowledge nodes now carry their `projectId`. Files attached to a hidden task or project are hidden from library lists, search, download and versions.
- NOTE for Agent 3 and the orchestrator: I already edited the search service in `productivity.service.ts` (the three added `visibleTaskWhere` terms in `search`). Agent 3 should keep them when doing the decisions list. I did not touch the decisions list.
- Tests: `visibility-matrix.test.mjs` now seeds hidden documents, Knowledge, events, files, a decision linked to a hidden project and a workflow run on a hidden task, and calls 111 checks as Manager, Member and Guest (mutating routes must answer 403 or 404). Against the code before this round, 12 of the earlier matrix checks failed exactly on these titles (seen once, before the fix).
- Known small residue (low, P-7): the activity line "uploaded <file name>" is written at upload time, before the file is attached to a hidden task, so the file name can appear in the activity feed.

**Decision (b) done:** `workflows.service.ts` manual run now checks the trigger task with `visibleTaskWhere`. Test in `a2-security.test.mjs`; reverting the one line makes it fail (seen).

**Decision (c): owner retention decision, not built.** Pulse digests keep the insight titles of the day they were made (`PulseDigest.insights`). Options for the owner: (1) keep as is (history of what the person saw); (2) delete a person's digests for a project when they leave it; (3) store only counts and keys, never titles (history then shows counts only); (4) keep titles for 30 days and then drop them. Whichever is chosen, deleting an account already removes all digests.

**Decision (d):** no shared helper, no refactor. `ProjectLinkGuard` is additive and reuses `visibleTaskWhere`.

**1. Whiteboard link assertion on unfixed code: verified.** With the committed `whiteboards.service.ts` the test failed ("outsider TASK": the probe returned 201), with the fix it passes.

**2. REVIEWED routes:** the 49 are now an explicit map with a reason each in `visibility-matrix.test.mjs`; where the route can carry project material it is exercised with seeded data (ids for task, capture, meeting, memory, client space, document, Knowledge item, event, file, decision, workflow). Routes that are workspace-wide objects or hold no project data keep a written reason. A new route that is in neither list fails the test.

**3. Five roles plus an outsider:** `a2-security.test.mjs`, 16 sensitive routes (audit, governance, API keys, Pulse scopes, billing permissions, writes, reads). Result: all pass. Finding P-6 (low): `GET /members/management` lists pending invitation emails to every role including Guest; test records it as "any member". Owner or Agent 3 to decide whether invitees' emails should be admin-only.

**4. Prompt injection: verified** (`ai-injection.test.mjs`, stub model). A visible task title tells a fully compliant model to read the document of a team-only project and create a task. Result: the model's request for the hidden document returns "not found", the string from the hidden project never reaches any model request (checked on the raw requests), the injected `create_task` becomes a proposal and no task is created. Control: the project member's search does return the hidden text to the model, so the check can fail. Existing `ai.test.mjs` already covers injection through a document and through web search results.

**5. Log leaks: one finding fixed (LOG-1, medium).** Workflow webhook tokens (`/hooks/workflows/<token>`) and portal invitation tokens (`/portal/invites/<token>`) were written to request logs; `redactPath` now covers them. Test captures real log output while sending tokens, an emailed search query, bodies, a bearer header and a query-string token and asserts none appears (fails on the old redaction, seen). The audit and governance exports hold no raw API key, hash or token field (asserted).

**6. Security headers on a production build: verified.** `next build --webpack` succeeded (exit 0), `next start -p 3420` served `/` with `Content-Security-Policy` (nonce plus strict-dynamic, no unsafe-inline or unsafe-eval for scripts, `object-src 'none'`, `base-uri`, `form-action`, `frame-ancestors 'self'`), `Strict-Transport-Security max-age=15552000`, `X-Frame-Options SAMEORIGIN`, `X-Content-Type-Options nosniff`, `Referrer-Policy strict-origin-when-cross-origin`, `Permissions-Policy`. A cross-origin POST to `/api/active-workspace` returned 403. Two limits: the CSP has no `default-src` or `style-src` (a documented shortcut, low), and the build I tested used the local `.env`, so its `connect-src` names `http://localhost:4000`; production values are the owner's. The API's headers come from `common/security-headers.ts` (not re-tested here). The server was stopped afterwards.

**7. Concrete SQLi, XSS, upload, share-link, webhook tests:** new in `a2-security.test.mjs`: hostile search strings (quotes, comment markers, wildcards, backslash, markup) across search, tasks, Knowledge and documents all answer without error and the tasks table is intact; stored markup stays text; Stripe webhook refuses a wrong secret, a correctly signed stale request (replay) and a missing signature. Already covered by existing tests (read, not rewritten): upload type sniffing and active-content handling (`files.test.mjs`), share link hashing, expiry, revoke and guess limits (`sharing.test.mjs`, `share-export.test.mjs`), incoming workflow tokens (`phase3-systems.test.mjs`), outgoing SSRF (`test/webhook.test.mjs`), Stripe event de-duplication (`billing.test.mjs`). Info (P-8): a `%` typed in search acts as a wildcard (Prisma `contains` does not escape it); this changes matching only, not access.

**Account export gaps (Agent 3's list): closed.** The export now also carries the person's whiteboards, decisions they created or own, meetings they recorded, Intake they submitted, checklist items they wrote, study review count, personal memory, Pulse settings, work preferences, plans, focus sessions, command history, AI runs and counts. Meetings and Intake in a team-only project the person is outside of are left out. Left out for stated reasons: calendar events and database records (no author is recorded, so they cannot be attributed to one person; the export says so in a `notIncluded` field), other people's words, device tokens and secrets. A schema-scan test fails when a model with `createdById`, `authorId` or `submitterId` is neither exported nor given a reason.

### Numbers seen in this round

- Integration suite on `aven_integration_a2`: 506 tests, 506 pass, 0 fail (earlier round: 462). API unit 420/420, web unit 226/226, web `tsc --noEmit` and API typecheck clean.
- New or changed tests: `visibility-matrix.test.mjs` (111 checks), `a2-security.test.mjs` (22), `ai-injection.test.mjs` (2), `account-coverage.test.mjs` (4).
- Rerun: `INTEGRATION_DATABASE_URL=... node --test test/integration/{pulse-privacy,visibility-matrix,a2-security,ai-injection,account-coverage,account}.test.mjs` from `apps/api` after `npm run build`.

### Updated evidence rows

| Requirement | Status |
|---|---|
| Documents, Knowledge, events hidden for outsiders (lists, reads, search, links, exports, AI) | Completed and independently verified (matrix); decisions list and search service filter handed to Agent 3 (my search terms stay) |
| Files attached to hidden tasks or projects hidden | Completed; verified by the matrix, not run against the old file code |
| Workflow trigger-task visibility | Completed and independently verified (fails on old code) |
| Whiteboard link probe | Completed and independently verified (fails on old code) |
| Five-role sweep | Completed and independently verified for 16 routes; not every module |
| Prompt injection with workspace content | Completed and independently verified with a stub model; no live model run |
| Log and error leaks | Completed and independently verified (one finding fixed) |
| Security headers, production build | Completed and independently verified (web); API headers reviewed only |
| SQLi, XSS, webhooks, upload, share links | Completed and independently verified through new tests plus the existing ones named above; no browser XSS payload run |
| Account export and deletion coverage | Completed and independently verified |
| Shared visibility helper | Not done by decision |
| Owner actions | Retention choice for Pulse digests (above); set `EXPERIENCE_ADMIN_IDS` and `MARKETPLACE_MODERATOR_EMAILS` in production; decide P-6 (invitee emails) and P-7 (file names in the activity feed); production CSP `connect-src` follows `NEXT_PUBLIC_API_BASE_URL` and the Clerk key of the production build |

## 11. Third round

**P-6 fixed (completed and verified).** `GET /members/management` now returns pending invitations only to Owners and Administrators (`workspace-invitations.service.ts`, `list()`); every other role gets an empty list. New test in `a2-security.test.mjs` creates an invitation and checks all five roles (only owner and administrator see the address) and that an outsider is refused.

**P-7 fixed (completed and verified).** `hiddenIdsFor` now also returns file ids attached to hidden tasks or projects, so the "uploaded <file>" activity line is not shown for them. The matrix seeds a file named with the secret token and checks `/activity` and `GET /files/:id`.

**Old-code proof for file hiding (verified).** With the file filters reverted, 4 matrix checks fail; with the fix they pass.

**P-8** left to Agent 3 as instructed.

**CSP (completed; verified in a real browser on a production build, Chromium only).** Added `default-src 'self'`, `style-src 'self' 'unsafe-inline'`, `font-src 'self' data:`, `media-src 'self' blob:`. Scripts keep the nonce with strict-dynamic, no `unsafe-inline`, and `unsafe-eval` appears nowhere in the production policy (unit test asserts this). `connect-src` is derived from `NEXT_PUBLIC_API_BASE_URL` only. Why styles keep `unsafe-inline`: Next.js and the component libraries emit inline style attributes; a style nonce cannot cover attributes. Residual: style injection stays possible, script injection does not.
Browser run (`E2E_WEB_PROD=1`, ports 3420/4420, one worker, CSP enforced, no `bypassCSP`): 5 public pages (`/`, `/pricing`, `/help`, `/faq`, `/sign-in`) pass with zero violations; signed in, 12 of 13 screens (workspace home, tasks, projects and a project, documents and a document, whiteboards and a board, messages, files, search, Help) pass with zero CSP violations, no script executed, no dialog, no sideways overflow. Other signed-in specs use `bypassCSP: true`, so CSP was never exercised there.

**Browser XSS test (completed, one layout finding open).** Payload (img onerror, script, svg onload, javascript: link) stored in project name, task title and description, comment, document title/blocks (including a `javascript:` bookmark), whiteboard name and stickies, message, file name. In the 12 passing screens nothing executed (`window.__xss` unset, no dialog). Screen 3 (the task page) fails on sideways overflow of 477 px: a long unbroken token of the hostile project/task text overflows the page. This is a layout bug, not script execution; NOT fixed, for Agent 5 (task page breadcrumb/title need `overflow-wrap:anywhere` or `min-width:0`). The cleanup test failed only because the seed ran in another worker after the retry; it is now skipped when ids are missing (the throwaway database is dropped anyway).

**Mutating-route sweep (completed and verified).** Every `Post/Patch/Put/Delete` route under `workspaces/:workspaceId` is found from the compiled controllers: 248 routes, each called as stranger and Guest (and as Manager on the 7 owner/admin routes). Result: stranger refused (404/403) on 245; Guest refused (403) on 191; 57 Guest-allowed routes are personal or dry-run actions (own favourites, settings, read markers, own conversations, previews, learning, requests); Manager refused on all 7 owner/administrator routes (invitations, role/ownership, API keys, AI policy, billing permissions, governance); 0 rate-limited. Rules come from the product's own member rules (Guest read-only, stranger gets not-found, owner/admin management), nothing invented.
Findings and contradictions:
- Low: 3 routes answer a stranger 400 (body validation) before the membership check: `POST /ai/conversations/:id/actions/:actionId`, `PATCH /activity/:id/read`, `POST /tasks/:id/collaboration/checklist/:id/move`. Nothing is read or written; known and allow-listed in the test. Fix: put the membership check first.
- `POST /planner/compare` answers a Guest 201: a computation with no stored result as far as read; classified read-like, owner to confirm.
- `POST /marketplace/:listingId` (moderation) sits outside workspace roles; it is staff-only through `MARKETPLACE_MODERATOR_EMAILS`.
- Routes were called with an empty body and a fixed id, so the sweep proves the role gate, not that every success path is correct for permitted roles.

### Numbers
- Integration suite on `aven_integration_a2`: 507 tests, 507 pass, 0 fail. API unit 420/420, web unit 226/226, API typecheck and web `tsc --noEmit` clean.
- Browser: 26 passed, 2 failed (screen 3 layout overflow, cleanup ordering), counting the pre-existing experience specs that ran first.

### Updated rows
| Requirement | Status |
|---|---|
| P-6 invitee emails | Completed and verified |
| P-7 file activity line | Completed and verified |
| CSP default-src and style-src | Completed; verified on a production build in Chromium; Safari and Firefox not checked |
| Browser XSS | Completed and verified for execution; one layout overflow open (Agent 5) |
| Five-role sweep, every mutating route | Completed and verified for 248 routes (role gate only) |

## 12. Fourth round

**Numbers:** integration 520/520 on `aven_integration_a2`, API unit 421/421, web unit 226/226, API and web typechecks clean. Browser (`E2E_WEB_PROD`, ports 3420/4420, one worker): 28 passed, 0 failed; screen 3 (task page) still overflows sideways by 477 px, recorded as a `known-failure` annotation in `a2-security-browser.spec.ts` (Agent 5), all other assertions on that screen still run.

**1. Validation before membership: fixed.** `POST /ai/conversations/:id/actions/:actionId`, `PATCH /activity/:id/read` and `POST .../checklist/:id/move` now check membership first. The allow-list is gone: the 248-route sweep shows stranger refused on 248 of 248 (was 245). Guest refused 191, Guest-allowed personal/dry-run 57, Manager refused on 7 of 7 owner/admin routes. `POST /planner/compare` stays allowed for Guests (pure computation on readable data), as decided.

**2. Privacy lifecycle (new `a2-lifecycle.test.mjs`, 6 tests, real counts).**
- Member removal: access ends on the next request (Clerk sessions are not consulted for membership; every request re-reads it); API keys 1 to 0 and the public API answers 401; the share link stops working (the row stays); calendar connections with stored tokens 1 to 0; push devices stay (device-level, the person's own) but workspace notifications are membership-derived. Workflows by a removed member fail with "owner no longer has permission" (code read, `workflow-runner.service.ts:110`).
- Leaving and hand-over: leaver is a stranger at once; new owner takes over, old owner becomes administrator, cannot delete the workspace.
- Workspace deletion: 80 tables with a `workspaceId` column scanned; 15 seeded rows in 9 tables before, 0 after; stored bytes removed.
- File queue: recycle bin keeps bytes; a failing storage leaves the key queued with attempts=1; the sweep then deletes the bytes and clears the queue.
- Retention sweep: 3 old system events and 1 old command run removed, tasks unchanged (4 removed in total).
- Audit trail holds no raw API key, key hash, file contents or task body.
- Account deletion: schema scan now covers every model with a relation to a user: 56 models, 26 deleted, 7 kept with a stated reason, 23 authored shared work kept under "Deleted user" (the user row is anonymised, never deleted, so no database cascade runs; this is why these stay).
- Survivors, by design or open: (a) shared work stays under "Deleted user"; (b) recycle-bin files are never purged automatically, only when emptied; (c) activity-feed messages embed display names as text ("removed Alice ...") and are not scrubbed on account deletion or removal (code read, not tested), owner decision; (d) request logs and error-monitoring copies live outside the database; (e) document share rows by a removed or deleted creator remain as unusable rows.

**3. Security configuration of apps/api.**
- CORS: origins are exact, validated and now cannot contain a wildcard host. Fixed gap: in production the localhost default silently applied when `WEB_ORIGIN` was unset and http origins were accepted while credentials are allowed; production now requires https origins (`api-environment.ts`, unit tests added; two proxy-trust tests updated).
- Cookies: the API sets none (bearer tokens). Web cookie `aven-workspace-id` is httpOnly, SameSite lax, secure in production. `aven-lang`, `aven-tz` and `aven-experience` are plain JS cookies without secrets (lax, secure on https for experience).
- Rate limits verified in the running app (`a2-config.test.mjs`, 6 tests): account export 10/min (14 calls: 10 ok, 4 refused), deletion attempts 5/min (8 calls: 5 answered, 3 refused), invitation token guessing 30/min (40 calls: 10 refused), share-link guessing (130 calls: 100 refused), each person counted separately. Strict routes are already on AI, export, upload, public API, billing, workflows webhooks and others (see `RateLimitGuard.strict` usages); no gap found.
- Size limits: a 5 MB JSON body gets 413 and stores nothing; a normal body works.
- Uploads: 8 hostile names (traversal, backslashes, absolute paths, null byte, encoded dots, reserved name, 400 characters): 2 accepted after cleaning, none keeps a separator or `..`; storage keys are generated; an executable and a page claiming to be text or an image are stored as `application/octet-stream` and downloaded as attachment with nosniff.
- SSRF: one guard (`workflows/webhook.ts`) for workflow webhooks and push delivery: address checked at connection time, exact resolved address used, no redirects, 64 KB response cap, tested in `test/webhook.test.mjs`. There is no link preview and no ICS-by-URL import; calendar and web search call fixed provider hosts.
- Webhooks: Stripe verified by signature with replay window (tests: no signature, wrong secret, one-hour-old replay, forged digest, foreign provider headers: all 400). There is no Clerk webhook in the API or web app, so nothing to verify.
- Public API: missing, malformed, unknown and SQL-shaped keys all answer 401 without detail.

**4. Privacy documentation truth check.** `docs/PRIVACY-DECISIONS.md` does not exist in this repository (nothing to compare; owner to say where it lives). Compared `apps/web/app/(site)/legal/privacy/page.tsx`, `security/page.tsx`, FAQ and Help against the code.
Fixed (clearly factual):
- privacy page, cookies: `aven-experience` and `aven-experience-preview` were missing, and the anonymous counted experience events; added (privacy `page.tsx`, cookie list).
- privacy page, calendars: said events sync "both ways"; sending events to the calendar is off unless the person turns it on; reworded.
- privacy page, deletion: now says shared content stays under "Deleted user", owned-alone workspaces are deleted with files, and Clerk sign-in is removed only on request. "Updated" date set to 7 December 2026.
- security page and Help (`teams-security-platforms.ts`, two places): Guests were described as seeing "the whole workspace"; team-only projects they are not on are hidden. Reworded.
- Help export article: the list of what the export includes was out of date; extended to the newer personal data classes.
Owner decisions (not edited):
- AI provider: the API can use Anthropic (`AI_PROVIDER`) and the router can use other models; all pages name only Google Gemini. Update if production uses anything else.
- Embeddings default to OpenAI's endpoint; the policy says "an embeddings service". Name the provider.
- File storage (S3-compatible option) and database hosting are not listed as services that hold content.
- Retention is not stated anywhere; code: system events 90 days, AI and agent runs 180, command history 90, Pulse digests 90, integration log 90; recycle bin never expires; activity feed and audit rows have no sweep.
- Other sharing paths the pages do not mention: client spaces appear on the security page but not the privacy page; public API keys; marketplace listings (the security page says nothing is shared between workspaces).
- Tavily receives a model-composed query that can contain workspace words (policy says "only the search query", which is literally true).
- Stated claims verified true: invitations 7 days, client-space invitations 14 days, AI cannot delete, share or change permissions, approvals undoable 7 days, no analytics packages in the web app.

### Updated rows
| Requirement | Status |
|---|---|
| Validation-before-membership routes | Completed and verified |
| Privacy lifecycle (removal, hand-over, workspace delete, file queue, retention, audit content) | Completed and verified with counts; survivors listed above |
| API security configuration | Completed and verified; one production CORS gap fixed |
| Privacy documentation | Factual fixes done; policy items are owner decisions; PRIVACY-DECISIONS.md not found |

## 13. Final phase (integrated tree)

Setup note: the integrated tree is `/Users/Business/AVEN./AVEN./.claude/worktrees/integration`. My sandbox could read it and run its code but not write to it or run git there, so every file below was written in my worktree (`agent-aaaa433bae349e2c2`) and run against the integrated code with `A2_HARNESS` / `A2_ROOT` (new tests accept those two variables; without them they use their own tree). The orchestrator needs to copy the files listed at the end.

**1. Re-run on the integrated tree.** Database `aven_integration_a2` migrated from the integrated tree. Integration suite (one worker): 692 tests, 687 pass, 5 fail, none in my area: `a6-malformed` (hostile bodies on every mutating route: NUL byte and lone surrogate characters give 500 on about 25 routes, e.g. `POST /api-keys`, `/documents/:id/comments`, `/captures`, `/whiteboards`, `/session/workspaces`; Agent 6 owns this, it is a robustness defect not a leak), `calendar-two-way` (delete answered 500), `document-live` (timed out waiting for a live event; the machine was heavily loaded), `job-lease` x2 (Agent 1). API unit 457/457, web unit 236/236, web typecheck clean. The conflict resolution in `api-environment.test.mjs` and `proxy-trust.test.mjs` is faithful: the production https-only origin rule, the wildcard-host rejection and the https `WEB_ORIGIN` in the production fixtures are all present.

**2. Mission Control run output (rule designed by me, implemented by Agent 4).** Rule sent to Agent 4: a run is visible only to people who can still see everything it touched; a run touching nothing is for its starter and owners/administrators; evaluated at read time, never stored; the same filter for anything built from runs. Agent 4 implemented it (`mission/run-privacy.ts`, `hiddenRunIds`) and suggested I apply it to the account export; done in `auth/account.service.ts`. My adversarial tests (`a2-runs.test.mjs`, 6 tests) pass against Agent 4's worktree build: starter removed from the project team (gone from list, read, overview; returns when re-added), starter downgraded to Guest or removed from the workspace, a workspace-wide run that links a hidden task by id in a step or by quoting its title (hidden whole; unrelated runs stay), pause/resume/cancel of a hidden run (404), the person's own account export (run output left out while hidden), search and consumers (run text is not searchable; a static scan shows only `mission/`, `governance/` and `team-runner` read run rows). Gaps found: none in Agent 4's implementation. Run on the integrated tree after Agent 4's merge: 5 of 6 pass (revoked starter, Guest/removed member, hidden-task link, controls, consumers); the 6th (account export) fails only at "after losing access it is not" because the integrated `account.service.ts` still exports run output unfiltered. My patch for it (`/private/tmp/claude-502/s/850386693794/scratchpad/a2-final.patch`, also in my worktree) makes all 6 pass there (verified in my worktree build). Needs applying.

**3. Cross-workspace isolation (`a2-isolation.test.mjs`, 7 tests, integrated tree).** 391 workspace routes (every method) found in the compiled controllers. Workspace A's person against B's workspace id: 389 refused with 403/404, 2 skipped on purpose (leaving, deleting the workspace itself), 0 other answers, 0 leaks of B's marker, 0 server errors. A's person in A's own workspace with B's ids: 0 leaks, B's rows unchanged (counts compared), 209 refused, 92 validation-refused, 83 answered without B data (lists and id-less routes); the 4 answers of 5xx are the payment provider not being configured in tests (3 billing routes) and the channels live stream timing out because it is A's own stream. Also: B's file by id in both workspaces (download, versions) never reaches A; A's public API key reads only A's data whatever B ids are asked for and is not a sign-in; B's share link shows only its own document, other B documents are 404 through it, revocation works and A cannot revoke B's link; another account cannot use B's workspace invitation; a client-space of B shows nothing to A (spaces, documents, files) and invitation tokens work only for the invited address. Live streams: a stranger is refused before a stream opens (no timeouts, all 389 answers are immediate refusals).

**4. CSP on the integrated production build (completed for the tested list; verified).** Integrated tree, production build, ports 3420/4420, one worker, CSP enforced (no `bypassCSP`): 28 passed, 0 failed, 0 skipped. That is the 5 public pages (`/`, `/pricing`, `/help`, `/faq`, `/sign-in`), the hostile-content seed, all 13 signed-in screens (workspace home, tasks, a task, projects, a project, documents, a document, whiteboards, a board, messages, files, search, Help) with zero policy violations in the console and in `securitypolicyviolation` events, no script executed, no dialog, no sideways overflow, plus the cleanup test and the experience specs. The task-page overflow I reported earlier (477 px) no longer occurs on the integrated tree (Agent 5's fix), so the known-failure exception is no longer needed. I extended the public-page list to 16 website pages (about, contact, security, features, product, integrations, enterprise, teams, demos, privacy, terms) in `a2-security-browser.spec.ts` in my worktree; that extension was NOT run (the integrated tree still has the 5-page list). Safari and Firefox: unverified (Chromium only).

**5. Read routes by role and assistant tools (`a2-reads.test.mjs`, 2 tests, integrated tree).** 139 read routes x 7 roles (owner, administrator, manager, member, guest, team member, stranger) = 973 calls with team-only content seeded under a secret word (project, task, comment, document, knowledge item, event): the secret reached owner (15 routes), administrator (15) and the team member (16), and no one else (0 leaks); the stranger was refused on every route (0 answered); 0 server errors. The assistant (stub model, real tools) driven with the hidden ids by a member outside the team called `list_projects`, `list_tasks`, `search_workspace`, `get_document` and `get_context`: nothing of the project reached the model; the same probe as a team member does get it, so the test is not vacuous. File URLs: covered in section 3 and in the earlier visibility matrix.

**6. Production-like logs (Agent 1's stack: containers `aven-sim-api-1`, `aven-sim-web-1`, JSON lines).** I sent unauthenticated requests carrying unique sentinels in every place a secret could ride: share, invitation, workflow-webhook and portal tokens in the path; an email and a token in the query; a fake bearer header, a fake API key, a fake Stripe signature; a body with a password-like field; a contact-form message with an email. Result: 0 of 11 sentinels appear in the API log (548 lines), the web log or the error/email fake's received file; log lines use route patterns (`/shared/documents/:token`). A scan of the full container logs found no JWT-shaped strings, no `sk_`/`whsec_`/`pk_live`, no authorization or password text and no email addresses. Limit: no signed-in traffic was driven through that stack (needs a Clerk test user and was not asked of Agent 1), so authenticated request logging is covered by my earlier unit and integration tests, not by this scan.

**7. Privacy owner list, what I closed.** (a) Share links of a removed, departed or deleted person are now deleted, not left as unusable rows (`workspace-invitations.service.ts`, `account.service.ts`). (b) On account deletion the person's name is replaced by "Deleted user" in membership notes of the activity feed (`entityType MEMBER` rows they appear in); test: notes naming the person 1 to 0, share rows 0. (c) The account export no longer includes run output they cannot see. Still owner decisions, exactly: say where the privacy decisions document lives (`docs/PRIVACY-DECISIONS.md` does not exist); name the AI provider(s) in production on the privacy and security pages (Gemini only is named today); name the embeddings provider (default OpenAI endpoint) and the file-storage and hosting providers; state retention periods (code today: system events 90, command history 90, Pulse digests 90, integration log 90, AI/agent runs 180 days; recycle bin never expires; activity feed and audit rows have no sweep) and decide whether the recycle bin should expire; add client spaces, API keys and marketplace listings to the "who can see your content" wording; decide whether activity notes written by other people that quote a person's name in free text (for example task titles) should be scrubbed.

### Final classification
| Item | Status |
|---|---|
| Re-run on integrated tree | Verified; 5 failures belong to Agents 1 and 6 (listed) |
| Run-output privacy rule and tests | Completed; 5 of 6 verified on the integrated tree, the export test needs the account.service patch applied |
| Cross-workspace isolation | Completed and verified on the integrated tree (391 routes, 7 tests) |
| CSP on the integrated build | Verified (28 passed, 0 violations); Safari/Firefox unverified; 16-page website extension written, not run |
| Read routes by role, AI tool access | Completed and verified (973 calls, 0 leaks) |
| Production log scan | Verified for unauthenticated and token-bearing traffic; authenticated traffic not scanned (blocked: needs a Clerk test user on Agent 1's stack) |
| Privacy owner list | Three items closed; the rest are exact owner decisions above |

### Files to copy into the integrated tree (all in my worktree, same relative paths)
`apps/api/src/auth/account.service.ts`, `apps/api/src/productivity/workspace-invitations.service.ts`, `apps/api/src/mission/run-privacy.ts` (identical to Agent 4's), `apps/api/test/integration/{a2-isolation,a2-reads,a2-runs,a2-lifecycle,a2-config}.test.mjs`, `apps/api/test/integration/{account-coverage,a2-security}.test.mjs`, `apps/web/e2e/tests/a2-security-browser.spec.ts`, `docs/release/AGENT-2-REPORT.md`.

## 14. Director items (CSP test, spec cleanup, task-page overflow)

**D-A6-7, CSP style-src.** Decision: keep `style-src 'self' 'unsafe-inline'`, tighten the test. Facts: React, Next and the document editor set `style=""` attributes, and a nonce or hash cannot cover style attributes, so removing `unsafe-inline` from style-src breaks the app; before my round-3 change no style-src existed at all (styles were unrestricted), so this is a net tightening. The trade-off: injected CSS can restyle or exfiltrate through CSS selectors, but cannot run script; script-src (nonce + strict-dynamic, no unsafe-inline, no unsafe-eval in production) is what stops XSS. `public.spec.ts` now asserts on the script-src directive only (present, no `unsafe-inline`, no `unsafe-eval`) plus `object-src 'none'` and `frame-ancestors 'self'`. Not verified: Safari and Firefox.

**D-A6-8, cleanup.** The cleanup test now finds what the seed made by its marker (`window.__xss=1`) through the list routes instead of ids held in one worker, so it also works after a failed screen or a restarted worker (the old version was skipped whenever a screen failed, which is how projects were left behind). It deletes whiteboards, documents, tasks, projects, files (and purges them) and channel messages, then asserts none remain. `a2-security-browser.spec.ts` is the only a2 browser spec.

**Screen 3 overflow.** `/workspace/tasks/<id>` overflowed sideways by 477 px (allowed 1) with the hostile seed text. Measured in the real page: the right-hand `aside.task-detail__side` was 320 px wide but its implicit grid column grew to 831 px around the quick-action fields, then (after fixing that) an auto column in `section.attachments-panel` grew to 797 px around the hostile file name in its select. Both are missing `minmax(0, 1fr)` columns in the task-page layout: a layout defect in Agent 5's area, not a security defect. It also failed in my own worktree and passed in an earlier integrated run, so it comes and goes with the build. Tiny CSS fix in `apps/web/app/globals.css` (task-detail grid column, header min-width and wrap, side column, attachments panel, dependencies panel); Agent 5 may prefer to put the same rules in `design-system.css`.

**Result.** Full `a2-security-browser.spec.ts` on my ports (3420/4420, production build, one worker, global lock): 38 passed, 0 failed, 0 skipped, including all 13 screens and the cleanup test (which asserts nothing it created is left). `public.spec.ts` (all 14 tests including the script-policy one) passed in the earlier run with the new assertion (51 passed with the a2 spec, only screen 3 failing then).
