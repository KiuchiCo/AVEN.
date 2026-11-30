# Post-remediation audit and comparison (WCA-2026-11-30-P)

> Superseded as the current benchmark by WCA-2026-11-30-O. The misconception statuses and remaining issues after that round are in `08-OPTIMISATION-AUDIT.md` §6 and §7. This document is kept unchanged as the record of WCA-2026-11-30-P.

## Post-remediation methodology

- **Site tested:** commit 1e157c7 plus the uncommitted clarity changes listed in `05-IMPLEMENTATION-REPORT.md`, served locally. Nothing was deployed.
- **Evidence:**
  - `node apps/web/e2e/clarity/capture.mjs <base> <out> --shots` was run again on every sitemap page (129 pages, 2 more than the baseline: `/teams` and `/security`) at 1440 and 390 px, with reduced motion.
  - It records the text, headings, calls to action, navigation, word counts, axe results and overflow (`evidence/post-pages.json`).
  - It also takes full-page screenshots. The 13 main pages were shot at 1440, 1280, 768, 390 and 320 px, and the 21 feature pages at 1440 and 390 px.
- **Method:** the same five personas, behavioural rules, tests (5 s, 30 s, 2 min, seven tasks each) and 100-point rubric as the baseline (`01-METHODOLOGY-AND-PERSONAS.md`).
  - Each persona was evaluated afresh, as a first visit with no memory of the old site.
  - Each score was justified per category from the new pages, without being anchored to the baseline score.
- **Limitation:** the same as the baseline. These are simulated evaluations grounded in captured evidence, not research with real people. A real five-second test with real participants would be the next level of evidence.

## Post-remediation scorecard

