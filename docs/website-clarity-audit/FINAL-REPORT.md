# AVEN. website clarity audit: final report

- **Audit identifiers:** WCA-2026-11-30-B (baseline) and WCA-2026-11-30-P (post-remediation).
- **Date:** 30 November 2026.
- **Status:** these changes were committed as 1a4b58e. Nothing was deployed.
- **Follow-ups:**
  - The optimisation round WCA-2026-11-30-O (`08-OPTIMISATION-AUDIT.md`, average 85.6) was committed as 49ba342.
  - The clarity compression round WCA-2026-11-30-C (`09-CLARITY-COMPRESSION-AUDIT.md`, average 88.4) is the current benchmark.
- **Method:** this is a simulated five-persona evaluation grounded in captured page evidence. It is not research with real people. See `01-METHODOLOGY-AND-PERSONAS.md`.

## 1. Executive summary

**Before.** The public website was accurate, honest and beautifully made, and it explained individual features well once a visitor reached them. It did not tell a first-time visitor three things in plain words on the first screen: what AVEN. is, who it is for, and how to begin.
- The headline is a slogan.
- No audience was named anywhere on the homepage.
- 21 product parts were shown as equals under abstract group names.
- The pricing hero stated the billing unit wrongly for Business.
- There was no security or teams page.
- The best answers sat in collapsed FAQ answers: who it's for, how billing works, how to start, guests vs clients.

The average comprehension score was **60.2 / 100 (Partial)**, and Stacey, 13, scored 35 (Severe communication failure).

**After.** The first screen now names the audience, defines the product in one plain sentence and says "Free plan, no card needed".
- "See how it works" leads to four real steps.
- The homepage shows six everyday parts first, with the rest one click away.
- New `/teams` and `/security` pages answer team and trust questions in one place each.
- The header is Product, Teams, Pricing, Security, Help.
- Every plan card states what its price covers.
- AI credits are explained in usage terms.

The average is now **82.2 / 100 (Good)**, +22.0. All five personas improved, and four of the five reached "Good". The premium visual identity and the serif brand headline were kept.

## 2. Baseline scorecard

| Persona | Score | Interpretation |
|---|---:|---|
| Stacey | 35 | Severe communication failure |
| Caitlyn | 63 | Partial comprehension |
| Kinori | 76 | Good comprehension |
| Trevor | 60 | Partial comprehension |
| Jaden | 67 | Partial comprehension |

## 3. Post-remediation scorecard

| Persona | Score | Interpretation |
|---|---:|---|
| Stacey | 68 | Partial comprehension |
| Caitlyn | 86 | Good comprehension |
| Kinori | 89 | Good comprehension |
| Trevor | 80 | Good comprehension |
| Jaden | 88 | Good comprehension |

## 4. Score comparison

- **Baseline average:** 60.2. **Post-remediation average:** 82.2. **Average improvement:** +22.0.
- **Per persona:**
  - Stacey +33 (35 → 68)
  - Caitlyn +23 (63 → 86)
  - Kinori +13 (76 → 89)
  - Trevor +20 (60 → 80)
  - Jaden +21 (67 → 88)

| Category (max) | Baseline | Post | Change |
|---|---:|---:|---:|
| What AVEN is (20) | 13.0 | 17.0 | +4.0 |
| Problems it solves (15) | 10.0 | 11.4 | +1.4 |
| Major functionality (15) | 8.6 | 11.8 | +3.2 |
| AVEN Intelligence (10) | 6.2 | 7.8 | +1.6 |
| Target audience (10) | 4.0 | 9.0 | +5.0 |
| Pricing and plans (10) | 6.2 | 8.4 | +2.2 |
| Trust, privacy, security (10) | 4.8 | 7.6 | +2.8 |
| What to do next (10) | 7.4 | 9.2 | +1.8 |

Totals come from `scores.mjs`, which checks every category against its maximum.

## 5. Biggest baseline problems

