# AVEN. Phase 8: public website, creative redesign and application audit

Date: 29 November 2026 · Base commit `b58499b` · Nothing committed, pushed, deployed or published.

## Executive summary

**What was done:**
- **Website:** AVEN. now has a complete public website at `/`, with 25 pages. It lives in the existing Next.js app as its own route group; the signed-in app stays under `/workspace`.
- **Creative redesign:** after a first, deliberately plain version was built and verified, the website was redesigned. The new direction is "the full stop": the bronze dot from the wordmark is the recurring motif, editorial Playfair headlines, night sections that blend into the page, and a consistent motion system.
- **Interactive demos:** sixteen pieces built from what AVEN. actually does. Thirteen are hands-on demos (the hero, a board, a scripted assistant, an automation runner, and one for each remaining feature page); the other three are an ecosystem map, a scroll story and a seat calculator.
- **Application fixes:**
  - two calendar date bugs: Monday-morning events were hidden in week view, and deadlines landed a day late in UTC+12/+13;
  - the unbounded event list is now capped;
  - read-only task lists no longer show "No labels";
  - a branded, translated 404 page;
  - the home due label no longer wraps.
- **NEXUS:** updated at each milestone.

**What was verified:** see Testing. Everything was run on this computer against a development environment. No physical device or production environment was used.

## The public website

**Architecture:**
- `apps/web/app/(site)/` holds the layout, header, footer and styles (`site.css` plus `site-experience.css`).
- Content lives in `site-content.ts` and `help/help-content.ts`, and the demos in `demos/`.
- Only `/workspace(.*)` requires sign-in (`proxy.ts`).
- The iOS shell adds `AVEN-iOS` to its user agent and is sent to `/workspace` (this needs an iOS rebuild).
- Full guide: `docs/WEBSITE.md`.

**Pages:**
- Home and Product overview.
- 13 feature pages (`/features/[slug]`).
- Integrations, Pricing, Enterprise, About, Contact and FAQ.
- The Help Centre plus 8 articles.
- Privacy and Terms.
- A sitemap and robots file.
- A translated 404 page.

**Truthfulness:**
- Every claim was checked against the code. Fourteen inaccuracies in my own first draft were corrected, for example:
  - search does not cover files or messages;
  - repeating events have no yearly option;
  - Analytics is Pro and above only.
- Prices are never written into the site: they come from a new public API endpoint, `GET /api/v1/plans`, which reads the same catalogue the app bills by.
- No testimonials, customer logos, user numbers, certifications or partnerships are claimed.
- The native apps are labelled "Coming soon".

**Contact form:**
- A new public endpoint, `POST /api/v1/contact`, emails the address set in `CONTACT_INBOX` through the existing Resend set-up.
- It validates every field, allows 5 messages per 10 minutes per address, and silently accepts but never sends anything that fills the hidden spam-trap field.
- Without `CONTACT_INBOX` it answers 503, and the form says plainly that the message was not sent.

**SEO:** every page has a title template, a description and a canonical link; social cards use `public/site/og.png`; the home page has SoftwareApplication structured data and the FAQ has FAQPage structured data. The app, invitation and share pages are `noindex` and disallowed in `robots.txt`.

**Product images:** real screenshots of the app (`npm run capture:site`). They're captured in a throwaway database with a throwaway Clerk user and demo content created through the API.

## Creative redesign

**Original weaknesses (my first version):**
- a centred hero over a static screenshot;
- every section followed the same heading-then-grid pattern;
- 13 identical tiles for the modules;
- only menus and accordions responded to the visitor;
- one fade was the only motion;
- all feature pages shared one template.

**Direction:**
- **The motif:** the bronze full stop. It appears in "organised.", the kickers, active nodes and connections.
- **Night sections** (`#121110`) bring depth. They blend into the ivory and sand sections around them through an eased oklab ramp with a little umber in the middle, so there are no hard edges.
- **Terracotta** is reserved for activity.
- **Oversized editorial headlines** use one italic accent word each.
- **Motion system:**
  - durations of 180, 360 and 720 ms, with one easing curve;
  - only transforms and opacity are animated;
  - scroll reveals use CSS scroll-driven animations, so content is never hidden where they aren't supported;
  - nothing moves under reduced motion.

