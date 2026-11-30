# Improvement strategy

This strategy was written after the baseline audit and before any website change.

## Executive summary

AVEN.'s website is accurate, honest and visually distinctive, and its feature pages are specific. It fails at the first step: it does not say plainly what AVEN. is, who it is for and how to begin.

- **First screen:** the headline is a slogan, no audience is named, and the reassurance ("free, no card, here is what happens next") is missing.
- **Homepage:** 1,266 words, repeating one idea.
- **Product catalogue:** 21 parts presented as equals under abstract group names.
- **Pricing:** the unit wording is inaccurate.
- **Missing pages:** there is nowhere for teams and nowhere for security.
- **Buried answers:** the best answers on the site sit in collapsed FAQ items.

## Baseline results

| Persona | Score | Interpretation |
|---|---:|---|
| Stacey | 35 | Severe communication failure |
| Caitlyn | 63 | Partial comprehension |
| Kinori | 76 | Good comprehension |
| Trevor | 60 | Partial comprehension |
| Jaden | 67 | Partial comprehension |
| **Average** | **60.2** | Partial comprehension |

- **Strongest pages:** `/features/intelligence`, `/features/workspaces`, `/integrations`, `/faq` (content).
- **Weakest:** `/` (hero and length), `/pricing` (units, prices below the first screen), and the missing `/security` and teams pages.

Per-persona findings are in [`reflections/`](reflections/) and [`02-BASELINE-AUDIT.md`](02-BASELINE-AUDIT.md).

## Prioritised problems and changes

Effort: S = small, M = medium, L = large.

| # | Problem (misconceptions) | Change | Priority | Effort | Personas |
|---|---|---|---|---|---|
| 1 | The hero doesn't say what AVEN. is or who it's for (M1, M2) | Keep the serif headline as the brand line. Make the kicker a plain audience statement, rewrite the subtitle as a plain definition, and add "no card needed" beside the CTA. | P0 | S | All |
| 2 | No audience entry point (M2) | New homepage section "Who it's for", directly after the hero: students, individuals and freelancers, small teams, each with a practical, accurate example and a link. | P0 | M | Stacey, Caitlyn, Jaden, Trevor |
| 3 | No security page (M10, M13) | New `/security` page in plain language, honest about what exists, including that no certifications are claimed. Linked from the header and footer. | P0 | M | Jaden, Kinori, Caitlyn |
| 4 | "Take the tour" doesn't tour; first steps hidden (M3, M12) | New "How it works" section (four steps, including bringing existing work). The secondary CTA becomes "See how it works" and points to it. | P1 | S | Stacey, Trevor, Jaden |
| 5 | No team page; Enterprise in the top nav misleads (M7, M11) | New `/teams` page: roles (reusing `RolesDemo`), guests vs client spaces, invitations, which plan fits which team size, onboarding steps, security link. Header: Product, Teams, Pricing, Security, Help. Enterprise moves to the footer, the Product menu and `/teams`. | P1 | M | Jaden |
| 6 | Homepage overload | Remove the request-trail and automations sections from the homepage (both have feature pages). Replace the 21-part interactive map with six core parts in plain words plus "See all 21 parts" (the map stays on `/product`). Make headings informative. | P1 | M | Kinori, Trevor, Stacey |
| 7 | Pricing units and AI credits (M4, M5, M6, M9) | Fix the facts line. Print the unit on every card ("for the whole workspace" / "per person"). Add a "Which plan fits?" guide and a plain "What are AI credits?" note. Shorten the pricing hero so plans start higher. | P1 | M | Caitlyn, Jaden, Trevor, Kinori |
| 8 | Opaque feature names and groups (M8) | Website names follow the app: Intake (was Universal Capture), Knowledge Reviews (was Knowledge Confidence), Decisions (was Decisions & Commitments), Client Spaces (was Client & Partner Spaces), Workspaces & Roles (was Workspaces). Groups become: Plan your work, Write and store, Find and remember, Work with others. Slugs stay the same. | P1 | S | All |
| 9 | Trust wording too technical (M13) | Rewrite the homepage trust list in plain words, linking to `/security`. | P1 | S | Stacey, Caitlyn |
| 10 | No glossary | FAQ group "Words AVEN. uses": workspace, project, member/guest/seat, AI credits, automation, database. | P2 | S | Stacey, Caitlyn |
| 11 | Colour contrast (3 axe serious) | Fix on `/features/documents`, `/features/messages` and `/features/workspaces`. | P1 (accessibility) | S | All |
| 12 | Consistency | Header CTA "Get started" becomes "Start free". About H1 no longer repeats the homepage. | P3 | S | Kinori |

