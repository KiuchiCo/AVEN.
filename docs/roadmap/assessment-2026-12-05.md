# AVEN. Master Roadmap: Current State Assessment

Read-only assessment, 5 December 2026. Nothing was changed, merged, committed or deployed.

**Evidence used:** the code on `main` (a50cd7a plus its uncommitted tree), the two worktrees (`phase-11`, `adaptive-experience`), `AVEN_GUIDE.txt`, `.github/workflows/ci.yml`, `docs/ai-router.md` (phase-11), `docs/adaptive-experience/ARCHITECTURE.md`, and NEXUS project notes #28, #29, #430, #689 and #690.
**Not re-run in this session:** the test suites. The latest counts come from NEXUS #28 (5 Dec, phase-11 merged with main): API unit 390, web unit 216, integration 334/335 then fixed, e2e 182/182 before the merge. They do not cover main's current uncommitted dashboard builder or the adaptive-experience work.

---

## Headline

The roadmap describes AVEN. as if most of it still has to be built. It doesn't. Some version of all nine capabilities in section 2 already exists: Pulse, Context Graph, Memory, predictive radar, scheduling, Mission Control, agent teams, Universal Command and adaptive automations. Most of them are on `main`. Stage 4 personalisation and the AI router with metered credits are written too, but only on unmerged branches.

So the gap is not missing features. It is:

1. **Three lines of unmerged work that overlap and collide** (section 1.3). This is the most urgent Stage 1 problem.
2. **Visibility rules are applied separately in each module.** Each intelligence module rebuilds the permission filter on its own, and the gaps come from there (section 5).
3. **Launch infrastructure has no owner decision yet:** hosting, backup schedule, error tracking, email domain, Clerk production and live Stripe.
4. **The ecosystem is shallow.** Google Calendar is the only third-party integration verified live, and there is no Android.

The recommended first milestone is consolidation, not new features (section 8).

---

## 1. Current State Assessment

### 1.1 Architecture overview

```
Browser · Electron desktop shell · Capacitor iOS/iPadOS shell
        │
apps/web  Next.js 16 App Router ── (site) public website · /workspace app · /portal client spaces
        │  REST JSON, Clerk session token
apps/api  NestJS 12 modular monolith, /api/v1, ~45 modules
        │  Prisma 7 (adapter-pg), 102 models, 89 migrations
PostgreSQL 17 ── also holds the job queues (SKIP LOCKED claims), rate-limit store and realtime fan-out
        │
Optional: Stripe · Gemini/Anthropic · Tavily · Resend · S3/R2 · embeddings · web push · Google/Microsoft calendar OAuth
packages/collab: operational transform for live document editing (shared by web and API)
```

- **Identity:** Clerk. `ClerkAuthGuard` → `memberContext` gives the workspace role and viewer.
- **Authorisation:** workspace roles (OWNER, ADMINISTRATOR, MANAGER, MEMBER, GUEST), plan entitlements (`EntitlementsService`) and per-workspace policies (`PermissionsService`).
- **AI:** provider-neutral `LLM_PROVIDER`. The model reads the workspace through tools and only proposes changes. Changes go through `ApprovalsService`, with an undo window. The `ActionRecord` table is the shared ledger of proposals.
- **Background work:** about 8 in-process runners (workflows, agent teams, calendar sync, storage sweep, push, email, learning, scenario), each with its own polling loop. Workflows and agent runs claim work with `SKIP LOCKED`.
- **Observability:** JSON logger, request context, metrics, error reporter with scrubbing, timeouts. Error tracking needs an external DSN, which is not configured.
- **CI:** migrations on an empty database, schema validation, npm audit and signatures, secret scan of the full history, lint, typecheck, unit, component, integration and browser tests.

### 1.2 Feature inventory (on `main`, c407680 + a50cd7a)

