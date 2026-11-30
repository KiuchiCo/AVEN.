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
