# AVEN. website clarity benchmark

This is the permanent benchmark for AVEN.'s public website. Use it in any future session (human or Claude Code) to check whether a change to the public website makes AVEN. easier or harder to understand.

## Purpose

Five simulated personas, each with fixed behavioural rules, read the website and are scored on the same 100-point rubric every time. Because the personas, tests and rubric do not change, scores can be compared across audits:
- A drop in a persona's score or a category average is a **comprehension regression**.
- A rise is an improvement.

The personas are simulations grounded in captured page evidence, not research with real people.

## Fixed parts (do not change between audits)

| Part | Where |
|---|---|
| Persona definitions and behavioural rules | `01-METHODOLOGY-AND-PERSONAS.md`, "The five personas" |
| Tests:<br>- five-second<br>- thirty-second<br>- two-minute<br>- seven tasks per persona<br>- navigation, page-level, trust, conversion, responsive and accessibility checks | `01-METHODOLOGY-AND-PERSONAS.md`, "Tests per persona". Each persona's seven tasks are listed in their baseline reflection. |
| 100-point rubric (20/15/15/10/10/10/10/10) and bands | `01-METHODOLOGY-AND-PERSONAS.md`, "Scoring" |
| Score arithmetic and history | `scores.mjs`. It validates every category against its maximum. |
| Evidence capture | `apps/web/e2e/clarity/capture.mjs` |

If a part ever has to change (for example a sixth persona), record a new benchmark version here and re-run the baseline on the current site first. Scores from different versions are not comparable.

## Historical results

| Audit | Date | Site version | Stacey | Caitlyn | Kinori | Trevor | Jaden | Average |
|---|---|---|---:|---:|---:|---:|---:|---:|
| WCA-2026-11-30-B (baseline) | 2026-11-30 | dd0fa74 + working tree | 35 | 63 | 76 | 60 | 67 | 60.2 |
| WCA-2026-11-30-P (post-remediation) | 2026-11-30 | 1e157c7 + uncommitted clarity changes | 68 | 86 | 89 | 80 | 88 | 82.2 |
| WCA-2026-11-30-O (optimisation, targeted re-audit) | 2026-11-30 | 1a4b58e + optimisation changes, committed as 49ba342 (`08-OPTIMISATION-AUDIT.md`) | 76 | 90 | 91 | 81 | 90 | 85.6 |
| WCA-2026-11-30-C (clarity compression, targeted re-audit, **current benchmark**) | 2026-11-30 | 49ba342 + uncommitted compression changes (`09-CLARITY-COMPRESSION-AUDIT.md`) | 81 | 92 | 94 | 84 | 91 | 88.4 |

Category averages and per-persona category points live in `scores.mjs` (`audits.baseline`, `audits.post`, `audits.optimisation`, `audits.compression`). Add each new audit there as a new key, so `node docs/website-clarity-audit/scores.mjs` prints the full history.

Technical baseline for the current benchmark (WCA-2026-11-30-C): 129 pages, 0 axe violations, 0 overflow; homepage 1,034 words and 10,130 px tall at 1440 px (`09-CLARITY-COMPRESSION-AUDIT.md` §11). For WCA-2026-11-30-O, see `08-OPTIMISATION-AUDIT.md` §8. For WCA-2026-11-30-P it was:
- 129 public pages.
- 0 axe violations (WCAG 2.2 A/AA rule set, reduced motion).
- 0 sideways overflow at 1440 and 390 px.
- Homepage: 1,249 words, 10,943 px tall at 1440 px.

## NEXUS references

The individual reflections live in NEXUS; the repository files in `reflections/` are copies.

