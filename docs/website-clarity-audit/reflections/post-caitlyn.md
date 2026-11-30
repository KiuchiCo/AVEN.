# AVEN Website Post-Remediation Reflection: Caitlyn

## Caitlyn's retest, in her words

**Landing.** The brand still looks premium, and the first line now answers the question I care about: "For students, freelancers and small teams." The serif headline is a slogan, but the sentence under it is a proper product description: one app for to-dos, projects, notes, files, calendar and team chat, with an AI helper that only acts when I say yes. Then "Free plan, no card needed · Paid plans from A$9.99 a month", so my budget question is answered before I go looking.

**Five-second verdict:** a study-and-work organiser with an AI assistant. For students like me, freelancers and small teams. It solves the "my group's work is in five apps" problem, and the assistant is useful because it asks first.

**Thirty-second verdict:** "See how it works" leads to four steps: free account with no card, your own workspace, add tasks or start from a ready-made plan, connect your calendar and invite people. That is the onboarding I wanted spelled out. The Students card reads like my semester: assignments and deadlines in one place, a group project shared with up to two classmates on Free, writing the report together, asking the assistant what's due. Next step: Start free.

**Two-minute verdict.**
- **Problem:** "A plan in one app, notes in another, files in a third, and the decision lost in a chat." Every group assignment I've done.
- **Everyday parts:** six, one plain line each. That's the "start here" list I wanted; the other 21 parts are one click away.
- **AI:** reads only what I can see, cites sources, waits for my yes, can be undone.
- **Pricing:** every card now says what the price covers ("per month, whole workspace" for Plus and Pro, "per person, per month" for Business), and each plan has a "for whom" line. Free: trying it or a group project of up to 3 people. Plus: one person or up to 3 people needing more room. The new "What are AI credits?" explains what uses them (questions, writing help, AI steps) and what doesn't (search, briefings), and that longer text uses more. I still can't turn 200 credits into a number of lecture summaries, but I can reason about it.
- **Trust:** a plain-language Security page, including what isn't claimed. That honesty works for me.

**My read on the product now:** an organiser for study and part-time work (tasks, projects, notes and documents, files, calendar, chat) with an assistant that proposes and waits for approval. In practice it keeps a group project or a client job in one place, from deadlines to the final document.

**Clear to me:** audience, onboarding, the core six, AI limits, price units, guests free, Free never expiring.
**Briefly wrong:** I assumed groups need Business; the plan lines and the Teams page showed Free, Plus and Pro work for small groups.
**Still unclear:** AI credits in absolute terms. The Study Coach agent (which needs Pro) isn't mentioned in the Students card; I only found it on the AVEN Intelligence page.
**Got easier:** deciding whether it's for me, what it costs and what I'd do first.
**Navigation:** Product, Teams, Pricing, Security, Help. Every label says what's behind it. The FAQ has a "Words AVEN. uses" glossary.
**Features:** the core six are clear. Feature pages still assume you already run projects, but names now match what you'd expect (Intake, Decisions, Client Spaces).
**Pricing:** units and fit clear; credits partly.
**Security:** clear and honest.

## About this retest

Retest record WCA-2026-11-30-P, written after the website was changed; a fresh evaluation in which Caitlyn has no memory of the old site. Updated comprehension: **86 / 100 (Good comprehension)**, compared with 63 at baseline (+23).
**Who Caitlyn is:** twenty, studying business; confident with finance, marketing and analytics, much less so with software. She thinks in terms of practical value: will this help with uni group work, her part-time job, and is it worth the money?
**Retest date:** 30 November 2026 · **Retest identifier:** WCA-2026-11-30-P
**Site tested:** the updated AVEN. website (commit 1e157c7 plus the uncommitted clarity changes), at 1440 px and 390 px.
**What this is:** a simulated reaction written from the real updated pages, not a real student.

## Caitlyn's seven tasks, retested
| Task | Outcome | Where it was answered |
|---|---|---|
| What does AVEN do? | Done | Hero subtitle |
| How does it help students? | Done | Students card; Free covers a 3-person group |
| How does it help business work? | Done | Freelancers card (client jobs, client spaces); Teams page |
| Main productivity features | Done | "The parts you'll use every day" |
| The AI | Done | Hero, AI section, credits explanation |
| Pricing | Done | Hero line, homepage cards, /pricing |
| Worth using? | Done | Yes on Free; Plus only if she outgrows 5 projects |

## Remaining issues and her suggestions
- **Still frustrating:** credits without a practical number; student-specific AI help not mentioned where students look; the demos still star a company launch.
- **Best improvements:** the audience line, the four steps, price units on every card, the core six.
- **Suggestions:**
  - Mention the Study Coach (on Pro) in the Students card.
  - Give a rough credits example once real usage data exists.
  - Add one student scenario to the day story.

**Closing view:** "Now it reads like something I could use this semester, not just a company tool." **Decision:** signing up for Free for her next group assignment and inviting her two teammates.

## Updated comprehension score: 86 / 100 (Good comprehension)
| Area (points available) | Points | Reason |
|---|---:|---|
| What AVEN is (20) | 18 | Clear from the subtitle; the headline itself is still a slogan |
| Problems it solves (15) | 13 | Scattered tools and group work, clearly |
| Major functionality (15) | 12 | Core six clear; deeper parts known by name only |
| AVEN Intelligence (10) | 8 | Behaviour clear; credits understood in principle, not quantity |
| Audience (10) | 9 | Students named with a real example; Study Coach not surfaced |
| Pricing and plans (10) | 9 | Units on every card and a fit line per plan; credits not quantified |
| Trust, privacy, security (10) | 8 | Plain, honest Security page |
| Next step (10) | 9 | Start free plus four steps |

## Evidence (auditor's notes)
- Students card and the Free plan's 3-member limit: homepage and pricing text in `evidence/post-pages.json`.
- Price units and plan-fit lines: `/pricing` (`pricing-board.tsx`, `plans.ts`); "What are AI credits?" on `/pricing`.
- Study Coach appears only on `/features/intelligence` ("On plans with AI agents").
- Repository copy: `docs/website-clarity-audit/reflections/post-caitlyn.md`. Baseline counterpart: NEXUS entry "AVEN Website Baseline Reflection: Caitlyn".