**Interactive experiences (implemented and tested):**
- **Hero stage:** a real screenshot in perspective, with live cards at three depths and pointer parallax. Confirming the assistant's proposal updates the task card, the calendar card and the project progress.
- **"Scattered to organised"** as the chaos section scrolls into view.
- **Ecosystem map:** the 13 parts in orbit, showing their real connections. Choosing a part never changes the page height (tested).
- **Sticky "day in AVEN." story:** the screenshot stays at the centre of the screen as the moments scroll past.
- **Task board:** cards move with View Transitions where the browser supports them.
- **Scripted assistant:** answers show their sources, and the proposal waits for Confirm.
- **Automation runner:** includes a failing run that uses the runner's real error message ("This workspace has used its AI credits for the month."), with the steps after it shown as not run.
- **Pricing seat calculator.**
- **Night Product menu:** shows a live preview of the part you point at or tab to.
- **Finale:** a rotating orbit closes every page.
- **One feature-specific demo per feature page:** a Projects timeline with dependencies, Calendar pick-up-and-move with undo, a Documents slash menu with a teammate's presence, Databases in four views, a draggable Whiteboard, Knowledge ranked by meaning, Files read locally and never uploaded, a Messages channel that replies, an explorable Analytics chart, and a Workspaces role switcher that matches the API's real checks.

**Issues found by visual review and fixed:**
- **Class collisions:** the new headline class was named `.site-mega`, which was already the mega-menu panel, so the headline was positioned absolutely; the `site-drop` animation name collided too.
- **Ecosystem icons** were blown up by an over-broad SVG rule.
- **Hydration mismatch** from floating-point node positions.
- **Headline:** words broke one per line, then lost their spaces after the clip fix.
- **Hero cards:** the floating task card covered the assistant's Confirm button.
- **Ecosystem jump:** the page jumped when choosing a part.
- **Story layout:** large gaps, and the screen didn't follow the last moment.
- **Hard colour edges** between sections.
- **Spacing:** sections too far apart on every page.
- **Underlines:** links in the Product menu were underlined.
- **Text contrast:**
  - bronze kickers and eyebrows on sand;
  - the faded story steps;
  - the collaborator caret.
- **Button names** on the board that didn't contain their visible text.
- **Race condition:** the automatic first play of the automation flow overrode the visitor's choice.

**Remaining limitations:**
- Visual review was done with headless Chrome at 1440, 1280, 390 and 320 px, plus your own screenshots. Firefox and Safari weren't checked: Firefox doesn't support scroll-driven animations, so it shows everything statically.
- The website is English only.
- Pages render per request because of the CSP nonce, so they can't be cached as static HTML.

## Application audit

