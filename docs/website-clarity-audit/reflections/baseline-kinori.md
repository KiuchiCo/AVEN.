# AVEN Website Baseline Reflection: Kinori

**Persona:** Kinori, 22. Business analyst; codes; analytical; familiar with software products and technical concepts. Values efficiency and logical structure. Loses focus when a site over-explains or repeats itself.
**Audit date:** 30 November 2026
**Audit stage:** Baseline (before any changes)
**Baseline audit identifier:** WCA-2026-11-30-B
**Website version:** AVEN. public website at repository commit dd0fa74 plus the uncommitted working tree of 30 November 2026, served locally, desktop 1440 px and phone 390 px.
**Nature of this record:** a simulated persona evaluation written from the real pages, not a real person.

---

## My reflection

### First impression
Polished. Editorial type, restrained colour, real product UI in the hero rather than an illustration. The headline is a tagline ("Your entire world, organised.") so the actual positioning is carried by an 8-point kicker ("Projects · Tasks · Documents · Calendar · AI") and the subtitle. That works for me because I read those, but it's the wrong way round: the biggest type on the page says the least.

### Five-second test
- **What:** an all-in-one work platform (tasks, projects, docs, calendar) with an AI assistant. From kicker and subtitle.
- **Who for:** not stated. Inferred knowledge workers and small teams.
- **Problem:** fragmentation, inferred from "in one calm workspace".
- **Why useful:** consolidation plus an assistant with context.

### Thirty-second test
Differentiator lands in the subtitle: "an assistant that knows your work and asks before it acts". The hero mock shows a proposed change with a Confirm button: good, it demonstrates the claim. Pricing anchor ("Paid from A$9.99 a month") is visible above the fold, which I like. CTA hierarchy is clean: one primary, one secondary.

### Two-minute test
The homepage is long: 1,266 words in ten sections (hero, problem, ecosystem, day, request trail, task board, AI, automations, trust, pricing) plus a finale. Several sections re-explain the same idea, that the parts are connected: the problem section ends "all of it, connected", the ecosystem says "Every part already knows the others", the request trail says "From the first request to the decision", the day story says "One workspace". By the request-trail section I was skimming, and I jumped to pricing.

The ecosystem map lists 21 modules. As an information architecture, that's the weakest part:
- Overlapping or opaque names: Knowledge Hub vs Knowledge Confidence; Universal Capture (the app calls the screen Intake); Decisions & Commitments; Client & Partner Spaces vs Workspaces.
- Group labels (Plan, Create, Know, Work together) are verbs and moods, not categories, so they don't help me predict where something is.
- There's no tiering. Tasks and "Work Offline" are presented as peers, though one is a module and the other is a property.

The AI section is the strongest. It's specific: reads only what you can see, cites sources, flags stale sources, proposals wait for approval, undo. That reads like a real system, not marketing.

Trust section: "These are things the product does today, not promises", plus on Enterprise "we do not claim certifications we do not hold". That honesty is a differentiator, but it lives in scattered places: homepage list, Enterprise page, FAQ, privacy policy. No /security.

Pricing page: good comparison table, sensible per-seat example for Business. Minor: the hero headline "Pay for room, not for the basics" pushes the plans below the first screen at 1440x900; mixing flat per-workspace Plus/Pro with per-seat Business is explained only in a line ("Australian dollars, per workspace") that's actually wrong for Business, and properly in the FAQ.

### What I believe AVEN is
A connected work OS: tasks, projects, docs, databases, calendar, files, messages and knowledge sharing one permission model and search, with a permission-scoped AI assistant that proposes changes for approval.

### What I believe AVEN does
Consolidates a small team's or individual's planning, writing, storage and communication, and layers an assistant on top that can act (with approval) across all of it.

### What I understood
Positioning, the AI model, plan structure, platform status (web available; desktop and mobile "Coming soon", stated honestly on /product), and integrations (calendar sync, webhooks, CSV; stated limits like "no Zapier directly").

### What I misunderstood
At first I took "Australian dollars, per workspace" on the pricing hero to apply to all plans, including Business. It doesn't. I also assumed "Universal Capture" was a browser extension or email-in; it's the Intake inbox.

