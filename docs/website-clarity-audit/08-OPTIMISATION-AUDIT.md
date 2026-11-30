# Optimisation round and targeted re-audit (WCA-2026-11-30-O)

> Superseded as the current benchmark by WCA-2026-11-30-C (`09-CLARITY-COMPRESSION-AUDIT.md`). This document is kept unchanged as the record of WCA-2026-11-30-O.

| | |
|---|---|
| Audit identifier | WCA-2026-11-30-O (targeted re-audit, benchmark version 1) |
| Date | 30 November 2026 |
| Site version | Commit 1a4b58e plus the uncommitted changes listed below, served locally. Nothing was deployed, committed or pushed. |
| Compared against | WCA-2026-11-30-P (the current benchmark before this round: 68 / 86 / 89 / 80 / 88, average 82.2) |
| Method | The unchanged benchmark (`BENCHMARK.md`): the same five personas, behavioural rules, tests and 100-point rubric. Each persona was evaluated fresh from the updated pages and the captured evidence. Earlier reflections were read only before implementation, to find the problems. |

These are simulated persona evaluations. A higher score is not proof of real-world usability; it says the website now answers more of what each simulated persona needs, by the same rubric.

## 1. What was inspected

- **Audit docs:** `BENCHMARK.md`, `06-COMPARISON.md`, `05-IMPLEMENTATION-REPORT.md`, `FINAL-REPORT.md`, `01-METHODOLOGY-AND-PERSONAS.md`, `scores.mjs`, and Stacey's post-remediation reflection (before implementation).
- **Website code:**
  - the homepage (`page.tsx`), hero demo, day story, AI demo and problem section;
  - `/pricing` (page, board, styles);
  - the feature content (`site-content.ts`) for databases, workspaces, automations, knowledge, intelligence, meetings and messages;
  - the FAQ;
  - the help article on AI credits;
  - the screenshot seed (`e2e/tests/site-shots.spec.ts`).
- **Product code, read to verify claims (none of it was changed):**
  - `apps/api/src/ai/ai-rules.ts`, `ai.service.ts` and `agents.ts`;
  - `apps/api/src/billing/plans.ts` and `entitlements.service.ts`;
  - `apps/api/src/config/api-environment.ts`;
  - `apps/api/src/productivity/databases.service.ts` and `database-records.ts`;
  - the workspace calendar;
  - `docker-compose.yml`, `scripts/backup.sh` and `AVEN_GUIDE.txt` (Parts B1 and B2).

## 2. Changes implemented