| Finding | Severity | Fix |
|---|---|---|
| Calendar week view hid every event before noon on Monday (the week started at the selected day's noon) | P1 | `startOfWeek()` (midnight on Monday) and a unit test. Found in a real screenshot. |
| Calendar placed task deadlines by local time, while the rest of the app reads the UTC date: a day late in UTC+12/+13 | P2 | Deadlines are keyed by `dueAt.slice(0, 10)` |
| `GET /events` was the only unbounded list loaded in full | P2 | Capped at 10,000 newest, with `X-Truncated` (integration test) |
| Read-only task lists showed "No labels" under every task | P3 | Rendered nothing |
| Unknown URLs showed Next's unstyled 404 | P3 | Branded and translated (`nf.*` in 4 languages) |
| Home "Due tomorrow" wrapped onto two lines | P3 | `nowrap` from 721 px up |

Checked and clean:
- No `console.log` calls.
- One `any` outside generated code.
- No real TODOs.
- Production dependencies have 0 known vulnerabilities. The 6 moderate ones are dev-only, in electron-builder's `minimatch`.
- Patch updates are available for Clerk, Nest, Tiptap and Capacitor; none were applied.

## Testing

| Suite | Result |
|---|---|
| API unit | **333 / 333** (+4 contact) |
| API integration (PostgreSQL) | **241 / 241** (+4 website endpoints, +1 event cap) |
| Web unit | **203 / 203** |
| Web components | **63 / 63** |
| Web lint and type check | pass, 0 problems; 0 type errors |
| Production build | pass (`next build --webpack`) |
| Browser, complete (Chrome, throwaway Clerk user) | last complete run with the throwaway user: **131 passed, 1 skipped (the screenshot capture, by design), 2 failed** (accessibility findings on the website page sweep: a whiteboard button name and analytics bar size). Both were fixed, and the website and public suites were rerun: **36 / 36**. The 51 signed-in app tests passed in that complete run. |

The browser suite includes `website.spec.ts`:
- **Every page:** all 25 pages at 1440 and 390 px, each with one `h1`, a title, a description and a canonical link, zero axe WCAG 2.2 AA violations, and no sideways scroll.
- **Links and navigation:** every internal link resolves; the menus work by keyboard and on a phone; the sign-in entry points work; the app stays protected; the iOS redirect works.
- **Content and forms:** pricing matches the API; the contact form shows its honest 503; Help search works; robots and the sitemap are correct.
- **Every interactive demo:** each one is exercised, including the failed automation run, the "page never jumps" check, the calendar day box, the database owner chips and the sticky note colours.
- **Reduced motion:** every page stays fully visible.

**Not tested:**
- physical devices;
- Safari and Firefox;
- live delivery of the contact form to a real inbox (it needs `CONTACT_INBOX` and a verified sending domain);
- the iOS user-agent redirect in a rebuilt iOS app (it was tested with a simulated user agent only).

## Files changed (main)

- **Website:** `apps/web/app/(site)/**`, `app/sitemap.ts`, `app/robots.ts`, `app/not-found.tsx`, `public/site/**` (5 screenshots and the social card, about 630 KB in total).
- **Website tooling:**
  - test and capture specs: `e2e/tests/website.spec.ts`, `e2e/tests/site-shots.spec.ts`;
  - generators: `e2e/make-og.mjs`;
  - scratch QA scripts: `e2e/qa-shots.mjs`, `e2e/qa-menu.mjs`, `e2e/qa-demos.mjs`.
- **API:** `src/contact/**`, `PublicPlansController` in `src/billing/billing.controller.ts`, `CONTACT_INBOX` in `src/config/api-environment.ts`, `renderContactEmail` in `src/email/email-templates.ts`, the event list cap. Tests: `test/contact.test.mjs`, `test/integration/website-public.test.mjs`, plus updates to `auth-coverage.test.mjs` and `list-limits.test.mjs`.
- **App:**
  - calendar: `connected-records.tsx`, `calendar-moves.ts`;
  - other UI: `task-labels.tsx`, `design-system.css`;
  - i18n: `i18n/{en,de,fr,es}.ts`;
  - shells: `proxy.ts`, `workspace/layout.tsx` and `invite/page.tsx` (noindex), `apps/mobile/capacitor.config.ts`.
- **Docs:** `docs/WEBSITE.md`, README, `.env.example`, this report.
- **Dependencies:** none added or removed.

## NEXUS

- **Created:**
  - #86 Public Website (architecture, decisions and verification);
  - #87 Phase 8 application audit findings.
- **Updated:**
  - #86 at each website milestone;
  - #28, #29, #27, #26 and #40 at the end of this phase;
  - tasks #16 and #19 closed as done;
  - task #17 annotated.
- **Graph:** project memories link to the AVEN. project node automatically. I confirmed #86 and #87 appear under node 46. This NEXUS connection has no tool for creating custom relationships, so none were added beyond that.

## Remaining work

| Item | Impact | Next step |
|---|---|---|
| Legal pages need review | Launch blocker | A lawyer adds the operator's entity, address and governing law |
| Contact form needs `CONTACT_INBOX` and a verified Resend domain | Enquiries are refused until then | Set both in production |
| Outlook is listed as available but was never verified live | Risk of an untrue claim | Test with a Microsoft account before publishing |
| iOS shell needs a rebuild for the `/` redirect | The iOS app would show the website at `/` | Run `npx cap sync ios` and rebuild |
| Website is English only | Non-English visitors | Translate `site-content.ts` and the pages |
| Safari, Firefox and physical devices not checked | Possible visual differences | Manual pass |

## Status

- **Website:** completed, tested, visually verified in Chrome.
- **Redesign:** completed, tested, visually verified in Chrome.
- **Application audit:** completed for the issues found; tested.
- **Needs external credentials:** contact inbox; Outlook live check.
- **Needs physical device verification:** iOS shell redirect, touch interactions.
