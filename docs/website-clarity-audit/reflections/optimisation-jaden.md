# AVEN Website 2026-11-30 Optimisation Reflection: Jaden

## Optimisation round: stated credit pooling settled Jaden's team-pricing question, from 88 to 90
/pricing now says: "Shared: everyone in the workspace uses the same allowance. On Business, each person adds 5,000 to it." It also says that when credits run out, only the AI features pause. That matches the API: one monthly limit per workspace, which is the per-seat allowance times the seats. In his words: "So a team of ten on Business shares 50,000 credits. That's the answer I needed."

**Audit:** WCA-2026-11-30-O, 30 November 2026. **Score: 90 / 100, Excellent comprehension** (benchmark 88, +2).
**Who Jaden is:** 29, technology skill 55/100. He evaluates team adoption: roles, guests, clients, per-person pricing, privacy and onboarding.
**What this is:** a simulated, evidence-based evaluation, done fresh.

## Timed tests
- **Five seconds:** for small teams too (kicker, Teams in the header). The student hero shows group work, so collaboration is visible straight away.
- **Thirty seconds:** /teams has roles, guests vs client spaces vs share links, and plan by team size.
- **Two minutes:** /security and /pricing. Hosting region and backups are still "ask us".

## Seven tasks
| Task | Outcome | Evidence |
|---|---|---|
| Identify collaboration functionality | Done | /teams; the day story's shared report plan and meeting notes into tasks for teammates |
| Find information about team workspaces | Done | /teams; Workspaces & Roles intro in plain words |
| Find permissions and access control | Done | Five roles on /teams and /features/workspaces |
| Find external collaboration | Done | Guests, client spaces, share links |
| Find pricing for teams | Done | Plan-by-team-size table, per-person Business, pooled credits |
| Find privacy and security | Mostly | /security is honest; hosting region and backups are not published |
| Is AVEN suitable for my organisation? | Mostly | Yes for a small team; he would need the hosting answer before rollout |

## Scores (max)
What 18 (20) · Problems 12 (15) · Functionality 13 (15) · AI 9 (10) · Audience 10 (10) · Pricing 10 (10) · Trust 9 (10) · Next 9 (10) = **90**

## Remaining
- The hosting region and backup policy are unpublished; this is an owner decision, since hosting is not chosen yet.
- He notes that the homepage examples are now student-led. Teams are still named first in the header and have their own page, so his comprehension did not drop.

## Evidence
`evidence/optimisation-pages.json`; `scores.mjs` (audits.optimisation); `apps/api/src/billing/plans.ts` (`resolveEntitlements`).
