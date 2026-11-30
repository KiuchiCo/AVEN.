# Clarity compression round and targeted re-audit (WCA-2026-11-30-C)

| | |
|---|---|
| Audit identifier | WCA-2026-11-30-C (targeted re-audit, benchmark version 1) |
| Date | 30 November 2026 |
| Site version | Commit 49ba342 plus the uncommitted changes below, served locally. Nothing was deployed, committed or pushed. |
| Compared against | WCA-2026-11-30-O (the current benchmark before this round: 76 / 90 / 91 / 81 / 90, average 85.6) |
| Method | The unchanged benchmark (`BENCHMARK.md`): same personas, behavioural rules, timed tests, seven tasks each, and the 100-point rubric. Earlier reflections were read only while planning. Each persona was then evaluated fresh from the updated pages and the captured evidence. |

These are simulated persona evaluations. Score gains are not proof of real-world usability.

## 1. Pages and code inspected

- **Public pages:**
  - `/`;
  - the Product menu (desktop) and the phone menu;
  - `/product`, `/pricing`, `/faq`, `/security`;
  - the footer;
  - the sitemap;
  - the legal pages (for where Clerk and Stripe are named).
- **Website code:**
  - `page.tsx`;
  - `site-header.tsx`;
  - `site-content.ts`;
  - `site-parts.tsx` (`PlanCards`);
  - `pricing/page.tsx`;
  - `faq/faq-content.ts`;
  - `product/page.tsx`;
  - `demos/day-story.tsx`.
- **Product code read to verify claims (nothing changed):**
  - `apps/api/src/ai/ai-rules.ts` (`creditsFor`, `TOKENS_PER_CREDIT`, `monthWindow`, `systemPrompt`, `allTools`);
  - `ai.service.ts` (`MAX_STEPS`, `recordUsage`, the credit check);
  - `billing/plans.ts` (`resolveEntitlements`, plan limits);
  - `billing/billing.service.ts` (seat quantity at checkout and from Stripe webhooks);
  - `config/api-environment.ts` (`AI_MONTHLY_CREDITS`);
  - the repository root (deployment configuration);
  - `.github/workflows/ci.yml`.
- **Recorded AI usage:** aggregate rows from the local development database's `ai_usage` table (read only, no content).

## 2. Changes implemented

| # | Change | Files |
|---|---|---|
| 1 | **Homepage plan cards compacted:** name, the "for whom" line, price, unit and button. The limit lists that `/pricing` shows in full were removed from the homepage, along with the pricing lead that repeated the units. The Enterprise band is one line. | `site-parts.tsx`, `page.tsx`, `site.css` |
| 2 | **Day story tightened:** the same five moments, each still giving problem, action and outcome, in one or two sentences. The lead is one sentence. | `demos/day-story.tsx`, `page.tsx` |
| 3 | **Audience cards tightened:**<ul><li>The Freelancers card now starts "Working for your own clients?", which explains the word without a definition.</li><li>The Small teams card no longer repeats pricing.</li><li>The Students card keeps Study Coach.</li></ul> | `page.tsx` |
| 4 | **Trust lines shortened.** "Sign-in is handled by Clerk and payments by Stripe" becomes "handled by specialist sign-in and payment companies". The names stay where a visitor checking the detail looks: `/security`, the FAQ and the privacy policy, each with its purpose. | `page.tsx` |
| 5 | **Steps and the everyday parts shortened.** The six everyday descriptions now live once in `site-content.ts` (`everyday`) and are used by both the homepage and the Product menu. | `page.tsx`, `site-content.ts` |
| 6 | **Two-tier Product menu:**<ul><li>"Start here: the parts you'll use every day": the six everyday parts, each with one plain sentence.</li><li>"More, when you need it": the other fifteen, names only, under the four purpose groups.</li></ul>The preview panel is unchanged. All 21 links are still in the menu, with the same URLs. The phone menu's Features list has the same two tiers. | `site-header.tsx`, `site-experience.css`, `site.css` |
| 7 | **`/product`:** the map's intro names the six parts most people start with. | `product/page.tsx` |
| 8 | **AI credits on `/pricing`:**<ul><li>what credits are and what uses them;</li><li>the counting rule and why a short question usually costs at least 2 credits;</li><li>a table of the most short questions each plan's credits cover, computed from the live catalogue at 2 credits a question and labelled as upper limits, not averages;</li><li>the exact pool rule: each paid Business seat adds 5,000, and guests share the pool but add none.</li></ul> | `pricing/page.tsx`, `pricing/pricing.css` |
| 9 | **FAQ:**<ul><li>the glossary credit answer gives the Free ceiling (about 100 short questions);</li><li>the billing answer gives the paid-seat pooling rule.</li></ul> | `faq/faq-content.ts` |
| 10 | **"paid through Stripe" removed from the `/pricing` facts list.** The billing FAQ on the same page still says payments go through Stripe. | `pricing/page.tsx` |
| 11 | **Tests:**<ul><li>The credit-section assertion was updated for the new pooling sentence; the content changed on purpose.</li><li>New: the Product menu shows the six everyday parts first and still links to all 21 parts.</li><li>New: the credit table has four plans, includes "about 100", and says "not averages".</li></ul> | `e2e/tests/website.spec.ts` |

