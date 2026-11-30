# Implementation report

All changes are to the public website, under `apps/web/app/(site)/`, plus the sitemap and the website tests. No workspace app, API, authentication, billing or database code was changed for this audit. Plan prices and limits still come from the live catalogue (`apps/api/src/billing/plans.ts`); the website only adds its own plain-language guidance beside them.

## Changes by priority

| # | Change | Files | Fixes |
|---|---|---|---|
| 1 | Accessibility: the three axe contrast reports were re-measured at rest (reduced motion, fully scrolled into view). All three were caught mid-animation by the scroll-driven reveal, at 1.1 to 4:1 contrast while fading in, and pass at rest. The documents caret did not reproduce. No colours were changed. The benchmark capture now runs axe with reduced motion, as the existing website tests already do. | `apps/web/e2e/clarity/capture.mjs` | False-positive contrast reports |
| 2 | Hero: kicker "For students, freelancers and small teams"; plain subtitle ("One app for your to-do list, projects, notes, files, calendar and team chat, with an AI helper that suggests changes and only makes them when you say yes."); "Free plan, no card needed"; the secondary CTA is now "See how it works", going to `#how`. The serif headline stays as the brand line. | `page.tsx` | M1, M2, M3 |
| 3 | New "Who it's for" section: Students, Freelancers and individuals, Small teams, each with one concrete thing they would do and a link. | `page.tsx`, `site-experience.css` | M2 |
| 4 | New "How it works" section: four accurate steps covering sign-up with no card, your own workspace, starter plans, calendar and CSV import, and invitations. | `page.tsx`, `site-experience.css` | M3, M12 |
| 5 | Homepage trimmed: the 21-part interactive map is replaced by "The parts you'll use every day" (six core parts in plain words, plus "See all 21 parts"). The request trail moved to `/product`. The automations and task-board demos were removed from the homepage; both stay on their feature pages. | `page.tsx`, `product/page.tsx` | Overload |
| 6 | Trust section in plain words ("Only the right people see your work", "We never see your password or card"…), headed "Your work stays yours.", linking to `/security`. | `page.tsx` | M13 |
| 7 | New `/security`: who can see your work, what the AI can and can't do, sign-in and paying, sharing outside the workspace, your data, and "What we don't claim" (no SOC 2 or ISO 27001 claimed; hosting questions answered on request). Every line is a fact already stated in the FAQ, the privacy policy or the code. | `security/page.tsx` | M10 |
| 8 | New `/teams`: roles (interactive role demo), guests vs client spaces vs share links, four onboarding steps, "Which plan fits your team?" table. | `teams/page.tsx` | M7, M11 |
| 9 | Navigation: header is now Product, Teams, Pricing, Security, Help, and "Start free" (was Product, Pricing, Enterprise, Help, "Get started"). Enterprise moves to the Product menu, the phone menu, the footer and `/teams`. The footer adds For teams and Security; the phone menu adds Enterprise and FAQ. | `site-header.tsx`, `site-footer.tsx` | M7 |
| 10 | Pricing: H1 "Start free. Upgrade when you need more." (smaller, so plans start on the first screen). Corrected facts: Free needs no card; Plus and Pro are one price for the whole workspace; Business is per person and guests are free. Every card states its unit ("per month, whole workspace" / "per person, per month"), each plan has a "best for" line, and a new "What are AI credits?" section explains them in plain words. | `pricing/page.tsx`, `pricing/pricing-board.tsx`, `pricing/pricing.css`, `plans.ts`, `site-parts.tsx` | M4, M5, M6, M9 |
| 11 | Plain, app-consistent names: Intake (was Universal Capture), Knowledge Reviews (was Knowledge Confidence), Decisions (was Decisions & Commitments), Client Spaces (was Client & Partner Spaces), Workspaces & Roles (was Workspaces), Meetings (was Meetings to Action), AI Approvals (was AI Actions & Approvals). Groups: Plan your work, Write and store, Find and remember, Work with others. Slugs and URLs are unchanged. | `site-content.ts`, `demos/capability-demos.tsx` | M8 |
| 12 | FAQ glossary "Words AVEN. uses": workspace, project, members/guests/seats, automation, database. | `faq/faq-content.ts` | Jargon |
| 13 | About H1 "Why AVEN. exists." (no longer repeats the homepage). | `about/page.tsx` | Consistency |
| 14 | Sitemap includes `/teams` and `/security`; the new pages have their own titles, descriptions and canonical URLs through `pageMeta`. | `app/sitemap.ts` | SEO |
| 15 | Tests: website page sweep covers `/teams` and `/security`; new "website clarity essentials" tests; renamed menu items; header CTA label; the demo tests now open the pages the demos moved to (`/product` for the map and trail, `/features/tasks` for the board, `/features/automations` for the workflow). | `e2e/tests/website.spec.ts` | Regression |

## Trade-offs (persona conflicts)

- **Brand headline vs a plain headline:** kept the brand line; the plain definition sits directly under it at the largest body size. The post-remediation audit checks whether this works for Stacey.
- **Depth vs brevity:** team and security depth went to dedicated pages, with one line on the homepage, so Jaden gets depth without lengthening Trevor's page.
- **Names:** the app's names were used even where the marketing names were more evocative, to lower what first-time visitors must learn and to match what they will see after signing up.

## Not changed, deliberately

- No customer logos, statistics, testimonials, certifications or hosting claims. None exist to cite.
- Plan prices, limits and the API tagline text are unchanged; the website's guidance sits beside them.
- The workspace app, sign-in and sign-up screens (Clerk), billing and the API.
