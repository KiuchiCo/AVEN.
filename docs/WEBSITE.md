# The public website

The marketing website and the signed-in app are one Next.js app (`apps/web`). The website is the route group `app/(site)/`; the app is everything under `/workspace`. Only `/workspace` requires sign-in (`apps/web/proxy.ts`).

## Pages

| Route | Source | Notes |
|---|---|---|
| `/` | `(site)/page.tsx` | Hero, problem, the 13 modules, four product rows, team, trust, pricing teaser, call to action. JSON-LD `SoftwareApplication`. |
| `/product` | `(site)/product/page.tsx` | How the parts connect, modules by group, platforms. |
| `/features/[slug]` | `(site)/features/[slug]/page.tsx` | 13 pages generated from `site-content.ts`. Unknown slugs are 404. |
| `/integrations` | `(site)/integrations/page.tsx` | Only connections that exist in code. |
| `/pricing` | `(site)/pricing/page.tsx` | Plan cards and comparison table from the API (see below). |
| `/enterprise`, `/about` | | No certifications, customers or history are claimed. |
| `/contact` | `(site)/contact/` | Form posts to the API's `POST /api/v1/contact`. `?topic=enterprise` preselects a topic. |
| `/faq` | `(site)/faq/page.tsx` | JSON-LD `FAQPage`. Questions live in `site-content.ts`. |
| `/help`, `/help/[slug]` | `(site)/help/` | 8 articles in `help-content.ts`, searchable in the browser. |
| `/legal/privacy`, `/legal/terms` | `(site)/legal/` | Describe what the code does. Need legal review before launch (no entity name or governing law). |
| `/sitemap.xml`, `/robots.txt` | `app/sitemap.ts`, `app/robots.ts` | Website pages only; `/workspace`, `/invite`, `/shared`, `/api` are disallowed and marked `noindex`. |

The iPhone and iPad app loads the site's bare address; it adds `AVEN-iOS` to its user agent (`apps/mobile/capacitor.config.ts`) and `proxy.ts` sends it to `/workspace`. Rebuild the iOS app (`npx cap sync ios`) for this to take effect.

## Content rules

- `site-content.ts` is the single source for feature, integration and FAQ claims. Every statement there was checked against the code; change it when the product changes.
- Prices are never written into the website. `plans.ts` reads the API's public `GET /api/v1/plans` (the same catalogue, including `BILLING_PLAN_OVERRIDES`, that billing uses). If the API cannot be reached, the pages say so instead of showing a price.
- The website is English only for now (`tests/hardcoded-text.test.mjs` skips `(site)/`).

## Design: "the full stop"

Styles: `(site)/site.css` (base, scoped under `.site`) and `(site)/site-experience.css` (the redesign, layered on top). Light only.

- **Motif:** the bronze full stop from the wordmark marks headings ("organised."), kickers, active states and connections.
- **Palette:** ivory `#F8F6F1`, sand `#E9E3D9`, taupe `#D2C7B9`, bronze `#A48766` (accent only; `#7D6449` for small text on ivory, umber `#6B5746` on sand), charcoal `#2B2A27`, ink `#111111`, night `#121110` for dark sections, and terracotta `#C2643E` used only for "something is happening now" (live dots, the assistant).
- **Type:** Playfair Display for editorial headlines (`.site-display-xl`, `.site-statement` with an italic accent word), Inter for everything else.
- **Section blends:** night and sand sections fade into their neighbours with an eased oklab ramp (with a little umber in the middle of night ramps), so there is never a hard edge. The neighbour colour comes from `:has()` rules.
- **Motion system:** durations 180, 360 and 720 ms; easing `cubic-bezier(.16, 1, .3, 1)`; only transforms and opacity. Scroll reveals use CSS scroll-driven animations (`[data-reveal]`), so content is never hidden when unsupported, and with `prefers-reduced-motion` nothing moves.

## Interactive experiences (`(site)/demos/`)

All demo content is invented; each demo says on screen that nothing is saved, and only shows behaviour AVEN. really has.

| Demo | Where | What it shows |
|---|---|---|
| `hero-stage.tsx` | Home hero | A real screenshot in perspective with live cards at three depths (pointer parallax on fine pointers). Confirming the assistant's proposal adds the task to the task card, calendar card and project progress. |
| `chaos.tsx` | Home | Scattered app "chips" fall into one ordered column when scrolled into view. |
| `ecosystem.tsx` | Home, Product, every feature page | The 13 parts in orbit; choosing one lights its real connections (`related` in `site-content.ts`). All panels share one grid cell, so the page never jumps. |
| `day-story.tsx` | Home, Product | Sticky scroll story through a day with the real screenshots; inline screenshots on phones. |
| `task-board.tsx` | Home, Tasks | Move cards (View Transitions where supported); progress follows. |
| `ai-demo.tsx` | Home, Intelligence | Scripted answers with sources, and a proposal that waits for Confirm. No AI is called. |
| `automation-flow.tsx` | Home, Automations | Triggers, a condition and steps light up in turn; "A run that fails" shows a real runner error and the steps that did not run. |
| `feature-demos.tsx` | One per feature page | Projects timeline with dependencies, Calendar move and undo, Documents slash menu with a teammate, Databases four views, Whiteboard drag, Knowledge ranked by meaning, Files read locally and never uploaded, Messages channel, Analytics chart, Workspaces role switcher (matches the API's checks). |
| `seat-calculator.tsx` | Pricing | Business price × seats, from the API catalogue. |

The Product menu (`site-header.tsx`) is a night panel with a live preview of the part you point at or tab to.

## Screenshots and social card

Product images are real screenshots of the app, never mock-ups:

```bash
npm run capture:site --workspace @aven/web
```

This runs `e2e/tests/site-shots.spec.ts` against a throwaway database and Clerk test user, fills a demo workspace through the API and writes `public/site/shots/*.jpg`. If port 3100 is taken, set `E2E_WEB_PORT=3200`. `node apps/web/e2e/make-og.mjs` renders the 1200 × 630 social card `public/site/og.png`.

## Settings

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SITE_URL` | The website's public address (canonical links, sitemap, social cards). |
| `CONTACT_INBOX` (API) | Where contact-form enquiries are emailed, through the existing Resend set-up. Without it the form answers that it is not set up. |

## Tests

`e2e/tests/website.spec.ts`: every page at 1440 and 390 px (one `h1`, title, description, canonical link, no WCAG 2.2 AA violations, no sideways scroll), every internal link, the menus by keyboard and on a phone, sign-in entry points, the iOS redirect, pricing against the API, the contact form, Help search, robots and sitemap. API: `test/contact.test.mjs`, `test/integration/website-public.test.mjs`.
