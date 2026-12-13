# Motion overhaul: delivery report

Baseline: `2183833` (tag `pre-motion-overhaul`). Route checklist: [MOTION-AUDIT.md](MOTION-AUDIT.md). Measurements: [MOTION-PERFORMANCE.md](MOTION-PERFORMANCE.md).

## 1. Routes audited
Every signed-in route under `/workspace`, opened in headless Chrome at full and reduced motion. The table in MOTION-AUDIT.md says per route what moved and what was not checked. Public marketing pages were not changed; shared stylesheets keep their old timings as fallbacks there.

## 2. Areas improved
Shell and dock, Home and dashboards, tasks, projects, calendar, documents, databases, messages, intelligence, analytics, automations, settings, the remaining list pages and the client portal.

## 3. Motion added
Page and card entrances, staggered dashboards, reorder glides (lists of 50 items or fewer), a sliding dock highlight, press and hover feedback, menu, tooltip and dialog entrances, number count-ups on real changes, chart and progress growth, calendar period slides, message and row arrivals, task, milestone and project completion bursts.

## 4. Shared pieces
`apps/web/app/workspace/motion.css` (tokens and classes) and `workspace/motion/` (`useMotionLevel`, `useFlip`, `CountUp`, `usePresence`, `Celebration`; see its README). New setting: Settings → Motion (Full, Balanced, Minimal), saved on the account. The system's reduce-motion setting always wins.

## 5. Files
123 files before this report; `git diff --stat 2183833` lists them. One additive database migration: `20261224000000_user_motion_level` (nullable column). The setting is included in account export and deletion, as is `dockPosition`, which was missing there.

## 6. Dependencies
None added. CSS and the Web Animations API only.

## 7. Performance
None of the six timed interactions is slower than the old build; small differences are within noise. The first version of the overhaul was not: completing a task took 136 ms against 88 ms, because a CSS `:has()` gate restyled the whole page on every change. Fixed (72 ms) and guarded by a test. No memory leak seen; about 1 KB more JavaScript per screen (document editor about 19 KB more). Page-load timings were taken on a loaded machine and show nothing either way. **60 FPS is not verified.**

## 8. Accessibility
Reduce-motion and Minimal remove movement; entrances never leave content hidden; count-ups give screen readers the final value; decorative bursts are hidden from them. Checked by code review and the browser suite, not with a screen reader.

## 9. Browser results
Full suite on the final application code, headless Chrome, production build: 379 passed, 3 failed, 5 skipped. All 3 failures came from a new calendar check that dated its deadline wrongly (two directly, one through the restarts that followed). After correcting the test, the motion spec was run again: 18 passed. The full suite was not repeated after that test-only change.

## 10. Regression results
On the final code: typecheck and lint clean; unit tests 461 (API), 245 (web), 25 (shared packages and others), 88 component and 719 API integration tests on a fresh database, all passing. The API and web production builds succeed. No existing test was removed, weakened or skipped.

## 11. Limitations
- Nobody has judged how the motion looks or feels. Most glides, celebrations and chart animations were not watched; the test data is small and the test account is on the Free plan.
- Safari, Firefox, real phones, touch, screen readers, dark mode or forced colours in motion, and frame rate on a real display are unchecked.
- Not built: exit animations (except the Create menu), a toast component, a sliding tab indicator, block-insertion animation inside the editor, database column resize and record-expand motion, calendar sync and export progress indicators. Chart tooltips are still native.
- Some progress and chart bars animate width or height.
- Predates this work, not fixed: fast page switching can get HTTP 429 from the billing read (inferred from code). One run saw the public header menu order differ after a reload; it did not recur.

## 12. Screenshots
`motion-evidence/` (screenshots and `navigation.webm`).

## 13. Who did what
| Agent | Work |
|---|---|
| 1 Architecture | Tokens, helpers, motion setting |
| 2 Shell | Dock, shell, Home, dashboards, shared controls |
| 3 Productivity | Tasks, projects, calendar, documents, databases |
| 4 Intelligence and communication | Intelligence, messages, analytics, automations, settings, other pages |
| 5 Performance and accessibility | Before and after measurements, accessibility review |
| 6 QA | Browser tests, route audit; fixed dashboards sliding off narrow screens and cards flashing on re-sort |

Integration fixed the calendar's faded task deadlines (an older bug) and the style recalculation regression.

## 14. Commits
`git log 2183833..main`.

## 15. Readiness
The motion work passes the checks above. It is not proof of production readiness: AVEN is still **not production ready** for the owner-held reasons in [OWNER-ACTIONS.md](OWNER-ACTIONS.md). Nothing was deployed. The new migration must be applied wherever the API is deployed.