| Area | What exists |
|---|---|
| Core work | Projects and tasks (dependencies with cycle prevention, ready queue, milestones, Gantt, templates, bulk actions, CSV), documents (block editor, live co-editing, versions, PDF and Word export, offline drafts), databases (typed properties, relations, formulas, 7 views), calendar (recurrence, drag, ICS, Google and Outlook sync), messaging, files (quotas, S3, OCR), whiteboards, knowledge hub, search (trigram, plus semantic search on Pro and above) |
| Connected capabilities | Decisions with lifecycle, meeting records, project risk radar with snapshots, capture inbox, knowledge freshness, client portal, offline sync |
| Intelligence (c407680) | Pulse, Context Graph, Memory, scheduling and planner, workload, focus, document intelligence, scenarios, learning (flashcards, spaced repetition), dashboards, governance, integration hub registry, marketplace, Mission Control, agent teams, Universal Command, adaptive automations, AI budget |
| AI | Chat assistant with tools and citations, built-in and custom agents, approvals and undo, monthly credits, Tavily web research |
| Commercial | Free, Plus, Pro, Business and Enterprise plans enforced on the server; Stripe Checkout, customer portal and ordered, idempotent webhooks; seat pooling |
| Platforms | Web; Electron (unsigned builds); Capacitor iOS/iPadOS (push, app lock, scanning, deep links) |
| Website | Marketing site, feature pages, pricing, FAQ, Help Centre; app in 4 languages (website in English only) |

**How the intelligence systems work (checked in the code):**
- **Pulse** (`pulse.service.ts`) builds its briefing on request from real records using deterministic rules (`pulse-rules.ts`), with evidence keys. No model call.
- **Context Graph** (`graph-rules.ts`) shows only edges that come from a stored foreign key, a link row or an in-text link. Each edge names its `basis`. Every node passes `load()` → `allowed()`.
- **Universal Command** (`command-rules.ts`) matches 12 regular-expression intents, shows a preview, and runs after confirmation through existing services (`approvals.execute`, `scheduling.create`). Unrecognised text becomes a search.
- **Memory:** detection creates CANDIDATE rows only, with scopes PERSONAL, PROJECT, WORKSPACE and AGENT.

This matches the roadmap's rules: prefer deterministic logic, show sources, keep the user in control.

### 1.3 Work in flight (not on `origin/main`)

| Line | Where | Contents | State |
|---|---|---|---|
| A | `main`, 1 commit ahead of origin + dirty tree | a50cd7a More apps dock; **uncommitted dashboard builder** (migration `20261219090000_dashboard_builder`, `dashboard-builder/`, dash-* i18n, tests) | Dashboard copy last edited 15:30 |
| B | `phase-11` worktree | af6f1a7 Phase 11 (custom statuses, **public API keys** `20261219090000_public_api_keys`, whiteboards, moderation); a8ce942 is the same dock change under a **different SHA**; **uncommitted AI router and metered credits** (`20261220090000_ai_router`, `20261220100000_ai_call_tracking`, `router.ts`, `docs/ai-router.md`, cross-system privacy test) | Waiting for a clean regression run |
| C | `adaptive-experience` worktree | **Staged:** an older copy of the dashboard builder (09:26, differs from A in 5 files). **Untracked:** Stage 4 Experience Engine (`apps/api/src/experience/`, `20261220090000_adaptive_experience`, website "for you" preview, settings, e2e) | Unmerged |

