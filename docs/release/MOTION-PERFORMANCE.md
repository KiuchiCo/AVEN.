# Motion overhaul: performance and accessibility

Compared: `apps/web/e2e/perf/*-motion-before.json` and `*-motion-after.json` (production build, 5000 tasks, median of 3 loads).
Command: `E2E_PERF=1 E2E_WEB_PROD=1 E2E_PERF_TASKS=5000 E2E_PERF_LABEL=motion-after E2E_WEB_PORT=3400 E2E_API_PORT=4400 node e2e/run.mjs workspace-perf.spec.ts --workers=1` (11 passed).

## How far to trust it

- The machine was heavily loaded both times. After run: load 61.68 71.25 68.86 at start, 78.62 91.73 76.05 at end. The baseline did not record a number.
- LCP, TBT, long tasks and input latency move with load. Screens improved and worsened by several times in both directions, so these show **no conclusion**, neither a gain nor a regression.
- JS KB is close to deterministic where a screen's requests and prefetches match between runs. Heap per screen is cumulative over one browser session and swings with garbage collection; use the memory test instead.
- The baseline build (22:42) predates the motion foundation merge (22:54), so the comparison covers the whole overhaul.

## Before → after

| Screen | LCP ms | CLS | TBT ms | Long tasks | Heap MB | JS KB |
|---|---|---|---|---|---|---|
| home | 2280 → 1040 | 0 → 0 | 15 → 0 | 1 → 0 | 47.36 → 40.17 | 552.58 → 553.77 |
| my tasks | 3528 → 1712 | 0.01 → 0.01 | 182 → 27 | 5 → 2 | 64.91 → 54.59 | 537.23 → 538.03 |
| projects | 2112 → 1188 | 0 → 0 | 17 → 12 | 2 → 1 | 110.84 → 82.16 | 544.14 → 544.87 |
| project | 3632 → 3588 | 0 → 0 | 66 → 12 | 2 → 2 | 99.58 → 126.57 | 546.09 → 546.63 |
| task detail | 4244 → 2720 | 0.09 → 0.1 | 153 → 57 | 3 → 1 | 80.49 → 140.74 | 533.9 → 534.03 |
| documents | 1600 → 1164 | 0 → 0 | 153 → 44 | 7 → 1 | 119.51 → 132.62 | 545.5 → 545.89 |
| document editor | 2724 → 1728 | 0 → 0 | 90 → 69 | 3 → 2 | 130.97 → 174.16 | 684.77 → 703.47 |
| databases | 2732 → 1148 | 0.14 → 0.14 | 82 → 8 | 2 → 1 | 150.86 → 204.92 | 537.45 → 538.22 |
| calendar | 2136 → 1420 | 0.03 → 0.03 | 88 → 0 | 2 → 0 | 190.74 → 233.68 | 540.37 → 540.72 |
| knowledge | 1212 → 1192 | 0 → 0 | 2 → 1 | 1 → 1 | 219.6 → 272.2 | 535.85 → 535.81 |
| search | 824 → 1736 | 0.06 → 0.06 | 4 → 92 | 1 → 3 | 235.73 → 294.22 | 531.38 → 531.3 |
| inbox | 952 → 2248 | 0 → 0 | 0 → 160 | 0 → 5 | 276.02 → 243.74 | 537.23 → 538.03 |
| activity | 852 → 2916 | 0 → 0 | 0 → 85 | 0 → 2 | 227.63 → 265.08 | 529.14 → 529.06 |
| messages | 1196 → 2560 | 0 → 0 | 9 → 0 | 1 → 0 | 245.23 → 193.82 | 535.11 → 535.15 |
| whiteboards | 1220 → 1216 | 0 → 0 | 0 → 0 | 0 → 0 | 267 → 213.16 | 529.81 → 529.72 |
| automations | 836 → 1104 | 0.01 → 0.01 | 0 → 0 | 0 → 0 | 292.39 → 236.85 | 538.64 → 539.02 |
| intelligence | 984 → 1112 | 0 → 0 | 32 → 13 | 1 → 1 | 324.31 → 266.8 | 536.32 → 536.57 |
| analytics | 752 → 1592 | 0 → 0 | 0 → 40 | 0 → 2 | 337.59 → 282.03 | 532.52 → 532.78 |
| members | 896 → 1836 | 0.01 → 0.01 | 0 → 152 | 0 → 4 | 364.06 → 310.55 | 529.89 → 529.8 |
| settings | 1736 → 4368 | 0.29 → 0 | 13 → 89 | 2 → 3 | 403.26 → 353.67 | 540.05 → 540.23 |