| # | Change | Files | Targets |
|---|---|---|---|
| 1 | **Hero demo → a university group assignment.** The assistant notices "Your group report is due in 9 days, and the survey results section has no task yet" and proposes "Write survey results", due Thursday. Confirm adds it to the task card, the project progress ("Report progress", 2 of 6 → 2 of 7) and the week's calendar next to "Group meeting" and "Statistics tutorial". The interaction is unchanged: it still asks first, nothing is saved, and the checkbox and progress ring still work. | `demos/hero-stage.tsx` | M2, remaining issue 2 |
| 2 | **"A day in AVEN." rewritten as one example person's day.** Heading "From the first class to done." and a lead: "An example: Mayu studies marketing at university and designs menus for a local café on the side." Five moments, each giving problem, action and outcome: <ol><li>Three subjects, one list.</li><li>Meeting notes become tasks, using the real Meetings flow.</li><li>The client call moves, with calendar sync and undo.</li><li>Write the report together.</li><li>Check before you submit.</li></ol> The hero shows one moment of what AVEN. does; the day story shows a whole workflow across study and freelance work. | `demos/day-story.tsx`, `page.tsx` | M2, remaining issues 2 and 4 |
| 3 | **Real product screenshots re-captured** from the app with the example workspace: Mayu's projects (Marketing group report with a hand-in date, Statistics, Psychology essay, Harbour Café menu redesign), classes, a group meeting, a client call and the "Report plan" document. They are used by the hero, the day story, `/product` and four feature pages. All the content is fictional demo content and the page labels it as an example; there is no customer data, testimonial or usage claim. | `e2e/tests/site-shots.spec.ts`, `public/site/workspace/*.jpg` | M2 |
| 4 | **The AI demo uses the same example week:** what's due across three projects, a summary of the report plan, and a proposed study session that waits for Confirm. | `demos/ai-demo.tsx` | M2 |
| 5 | **Problem line written for students and teams alike:** "Deadlines in one app, notes in another, files in a third, and what your group decided lost in a chat." | `page.tsx` | Stacey's "problem is for adults" |
| 6 | **Students card adds Study Coach,** verified as a system agent on plans with AI agents (Pro, Business, Enterprise): "On Pro, a Study Coach helper suggests study sessions and writes practice questions." The wording says "suggests" because the agent proposes tasks and events for the user to confirm. | `page.tsx` | Remaining issue 7 |
| 7 | **Less homepage repetition:**<ul><li>"The AI asks first" is removed from the trust list, because the AI section directly above says it.</li><li>"Clients see only what you share" is removed, because the Freelancers card and `/security` say it.</li><li>The core-parts lead is removed, because the problem section already makes the "connected" point.</li><li>The AI lead is shortened.</li><li>"The Free plan never runs out" is removed from the pricing lead, because the hero and step 1 say it.</li><li>The day story no longer duplicates the hero scenario.</li></ul> | `page.tsx`, `demos/day-story.tsx` | Remaining issue 4 (Kinori, Trevor) |
| 8 | **Plain-words-first feature pages.** Each page now says what the thing is with an everyday example, then gives the technical term:<ul><li>Databases: rows, columns ("AVEN. calls these columns properties"), links ("These links are called relations"), formulas and rollups.</li><li>Automations ("An automation is a rule…").</li><li>Workspaces ("A workspace is a private space for you, your class or your team").</li><li>Messages ("Group chats… (called channels)").</li><li>Meetings, Knowledge Hub and AVEN Intelligence ("Helpers for special jobs", with plan names instead of "plans with AI agents").</li></ul> | `site-content.ts` | Remaining issue 8 |
| 9 | **FAQ glossary:** the database entry adds rows, columns (properties) and relations, and a new plain "What are AI credits?" entry is added. The billing entry becomes "How are AI credits counted?", with the exact rule, the six-call limit, the shared pool and the run-out behaviour. | `faq/faq-content.ts` | M9, N2 |
| 10 | **/pricing first screen:** the lead moves under the headline, and the space above the plans is tightened on desktop and phone. At 1440×900 and 1280×900, all four prices and buttons are on the first screen. At 390×844 the Free price is too. | `pricing/page.tsx`, `pricing/pricing.css` | Remaining issue 6 |
| 11 | **AI credit facts on /pricing:**<ul><li>Shared: one allowance per workspace, and each Business seat adds the per-seat amount, read from the live catalogue.</li><li>Monthly: refreshed on the 1st, with no carry-over.</li><li>If they run out, only the AI features pause.</li><li>Search and briefings use none.</li></ul> | `pricing/page.tsx` | M9, N2 |
| 12 | **Tests.** Demo test strings updated for the new example (same interactions). New clarity tests check:<ul><li>the hero example, the Study Coach line and the day-story example;</li><li>the credit pool and run-out text;</li><li>every price and button within the first 900 px at 1440 px wide.</li></ul> | `e2e/tests/website.spec.ts` | Regression |

Not changed: the brand headline, the navigation, `/security`, `/teams`, plan prices, limits and entitlements, and anything in the API, billing, authentication, AI or infrastructure.

## 3. Investigations

### AI credits (verified from code; nothing changed)
- **What a credit is:** one credit per 1,000 tokens, input plus output, per model call, at least one per call (`ai-rules.ts`, `creditsFor`).
- **Calls per question:** a question to the assistant can make up to six model calls (`MAX_STEPS = 6` in `ai.service.ts`), and each call is counted.
- **What uses credits:**
  - questions;
  - writing actions;
  - Find with AI in meetings;
  - AI steps in automations (`workflow-runner.service.ts`).