| Stage | Persona | NEXUS title | Id |
|---|---|---|---:|
| Baseline | Stacey | AVEN Website Baseline Reflection: Stacey | 252 |
| Baseline | Caitlyn | AVEN Website Baseline Reflection: Caitlyn | 253 |
| Baseline | Kinori | AVEN Website Baseline Reflection: Kinori | 254 |
| Baseline | Trevor | AVEN Website Baseline Reflection: Trevor | 255 |
| Baseline | Jaden | AVEN Website Baseline Reflection: Jaden | 256 |
| Baseline index | all | AVEN Website Clarity Audit: Baseline Persona Reflections | 257 |
| Post-remediation | Stacey | AVEN Website Post-Remediation Reflection: Stacey | 261 |
| Post-remediation | Caitlyn | AVEN Website Post-Remediation Reflection: Caitlyn | 262 |
| Post-remediation | Kinori | AVEN Website Post-Remediation Reflection: Kinori | 263 |
| Post-remediation | Trevor | AVEN Website Post-Remediation Reflection: Trevor | 264 |
| Post-remediation | Jaden | AVEN Website Post-Remediation Reflection: Jaden | 265 |
| Post-remediation index | all | AVEN Website Clarity Audit: Post-Remediation Persona Reflections | 266 |
| Optimisation (O) | Stacey | AVEN Website 2026-11-30 Optimisation Reflection: Stacey | 287 |
| Optimisation (O) | Caitlyn | AVEN Website 2026-11-30 Optimisation Reflection: Caitlyn | 288 |
| Optimisation (O) | Kinori | AVEN Website 2026-11-30 Optimisation Reflection: Kinori | 289 |
| Optimisation (O) | Trevor | AVEN Website 2026-11-30 Optimisation Reflection: Trevor | 290 |
| Optimisation (O) | Jaden | AVEN Website 2026-11-30 Optimisation Reflection: Jaden | 291 |
| Optimisation index | all | AVEN Website Clarity Audit: 2026-11-30 Optimisation Persona Reflections | 292 |
| Clarity compression (C) | Stacey | AVEN Website 2026-11-30 Clarity Compression Reflection: Stacey | 306 |
| Clarity compression (C) | Caitlyn | AVEN Website 2026-11-30 Clarity Compression Reflection: Caitlyn | 307 |
| Clarity compression (C) | Kinori | AVEN Website 2026-11-30 Clarity Compression Reflection: Kinori | 308 |
| Clarity compression (C) | Trevor | AVEN Website 2026-11-30 Clarity Compression Reflection: Trevor | 309 |
| Clarity compression (C) | Jaden | AVEN Website 2026-11-30 Clarity Compression Reflection: Jaden | 310 |
| Clarity compression index | all | WCA-2026-11-30-C index: AVEN Website 2026-11-30 Clarity Compression Reflections | 311 |

Future audits use the title pattern `AVEN Website <Stage> Reflection: <Persona>` (for example `AVEN Website 2027-03 Regression Reflection: Trevor`), one entry per persona per stage, plus one index entry per stage.

### Notes on writing to NEXUS

NEXUS merges a new memory into an existing one when their content is very similar. The similarity seems to be driven mostly by how the content opens. The steps:
1. Always run `import_session_knowledge` with `dry_run: true` first.
2. Write only when every item reports `create`. If an item reports `reinforce`, open that persona's content with something specific to the new stage, such as the stage's main finding or decision, and dry-run again.
3. After writing, read every entry back with `get_memory` to check the title, the tags (`persona:<name>`, `stage:<stage>`, the audit id) and the full content.
4. Index entries are the most likely to match an earlier index. In WCA-2026-11-30-O the first index draft matched the baseline index #257 at 0.92; opening it with that round's code findings and new ids made it `create`.
5. Similarity also weighs the **title**. In WCA-2026-11-30-C the index matched the O index #292 at 0.93 even with entirely different content, because the titles differed only by the stage name. **Start index titles with the audit id** ("WCA-<id> index: …"). Persona entries also matched their previous-round entry once (Jaden, 0.93); opening with that stage's unique finding fixed it.

## What counts as a significant public-facing change