1. The slogan headline. The category sat in small text, and no audience was named (all five personas).
2. A 1,266-word, ten-section homepage that repeated "it's all connected" four times (Kinori, Trevor, Stacey).
3. 21 product parts shown as peers under abstract groups, with opaque names such as Universal Capture, Knowledge Confidence, and Client & Partner Spaces (all five).
4. Pricing:
   - Plus and Pro read as per person.
   - The pricing hero said "per workspace", which is wrong for Business.
   - AI credits were explained only in tokens.
5. No security page; trust facts were scattered across four places (Jaden, Kinori, Caitlyn).
6. No "how to start" on the main path. "Take the tour" only scrolled to more text (Stacey, Trevor).
7. Enterprise in the top navigation sent small teams the wrong way (Jaden).

The full misconception database (M1 to M13) is in `02-BASELINE-AUDIT.md` §4.

## 6. Improvements implemented

Every change is listed with its files in `05-IMPLEMENTATION-REPORT.md`. In summary:
- **Hero:**
  - audience kicker;
  - plain one-sentence definition;
  - "Free plan, no card needed · Paid plans from A$9.99 a month";
  - "See how it works" (was "Take the tour").
- **Homepage:**
  - new "Made for students, freelancers and small teams" section;
  - "Four steps to get going", which defines "workspace" and mentions calendar sync, CSV import and invitations;
  - "The parts you'll use every day" (six parts) with "See all 21 parts";
  - the trust section in plain words, linking to `/security`;
  - the 21-part map, request trail, task board and automations demos moved off the homepage (they remain on `/product` and the feature pages).
- **New pages:**
  - `/teams`: roles, guests vs client spaces vs share links, onboarding, and which plan fits your team.
  - `/security`: who sees your work, what the AI can and can't do, sign-in and payment, sharing, your data, and "What we don't claim".
- **Navigation:**
  - The header is Product, Teams, Pricing, Security, Help, and "Start free".
  - Enterprise moved to the Product menu, the phone menu and the footer.
  - The footer adds For teams and Security.
- **Names:** the app's own names are used: Intake, Knowledge Reviews, Decisions, Client Spaces, Workspaces & Roles, Meetings, AI Approvals. The groups are Plan your work, Write and store, Find and remember, Work with others. URLs are unchanged.
- **Pricing:**
  - smaller H1, so the plans start on the first screen;
  - corrected facts;
  - a unit and a "for whom" line on every card;
  - "What are AI credits?".
- **Other:**
  - FAQ glossary "Words AVEN. uses";
  - About H1 "Why AVEN. exists.";
  - sitemap entries;
  - new and updated website tests.

No customer logos, statistics, testimonials, certifications or hosting claims were added. None exist to cite. No app, API, authentication, billing or database code was changed.

## 7. Persona-specific outcomes

- **Stacey (35 → 68).**
  - Before: she decided AVEN. was "for adults at work" and felt stupid.
  - Now: she sees "For students" first, learns what a workspace is in step 2, and understands all six everyday parts. She would try Free for a group project.
  - Still hard: the slogan, office-only examples, AI credits, and the deeper feature pages.
- **Caitlyn (63 → 86).**
  - Before: the student angle existed only in a collapsed FAQ answer, and the pricing units confused her.
  - Now: the Students card describes her semester. Each plan says what the price covers and who it suits.
  - Still open: credits have no practical number, and the Study Coach is not on the Students card.
- **Kinori (76 → 89).**
  - Before: frustrated by a flat 21-module architecture and a repetitive homepage.
  - Now: the core six come first, the full set sits behind "See all", the names match the app, and one honest security page exists.
  - Still open: the homepage is still about 1,250 words, and the day story repeats the hero scenario.
- **Trevor (60 → 80).**
  - Now: one skim of the first screen answers what, for whom, the cost and the card question. The steps answer "can I bring my calendar and tasks?". The headings are informative.
  - Still open: page length, and the price figure sits at the first-screen edge of `/pricing` at 1440 px.
- **Jaden (67 → 88).**
  - Before: team facts were spread over five places.
  - Now: Teams and Security are in the header. `/teams` answers roles, outside people, onboarding and plan by team size. `/security` is a page he can forward.
  - Still open: the hosting region and whether Business credits pool.

