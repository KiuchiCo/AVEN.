# Baseline audit (WCA-2026-11-30-B)

- **Date:** 30 November 2026
- **Website version:** repository commit `dd0fa74` plus the uncommitted working tree of 30 November 2026. The public website content was unchanged since `dd0fa74`, apart from the re-captured product screenshots now served from `/site/workspace/`.
- **Environment:** local Next.js dev server (`localhost:3000`) with the local API, so live plan prices come from the API in Australian dollars. Chrome via Playwright, plus a manual Chrome session.
- **Viewports:** 1440, 1280, 768, 390 and 320 px (screenshots); 1440 and 390 px (text, axe and overflow for every page).
- **Evidence:** [`evidence/baseline-pages.json`](evidence/baseline-pages.json) holds all 127 pages: text, headings, navigation, word counts, axe results and overflow. [`evidence/baseline/`](evidence/baseline/) holds the first-screen captures. The full screenshot set is regenerated with `apps/web/e2e/clarity/capture.mjs`.
- **Labels used below:**
  - **[Observed]:** seen on the site or in its code.
  - **[Simulated]:** a persona's reaction.
  - **[Interpretation]:** a reasoned UX judgement.
  - **[Hypothesis]:** plausible, but not proven by the evidence.

## 1. Inventory

| Group | Pages | Words (avg / max) |
|---|---:|---|
| Main pages: `/`, `/product`, `/pricing`, `/integrations`, `/enterprise`, `/about`, `/contact`, `/faq`, `/help`, `/legal/privacy`, `/legal/terms` | 11 | 465 / 1,266 (home) |
| Feature pages: `/features/<slug>` | 21 | 349 / 556 |
| Help topics: `/help/topics/<id>` | 12 | 179 / 307 |
| Help articles: `/help/<slug>` | 83 | 290 / 584 |
| Sign-in and sign-up (Clerk screens, not audited for copy) | 2 | n/a |

**Header [Observed]**
- AVEN.
- Product ▾: 21 features in four groups (Plan, Create, Know, Work together), plus "Product overview", "Integrations" and "Pricing" links.
- Pricing, Enterprise, Help.
- Sign in, and "Get started".

**Footer [Observed]**
- Overview, Integrations, Pricing, Enterprise, About, Contact, Help Centre, FAQ.
- Legal links.
- There is no Security link anywhere.

**Calls to action [Observed]**
- "Start free" (to `/sign-up`) on the homepage, product and feature pages, and in every page's closing section.
- "Take the tour" (to `#tour`), "See plans", "Compare plans", "Talk to us" (Enterprise), and "Send message" (Contact).

**Product accuracy [Observed]**
- `site-content.ts` states that every website statement describes code in the repository.
- Spot checks found the claims accurate and match the code and the FAQ:
  - five roles, with checks made on the server;
  - AI proposals that need approval, with 7-day undo;
  - CSV import and export;
  - two-way Google and Outlook calendar sync;
  - native apps marked "Coming soon";
  - no claimed certifications.
- One unit statement is inaccurate: the pricing hero lists "Australian dollars, per workspace" as a fact for every plan, but Business is billed per seat.

## 2. Page-level audit (main pages)

| Page | Purpose and primary message | Main CTA | Findings | Personas hurt |
|---|---|---|---|---|
| `/` | Sell the product. H1 "Your entire world, organised." | Start free | **[Observed]** The H1 is a slogan. Category and audience appear only in an 8 pt kicker and the subtitle, and no audience is named anywhere on the page. It has 10 sections and 1,266 words (16,776 px tall at 390 px). "It's connected" is restated in four sections. "Take the tour" scrolls to "The problem" rather than giving a tour. The trust section uses jargon ("Checked on the server", "Specialists for secrets"). The pricing cards repeat the pricing page. | All |
| `/product` | Overview. H1 "One workspace for every kind of work." | Start free | **[Observed]** Clear lead ("replaces the separate apps for planning, writing, storing, discussing and scheduling") and an honest platforms section. It repeats the homepage ecosystem map and day story. | Kinori (repetition) |
| `/pricing` | Plans. H1 "Pay for room, not for the basics." | Start free / Choose plan | **[Observed]** The plan cards start below the first screen at 1440×900. The fact "per workspace" is wrong for Business. AI credits are not explained on the page. "Plus: More room for individual work" is shown with "Up to 3 members". The comparison table and billing FAQ are good. | Caitlyn, Trevor, Jaden, Stacey |
| `/integrations` | What connects. H1 "Connected where it matters." | Tell us what you need | **[Observed]** An honest status table. Fine. | None significant |
| `/enterprise` | Large organisations. | Talk to us | **[Observed]** Clear and honest ("we do not claim certifications we do not hold"). Its place in the top navigation draws small teams to a large-organisation page. | Jaden |
| `/about` | Why AVEN. exists. | Start free | **[Observed]** The H1 duplicates the homepage. Good principles. No word on who builds it. | Kinori |
| `/contact` | Contact form. | Send message | **[Observed]** Clear. | None |
| `/faq` | Answers. | (none) | **[Observed]** Its 37 questions hold the clearest copy on the site ("Who is it for?", "How is AVEN. billed?", "How do I get started?", guests vs clients). The answers are collapsed, and the page is reachable only from the footer and pricing. | All (hidden value) |
| `/help` | Help Centre. | (search) | **[Observed]** Good search with example questions. Topic names use product words ("Teams, workspaces and permissions"). | Stacey |
| `/legal/*` | Policies. | (none) | **[Observed]** Plain and adequate. | None |

