# Testing results and visual QA

All runs were on 30 November 2026, on the working tree with the clarity changes. Nothing was deployed.

## Automated tests (run from `apps/web`)

| Check | Command | Result |
|---|---|---|
| Typecheck | `npm run typecheck` | Pass (exit 0) |
| Lint | `npm run lint` | Pass (exit 0, no warnings printed) |
| Unit tests | `npm test` | 216 passed, 0 failed |
| Component tests | `npm run test:components` | 13 files, 77 tests passed |
| Public browser tests on a production build | `E2E_WEB_PROD=1 E2E_WEB_PORT=3200 E2E_NO_TEST_USER=1 node e2e/run.mjs website.spec.ts public.spec.ts accessibility.spec.ts` | **Second run: 51 passed, 0 failed.** That is 28 in website, 14 in public and 9 in accessibility. |

### What the first browser run found

The first run had 45 passed and 6 failed. All 6 were tests out of step with the changes, not site defects:
- **Demo tests that still opened the homepage.** Five demo tests opened `/` for demos this audit moved elsewhere:
  - the ecosystem map and the request trail are now on `/product`;
  - the task board is on `/features/tasks`;
  - the workflow demo is on `/features/automations`.

  The tests now open those pages.
- **The new pricing-unit test.** It matched the "Pro" card with a text filter, which also matched "group project" on the Free card. It now selects each card by its heading.

After these fixes, typecheck and lint were run again and passed.

### Not run

- The signed-in suites (`authenticated.spec.ts`, `workspace-perf.spec.ts`). They test the workspace app, which this audit did not change, and they create a throwaway Clerk test user.
- The API tests. The API was not changed.

## Evidence capture (`apps/web/e2e/clarity/capture.mjs`)

| Stage | Pages | axe violations (WCAG 2.0/2.1/2.2 A and AA, reduced motion) | Sideways overflow at 1440 / 390 px | Non-200 responses |
|---|---:|---:|---:|---:|
| Baseline | 127 | 3. All colour contrast, all mid-animation artifacts; see `02-BASELINE-AUDIT.md` §7 and `05-IMPLEMENTATION-REPORT.md` #1. | 0 / 0 | 0 |
| Post-remediation | 129 | 0 | 0 / 0 | 0 |

## Visual QA

- **Coverage:**
  - Full-page screenshots of the main pages at 1440, 1280, 768, 390 and 320 px, and of the 21 feature pages at 1440 and 390 px.
  - There are 97 screenshots at baseline (11 main pages) and 107 after the changes (13 main pages, including `/teams` and `/security`).
  - First-screen crops are kept in `evidence/baseline/` and `evidence/post/`. The full set is regenerated with `--shots`; it is too large to keep in the repository.
- **Viewports:** 1440, 1280, 768, 390 and 320 px.
  - Overflow was measured automatically at 1440 and 390 px.
  - The 1280, 768 and 320 px screenshots of the main pages were checked visually. No clipped text, overlapping elements or sideways scroll was seen.
- **Major visual changes:**
  - the hero kicker and subtitle;
  - the new audiences, steps and core-parts sections, in the existing card styles;
  - bullets in the trust list;
  - the smaller pricing title, so the plans start on the first screen;
  - the new `/teams` and `/security` pages built from the existing site components.

  The homepage is 10,943 px tall at 1440 px (was 12,031) and 15,478 px at 390 px (was 16,776).
- **Defect found and fixed:** the homepage core-part links were underlined by the generic `.site main li a:not([class])` rule. They now have the `site-core-link` class.
- **Remaining:** no visual defects found. On `/pricing` at 1440×900 the price figure sits at the bottom edge of the first screen. This is a layout observation, listed in the remaining issues.

## WCA-2026-11-30-O (optimisation round)

All runs were on 30 November 2026, on the working tree with the optimisation changes (base commit 1a4b58e). Nothing was deployed.

| Check | Result |
|---|---|
| `npm run typecheck` | Pass (run again on the final code) |
| `npm run lint` | Pass |
| `npm test` | 216 passed, 0 failed |
| `npm run test:components` | 13 files, 77 tests passed |
| Public browser tests on a production build (`E2E_WEB_PROD=1 E2E_WEB_PORT=3200 E2E_NO_TEST_USER=1 node e2e/run.mjs website.spec.ts public.spec.ts accessibility.spec.ts`) | **Final run: 52 passed, 0 failed.** There is one more test than before: the new /pricing first-screen test. |

### What the earlier browser runs found
- **Run 1: 51 passed, 1 failed.** The new test "every plan's price and button are visible without scrolling" failed. In the production build, the Pro card's three-line tagline put its button at 908 px on a 900 px screen; the dev-server check had measured only the Free card.
  - This was a real layout defect against the goal, not a test problem.
  - Fixed by tightening the spacing above the plans.