## 8. Competitive benchmarking

The public home and pricing pages of Notion, ClickUp, Asana, monday.com and Linear were reviewed (`03-COMPETITIVE-BENCHMARK.md`). The monday.com pages arrived truncated, so those observations are marked lower-confidence.

**What reduced confusion:**
- a plain category and audience in or next to the headline;
- "free, no card" next to the main button;
- "who it's for" entry points;
- a dedicated security or trust page;
- the unit printed on every plan card;
- core features first, the rest on demand.

All six were adapted in AVEN.'s own voice.

**Deliberately not copied:**
- customer logos, statistics and ROI claims, which AVEN. cannot verify;
- agent-first positioning that implies the AI acts on its own.

## 9. Accessibility outcomes

- **Automated scans:** axe (WCAG 2.0/2.1/2.2 A and AA rules) ran on every public page at 1440 and 390 px.
  - Baseline: 3 serious colour-contrast reports, on `/features/documents`, `/features/messages` and `/features/workspaces`.
  - On investigation, all three were caught mid-animation by the scroll-driven reveal. They pass at rest, and they do not occur with reduced motion. No colours were changed.
  - The capture now runs with reduced motion, as the existing accessibility tests already do.
  - After the changes: **0 violations on all 129 pages**.
- **Manual checks:**
  - keyboard operation of the menus (Enter and Escape, focus returns);
  - skip link;
  - visible focus styles;
  - the aria-label on the animated headline;
  - reduced-motion support;
  - form labels.
- **New content:**
  - The new sections use real headings and lists.
  - The `/teams` role demo reuses the existing accessible component.
  - Links in the core-parts grid have discernible names.
- **Remaining:**
  - Not tested: long pages with scroll reveals may tire screen-magnifier users (a hypothesis).
  - Automated tools cover only part of WCAG.
  - **No WCAG conformance claim is made.**

## 10. Conversion journey outcomes

| Step | Before | After |
|---|---|---|
| Land | Slogan only | Audience line plus a plain definition |
| Relevance | "Not for me" (Stacey, Caitlyn) | Students, freelancers and small teams named, with an example each |
| Understand | Ten long sections | Steps and six parts before the deeper story |
| Pricing | Unit confusion; prices below the fold | Unit and fit on every card; plans start on the first screen |
| Trust | Scattered | `/security`, in the header and footer |
| Teams | Five places; Enterprise in the way | `/teams` in the header, with "Talk to us" |
| Next step | "Start free", then unknown | "Start free, no card", then four stated steps |

## 11. Remaining problems

From `06-COMPARISON.md`, ranked:
1. The headline is still a slogan, kept on purpose as the brand line.
2. The hero demo and the day story use only company examples.
3. AI credits have no practical quantity. This needs real usage data.
4. The homepage is still about 1,250 words.
5. The hosting region and backups are unpublished, and whether Business credits pool is not stated.
6. The `/pricing` price figure sits at the first-screen edge at 1440×900.
7. The Study Coach is not on the Students card.
8. Some feature pages are written for experienced project managers, for example `/features/databases`.

## 12. Testing

All results and commands are in `07-TESTING-RESULTS.md`.

| Check | Result |
|---|---|
| Typecheck (`npm run typecheck`) | Pass |
| Lint (`npm run lint`) | Pass |
| Unit tests (`npm test`) | 216 passed, 0 failed |
| Component tests (`npm run test:components`) | 77 passed in 13 files |
| Public browser tests on a production build (website, public and accessibility specs) | 51 passed, 0 failed on the second run |
| Evidence capture: 129 pages, axe and overflow | 0 violations, 0 overflow |

- **First browser run:** 45 passed and 6 failed. All 6 were tests out of step with the changes, not site defects:
  - five demo tests still opened the homepage for demos that had moved to `/product` and the feature pages;
  - the new pricing test matched "Pro" inside "project".