**Feature pages (21) [Observed]**
- Consistent structure: hero, demo, capabilities, details, related links. Accurate and specific.
- **[Interpretation]** Each is written for someone who already understands the category.
- Several names are internal concepts without an anchor: Knowledge Confidence, Universal Capture (called Intake in the app), Decisions & Commitments, Client & Partner Spaces, Workspaces (which is where roles and permissions live).
- Three pages have axe contrast violations (section 7).

## 3. Navigation audit

| Persona | Finding |
|---|---|
| Stacey | **[Simulated]** The Product menu (21 items in a dark panel) is overwhelming. She does not know what "Enterprise" means. Help is the only label she trusts. |
| Caitlyn | **[Simulated]** No "for students" or use-case entry. She found the FAQ only through the footer. |
| Kinori | **[Simulated]** The top level is good and minimal. The Product menu is flat, the groups are not predictive, and there is no Security link. |
| Trevor | **[Simulated]** He never found the FAQ. The menu is too long to skim. |
| Jaden | **[Simulated]** There is no team entry point, and "Enterprise" sent him the wrong way. Roles live under "Workspaces", a name that doesn't signal permissions. |

**[Observed]**
- The menu behaves well: keyboard access works, Escape closes it, focus returns to the button, and on phones it is one panel.
- Breadcrumbs exist on feature pages ("Product / Tasks") and in the Help Centre.

## 4. Misconception database

| # | Misconception | Personas | Page and evidence | Root cause | Severity | Impact (comprehension / trust / signup) | Correction | Priority |
|---|---|---|---|---|---|---|---|---|
| M1 | "It organises my whole life" / "not sure what kind of app it is" | Stacey, Caitlyn, Trevor | `/` hero H1 | Slogan headline; category in small text | High | High / Low / High | State the category in plain words in the hero | P0 |
| M2 | "It's for offices and companies, not for me" | Stacey, Caitlyn | `/` hero demo, day story, request trail (all company examples) | No audience statement; only company examples | High | High / Med / High | Name who it's for, with a practical example each | P0 |
| M3 | "Take the tour" is a guided tour or video | Stacey, Trevor | `/` CTA links to `#tour` (the problem section) | Label does not match behaviour | Med | Med / Low / Med | Point it to a real "how it works" section and label it so | P1 |
| M4 | Plus and Pro are priced per person | Caitlyn | `/` and `/pricing` cards | Unit not stated per plan | Med | Med / Med / High | Say "for the whole workspace" on flat plans and "per person" on Business | P1 |
| M5 | Every plan is "per workspace" (including Business) | Kinori, Jaden | `/pricing` hero fact | Inaccurate fact line | Med | Med / Med / Med | Correct the fact line | P1 |
| M6 | Plus is only for one person | Caitlyn | Plus tagline "individual work" with "Up to 3 members" | Contradictory tagline | Low | Low / Low / Med | Reword the plan guide on the website | P2 |
| M7 | Enterprise is the team plan | Jaden | Top navigation | Navigation placement | Med | Med / Low / Med | Add a Teams page; move Enterprise out of the top level | P1 |
| M8 | Universal Capture is an extension or email-in | Kinori | Product menu | Name differs from the app's "Intake" | Low | Low / Low / Low | One-line descriptions in the menu | P2 |
| M9 | AI credits: "how many questions is that?" | Caitlyn, Stacey, Trevor | `/pricing`; FAQ explains in tokens | Unit with no everyday translation | Med | Med / Med / Med | Explain what uses credits and what doesn't, near the prices | P1 |
| M10 | "No security information exists" | Jaden, Kinori | No `/security`; facts scattered | Missing page | High (teams) | Med / High / High (teams) | A plain-language security and privacy page, linked from navigation and footer | P0 |
| M11 | A team of five must buy Business | Jaden | `/pricing` | Plan boundary not explained | Med | Med / Low / Med | "Which plan fits" guidance | P1 |
| M12 | "I'd have to set everything up from scratch" | Trevor, Jaden | Import and calendar facts only in the FAQ | Adoption facts hidden | Med | Med / Low / High | "Bring your work" line in the how-it-works section | P1 |
| M13 | "Checked on the server" and "Clerk/Stripe" mean nothing | Stacey, Caitlyn | `/` trust list | Technical wording | Med | Med / Med / Low | Plain wording, with detail on the security page | P1 |