Unchanged:
- the hero (brand line, audience kicker, plain subtitle, Free-plan meta, demo);
- the problem section;
- the four steps' substance;
- the AI section;
- `/security`;
- `/teams`;
- every price, limit and entitlement;
- the API, billing, authentication, AI and infrastructure.

## 3. Homepage compression analysis

| Section | Job (unique) | Repeated elsewhere? | Action |
|---|---|---|---|
| Hero and demo | What it is, who for, Free, Start free; the assistant asking first | No | Kept |
| Problem | The scattered-tools problem | No | Kept |
| Who it's for | Each audience's concrete use | The pricing facts on the Small teams card repeated the pricing section | Trimmed |
| How it works | What happens after Start free, workspace defined | No | Lightly trimmed |
| Everyday parts | The core functionality | The descriptions now shared with the menu | Shorter, single source |
| A day in AVEN. | A longer workflow (not a repeat of the hero) | No | Tightened |
| AVEN Intelligence | How the assistant behaves | No | Kept |
| Trust | Why to trust it | Vendor names were detail for `/security` | Shortened |
| Pricing | What it costs | The limit lists and units lead duplicated `/pricing` | Compacted |
| Final call to action | Next step | No | Kept |

Result (benchmark capture):
- 1,261 → **1,034 words**, 18% fewer.
- 10,662 → **10,130 px** tall at 1440 px.
- All nine things a homepage must answer are still answered, in this order: what it is, the problem, who for, how to start, the core parts, a day, the AI, trust, price and next step.

`/pricing` grew from 632 to 738 words. That is deliberate: the AI credit explanation and its table are the main new information of this round.

## 4. Navigation

**Before:**
- 21 parts were shown as equals in four columns.
- Stacey: "heaps of things".

**After:**
- Six everyday parts first, each with a sentence a beginner can read.
- The other fifteen are visible but quieter, grouped by purpose: Plan your work, Write and store, Find and remember, Work with others.
- All 21 are still one click from the menu, at unchanged URLs.
- The phone menu, the homepage and `/product` use the same six, so the split is predictable everywhere.
- Nothing was hidden behind a toggle.

## 5. Beginner terminology

| Term | Decision |
|---|---|
| Clerk, Stripe | Removed from the homepage and the `/pricing` facts list, where they don't help a decision. Kept on `/security`, in the FAQ and on the legal pages, each with its purpose ("a dedicated sign-in service", "payments are handled by Stripe"). AVEN. is never described as providing these itself. |
| Freelancers | Explained by the card's first words ("Working for your own clients?") |
| AI credits, tokens | "What AVEN Intelligence runs on"; tokens glossed once as "small pieces of words"; the question table means a beginner doesn't need the word at all |
| Workspace, properties, relations, guests, seats, members, automation, database | Already plain-first since WCA-2026-11-30-O (step 2, feature intros, FAQ glossary). Re-checked; no change needed. |
| Client spaces, Knowledge Reviews | Now in the "More" tier, under a purpose heading, with their pages explaining them; not something a beginner meets first |

## 6. AI credit investigation (verified; nothing changed)