### What confused me
Module naming and grouping, and the repetition of "connected" in four sections.

### What I found easy
Finding pricing, the AI behaviour, the integrations table, the honest platform statuses.

### What I found difficult
Holding the product's structure in my head. No overview page shows "core modules vs advanced capabilities".

### Navigation experience
Top nav is minimal (Product, Pricing, Enterprise, Help): good. The Product mega-menu is well built (keyboard works, Escape closes, preview pane) but flat: 21 links, four abstract groups. "Product overview", "Integrations" and "Pricing" sit at the bottom of the menu. No "Security", no use-case entry points. Footer lacks a security link.

### Feature descriptions
Concrete and accurate, generally three to six capabilities each with real detail (statuses, priorities, offline behaviour). Some pages lean on internal concepts ("Knowledge Confidence", "freshness"), which a first-time visitor has no anchor for.

### Pricing experience
Good table. Needs the unit explained per plan and AI credits translated into usage.

### Trust and security
The best content on the site is the honesty about what exists. It needs one home.

### Tasks
| Task | Result | Notes |
|---|---|---|
| 1. Understand positioning | Completed | From the kicker and subtitle, not the headline. |
| 2. Identify core functionality | Completed | Tasks, projects, documents, calendar, AI. |
| 3. Identify the differentiator | Completed | Connected data plus a permission-scoped, approval-first assistant. |
| 4. Explore the feature architecture | Partial | 21 flat modules, overlapping names, abstract groups. |
| 5. Is the site efficiently structured? | Partial | Short nav, but a 10-section homepage that repeats "connected" four times. |
| 6. Identify unnecessary content | Completed | Request-trail section, automations demo and "A day in AVEN" all on the homepage; the about page re-uses the homepage headline. |
| 7. Technically and commercially mature? | Partial | Product detail and honesty signal maturity; no security page, no customer proof, no mention of who builds it, and native apps "coming soon". |

### Major frustrations
1. Homepage length and repetition.
2. Flat 21-module architecture with opaque names.
3. Trust content scattered.

### Strongest impression
The assistant's design and the honest "what exists today" framing.

### Weakest impression
Information architecture of the product menu and homepage.

### My recommendations
- Put the category and audience in the headline or directly under it.
- Cut the homepage by a third: one "connected" section, not four.
- Tier the modules: 6 core, the rest as "more capabilities", with one-line plain descriptions.
- Add a /security page and link it from nav or footer.
- Fix "per workspace" on the pricing hero; state the unit per plan.

### Overall opinion
A serious product with a website that over-explains the concept and under-structures the catalogue.

### Comprehension score: 76 / 100 (Good comprehension)
| Category | Max | Awarded | Why |
|---|---:|---:|---|
| What AVEN is | 20 | 16 | Clear, but carried by small text, not the headline. |
| Problems it solves | 15 | 13 | Fragmentation and context-less AI, clearly. |
| Major functionality | 15 | 11 | Core clear; architecture of 21 parts muddled. |
| AVEN Intelligence | 10 | 8 | Clear; credit unit needed the FAQ. |
| Target audience | 10 | 5 | Never stated; inferred. |
| Pricing and plans | 10 | 8 | Table good; unit wording inaccurate on the hero. |
| Trust, privacy, security | 10 | 7 | Credible but scattered. |
| What to do next | 10 | 8 | Clear CTA; homepage length delayed it. |

### Final decision
Worth exploring. I'd open a free workspace and test the assistant against my own data.

---

## Auditor's evidence notes
- Homepage: 1,266 words, sections listed above (`evidence/baseline-pages.json`, `/`).
- Product menu groups and 21 items (`site-header.tsx`, `site-content.ts`); Intake is the app's name for Universal Capture (`/workspace/intake`).
- Pricing hero facts list "Australian dollars, per workspace" while Business is per seat (`pricing/page.tsx`; FAQ "How is AVEN. billed?").
- Enterprise: "we do not claim certifications we do not hold" (`enterprise/page.tsx`).
- About page H1 "Your entire world, organised." duplicates the homepage.
