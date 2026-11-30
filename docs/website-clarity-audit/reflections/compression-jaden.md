# AVEN Website 2026-11-30 Clarity Compression Reflection: Jaden

## What "pooled" means in the code, and why guests never grow the pool: Jaden 90 → 91 in the clarity compression round
- **One limit per workspace:** `resolveEntitlements` (`apps/api/src/billing/plans.ts`) sets a single AI credit limit per workspace: 5,000 × the subscription's paid seats.
- **Only while active:** this applies only while the subscription is ACTIVE, TRIALING or PAST_DUE. A lapsed subscription falls back to the Free 200.
- **Arranged exceptions:** a directly arranged `limitsOverride` can replace the number.
- **What a seat is:** seats are the Stripe quantity. At checkout that is the number of members who aren't guests.
- **So guests use the pool but never enlarge it.**

/pricing now says exactly that: "each paid seat adds 5,000; guests share it but don't add to it". It replaces "each person adds 5,000". The new table gives about 2,500 short questions per paid seat at most. In his words: "Good to know before I invite clients as guests."

**Audit:** WCA-2026-11-30-C, 30 November 2026. **Score: 91 / 100, Excellent comprehension** (benchmark 90, +1).
**Who Jaden is:** 29, technology skill 55/100. He evaluates team adoption: roles, guests, clients, per-person pricing, privacy and onboarding.
**What this is:** a simulated, evidence-based evaluation, done fresh.

## Timed tests
- **Five seconds:** for small teams too (kicker, Teams in the header).
- **Thirty seconds:** /teams has roles, guests vs client spaces vs share links, and plan by team size.
- **Two minutes:** /pricing credits and /security. Hosting region and backups are still "ask us".

## Seven tasks
| Task | Outcome | Evidence |
|---|---|---|
| Identify collaboration functionality | Done | /teams; menu "Work with others" |
| Find information about team workspaces | Done | /teams; Workspaces & Roles |
| Find permissions and access control | Done | Five roles |
| Find external collaboration | Done | Guests, client spaces, share links |
| Find pricing for teams | Done | Plan by team size, per paid seat, pooled credits |
| Find privacy and security | Mostly | /security honest; hosting region and backups unpublished |
| Is AVEN suitable for my organisation? | Mostly | Yes for a small team; he needs the hosting answer before rollout |

## Scores (max)
What 18 (20) · Problems 12 (15) · Functionality 13 (15) · AI 10 (10) · Audience 10 (10) · Pricing 10 (10) · Trust 9 (10) · Next 9 (10) = **91**

## Remaining
- The hosting region and backup policy (owner decision; no hosting is configured yet).
- The homepage plan cards no longer list limits; he uses /pricing, which is one click away.

## Evidence
`evidence/compression-pages.json`; `scores.mjs` (audits.compression); `apps/api/src/billing/plans.ts` (`resolveEntitlements`).