- **Counting:** `creditsFor` charges max(1, ⌈(input + output tokens) ÷ 1,000⌉) per model call. A question in the assistant can make up to `MAX_STEPS = 6` calls, and each is recorded in `ai_usage` and counted.
- **Fixed overhead per step:**
  - every assistant call sends the system prompt (1,077 characters) plus the tool definitions (4,573 characters for the full set of 10 tools), measured from the built API;
  - providers reported about 1,330 input tokens for a short chat step (Gemini, three recorded calls), so a short chat question costs at least 2 credits.
- **Recorded usage:** the local development database holds only 13 model calls, across two models:

  | Model | Calls | Median credits per call | Range |
  |---|---:|---:|---|
  | Gemini Flash Lite | 9 | 2 | 1–4 |
  | Claude Sonnet | 4 | 2 | 1–6 |

  - All 6 chat steps used 2 to 6 credits.
  - The only 1-credit calls were four one-shot calls of about 115 to 140 input tokens.
  - This is far too little, and too unrepresentative, to publish averages.
- **What was published:**
  - an upper limit only: the most short questions each allowance covers at 2 credits a question (Free about 100, Plus about 1,000, Pro about 5,000, Business about 2,500 per paid seat), computed from the live plan catalogue;
  - labelled "upper limits … not averages", with the reason fewer are available when the assistant reads documents or looks things up.
- **Business pooling (`resolveEntitlements`):**
  - The workspace's single `aiCredits` limit is `5,000 × seats` while the subscription is active (`ACTIVE`, `TRIALING`, `PAST_DUE`). `seats` is the paid quantity: members who aren't guests at checkout, kept current by Stripe webhooks.
  - Usage is summed across everyone in the workspace for the calendar month (UTC).
  - Guests use the same pool but aren't seats.
  - **Exceptions:** a per-workspace `limitsOverride` (arranged directly) or installation-wide `BILLING_PLAN_OVERRIDES` can replace the numbers. A lapsed subscription falls back to Free (200).
  - The previous wording "each person adds 5,000" was corrected to "each paid seat adds 5,000; guests share it but don't add to it".
- **When credits run out:** new AI requests are refused until the 1st (UTC), and AI steps in automations fail with a message. Nothing else is affected.
- **Still needed for typical figures:** production usage, for example the median and the 90th percentile of credits per assistant question by question type, from `ai_usage` grouped by `conversationId` over at least a month of real use.

## 7. Security and infrastructure investigation (verified; nothing published)