**Collisions:**
- **Migration timestamps:** `20261219090000_dashboard_builder` (A, C) shares a timestamp with `_public_api_keys` (B). `20261220090000_ai_router` (B) shares one with `_adaptive_experience` (C). None of these is on origin, so they can be renamed safely. Any dev database that has already applied one of them needs a reset, or its `_prisma_migrations` rows corrected.
- **Shared files touched by more than one line:** `schema.prisma`, `ai.service.ts`, `dock.tsx`, `dock.css`, `more-apps.tsx`, the 4 base i18n files, `(site)/pricing/page.tsx`, `.env.example`, `dock.test.tsx`, `authenticated.spec.ts`.
- **Dashboard builder copies:** there are two. A's is newer. Merging C as it stands would overwrite A's later edits.
- **Build artifacts:** the changes to `next-env.d.ts` and `tsconfig.json` on main are probably what a production build rewrites (known gotcha, NEXUS #29). Restore them; don't commit them.

---

## 2. Six-Stage Capability Matrix

Status key: **V** = implemented and tested on main · **B** = built, only on an unmerged branch · **P** = partial · **N** = not built · **X** = needs an external service · **O** = needs an owner decision

| Stage | Capability | Status | Evidence / gap |
|---|---|---|---|
| 1 | API reliability, error states | V/P | `AllExceptionsFilter`, timeouts, consistent errors; no single job-health view |
| 1 | Background job reliability | P | About 8 separate pollers. Workflows and agents claim with SKIP LOCKED; others vary. No shared retry or dead-letter policy |
| 1 | Database integrity | V/P | 89 migrations, applied to an empty database in CI; cascade migrations exist. Migration collisions in flight (1.3) |
| 1 | Workspace isolation | V | `isolation`, `security-sweep`, `auth-coverage` and `remediation-security` integration suites |
| 1 | Cross-module visibility | P | Three mechanisms (`visible*Where`, `hiddenLinksFor`, inline filters). Suspected Pulse gap (section 5) |
| 1 | Audit logs | V | `audit` module |
| 1 | Secrets | V | Token encryption, secret scan in CI |
| 1 | Backups | P / O | `scripts/backup.sh` works and a restore was tested once. No schedule, no off-site copy, uploaded files not included |
| 1 | Monitoring | P / X | Code present; error tracking DSN not configured; no hosting |
| 1 | Responsive layouts | P | e2e checks 320, 390, 1024 and 1440. **375, 430, 768 and 1920 are not tested** |
| 1 | Integrations health | P | Calendar sync has retries and backoff; integration logs exist |
| 2 | Pulse | V | Deterministic, with evidence; daily and weekly scopes |
| 2 | Context Graph | V | Stored edges only, gated per node |
| 2 | Memory | V | Candidates, scopes, review |
| 2 | Predictive project intelligence | V/P | Radar snapshots and forecasts, scenarios. Accuracy has not been measured against outcomes |
| 2 | Smart scheduling | V | Planner drafts, workload; nothing is moved without acceptance |
| 2 | AI cost monitoring | B | Router, metered credits and per-call tracking are on phase-11 only |
| 3 | Universal Command | V/P | 12 regex intents. Multi-step natural-language plans such as "Help me reorganise my schedule" go to chat, not to a command plan |
| 3 | Mission Control and agent teams | V / B | Runs, cancellation, budgets are on main. Verified attempts and expert escalation are on phase-11 |
| 3 | Adaptive automations | V | Triggers, conditions, branches, delays, retries, versions, suggestions |
| 4 | Experience Engine, 6 profiles | B | adaptive-experience worktree, untracked. The browser evidence folder exists but has not been re-verified here |
| 5 | Google Calendar | V | Verified live (NEXUS) |
| 5 | Outlook Calendar | P | Code exists; **never verified live** |
| 5 | Slack, Teams, Drive, Dropbox, GitHub | N | Registry marks them `NOT_BUILT` |
| 5 | OneDrive, Google Workspace, M365 (beyond calendar) | N | Not present in the code |
| 5 | Public API | B | Read-only keys, phase-11 |
| 5 | iOS/iPadOS | P | Capacitor shell; no App Store release; no physical-device testing |
| 5 | Android | N | No `android/` platform |
| 5 | Desktop | P | Electron, unsigned |
| 5 | Offline | P | Documents and tasks only |
| 5 | Marketplace | P | First-party items; no creator publishing |
| 5 | Learning engine | V/P | Packs, cards, spaced repetition; quizzes and exams are limited |
| 6 | Billing (Stripe test mode) | V | Test checkout and webhook round trip are idempotent; live keys O |
| 6 | Credit accounting on the server | V / B | Allowances on main; reservations and ledger on phase-11 |
| 6 | Help Centre, legal pages | P / O | Legal pages need review (no entity, address or governing law) |
| 6 | Email delivery | X / O | Resend sandbox only; no domain or SPF/DKIM/DMARC |
| 6 | Hosting, DNS, TLS, rollback | O | Not chosen. The runbook exists in AVEN_GUIDE B1 and B2 |

---

## 3. AVEN. Intelligence Architecture Proposal

**What to keep:** the intelligence modules already run on the same records, through `memberContext`, and report into one ledger (`ActionRecord`), one budget (`AiBudgetService`) and one event log (`SystemEventsService`). Nothing needs rebuilding.

**What to add:** one shared **Workspace Context service**. It is not a new data store. Every intelligence consumer reads workspace entities through it, so visibility is decided in one place.

```
                         ┌──────────────── consumers ─────────────────┐
 Pulse · Graph · Command · Planner · Radar · Memory · AI tools · Agent teams · Exports
                         └───────────────────┬─────────────────────────┘
                                             │  readable(ctx, entity, where) / canSee(ctx, ref)
                         ┌───────────────────▼─────────────────────────┐
                         │ Workspace Context (new, thin, read-only)    │
                         │ - one visibility policy per entity type     │
                         │   (project, task, event, meeting, decision, │
                         │   knowledge, capture, document, record …)   │
                         │ - wraps visible*Where + hiddenLinksFor      │
                         │ - provenance tag: VERIFIED / USER / AI_SUGG │
                         │   / PREDICTION / CANDIDATE                  │
                         └───────────────────┬─────────────────────────┘
                                             │ Prisma (existing tables = source of truth)
 Writes ──► ApprovalsService.execute (existing) ──► domain services ──► ActionRecord ledger, undo
 Model calls ──► AI router ──► AiBudgetService.metered ──► provider   (phase-11 design)
 Jobs ──► existing runners; later one shared claim/retry helper
```

**Rules:**
1. **Reads** go through Workspace Context. A table test proves every entity type has a policy, and the cross-system privacy test runs against each consumer.
2. **Writes** go through `ApprovalsService`. This is already true for Command and AI. Agents never write with Prisma directly.
3. **Model calls** go through the router and meter. This is already designed on phase-11.
4. **Deterministic first:** Pulse, Graph, Command parsing and Experience resolution stay free of model calls.
5. **Personalisation:** the Experience Engine and the dashboard engine share only a profile read. This is already designed this way in adaptive-experience.

**API contracts:** no change for clients. The new service is internal. Its route-level effect is that some lists may return fewer items when a permission was previously too wide.

---

## 4. Shared Context and Data Architecture

- **Sources of truth (unchanged):** Task, Project, ProjectMilestone, Document, WorkspaceDatabase/DatabaseRecord, CalendarEvent, MeetingRecord, Decision, KnowledgeItem, CaptureItem, Workflow, WorkspaceMember.
- **Derived and cached:** GraphLink (manual links only), PulseDigest, RiskSnapshot, CommandRun, AgentRun, the ai_usage and call-tracking ledger, ExperienceProfile (C).
- **AI-originated data is held apart from facts:** MemoryItem (CANDIDATE → CONFIRMED), ActionRecord (PROPOSED → APPLIED → undone), document suggestions. None of these overwrites a record without approval.
- **Entity relationships:** see `schema.prisma`. The graph's `basis` field names the foreign key behind each edge. `graphify-out/graph.html` has a generated codebase graph.
- **Gap:** there is no common `provenance` vocabulary across these tables. Each uses its own status column. Section 3 proposes a read-side mapping, not a schema change.

---

## 5. Security and Permission Assessment

**Strong today:** Clerk token verification; workspace isolation suites; route isolation sweep; rate limiting backed by Postgres; SSRF-safe webhooks; encrypted calendar tokens; secret scan; approvals and undo for AI; per-run and per-person AI credit limits; owner-only administrator invites; private imported calendar events kept out of graph, Pulse, command and planner (phase-11 test).

**Findings (to verify with a test before ranking as defects):**

| # | Where | Concern | Severity if confirmed |
|---|---|---|---|
| S1 | `pulse.service.ts:96-99, 102` | At TEAM and WORKSPACE scope, Pulse reads decisions, meeting records, capture items and knowledge items with no project-visibility filter. These scopes are allowed for MANAGER. `visibleProjectWhere` bypasses only OWNER and ADMINISTRATOR, so a manager may see titles from team-only projects. `meetings.service.ts:61` filters the same rows with `hiddenLinksFor`; Pulse does not. | High (information disclosure) |
| S2 | Whole codebase | Three visibility mechanisms (`visible*Where`, `hiddenLinksFor`, inline `OR` clauses). Each new module chooses one. This is the structural cause of S1. | Medium (structural) |
| S3 | `scripts/backup.sh` | No schedule, no off-site copy, uploaded files not included | High for launch, owner decision |
| S4 | Platform admin (C) | Experience Engine adds an environment-variable allowlist for platform admins: a new privilege class. Review it before merging | Medium |
| S5 | Public API (B) | New external attack surface. The design looks sound: hashed keys, uniform 401, rate limit, revoked when the creator's role drops. Needs the merged regression run | Review |

Already checked and fine: Context Graph expansion runs only after `load()` → `allowed()` on the root node. Every `load` query is scoped by workspace.

---

## 6. Technical Dependency Map

```
M1 Consolidate branches ──► M2 Permission layer (S1/S2) ──► all Stage 2/3 deepening
        │                         │
        ├──► AI router merged ────┴──► Stage 3 credit accounting ──► Stage 6 billing readiness
        ├──► Experience Engine merged ──► Stage 4 browser verification
        └──► Public API merged ──► Stage 5 developer docs

Owner decisions: hosting ──► monitoring DSN, scheduled backups, TLS/DNS, email domain ──► Stage 1 exit, Stage 6
External: Clerk prod, Stripe live, Resend domain, Microsoft OAuth app (Outlook live test), Apple developer (iOS release)
```

---

## 7. Implementation Priority Matrix

| Priority | Item | Why now | Size |
|---|---|---|---|
| 1 | **M1: Consolidate the three branches** | Blocks every other change; risk of lost work and migration corruption | M |
| 2 | M2: Workspace Context visibility layer + fix S1 | Security; foundation for all of the intelligence layer | M |
| 3 | M3: Stage 1 ops: backup schedule with off-site copy and files, error tracking, job-health view | Stage 1 exit; needs owner decisions | S–M, external |
| 4 | M4: Responsive coverage at 375/430/768/1920 + fixes | Stage 1 exit criterion | S |
| 5 | M5: Shared job runner helper (claim, retry, dead-letter, health) | Reliability as job types grow | M |
| 6 | M6: Universal Command multi-step plans (model-assisted planning, deterministic execution) | Stage 3 exit criterion | M |
| 7 | M7: Stage 4 verification of 6 profiles in the browser | Stage 4 exit | S (code exists) |
| 8 | M8+: Outlook live test, then Drive/Slack one at a time; Android/Capacitor | Stage 5 | L, external |
| 9 | Stage 6 launch items | Needs owner decisions first | — |

---

## 8. Milestone-Based Plan: Milestone 1 in full

### M1 — Consolidate in-flight work into one tested line

- **Objective:** one branch that contains main + phase-11 (committed and uncommitted AI router) + the adaptive-experience Experience Engine + main's newer dashboard builder. Migrations in a single valid order. Full regression run passes.
- **Scope:** integration only. No new features. No changes to behaviour beyond conflict resolution.
- **Dependencies:** owner approval of the merge order and of which dashboard-builder copy is canonical (recommendation: main's). Uncommitted work in the worktrees must first be saved as WIP commits by the owner or with the owner's approval. Agents don't commit.
- **Expected changes:**
  1. Rename colliding migrations to a strict order, for example `20261219090000_public_api_keys`, `20261219100000_dashboard_builder`, `20261220090000_ai_router`, `20261220100000_ai_call_tracking`, `20261220110000_adaptive_experience`.
  2. Merge `schema.prisma` by hand and run `prisma validate`.
  3. Merge `ai.service.ts` (router + experience prompt section), the dock files and the i18n files.
  4. Drop C's staged dashboard copy in favour of A's.
  5. Restore `next-env.d.ts` and `tsconfig.json`.
  6. Remove the stray `node_modules` folders inside the phase-11 worktree from its status.
- **Database impact:** new tables only (api_keys, dashboard builder, AI router and call tracking, experience). No destructive SQL. Local dev databases that already applied a renamed migration need `migrate reset` (dev only).
- **API impact:** adds public API, experience and dashboard-builder routes; AI calls go through the router.
- **Frontend impact:** dashboard builder, experience settings and website preview, metered chat footer.
- **Security:** review S4 and S5 and run the auth-coverage suite with all the new routes.
- **Testing:** generate, validate, typecheck, lint, all unit, component, integration (on an empty migrated database) and e2e on port 3200.
- **Acceptance criteria (measurable):**
  - `prisma migrate deploy` on an empty database applies every migration in order with 0 errors. `prisma migrate diff` from the migrations to `schema.prisma` is empty.
  - `npm run typecheck`, `lint` and `test` exit 0. Integration tests pass with 0 failures. Component tests pass. e2e has 0 failures, with any skips listed and explained.
  - `auth-coverage.test.mjs` covers every new controller route.
  - `git diff` against each source line shows no lost hunks: every file changed in A, B or C is either present or listed as intentionally superseded.
- **Rollback:** do the work on a new branch (`integration/2026-12`). `main`, `phase-11` and `adaptive-experience` stay untouched until the owner fast-forwards. Nothing is deployed.

### Following milestones (summary; each will get the full template before it starts)

- **M2 Workspace Context:**
  - Add `apps/api/src/auth/visibility.ts`: a policy for each entity, reusing `visible*Where` and `hiddenLinksFor`.
  - Move Pulse, Command preview, the planner and AI tools onto it.
  - Add a test that fails when an entity type has no policy.
  - Extend `cross-system-privacy.test.mjs` with a MANAGER who is not in a team-only project (S1).
  - Database impact: none. API impact: possibly narrower results.
- **M3 Ops:**
  - Scheduled `backup.sh` with off-site copy and a file-storage sync.
  - A monthly restore drill, with the restore time recorded (RTO/RPO written down).
  - Error tracking DSN.
  - `/health` extended with a job lag value for each runner.
- **M4 Responsive:** add 375, 430, 768 and 1920 to the e2e viewport matrix for core journeys; fix what fails.

---

## 9. Testing and Acceptance Criteria (programme level)

| Stage | Exit evidence required |
|---|---|
| 1 | M1–M5 acceptance met; a documented restore drill within the agreed RTO; error tracking receives a test event; 0 critical or high open security findings; e2e passes at all 8 widths for: sign-up → workspace → project → task → document → calendar |
| 2 | An e2e run on seeded cross-module data (a project with a deadline, blocked tasks, a meeting tomorrow, an unresolved decision, an overloaded member) produces Pulse items that cite each source, and radar marks the project at risk. The privacy matrix passes for every role |
| 3 | e2e: a multi-step command → plan preview → approval → execution through services → result in Mission Control; cancellation and retry exercised; credits in the ledger match the tokens used |
| 4 | Browser e2e shows measurable differences between the 6 profiles (dock order, recommendations, website copy); no feature is hidden; the dashboard is not changed without approval |
| 5 | For each integration, an authenticated round trip with a test account; on mobile, push and offline checked on a device |
| 6 | Live-mode Stripe dry run with a test clock; email domain verified; legal pages reviewed; rollback rehearsed |

---

## 10. Outstanding Risks and Owner Decisions

**Owner decisions needed:**
1. Approve M1, and its merge order and integration branch.
2. Choose the canonical dashboard-builder copy (main's at 15:30, or adaptive's at 09:26).
3. Hosting provider. This blocks monitoring, backups, TLS and staging.
4. Production email domain (Resend).
5. Backup policy: frequency, retention and off-site location, plus target RTO and RPO.
6. The 4 open items in `docs/ai-router.md` ("Decisions awaiting approval") on phase-11.
7. Privacy items 1–8 and legal review of the website legal pages.
8. Ecosystem order for Stage 5: which integrations come first (recommendation: verify Outlook live, then Google Drive, then Slack), and whether Android is in scope before launch.

**Top technical risks:**
1. Lost or overwritten work from the three diverged lines (high, now).
2. Visibility drift across modules (S1/S2).
3. No backup schedule and no hosting, so Stage 1 cannot exit.
4. In-process pollers multiply as features grow, and failures are not visible in one place.
5. Prediction accuracy is not measured: radar forecasts have no comparison against what actually happened.
6. Regex command parsing will disappoint on the roadmap's free-form examples unless M6 lands.
