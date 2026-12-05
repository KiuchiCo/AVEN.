# AVEN. Adaptive Experience: architecture

## What existed (inspected 5 Dec 2026)
| Area | Existing | Reused for |
|---|---|---|
| Accounts | `User` row linked to Clerk; `/session/me` profile PATCH with a strict parser | Same guard and parser style |
| Preferences | `language`, `timeZone`, `dockPosition`, `dashboardHiddenWidgets` on `User`. No role, industry or objective model | New `ExperienceProfile` |
| Website | Server-rendered, no ClerkProvider (server `auth()` only); copy in `site-content.ts` and page files | Existing copy stays the default |
| Navigation | `workspace-navigation.ts` (`dockOrder`) rendered by `dock.tsx` | Order is a permutation of it |
| Dashboard | `dashboards/` catalogue, presets, layouts with versions | Recommendations name catalogue keys only |
| AI | `ai-rules.systemPrompt` plus per-agent sections | One extra prompt section |
| Admin | No platform-admin concept (workspace roles only) | New env allowlist, closed by default |
| Analytics | Workspace analytics and process metrics; no visitor funnel | New aggregate-only `ExperienceEvent` |

## Data flow
```
registry (code defaults + admin overrides)  approved copy (code defaults + published rows)
                    \                                /
ExperienceProfile -> resolve() -> { priorities, navOrder, recommendations } + content
      |                 |-> public website (server render; no profile = the page as before)
      |                 |-> workspace (dock order, empty states, guidance)
      |                 |-> dashboard recommendations: [{ widget, reason }]
      |-> AI system prompt (knowledge level and language style)
```

## Rules
- Priority is lexicographic: objectives, current context, primary role, secondary roles, industry, interests, default order.
- Content: objective + role/industry, then objective, then role/industry, then general, then the page's own copy.
- No LLM call selects content, orders features or reads a profile description.
- A profile never changes permissions, prices, plan limits or which features exist.
- Anonymous choices live in a first-party cookie on the visitor's browser. They reach an account only when the person says so.
- The dashboard module does not import the experience module. The experience module reads the widget catalogue and writes no layouts.

## Models
`ExperienceProfile`, `ExperienceContent`, `ExperienceContentVersion`, `ExperienceRegistryEntry`, `ExperienceEvent`.
No relation to `User`, so account deletion removes the profile explicitly.

## Interfaces
- Dashboard: `GET /workspaces/:workspaceId/experience/recommendations` returns widget catalogue keys with a reason. It writes nothing; "Add" in the app appends through the dashboard API's versioned PATCH.
- Dock: `arrangeDock(navOrder)` in `workspace-navigation.ts` reorders the core apps and the More apps groups. A suggested order keeps the same main apps on the dock; only an order the person made can move others onto it. Every destination stays; no order means the default dock.

## Setup
- Apply migration `20261220090000_adaptive_experience`.
- Set `EXPERIENCE_ADMIN_IDS` (comma-separated Clerk user ids) for the admin screen. Empty means nobody.

## Limits
- Approved copy and registry labels are English only. AI profile suggestions are keyword rules, not a model.
- Knowledge levels and language styles are not editable by admins.
- No trial, student-verification, sign-up-click or return-visit events yet.
- No calendar empty state. About, security, FAQ, help, integrations and enterprise pages only gain menu order and the footer button.
- Admin full-page preview shows published copy; drafts preview as text. Content and registry are read from the database on each request.
- The "Make AVEN. yours" button is on the default homepage and footer, so re-run the clarity benchmark baseline before comparing scores.

## Browser evidence
`npm run test:e2e --workspace @aven/web -- experience.spec.ts` rewrites `evidence/`. Screenshots are large and can stay out of git.

The signed-in comparison is `experience-app.spec.ts`. It needs a Clerk development user, so run it on its own.