## 5. Trust, credibility and conversion

**Trust [Observed]**
- Strengths:
  - an explicitly honest tone ("things the product does today, not promises"; "we do not claim certifications we do not hold");
  - export and delete;
  - approval-first AI;
  - Clerk and Stripe handle passwords and cards;
  - native apps marked "coming soon".
- Gaps:
  - no single security page;
  - nothing on hosting location or backups in the pages the personas reached (**[Observed]** the privacy policy covers data handling);
  - no information about who builds AVEN.;
  - no customer evidence. That is correct to omit while none exists, and nothing should be invented.

**Conversion journey [Interpretation]**

| Step | What happens and where personas stall |
|---|---|
| Land | The slogan headline delays understanding. Stacey hesitates. |
| Understand | Long homepage, so Trevor and Kinori skip. |
| Relevance | No audience statement, so Stacey and Caitlyn decide "not for me". |
| Features | 21 parts. Caitlyn is overwhelmed. |
| Value | AI section strong (Kinori, Caitlyn). |
| Pricing | Unit confusion (Caitlyn, Jaden). Prices below the first screen on `/pricing` (Trevor). |
| Trust | Scattered. Jaden stalls. |
| Next step | "Start free" is clear, but what happens after (card? setup? import?) isn't. Stacey and Trevor hesitate. |
| After clicking | **[Observed]** Clerk sign-up, then the person's own personal workspace on Free (FAQ). The website never says so outside the FAQ. |

## 6. Responsive

**[Observed]**
- No sideways overflow on any of the 127 pages at 1440 or 390 px.
- The phone layouts reflow well: full-width buttons, one-column grids, and one menu panel.
- The homepage is very long on phones (16,776 px). **[Interpretation]** That length works against Trevor.

## 7. Accessibility (WCAG 2.2 AA, automated plus manual)

| Issue | WCAG | Severity | Page / component | Correction |
|---|---|---|---|---|
| Text contrast below 4.5:1 | 1.4.3 | Serious | `/features/documents`: `.site-doc-caret` (decorative demo caret) | Hide from assistive tech and contrast checks, or raise its contrast |
| Text contrast below 4.5:1 | 1.4.3 | Serious | `/features/messages`: third demo card heading | Raise contrast |
| Text contrast below 4.5:1 | 1.4.3 | Serious | `/features/workspaces`: first role card body text | Raise contrast |

**Manual checks [Observed]**
- Keyboard: the header menus open and close with Enter and Escape, and focus returns to the button.
- Skip link present.
- Visible focus styles.
- The animated homepage headline has an `aria-label` with the full sentence (the visual is split into words).
- Reduced motion is respected: the reveal animations sit inside `prefers-reduced-motion: no-preference`.
- Form labels are present on Contact.

**[Hypothesis]** Long pages and scroll-driven reveals may tire users who use screen magnification. Not tested.

No claim of WCAG conformance is made.

## 8. Cross-page consistency

**[Observed]**
- Terminology is mostly consistent: "AVEN Intelligence", "workspace", "Start free".
- Inconsistencies:
  - "Universal Capture" on the website vs "Intake" in the app.
  - "Get started" in the header vs "Start free" everywhere else.
  - The About H1 repeats the homepage H1.
  - The units "per workspace" and "per seat".
- The visual system is coherent and premium throughout.

## 9. Collective analysis

- **Universal problems (all five):**
  - the headline doesn't say what AVEN is;
  - no audience is named;
  - too many parts are presented as peers.
- **Inexperienced user (Stacey):** jargon, length and lack of reassurance ("no card", "easy first steps").
- **Business-oriented (Caitlyn):** no practical use cases outside a company launch; pricing units; AI credits.
- **Analytical (Kinori):** repetition and flat architecture; scattered trust.
- **Busy (Trevor):** length; clever headings; prices below the fold on `/pricing`; adoption answers hidden.
- **Team decision-maker (Jaden):** no Teams page, no Security page, Enterprise placement, the Pro vs Business boundary.
- **Too much information:** the homepage and the 21-part map.
- **Too little information:**
  - audience;
  - first steps;
  - security in one place;
  - AI credits in everyday terms.
- **Structural** (navigation, missing pages) vs **content** (headline, units, jargon) vs **visual** (prices below the fold): most fixes are content and structure. The visual identity is a strength and should be kept.