A significant public-facing change triggers a **targeted re-audit**. The triggers:
- Any change to the homepage hero, page order or section headings.
- Any change to the header, footer or Product menu (labels, order, groups, items).
- Any change to plan names, prices, units, limits or plan guidance, or to `/pricing`.
- A new, removed or renamed public page, or a renamed product part.
- Changes to `/teams`, `/security`, `/faq` or the trust section.
- Any change to the claims the site makes (AI behaviour, security, integrations, platforms).
- A visual redesign of shared components (cards, buttons, typography, colour).

A full five-persona audit is needed for:
- a new homepage or a navigation redesign;
- a new audience or positioning;
- a pricing model change;
- at least once a year.

These do **not** need a persona audit:
- typo fixes;
- copy edits inside a single feature page that keep its claims;
- new help articles;
- legal text updates;
- image refreshes that keep the same content;
- performance or code changes with no visible change.

The technical checks below still run for these.

## Regression protocol (targeted re-audit)

1. **Identify what changed.** Diff `apps/web/app/(site)/`, `app/sitemap.ts` and the plan catalogue since the last audit.
2. **Determine affected personas:**

   | Area changed | Personas affected |
   |---|---|
   | Hero, headings, homepage order | All five |
   | Navigation | Stacey, Trevor, Jaden |
   | Pricing | Caitlyn, Trevor, Jaden |
   | Teams, roles or sharing | Jaden |
   | Security or trust | Jaden, Kinori |
   | Feature names and the Product menu | Stacey, Kinori |
   | Page length | Trevor, Kinori |

3. **Capture evidence.** Start the site:
   - production build: `E2E_WEB_PROD=1`; or
   - `next start` on a free port; port 3100 is often taken, so use 3200 or 3300.

   Then run:
   ```
   node apps/web/e2e/clarity/capture.mjs http://localhost:<port> <scratch>/after --shots
   ```
   Compare `pages.json` with `evidence/post-pages.json`, using:
   - words;
   - headings;
   - calls to action;
   - navigation;
   - axe;
   - overflow.
4. **Re-evaluate** the affected pages and journeys for each affected persona: the five-second, thirty-second and two-minute tests and the persona's seven tasks. Each persona is evaluated fresh, from the page evidence, without reading the previous reflection first.
5. **Score** the affected personas on the full rubric. Add the audit to `scores.mjs`.
6. **Compare** against the current benchmark. A regression is either of:
   - a drop of 3 or more points for a persona;
   - a drop of 1 or more in any category average.

   Record it in the misconception database, with a new M-number if it is a new misunderstanding.
7. **Fix** significant regressions before release, or record why the trade-off is accepted.
8. **Update the benchmark:**
   - add a row to "Historical results";
   - update the misconception statuses (resolved, open, newly introduced) in a new comparison document;
   - mark the new audit as current.
9. **Write NEXUS entries** for the personas re-evaluated, following the notes above, and an index for the stage.
10. **Document** the audit as a new numbered file in this folder: what changed, who was affected, scores, regressions, improvements and fixes.

## Technical checks for every public website change

Run from `apps/web`:
- `npm run typecheck`
- `npm run lint`
- `npm test`
- `npm run test:components`

Then run the public browser tests against a production build, never stopping a run midway:
```
E2E_WEB_PROD=1 E2E_WEB_PORT=3200 E2E_NO_TEST_USER=1 node e2e/run.mjs website.spec.ts public.spec.ts accessibility.spec.ts
```
`website.spec.ts` contains "website clarity essentials" tests. They fail if any of these regresses:
- the hero's audience line;
- the plain subtitle;
- the "See how it works" steps;
- the Teams or Security links;
- the per-plan price units.

## Current open issues (start the next audit here)

See `09-CLARITY-COMPRESSION-AUDIT.md` §14. All three remaining items are owner decisions or need data:
1. Hosting provider, region and backup policy, so `/security` can say more than "ask us".
2. The brand headline.
3. Typical AI credit figures from production usage; only upper limits are published now.