- **What doesn't:** search, briefings, Project Radar and Intake suggestions (help article, consistent with the code paths that call `recordUsage`).
- **Allowance:**
  - Free: `AI_MONTHLY_CREDITS`, default 200.
  - Plus: 2,000.
  - Pro: 10,000.
  - Business: 5,000 per seat.
  - Enterprise: unlimited unless arranged.
  - An installation can override these with `BILLING_PLAN_OVERRIDES`.
- **Reset:** usage is summed per calendar month in UTC (`monthWindow`), with no carry-over.
- **Pooling:**
  - Business credits **do pool**: `resolveEntitlements` sets the workspace's single `aiCredits` limit to the per-seat amount × active seats;
  - usage is summed across everyone in the workspace (`aiCreditsUsed`).
- **When credits run out:**
  - new AI requests are refused with "This workspace has used its AI credits for the month. They reset at the start of next month";
  - AI steps in automations fail with a similar message;
  - nothing else is affected.
- **Not available:** there is no verified usage data, so the site gives no "about N questions per credit" figure. Typical consumption depends on how much workspace text is sent, and no measurement exists to publish.

### Business credit pooling
Pooling is implemented as described above, so it is now stated on `/pricing` and in the FAQ. The help article already said so. No policy was invented.

### Hosting, region, backups (verified; nothing published)
- **No production hosting provider or region is configured in the repository.** There is no deployment config; `docker-compose.yml` is for local development only. Choosing a hosting provider is an open owner decision (NEXUS task #18).
- **Backups:**
  - `scripts/backup.sh` exists: compressed PostgreSQL dumps, owner-readable, 14 days kept by default, optional GPG encryption;
  - `AVEN_GUIDE.txt` gives the restore procedure;
  - no production backup schedule, frequency or restore-time guarantee is configured or documented as a commitment.
- **Encryption at rest, data location, recovery objectives and certifications:** none can be verified until hosting is chosen.
- **Result:** `/security` keeps its "ask us" wording and its "What we don't claim" section. Nothing new was published.

## 4. Scores

| Persona | Benchmark (P) | Optimisation (O) | Change | Band |
|---|---:|---:|---:|---|
| Stacey | 68 | 76 | +8 | Good |
| Caitlyn | 86 | 90 | +4 | Excellent |
| Kinori | 89 | 91 | +2 | Excellent |
| Trevor | 80 | 81 | +1 | Good |
| Jaden | 88 | 90 | +2 | Excellent |
| **Average** | **82.2** | **85.6** | **+3.4** | Good |

| Category (max) | P average | O average | Change |
|---|---:|---:|---:|
| What AVEN is (20) | 17.0 | 17.2 | +0.2 |
| Problems it solves (15) | 11.4 | 12.0 | +0.6 |
| Major functionality (15) | 11.8 | 12.4 | +0.6 |
| AVEN Intelligence (10) | 7.8 | 8.4 | +0.6 |
| Target audience (10) | 9.0 | 9.6 | +0.6 |
| Pricing and plans (10) | 8.4 | 9.2 | +0.8 |
| Trust, privacy, security (10) | 7.6 | 7.6 | 0.0 |
| What to do next (10) | 9.2 | 9.2 | 0.0 |

Per-category reasons are in `scores.mjs` (`audits.optimisation`); `node scores.mjs` prints every comparison.

## 5. Regressions

None by the benchmark thresholds:
- no persona dropped 3 or more points;
- no category average dropped 1 or more.

No category average dropped at all.

**Watched trade-off:** the homepage examples are now student-led. Jaden's first impression was checked specifically for this. The kicker, the Teams link in the header, the Small teams card and `/teams` keep teams visible, and the hero shows group work, so his score did not drop. Any future change that moves teams further down should re-check Jaden.

## 6. Misconception database (status after this round)

| ID | Misconception | Status | Evidence |
|---|---|---|---|
| M1 | Slogan headline misleads | Partly resolved (unchanged) | The headline is still a brand line (owner trade-off) |
| M2 | "It's for offices, not for me" | **Resolved** | The hero, day story, AI demo and screenshots are student and freelance examples |
| M9 | "How many questions is an AI credit?" | **Mostly resolved** | The rule, pooling, reset and run-out are stated; there is no per-question figure, because no verified usage data exists |
| M13 | Clerk and Stripe are just names | Mostly resolved (unchanged) | |
| N1 | "Freelancers" unknown to Stacey | Minor, eased | The day story shows a café freelance job without the word needing a definition |
| N2 | Do Business AI credits pool? | **Resolved** | Stated on /pricing and in the FAQ, verified in code |
| Remaining issue 8 | Feature pages assume project-management knowledge | **Mostly resolved** | Plain-first intros on seven pages; the Product menu still lists 21 parts |

M3 to M8 and M10 to M12 stay resolved; no change touched them. No new misconception was introduced.

## 7. Remaining issues (ranked)

1. **Hosting region and backups are unpublished.** This needs an owner decision on the hosting provider, then a verified backup schedule (Jaden). Before publishing, confirm:
   - the provider and region;
   - the backup frequency and retention;
   - encryption at rest;
   - the restore procedure and the restore-time target.
2. **The headline is a slogan** (Stacey, Caitlyn, Kinori). It was kept as the brand line; this is an owner decision.
3. **There is no practical AI credit quantity.** Publishing one needs real usage data, such as the median credits per question from production `ai_usage` rows, after launch.
4. **The homepage is still long** (Kinori, Trevor). It has a distinct purpose per section now; further cuts would remove decision information.
5. **The Product menu lists 21 parts** (Stacey).
6. **Feature-page demos** (tasks board, decisions, meetings, capture, chat) still use a company launch. That fits those pages' team features, but a future pass could vary the examples.

## 8. Technical results

| Check | Result |
|---|---|
| Typecheck, lint | Pass |
| Unit tests | 216 passed |
| Component tests | 77 passed |
| Public browser tests (production build) | 52 of 52 on the final run (details and the two earlier runs in `07-TESTING-RESULTS.md`) |
| axe, 129 pages, reduced motion | 0 violations |
| Sideways overflow, 1440 and 390 px | 0 pages |
| Non-200 responses | 0 |
| Homepage | 1,261 words (P: 1,249); 10,662 px tall at 1440 px (P: 10,943) |

Visual QA covered 1440, 1280, 768, 390 and 320 px; see `07-TESTING-RESULTS.md`.

## 9. NEXUS

All five persona dry runs reported `create` on the first try. The index's first dry run matched the baseline index #257 (0.92); it was reordered to open with this round's code findings and ids, and the second dry run reported `create`. Nothing was merged into an older entry.

| Entry | Id | Read back |
|---|---:|---|
| AVEN Website 2026-11-30 Optimisation Reflection: Stacey | 287 | Title, tags (`persona:stacey`, `stage:optimisation`, `WCA-2026-11-30-O`) and full content verified |
| … Caitlyn | 288 | Verified |
| … Kinori | 289 | Verified |
| … Trevor | 290 | Verified |
| … Jaden | 291 | Verified |
| AVEN Website Clarity Audit: 2026-11-30 Optimisation Persona Reflections | 292 | Verified (tags `stage:optimisation`, `index`, `WCA-2026-11-30-O`) |

All six are `proposed`, waiting for your review in NEXUS. Each has a single import source.

## 10. Evidence

- Page captures: `evidence/optimisation-pages.json`.
- First-screen screenshots: `evidence/optimisation/`.
- Full screenshot set: regenerate with `node apps/web/e2e/clarity/capture.mjs <base> <out> --shots`.

## 11. Decisions requiring human approval

1. **Hosting provider and region, and a backup policy,** before `/security` can say more.
2. **Whether to keep the brand headline** or add a plain category to it.
3. **When to publish a credit-per-question figure.** This needs production usage data.
4. **The fictional example person "Mayu" on the homepage** and in the screenshots. Confirm the name and scenario are acceptable for the brand.
5. **Commit:** the changes are uncommitted. The screenshot files in `public/site/workspace/` changed too.
