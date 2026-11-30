# AVEN Website Baseline Reflection: Jaden

**Persona:** Jaden, 29. Team leader at a small organisation (about ten people); technology skill 55/100. Evaluates software for team adoption: collaboration, permissions and access control, external collaborators, team pricing, privacy and security, onboarding effort, whether it replaces or complements existing tools.
**Audit date:** 30 November 2026
**Audit stage:** Baseline (before any changes)
**Baseline audit identifier:** WCA-2026-11-30-B
**Website version:** AVEN. public website at repository commit dd0fa74 plus the uncommitted working tree of 30 November 2026, served locally, desktop 1440 px and phone 390 px.
**Nature of this record:** a simulated persona evaluation written from the real pages, not a real person.

---

## My reflection

### First impression
Looks professional and calm. The headline is a slogan, but the subtitle tells me it's a shared place for projects, tasks, documents, calendar, files and conversations, with an assistant. My first questions are whether my team of ten would actually use it, how permissions work, and what it costs for ten people.

### Five-second test
- **What:** a shared work platform with an AI assistant.
- **Who for:** not stated. The demo (product launch, press kit) suggests teams, which is promising.
- **Problem:** work spread across tools.
- **Why useful:** one place for the team.

### Thirty-second test
Core product and benefit clear enough. Nothing in the first two screens says "for teams" or shows roles, guests or clients. The next action is "Start free", but for a team decision I'd want "how do I bring my team" or "talk to someone". The only "talk to us" is under Enterprise, which sounds like large companies.

### Two-minute test
I went looking for team facts.
- **Collaboration:** "Same people, same permissions, same search" (homepage), Messages, documents edited together (day story), Client & Partner Spaces. Spread out, but it's there.
- **Roles and permissions:** found the best answer on the Workspaces feature page, via Product → Workspaces, under "Work together". A role table (Owner, Administrator, Manager, Member, Guest) with what each can do and "Every check runs on the server." Excellent, but it took me a while to guess that "Workspaces" is where roles live.
- **External people:** two options, and the difference matters. Guests "can read the whole workspace" (FAQ) versus client spaces that show only chosen milestones, documents and files from one project, and whose people never become members. The homepage trust list mentions the client space part. The difference between guest and client is only spelled out in the FAQ.
- **Team pricing:** Business A$29.99 per seat per month, with a "Business for 10 people: A$299.90 / month" example on the pricing page. Good. But Pro is A$19.99 flat for "Up to 5 members"; could a team of five stay on Pro? Probably, but nothing says so. Guests are free (table header "Members (not counting guests)" and the FAQ).
- **Security and privacy:** homepage trust list, Enterprise "Questions about security?" ("we do not claim certifications we do not hold"), the privacy policy. No security page. Nothing I found about where data is hosted or backups.
- **Onboarding:** "Invite your team from People when you are ready" (FAQ, How do I get started?). Invitations are tied to the verified email address (Workspaces page). Importing existing work: "Partly", from CSV (FAQ).

### What I believe AVEN is
A team workspace for projects, tasks, documents, calendar, files and chat, with role-based permissions, client spaces and an approval-first AI assistant.

### What I believe AVEN does
Lets a small team plan and track work together, write and share documents, schedule, talk in channels, and give clients a limited view, all under one permission model.

### What I understood
Roles (from the Workspaces page), Business per-seat pricing, free guests, client spaces, the assistant working within permissions, export and deletion.

### What I misunderstood
I assumed Enterprise was the "team" plan at first because it's in the top navigation. It's for large organisations with custom terms; Business is the team plan.

### What confused me
Whether a five-person team needs Business. What "Manager" can do versus "Member" beyond the table. Where data is stored.

### What I found easy
The role table, the 10-person price example, the honest Enterprise copy.

### What I found difficult
Collecting team information from five places: Workspaces, Client & Partner Spaces, Messages, Enterprise, FAQ.

### Navigation experience
No "Teams" entry point. "Enterprise" in the top nav pulled me to a large-company page. The Product menu's "Work together" group is the closest; its item names (Messages, Client & Partner Spaces, Automations, Analytics, Workspaces) don't say "roles" or "permissions".

### Feature descriptions
The Workspaces and Client & Partner Spaces pages are specific and credible. I'd never have found them from the homepage.

### Pricing experience
Clear for Business with the 10-person example; unclear on the boundary between Pro and Business for small teams; the pricing hero says "per workspace", which isn't true for Business.

### Trust and security
Credible but scattered, and missing a page I could send to my manager.

### Tasks
| Task | Result | Notes |
|---|---|---|
| 1. Identify collaboration functionality | Completed | Messages, shared documents, client spaces; spread out. |
| 2. Find information about team workspaces | Partial | The Workspaces feature page; its name didn't signal "roles". |
| 3. Find permissions and access control | Completed | The role table on /features/workspaces, after searching. |
| 4. Find external collaboration | Partial | Client spaces found; guest vs client difference only in the FAQ. |
| 5. Find pricing for teams | Partial | Business per seat clear; Pro vs Business for 5 people unclear. |
| 6. Find privacy and security | Partial | Scattered; no security page; nothing on hosting or backups. |
| 7. Is AVEN suitable for my organisation? | Partial | Probably, but I'd need answers from Help or a conversation. |

### Major frustrations
1. No single page for teams.
2. No security page.
3. Enterprise in the top nav sends small teams the wrong way.

### Strongest impression
The role model and the honest tone about security.

### Weakest impression
How long it took to assemble team facts.

### My recommendations
- A "For teams" page: roles, guests vs clients, invitations, team pricing (Pro for up to 5, Business per person), onboarding steps, security link.
- A plain-language security and privacy page, honest about what exists (no certifications claimed).
- Say which plan suits which team size.

### Overall opinion
Strong product for small teams, hidden behind a website written for individual browsing. I'd trial it, but I'd need to brief my team myself.

### Comprehension score: 67 / 100 (Partial comprehension)
| Category | Max | Awarded | Why |
|---|---:|---:|---|
| What AVEN is | 20 | 15 | Clear as a shared work platform. |
| Problems it solves | 15 | 11 | Scattered tools; decision trail hard to follow. |
| Major functionality | 15 | 10 | Team features spread over five places. |
| AVEN Intelligence | 10 | 7 | Permissions-bound and asks first; team credits unclear. |
| Target audience | 10 | 5 | Teams implied, never stated; Enterprise misleads. |
| Pricing and plans | 10 | 6 | Business clear; Pro vs Business boundary unclear. |
| Trust, privacy, security | 10 | 6 | Credible, scattered, no page. |
| What to do next | 10 | 7 | Start free vs Talk to us unclear for a team. |

### Final decision
I'd start a free workspace and invite two colleagues to test it, but I'd hold off on a team decision until I'd read the Help Centre on permissions and security.

---

## Auditor's evidence notes
- Role table and "Every check runs on the server": `/features/workspaces` text.
- Guest reads the whole workspace vs client space limited to chosen items: FAQ "How do I give a client access without showing everything?".
- "Business for 10 people: A$299.90 / month": `/pricing`.
- Header: Product, Pricing, Enterprise, Help (no security or teams link); footer has no security link.
- Privacy policy exists at `/legal/privacy`; no `/security` route in the inventory.