- **After fixing the tests:** the full run passed, and typecheck and lint were run again.
- **Not run:** the signed-in workspace suites and the API tests. That code was not changed.

## 13. Visual QA

- **Screenshot coverage:**
  - Full-page screenshots of the 13 main pages at 1440, 1280, 768, 390 and 320 px, and of the 21 feature pages at 1440 and 390 px.
  - That is 107 screenshots after the changes and 97 at baseline (the baseline had 11 main pages).
  - The first-screen crops are kept in `evidence/baseline/` and `evidence/post/` for the home, pricing, product and enterprise pages, plus teams and security after the changes. The full set is regenerated by `capture.mjs --shots`.
- **Viewports:** 1440, 1280, 768, 390 and 320 px.
  - No sideways overflow on any page at 1440 or 390 px, at either stage.
  - The 1280, 768 and 320 px screenshots of the main pages were inspected visually.
- **Major visual changes:**
  - the new audiences, steps and core-parts sections, in the existing card language;
  - plain bullets in the trust list;
  - the smaller pricing title;
  - the new `/teams` and `/security` pages built from the existing site components.
  - The homepage is 10,943 px tall at 1440 px (was 12,031) and 15,478 px at 390 px (was 16,776).
- **Defect found and fixed:** the homepage core-part links were underlined by a generic `main li a` rule. A class was added.
- **Remaining defects:** none found. The pricing figure at the 1440×900 fold is a layout observation, not a defect.

## 14. NEXUS verification

Every entry below was written with `import_session_knowledge` after a dry run, then read back in full with `get_memory`. The check covered the title, the persona and stage tags, the audit identifier, and the complete content. All twelve are separate entries.

| Entry | Id | Verified | Tags |
|---|---:|---|---|
| AVEN Website Baseline Reflection: Stacey | 252 | Yes, full content | persona:stacey, stage:baseline, WCA-2026-11-30-B |
| AVEN Website Baseline Reflection: Caitlyn | 253 | Yes, full content | persona:caitlyn, stage:baseline, WCA-2026-11-30-B |
| AVEN Website Baseline Reflection: Kinori | 254 | Yes, full content | persona:kinori, stage:baseline, WCA-2026-11-30-B |
| AVEN Website Baseline Reflection: Trevor | 255 | Yes, full content | persona:trevor, stage:baseline, WCA-2026-11-30-B |
| AVEN Website Baseline Reflection: Jaden | 256 | Yes, full content | persona:jaden, stage:baseline, WCA-2026-11-30-B |
| AVEN Website Post-Remediation Reflection: Stacey | 261 | Yes, full content | persona:stacey, stage:post-remediation, WCA-2026-11-30-P |
| AVEN Website Post-Remediation Reflection: Caitlyn | 262 | Yes, full content | persona:caitlyn, stage:post-remediation, WCA-2026-11-30-P |
| AVEN Website Post-Remediation Reflection: Kinori | 263 | Yes, full content | persona:kinori, stage:post-remediation, WCA-2026-11-30-P |
| AVEN Website Post-Remediation Reflection: Trevor | 264 | Yes, full content | persona:trevor, stage:post-remediation, WCA-2026-11-30-P |
| AVEN Website Post-Remediation Reflection: Jaden | 265 | Yes, full content | persona:jaden, stage:post-remediation, WCA-2026-11-30-P |
| AVEN Website Clarity Audit: Baseline Persona Reflections | 257 | Yes | index, stage:baseline |
| AVEN Website Clarity Audit: Post-Remediation Persona Reflections | 266 | Yes | index, stage:post-remediation |

**Notes:**
- **Duplicate merging.** NEXUS's duplicate detection twice merged early post-remediation drafts into existing entries, recorded as "repeat observation" sources. This affected #252, #254, #255, #256 and #261.
  - The tags and content of those entries were restored and re-verified.
  - Their source lists still show the extra "repeat observation" lines.
- **Repository copies.** The post-remediation entries were reordered so each opens with stage-specific content. This is why some repository copies open differently from their baseline counterparts.
- **Status.** NEXUS marks new entries "proposed" or "needs_review" until you review them, so they do not yet appear in NEXUS search.