## Readings

- JS: about +1 KB or less on every screen except the document editor, +18.7 KB (684.77 → 703.47, API requests 9 → 11). The editor also had more prefetches (20 → 31) and API data (37 → 61 KB) in the after run, so the extra JS is probably timing-dependent loading; not confirmed.
- CLS: unchanged except settings (0.29 → 0) and task detail (0.09 → 0.1). Causes not investigated.
- Memory (6 rounds of navigation): heap 18.6 MB → 18.6 MB after idle, 27 window listeners and 0 intervals in both. No leak visible.
- Interactions: see the next section, which replaces the earlier loaded-machine figures.
- API waterfall: every page was faster in the after run, which reflects the machine or network, not this change.
- Source of the motion stylesheets is about 25 KB unminified. Built CSS size was not compared.

## Interaction latency, re-measured, and one regression fixed

Same data (5000 tasks), 7 runs each, old build (2183833 web, current API) and new build back to back. Input latency in ms (median).

| Interaction | Before | Overhaul as first built | After the fix |
|---|---|---|---|
| type a search | 56 | 72 | 40 |
| complete a task | 88 | 136 | 72 |
| open a task | 24 | 24 | 24 |
| board view switch | 40 | 48 | 32 |
| go to calendar | 32 | 48 | 24 |
| go to projects | 24 | 48 | 24 |

The regression was real. The motion tokens were gated with `:root:has(.workspace-app)`, which made Chrome restyle the whole page (7,200 elements) on every change: about 340 ms of style work to complete one task, against 18 ms without it. The gate is now `:root:has(> body > .workspace-app)`, and a unit test keeps it that way.

"Before" is in `workspace-motion-quiet-before.json` and "after the fix" in `workspace-motion-quiet-after.json`; the middle column comes from a run whose file the last one overwrote. Load averages were 5 to 24, so small differences mean nothing.

Frames: a requestAnimationFrame sampler ran during each interaction in headless Chrome. Every run had frames over 33 ms in both builds (the windows include data loading), and the counts moved both ways. **60 FPS is not verified.**

## Accessibility and robustness checks (code review of the diff, not a screen reader session)

- Reduced motion: system setting forces the minimal tokens in CSS and in `useMotionLevel()`; shimmer and working pulses stop.
- No entrance waits on `animationend`; entrances fill `backwards`, so content is visible if an animation never runs.
- Exit (create menu only): removed by a timer, `inert` and click-through while closing.
- CountUp: screen readers get the final value, moving digits are `aria-hidden`. Fixed: a NaN value would have looped rendering.
- Celebration: `aria-hidden`, takes no clicks, timer cleaned up.
- Timers, listeners and animation frames added by the diff have cleanup.
- No new `will-change` or `backdrop-filter`. Looping animations only on loading and working indicators.
- Left as is: some progress and chart bars transition `width`/`height` (and SVG `x`/`y`) when data changes. Small one-off moves; changing them needs markup changes.
- Unit tests (`tests/motion.test.mjs`), task completion component test and `tsc --noEmit` pass.

## Not measured

Frame rate on a real display (only the rough headless sampler above), a quiet-machine timing of page loads, real devices or slow CPU/network, built CSS size, screen reader and keyboard walkthroughs, contrast.