Unchanged since WCA-2026-11-30-O:
- **Hosting:**
  - no hosting provider, region or deployment configuration exists in the repository;
  - `docker-compose.yml` is local only;
  - CI runs tests against a throwaway Postgres;
  - choosing hosting is an open owner decision (NEXUS task #18).
- **Backups:** `scripts/backup.sh` (14-day retention by default, optional GPG encryption) and the restore guide in `AVEN_GUIDE.txt` exist. There is no production backup schedule.
- **Not claimed:** encryption at rest, data location, recovery objectives and certifications cannot be verified until hosting is chosen.
- `/security` keeps "ask us" and "What we don't claim".

## 8. Scores

| Persona | O | C | Change | Band |
|---|---:|---:|---:|---|
| Stacey | 76 | 81 | +5 | Good |
| Caitlyn | 90 | 92 | +2 | Excellent |
| Kinori | 91 | 94 | +3 | Excellent |
| Trevor | 81 | 84 | +3 | Good |
| Jaden | 90 | 91 | +1 | Excellent |
| **Average** | **85.6** | **88.4** | **+2.8** | Good |

| Category (max) | O average | C average | Change |
|---|---:|---:|---:|
| What AVEN is (20) | 17.2 | 17.2 | 0.0 |
| Problems it solves (15) | 12.0 | 12.0 | 0.0 |
| Major functionality (15) | 12.4 | 13.0 | +0.6 |
| AVEN Intelligence (10) | 8.4 | 9.4 | +1.0 |
| Target audience (10) | 9.6 | 9.8 | +0.2 |
| Pricing and plans (10) | 9.2 | 9.6 | +0.4 |
| Trust, privacy, security (10) | 7.6 | 8.0 | +0.4 |
| What to do next (10) | 9.2 | 9.4 | +0.2 |

Reasons per category: `scores.mjs` (`audits.compression`).

## 9. Regressions

None: no persona dropped, and no category average dropped.

**Trade-offs watched:**
- **Homepage plan cards without limit lists.** Caitlyn and Jaden now read limits on `/pricing`, which is one click away and was already where they went. Their pricing scores held or rose.
- **Vendor names off the homepage.** Jaden and Kinori find them on `/security` and in the FAQ. Their trust scores held.

## 10. Misconception database

| ID | Misconception | Status after C |
|---|---|---|
| M1 | Slogan headline misleads | Partly resolved (unchanged; owner decision) |
| M9 | "How many questions is an AI credit?" | **Resolved as far as the data allows:** per-plan upper limits are published; typical figures wait for production data |
| M13 | Clerk and Stripe are just names | **Resolved for the main path:** no vendor names on the homepage or the pricing facts; named with their purpose where they appear |
| N1 | "Freelancers" unknown to Stacey | **Resolved:** "Working for your own clients?" |
| N2 | Do Business credits pool? | Resolved (O); **wording corrected** to per paid seat, guests add none |
| N3 (new, found in this investigation) | "Each person adds 5,000" read as including guests | **Resolved in this round** |
| Issue: 21-part menu overwhelms beginners | | **Resolved:** two tiers, six first |

All others are unchanged from `08-OPTIMISATION-AUDIT.md` §6. No new misconception was introduced.

## 11. Technical results

| Check | Result |
|---|---|
| `npm run typecheck`, `npm run lint` | Pass |
| `npm test` | 216 passed, 0 failed |
| `npm run test:components` | 13 files, 77 tests passed |
| Public browser tests on a production build | **53 passed, 0 failed, first run.** This is one more than O; the two new tests are included. |
| Evidence capture, 129 pages | 0 axe violations (reduced motion), 0 sideways overflow at 1440 and 390 px, 0 non-200 responses |

**Visual QA:**
- **Product menu:** checked at 1440, 1280 and 1100 px, and the phone menu at 390 px.
- **Homepage and /pricing:**
  - full-page screenshots at 1440 and 390 px;
  - section screenshots of the plan cards, trust, audiences and the credit table.
- **Capture screenshots:** all main pages at 1440, 1280, 768, 390 and 320 px.
- **Found and fixed during QA:**
  1. The menu's everyday names rendered dark on the night panel, because a generic `strong` rule won; specificity was raised.
  2. Without the limit list, the homepage Free card's button stretched into a tall oval; the card grid now has three rows.
  3. The credit table inherited the comparison table's 720 px minimum width and ran past its column; the minimum was removed for this table.
- No other defects found.

## 12. NEXUS

All six entries are written and read back with `get_memory`. Each has the right title, tags (`persona:<name>`, `stage:clarity-compression`, `WCA-2026-11-30-C`), full content and a single import source.

| Entry | Id |
|---|---:|
| AVEN Website 2026-11-30 Clarity Compression Reflection: Stacey | 306 |
| … Caitlyn | 307 |
| … Kinori | 308 |
| … Trevor | 309 |
| … Jaden | 310 |
| WCA-2026-11-30-C index: AVEN Website 2026-11-30 Clarity Compression Reflections | 311 |

**Dedup history:**
- Stacey, Caitlyn, Kinori and Trevor reported `create` on the first dry run.
- **Jaden** matched #291 (0.93). It was rewritten to open with the code-level pooling findings, then reported `create`.
- **The index** matched #292 (0.94, then 0.93) even after its content was restructured. The match turned out to come from the title, which differed from #292's only by the stage name. The index title now leads with the audit id ("WCA-2026-11-30-C index: …"), and then reported `create`.
- #291 and #292 were not changed, because only dry runs touched them.

All six entries are `proposed`, waiting for your review.

## 13. Evidence

- Page captures: `evidence/compression-pages.json`.
- First screens: `evidence/compression/`.
- The full screenshot set is regenerated with `capture.mjs --shots`.

## 14. Decisions that still need the owner

1. **Hosting provider, region and backup policy.** Then `/security` can publish them. Confirm the provider and region, the backup frequency and retention, encryption at rest, and the restore procedure and target.
2. **The brand headline.** It is the one thing every persona still pauses on (M1).
3. **Typical AI credit figures.** Publish after launch, from production `ai_usage`; the query is described in §6.