**Implementation order:**
1. Accessibility fixes first (P1, small, no trade-off).
2. Hero, who it's for, how it works (P0/P1, small to medium).
3. Pricing, the new pages and navigation.
4. Trimming and names.
5. Consistency.

This puts the changes that fix the most-shared misconceptions first and leaves the polish last.

## Page-by-page plan

| Page | Content | Navigation and CTA | Trust | Accessibility and responsive |
|---|---|---|---|---|
| `/` | Plain hero; who it's for; how it works; core six parts; fewer sections; plain trust | "See how it works"; "Start free · no card needed"; link to `/security` and `/teams` | Plain trust list | Shorter page on phones |
| `/pricing` | Correct facts, unit per card, which plan fits, AI credits explained | Plans higher on the first screen | "Paid through Stripe" kept | n/a |
| `/teams` (new) | Roles, guests vs clients, invitations, plans by team size, onboarding | Start free; Talk to us; Security | Server-checked roles | Same patterns as feature pages |
| `/security` (new) | Who sees what, AI limits, sign-in and payments, your data, offline, honest about certifications and hosting questions | Privacy policy; contact | Core of the page | Prose page |
| Header and footer | Teams and Security added; Enterprise moved; "Start free" | | | |
| Product menu | Plain group names, app-consistent names | | | |
| `/faq` | Glossary group | | | |
| `/about` | Distinct H1 | | | |
| Feature pages | Renamed titles (names only) | | | 3 contrast fixes |

## Strategies

**Positioning**
- Category: one organised place for your to-do list, projects, notes and documents, files, calendar and team chat, with an AI helper that asks first.
- Audience: students, freelancers and individuals, small teams.
- Difference: everything connected, plus an assistant that only acts with your yes.

**Content**
- Simplify: hero, trust and pricing units.
- Remove from the homepage: request trail, automations demo, 21-part map.
- Expand: audience, first steps, security, teams, AI credits, glossary.
- Examples: every audience card gives a concrete task.

**Navigation**
- The top level answers the four questions personas ask: what is it (Product), is it for my team (Teams), what does it cost (Pricing), can I trust it (Security). Help stays.

**Visual**
- Keep the editorial identity.
- New sections use existing classes (`site-section`, `site-capabilities`, `site-prose`).
- Prices move higher on `/pricing` by tightening the hero.

**Trust**
- One honest page.
- No invented certifications, statistics or customers.
- Say plainly what isn't claimed, and invite questions.

**Conversion**
- Hero gives what, who, free and no card.
- Then who it's for (relevance), how it works (what happens after the click), the core parts, the AI, trust, price and the CTA.

**Competitive lessons applied**
- Category and audience in the hero; reassurance at the CTA; audience entry points; a security link; the unit next to each price; plain AI units.
- Not applied: logos, statistics, agent-first framing.

**Accessibility**
- The contrast issues are fixed first.
- New content uses real headings, lists and link text that says where it goes.

## Persona trade-offs

| Conflict | Resolution |
|---|---|
| Stacey needs plain words and reassurance; Kinori wants less text | Plain words in the hero, audience and steps, which are short. The detail moves to `/teams`, `/security` and the feature pages (progressive disclosure). The homepage gets shorter, not longer, overall. |
| Jaden needs depth on teams and security; Trevor wants brevity | The depth goes on dedicated pages linked from the header. The homepage carries only one line each. |
| The brand headline (identity) vs a plain headline (Stacey, Trevor) | Keep the serif slogan as the emotional line. The plain definition sits directly under it, in the largest body size, so the first two lines together say what it is. If the post-remediation audit shows the first five seconds still failing, the next step is to swap the order. |
| Feature names: marketing vs app | Use the app's names. Consistency beats novelty, and it lowers what Stacey and Kinori have to learn. |

## Expected improvements (projections, not results)

| Persona | Baseline | Projection | Why |
|---|---:|---:|---|
| Stacey | 35 | about 60 | What, who, first steps and plain trust, though some jargon remains on feature pages |
| Caitlyn | 63 | about 80 | Student angle, pricing units, AI credits |
| Kinori | 76 | about 85 | Shorter homepage, clearer architecture, security page |
| Trevor | 60 | about 78 | Plain hero, steps, prices higher |
| Jaden | 67 | about 85 | Teams and Security pages, plan fit |

## Roadmap

1. Contrast fixes.
2. Hero.
3. Who it's for.
4. How it works.
5. Pricing.
6. `/security`.
7. `/teams`.
8. Navigation.
9. Homepage trim and core parts.
10. Names and groups.
11. Plain trust list.
12. Glossary.
13. Consistency.
14. Sitemap and metadata for the new pages.
15. Visual QA at five widths.
16. Tests.
17. Post-remediation audit.

**Deferred:**
- Real-user testing.
- Translated marketing pages.
- A guided product video.
- Customer evidence, until it exists.