- **Run 2: 51 passed, 1 failed.** The pricing test passed. The Product-menu keyboard test timed out waiting for navigation (55.7 s, against 9.6 s in run 1) while the evidence capture was compiling pages on the same machine.
  - The menu was not changed.
  - **Run 3**, on a quiet machine, passed all 52 with no code change between runs 2 and 3. It is recorded here as load-related flakiness, not hidden.

### Tests changed, and why
- The hero and assistant demo tests now look for the new example text:
  - "Write survey results" and "Finish the literature review", instead of "Prepare press kit" and "Finalise launch announcement";
  - "Friday's calendar" instead of "Thursday's".

  The interactions they test (confirm, progress 2 of 6 → 2 of 7 → 3 of 7, the proposal that waits for Confirm) are unchanged. The content changed on purpose.
- The pricing-units test now scopes its "no per workspace" check to the hero facts list, because /pricing has a second facts list for AI credits.
- New clarity tests check:
  - the hero example;
  - Study Coach on the Students card;
  - the day story's example lead;
  - the AI credit pool and run-out text;
  - every price and button within the first 900 px at 1440 px.

### Evidence capture (`capture.mjs`, against the local site)
| Stage | Pages | axe violations | Sideways overflow 1440 / 390 | Non-200 |
|---|---:|---:|---:|---:|
| Optimisation (O) | 129 | 0 | 0 / 0 | 0 |

- **Homepage size:**
  - 1,261 words (P: 1,249);
  - 10,662 px tall at 1440 px (P: 10,943).

  Removing the repetition saved about as many words as the fuller day story added (problem, action and outcome per moment). The page is shorter, not lighter in words.
- **Changed feature pages:** they grew a little because they now explain before naming, for example `/features/databases` went from 281 to 400 words.
- **Data:** `evidence/optimisation-pages.json`.
- **First screens:** `evidence/optimisation/` (home, pricing and databases at 1440×900 and 390×844).

### Visual QA (O)
- **Viewports checked:**
  - 1440, 1280, 768, 390 and 320 px, for the homepage (hero, demo, audiences, day story), /pricing and /features/databases;
  - full-page screenshots of all 13 main pages at all five widths, and of the feature pages at 1440 and 390 px, from the capture.
- **/pricing first screen:**
  - 1440×900: all four prices and buttons are visible (confirmed by the production test).
  - 1280×900: all four are visible.
  - 768×1024: Free and Plus are visible; Pro and Business are in the second row of the 2×2 grid, one scroll away.
  - 390×844: the Free price is visible.
- **No defects found:** no clipped text, overlapping elements or sideways scroll in the changed sections. The hero task title "Finish the literature review" wraps to two lines on its card, which reads well.
- **Real product screenshots:** re-captured from the app with `npm run capture:site`, using a throwaway database and a Clerk development test user that was deleted afterwards. They were checked by eye: home, tasks, calendar, the project with its hand-in date, and the report plan document.

## WCA-2026-11-30-C (clarity compression round)

All runs were on 30 November 2026, on the working tree with the compression changes (base commit 49ba342). Nothing was deployed.

| Check | Result |
|---|---|
| `npm run typecheck`, `npm run lint` | Pass |
| `npm test` | 216 passed, 0 failed |
| `npm run test:components` | 13 files, 77 tests passed |
| Public browser tests on a production build | **53 passed, 0 failed, on the first run** (one more than O) |
| `capture.mjs`, 129 pages | 0 axe violations, 0 sideways overflow at 1440 and 390 px, 0 non-200 responses |

### Tests changed, and why
- **Credit section assertion:** "everyone in the workspace uses the same allowance" became "uses one allowance". The pooling sentence was rewritten on purpose, to say "per paid seat; guests share it but don't add to it".
- **New:** the Product menu shows the six everyday parts first (6 links), shows 15 more, and links to 21 distinct parts in total.
- **New:** the credit table has four plan rows, the Free ceiling ("about 100") and the "not averages" label.

### Visual QA (C)
- **Product menu:** 1440, 1280 and 1100 px.
- **Phone menu:** 390 px.
- **Homepage and /pricing:** full-page shots at 1440 and 390 px.
- **Plan cards and the credit table:** 768 and 320 px.
- **Capture:** all main pages at 1440, 1280, 768, 390 and 320 px.

Defects found and fixed during QA:
1. **Menu names dark on the night panel.** The menu's everyday names inherited a dark `strong` colour; specificity was raised.
2. **Stretched button on the Free plan card.** Removing the limit list left a stretchy grid row, which made the Free card's button a tall oval; the card is now three rows.
3. **Credit table overflowing its column.** It inherited the 720 px minimum width of the comparison table; that minimum was removed for this table.

No other defects were seen: no clipped text, overlaps or sideways scroll.