| Persona | Score | Interpretation | NEXUS entry |
|---|---:|---|---|
| Stacey | 68 | Partial comprehension | AVEN Website Post-Remediation Reflection: Stacey (#261) |
| Caitlyn | 86 | Good comprehension | AVEN Website Post-Remediation Reflection: Caitlyn (#262) |
| Kinori | 89 | Good comprehension | AVEN Website Post-Remediation Reflection: Kinori (#263) |
| Trevor | 80 | Good comprehension | AVEN Website Post-Remediation Reflection: Trevor (#264) |
| Jaden | 88 | Good comprehension | AVEN Website Post-Remediation Reflection: Jaden (#265) |
| **Average** | **82.2** | Good comprehension | Index: AVEN Website Clarity Audit: Post-Remediation Persona Reflections (#266) |

The per-category points are in each reflection and in `scores.mjs`. Run `node docs/website-clarity-audit/scores.mjs` to print the totals and the comparison.

## Baseline to post

| Persona | Baseline | Post | Change |
|---|---:|---:|---:|
| Stacey | 35 (Severe communication failure) | 68 (Partial) | +33 |
| Caitlyn | 63 (Partial) | 86 (Good) | +23 |
| Kinori | 76 (Good) | 89 (Good) | +13 |
| Trevor | 60 (Partial) | 80 (Good) | +20 |
| Jaden | 67 (Partial) | 88 (Good) | +21 |
| **Average** | **60.2** | **82.2** | **+22.0** |

| Category (max) | Baseline average | Post average | Change |
|---|---:|---:|---:|
| What AVEN is (20) | 13.0 | 17.0 | +4.0 |
| Problems it solves (15) | 10.0 | 11.4 | +1.4 |
| Major functionality (15) | 8.6 | 11.8 | +3.2 |
| AVEN Intelligence (10) | 6.2 | 7.8 | +1.6 |
| Target audience (10) | 4.0 | 9.0 | +5.0 |
| Pricing and plans (10) | 6.2 | 8.4 | +2.2 |
| Trust, privacy, security (10) | 4.8 | 7.6 | +2.8 |
| What to do next (10) | 7.4 | 9.2 | +1.8 |

The biggest gains were in the areas the strategy targeted first: audience (+5.0), what AVEN is (+4.0) and major functionality (+3.2). The smallest gain was in "problems it solves" (+1.4). For Stacey, the "many apps" problem is still a grown-up problem, and Trevor still skips the detail.

## Timed tests, baseline to post

| Test | Baseline | Post |
|---|---|---|
| 5 seconds | None of the five could say who it is for. Stacey could not say what it is. | All five name the category and the audience from the first screen. Stacey reads the slogan literally for a moment. |
| 30 seconds | "Take the tour" led to more text, and there were no first steps. | "See how it works" leads to four steps. All five can name the next action and what happens after it. |
| 2 minutes | Team, security, billing and start-up answers lived in collapsed FAQ answers. | Each is answered on the main path or on a dedicated page (/teams, /security, /pricing). |

## Page-level findings, post

| Page | Change in comprehension | Remaining issue |
|---|---|---|
| `/` | Audience, category, start-up steps and the six core parts now come before the deeper story. The page is 10,943 px tall at 1440 px (was 12,031) and 15,478 px at 390 px (was 16,776). | Still 1,249 words (was 1,266): clearer, not much shorter. The day story repeats the hero's company-launch scenario. |
| `/pricing` | Plans start on the first screen. Every card has a unit and a "for whom" line. AI credits are explained in usage terms. | At 1440×900 the price figure sits at the bottom edge of the first screen. Credits have no practical quantity. Whether Business credits pool is not stated. |
| `/teams` (new) | Roles, guests vs client spaces vs share links, onboarding and plan by team size are all on one page. | None found by the personas. |
| `/security` (new) | One honest page, including "What we don't claim". | Hosting region and backups are not published (only "ask us"). |
| `/product` | Holds the 21-part map and the request trail, under the renamed groups. | The full set is still large, which is acceptable behind "See all". |
| Feature pages | Names now match the app. | `/features/databases` still says "properties" and "relations" (Stacey). |
| `/faq` | The "Words AVEN. uses" glossary helped Stacey. | Still not in the desktop header (it is in the phone menu and footer). |
| `/about` | No longer repeats the homepage H1. | Not re-scored separately. |

## Misconception database: status after remediation

| ID | Misconception | Status | Evidence |
|---|---|---|---|
| M1 | "It organises my whole life" / unsure what kind of app | **Partly resolved** | The subtitle defines it. The slogan still misleads Stacey for a moment. |
| M2 | "It's for offices, not for me" | **Partly resolved** | The audience is named, with a Students card. The hero demo and day story are still company examples. |
| M3 | "Take the tour" is a tour | **Resolved** | It is now "See how it works", going to `#how`. |
| M4 | Plus and Pro are per person | **Resolved** | The unit is printed on every card. |
| M5 | Every plan is "per workspace" | **Resolved** | The pricing facts list has been corrected. |
| M6 | Plus is only for one person | **Resolved** | The plan-fit line reads "For one person, or up to 3 people, who need more room." |
| M7 | Enterprise is the team plan | **Resolved** | Teams is in the header; Enterprise moved down. |
| M8 | Universal Capture is an extension | **Resolved** | It is renamed Intake. |
| M9 | "How many questions is an AI credit?" | **Partly resolved** | The credits are explained in usage terms, not as a quantity. |
| M10 | "No security information exists" | **Resolved** | `/security` exists, in the header and the footer. |
| M11 | A team of five must buy Business | **Resolved** | The "Which plan fits your team" table. |
| M12 | "I'd have to set everything up from scratch" | **Resolved** | The four steps mention calendar sync and CSV import. |
| M13 | "Checked on the server", Clerk and Stripe mean nothing | **Mostly resolved** | The wording is plain. Clerk and Stripe are still just names to Stacey. |
| N1 (new) | "Freelancers": Stacey doesn't know the word | **Introduced, minor** | It comes from the new audience line. It is acceptable because "students" is right next to it. |
| N2 (surfaced) | Do Business AI credits pool across the workspace? | **Open** | Jaden infers that they pool. The site doesn't say. |

## Remaining issues (ranked)

1. **The headline is a slogan.** "Your entire world, organised." carries no category, so meaning depends on the line under it (Stacey, Caitlyn, Kinori). This was kept deliberately as the brand line; see the trade-offs in `05-IMPLEMENTATION-REPORT.md`.
2. **The examples are all company work.** The hero demo and "A day in AVEN" use a company product launch. There is no student example (Stacey, Caitlyn).
3. **AI credits have no practical quantity** (Stacey, Caitlyn, Trevor). This needs real usage data before a number can be stated honestly.
4. **The homepage is still long:** about 1,250 words, with the day story duplicating the hero scenario (Kinori, Trevor).
5. **Hosting region and backups are unpublished,** and whether Business credits pool is not stated (Jaden). This is a business decision, not copy.
6. **On `/pricing` at 1440×900 the price figure sits at the first-screen edge** (Trevor).
7. **The Study Coach is not mentioned on the Students card** (Caitlyn).
8. **Some feature pages are written for people who already run projects,** for example `/features/databases` (Stacey, Caitlyn).