## 15. Documentation

All of it is in `docs/website-clarity-audit/` in the AVEN. repository:

| File | What it holds |
|---|---|
| `README.md` | Map of the folder |
| `01-METHODOLOGY-AND-PERSONAS.md` | Methodology and the persona profiles |
| `02-BASELINE-AUDIT.md` | Inventory, page-level, navigation, misconceptions, trust and conversion, responsive, accessibility, consistency, collective analysis |
| `03-COMPETITIVE-BENCHMARK.md` | Competitive benchmark |
| `04-IMPROVEMENT-STRATEGY.md` | Strategy, written before implementation |
| `05-IMPLEMENTATION-REPORT.md` | What was changed, by file |
| `06-COMPARISON.md` | Post-remediation methodology and scorecard, comparison, misconception status, remaining issues |
| `07-TESTING-RESULTS.md` | Tests and visual QA |
| `BENCHMARK.md` | Permanent benchmark, regression protocol, NEXUS references |
| `FINAL-REPORT.md` | This report |
| `scores.mjs` | Scores and arithmetic |
| `reflections/` | The ten reflection copies |
| `evidence/` | Page captures and first-screen screenshots for both stages |

The capture tool is `apps/web/e2e/clarity/capture.mjs`.

## 16. Permanent benchmark

`BENCHMARK.md` fixes the following, so that future scores are comparable:
- the five personas;
- their behavioural rules;
- the tests and the 100-point rubric;
- the evidence tool.

It records the baseline (60.2) and the current benchmark (82.2) as history. `scores.mjs` holds every audit's category points.

It also defines:
- **What counts as a significant public-facing change.** Examples: the hero, the navigation, pricing, page or part names, trust claims, a shared-component redesign. Trivial edits are excluded.
- **Which personas each kind of change affects.**
- **A ten-step targeted re-audit:** identify changes, affected personas, capture, re-evaluate fresh, score, compare, fix regressions, update the benchmark, write NEXUS entries, document.
- **The regression thresholds:** a drop of 3 or more points for a persona, or of 1 or more in a category average.
- **The NEXUS title pattern** and the dry-run-then-verify routine.

The "website clarity essentials" browser tests guard the most important fixes automatically on every test run.

## 17. Final verdict

- **Understandable to someone with very poor technology skills?** Mostly. Stacey now gets what it is, who it's for and how to start (68, Partial). The slogan, office-only examples and deeper feature pages still trip her up.
- **To a business student?** Yes (86). Practical, priced clearly, with a student example.
- **To an analytical, technology-capable professional?** Yes (89). The structure is now logical; the page is still longer than it needs to be.
- **To a busy working professional?** Yes (80). The first screen and the steps answer his questions in a skim.
- **To a team leader evaluating software?** Yes (88). `/teams` and `/security` answer almost everything; hosting is "ask us".
- **Within five seconds?** Yes, through the audience line and the subtitle, not the headline itself.
- **Within thirty seconds?** Yes: what, for whom, cost, no card, four steps.
- **Within two minutes?** Yes, including AI behaviour, plans and trust.
- **Accessible and usable across devices?** By automated checks and manual spot checks, yes: 0 axe violations on 129 pages, no sideways overflow measured at 1440 or 390 px, none seen in the 1280, 768 and 320 px screenshots, keyboard-operable menus. This is not a formal WCAG conformance claim.
- **Clear enough for a broad audience?** Yes for four of five personas (Good). Partial for the least technical.
- **Credible?** Yes. It is honest about limits ("What we don't claim", coming-soon platforms) and contains no invented proof.
- **Is the conversion journey clear?** Yes: Start free, no card, four stated steps; "Talk to us" for teams.
- **Single biggest remaining improvement:** replace the company-launch scenario in the hero demo and "A day in AVEN" with examples that match the audience the first screen now promises (a student group project and a freelancer's client job). It would lift Stacey and Caitlyn most, and would let the day story stop repeating the hero (Kinori, Trevor).
