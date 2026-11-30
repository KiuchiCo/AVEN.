# AVEN Website Post-Remediation Reflection: Kinori

## Kinori's retest notes

**Above the fold.** Positioning now lands in three lines:
- **Audience** (kicker): "For students, freelancers and small teams".
- **Brand** (serif headline): "Your entire world, organised."
- **Category and differentiator** (subtitle): to-dos, projects, notes, files, calendar and team chat, with an AI helper that acts only on approval.

The largest type still carries the least information, but the cost is one line of reading.

**5 s:** connected work and study organiser with approval-first AI, for individuals and small teams, solving fragmentation.
**30 s:**
- **CTAs:** "Start free" (primary), plus "See how it works" (secondary), which goes to a genuine four-step section.
- **Risk reversal:** "no card needed".
- **Header:** Product, Teams, Pricing, Security, Help. That maps one-to-one to the questions I'd ask, in order.

**2 min: information architecture.**
- **Homepage order:** hero, problem, audience, four steps, six core parts, day story, AI, trust, pricing, finale.
- **The 21-module map** moved off the homepage. "See all 21 parts" goes to /product, which holds the map and the request-to-decision trail. This is correct progressive disclosure.
- **Naming:** modules now use the app's names (Intake, Decisions, Client Spaces, Workspaces & Roles).
- **Groups:** now predictive: "Plan your work", "Write and store", "Find and remember", "Work with others".
- **Length:** still about 1,250 words. "Connected" is still said three times: the problem's "all of it, connected", the core section's "stay connected", and the day story. The day story also retells the hero demo's launch scenario. Better, not lean.
- **Trust:** one page, /security, with honest limits ("We don't claim security certifications such as SOC 2 or ISO 27001"; hosting details on request). Credible.
- **Pricing:** the facts line is correct (Plus and Pro per workspace, Business per person, guests free). Every card prints its unit. Credits are explained in usage terms rather than tokens. Plans start on the first screen at 1440×900.

**Model of the product:** a connected work OS for individuals and small teams. Tasks, projects, docs, databases, calendar, files, chat and knowledge share one permission model and search. A permission-scoped assistant answers and proposes changes for approval. Teams get roles, guests and client spaces.

**Understood:** everything above, plus team plan boundaries (/teams), platform status and integration scope. **Misread:** nothing material. **Remaining inefficiency:** homepage length and the duplicated launch story. **Improved most:** architecture (core six vs all 21), trust (one page), pricing units.
**Navigation:** five top-level items, each a distinct question. The FAQ is in the phone menu and footer, not the desktop header, which is acceptable.
**Features:** renaming removed the old Universal Capture vs Intake mismatch.
**Pricing:** clear. **Security:** clear and credible; nothing inflated.

## About this retest

Retest record WCA-2026-11-30-P, written after the website was changed; a fresh evaluation in which Kinori has no memory of the old site. Updated comprehension: **89 / 100 (Good comprehension)**, compared with 76 at baseline (+13).
**Who Kinori is:** twenty-two, a business analyst who also codes. Fluent in software concepts, judges a product by its structure and maturity, and has little patience for repetition or padding.
**Retest date:** 30 November 2026 · **Retest identifier:** WCA-2026-11-30-P
**Site tested:** the updated AVEN. website (commit 1e157c7 plus the uncommitted clarity changes), at 1440 px and 390 px.
**What this is:** a simulated reaction written from the real updated pages, not a real analyst.

## Task outcomes
| Task | Outcome | Note |
|---|---|---|
| Positioning | Done | Kicker plus subtitle |
| Core functionality | Done | Core six |
| Differentiator | Done | Connected data; approval-first AI |
| Feature architecture | Done | Core six on home; all 21 grouped on /product and in the menu |
| Efficient structure? | Partial | Navigation yes; homepage still about 1,250 words |
| Unnecessary content | Done | Day story duplicates the hero's launch story; "connected" said three times |
| Maturity | Done | Honest security page, clear plans, explicit platform status; no customer proof, correctly not invented |

**Remaining frustration:** homepage length. **Best improvements:** information architecture and /security. **Weakest remaining:** length; the brand line before the meaning.
**Recommendations:**
- Cut the day story, or merge it with the core six.
- Consider swapping the brand line and the plain line if the brand allows.

**Verdict:** "The site now explains a complex product in the right order. One more trim and it's efficient." **Decision:** opening a free workspace to test the assistant on real data.

## Updated comprehension score: 89 / 100 (Good comprehension)
| Area (points available) | Points | Reason |
|---|---:|---|
| What AVEN is (20) | 18 | Clear in three lines; the headline itself is brand |
| Problems it solves (15) | 13 | Clear |
| Major functionality (15) | 13 | Tiered and renamed; the full set is still large |
| AVEN Intelligence (10) | 9 | Clear, credits in usage terms |
| Audience (10) | 9 | Explicit in kicker and section |
| Pricing and plans (10) | 9 | Correct units per card; plan fit stated |
| Trust, privacy, security (10) | 9 | One honest page; hosting only on request |
| Next step (10) | 9 | Clear CTA and steps; long page |

## Evidence (auditor's notes)
- Homepage: 1,249 words and 9 H2 sections (baseline 1,266 and 10); page height at 1440 px 10,943 px (baseline 12,031).
- Header, renamed groups and items: `site-header.tsx`, `site-content.ts`. `/security` "What we don't claim"; `/pricing` facts list; `/teams` plan-fit table.
- Repository copy: `docs/website-clarity-audit/reflections/post-kinori.md`. Baseline counterpart: NEXUS entry "AVEN Website Baseline Reflection: Kinori".
