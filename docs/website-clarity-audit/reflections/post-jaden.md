# AVEN Website Post-Remediation Reflection: Jaden

## Two new pages decided it: /teams and /security

Retest WCA-2026-11-30-P. Jaden now scores 88 / 100 (baseline 67). The pilot plan: two weeks with three colleagues on Free, then Business at A$29.99 per person if the team adopts it. Before rollout he will ask where data is hosted, because /security honestly says that is answered on request.

**/security, read in full:**
- **Who can see your work.**
- **What the AI can and can't do:**
  - It works as you.
  - It can't read team-only projects or messages you're not part of.
  - It can never delete, share or change permissions.
  - Answers come from Google's Gemini.
- **Sign-in and payment:** Clerk and Stripe.
- **Sharing:** share links and client spaces.
- **Your data:** download, delete, history, an audit log on Business.
- **What we don't claim:** no SOC 2 or ISO 27001; hosting and data location answered on request.

In his words: "It's an honest page I can forward to my manager."

## Jaden's assessment for his team

**First look.** "For students, freelancers and small teams": my team is in scope. The header has Teams and Security, the two pages I'd look for first.

**Five seconds:** a shared work app (tasks, projects, notes, files, calendar, chat) with an AI helper that asks first. Small teams are among the audience. It solves work spread across tools and gives control over who sees what.

**Thirty seconds:** the "Small teams" card says roles control what people see and change, Business is per person, guests are free, and links to "AVEN. for teams". The four steps include inviting people by email.

**Two minutes on /teams:**
- **Roles:** five, with an interactive table. A Member can read, create and edit, but not invite, connect calendars or manage billing. Roles are checked on the server for every request, and projects can be team-only.
- **Outside people, three distinct options:**
  - **Guests:** read the whole workspace, change nothing, free.
  - **Client spaces:** only the milestones, documents and files you choose from one project; clients never become members.
  - **Share links:** one document.
- **Getting started:**
  - Create the workspace.
  - Invite with a role. The invitation works only for that verified address and expires after 7 days.
  - Import CSV, connect calendars, use starter plans.
  - Upgrade later; downgrading never deletes anything.
- **Which plan fits your team:**
  - Up to 3 people: Free or Plus.
  - Up to 5: Pro, one price for the workspace.
  - More than 5: Business, per person, with an audit log and custom permissions.
  - Larger organisations: Enterprise.

**My picture now:** a team workspace with role-based permissions, client spaces and an approval-first AI, priced per person on Business. My ten people could plan, write, schedule and talk in one place, with clients kept to a limited view.

**Understood:** roles, guests vs clients vs links, onboarding, plan by team size, AI limits, security facts and limits. **Misread:** nothing.
**Still open:**
- Where data is hosted. The page honestly says to ask.
- Whether Business AI credits pool across the workspace. I read "each workspace gets a monthly allowance" as pooled.

**Easier now:** everything team-related is in one place.
**Navigation:** Teams and Security in the header; Enterprise in the footer and Product menu, which is right for a 10-person team.
**Features:** collaboration is gathered on /teams, with links to the detail pages.
**Pricing:** ten people means Business; five could use Pro.
**Security:** good, honest, specific; hosting only on request.

## Jaden's evaluation tasks, rerun on the updated site
| Task | Outcome | Where |
|---|---|---|
| Collaboration functionality | Done | /teams and the core six |
| Team workspaces | Done | /teams |
| Permissions and access control | Done | /teams role table, /security |
| External collaboration | Done | Guests vs client spaces vs share links |
| Team pricing | Done | Plan-fit table, per-person Business |
| Privacy and security | Done | /security, with honest limits |
| Suitable for my organisation? | Done | Yes for a pilot; ask about hosting before rollout |

**Remaining concerns:** hosting and data location are not stated (only "ask us"); no case studies (none exist, so that's fine).
**Biggest improvements:** /teams, /security, the header.
**Recommendations:**
- Publish the hosting region and backup approach on /security once decided.
- Say in one sentence on /pricing whether per-person AI credits pool.

**Verdict:** "Now I can assess it for my team without digging." **Decision:** a two-week pilot with three colleagues on Free, then Business if the team adopts it.

## About this retest

Retest record WCA-2026-11-30-P, written after the website was changed; a fresh evaluation in which Jaden has no memory of the old site. Updated comprehension: **88 / 100 (Good comprehension)**, compared with 67 at baseline (+21).
**Who Jaden is:** twenty-nine, leads a team of about ten at a small organisation, around 55/100 with technology. He is choosing software his team will actually adopt, so he looks for collaboration, permissions, outside collaborators, per-team pricing, privacy and security, and how hard onboarding will be.
**Retest date:** 30 November 2026 · **Retest identifier:** WCA-2026-11-30-P
**Site tested:** the updated AVEN. website (commit 1e157c7 plus the uncommitted clarity changes), at 1440 px and 390 px.
**What this is:** a simulated reaction written from the real updated pages, not a real team leader.

## Updated comprehension score: 88 / 100 (Good comprehension)
| Area (points available) | Points | Reason |
|---|---:|---|
| What AVEN is (20) | 18 | Clear as a shared team workspace |
| Problems it solves (15) | 12 | Clear for teams |
| Major functionality (15) | 13 | Team features gathered on /teams |
| AVEN Intelligence (10) | 8 | Limits clear; credit pooling inferred |
| Audience (10) | 10 | Small teams named, with a dedicated page in the header |
| Pricing and plans (10) | 9 | Plan-by-team-size table plus per-person Business |
| Trust, privacy, security (10) | 9 | Honest /security; hosting only on request |
| Next step (10) | 9 | Start free or Talk to us, both on /teams |

## Evidence (auditor's notes)
- `/teams`: role demo, outside people, steps, plan-fit table (`evidence/post-pages.json`, `evidence/post/teams@*-first.jpg`). `/security` sections and "What we don't claim" (`evidence/post/security@*-first.jpg`).
- Header: Product, Teams, Pricing, Security, Help (`site-header.tsx`). Hosting location is not stated anywhere on the site; "ask us" is the honest state.
- Repository copy: `docs/website-clarity-audit/reflections/post-jaden.md`. Baseline counterpart: NEXUS entry "AVEN Website Baseline Reflection: Jaden".
