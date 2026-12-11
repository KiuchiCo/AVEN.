# AVEN.: the complete overview

*Your entire world, organised.* Checked against the code on 7 December 2026 (`main`, commit `7d90d12`).

This file has three parts:

- **[Part 1: What AVEN. offers](#part-1-what-aven-offers)**: every feature that works today, and what it can't do yet.
- **[Part 2: What is incomplete](#part-2-what-is-incomplete)**: bugs, unmerged work, half-built features and untested areas.
- **[Part 3: What needs to be done](#part-3-what-needs-to-be-done)**: a checklist in order, split into what only you can do and what Claude can do.

## AVEN. in one minute

AVEN. is one workspace for tasks, projects, documents, databases, calendar, messages, files and an AI assistant. The main idea is that **everything is connected, and AI only suggests: a person approves every change it makes to your work.**

**Where it stands:** the product is largely built, but **nothing is deployed**. It runs only on your Mac. What stands between you and launch is mostly decisions and accounts (hosting, email domain, live payments, legal wording), plus one branch of finished work that hasn't been merged.

| | |
|---|---|
| Size | About 104,000 lines of code, 107 database tables, about 400 API routes, 255 commits since 17 November 2026 |
| Works on | Web. iPhone/iPad and desktop apps are built but not released. No Android |
| App languages | English, German, French, Spanish. The public website is English only |
| Tests run for this report | 738 of 739 passed. Type checks and lint are clean. [The one failure is a speed limit](#21-bugs-found) |

---

# Part 1: What AVEN. offers

## 1.1 Plan your work

### Home and dashboards
- The standard Home shows your day: tasks, agenda, projects, recent work and AVEN Intelligence.
- **Dashboard builder:** 50 widgets you drag and resize on a grid. Keep several dashboards and choose which one is Home.
- **10 templates:** My Home, Personal productivity, Student, Freelancer, Project manager, Developer, Researcher, Business owner, Executive, AI command centre.
- Widgets cover tasks, projects, calendar, documents, knowledge, AI, analytics, communication, learning and business, plus your own notes, links and checklists.

### Tasks
- **Details:** status, priority, start and due dates, labels, assignee. Statuses are To do, In progress, In review, Completed and Cancelled. Priorities run from Low to Urgent.
- **Breaking work down:** subtasks, checklists, repeating tasks, and dependencies that can't loop back on themselves.
- **Views:** list, board and timeline, with filters. Saved views can be shared with the team.
- **Teamwork:** comments, @mentions, followers, file attachments and an activity history.
- **In bulk:** change or duplicate many at once; CSV import and export.
- **My Tasks** gathers everything assigned to you. **Task Labels** manages labels.

### Projects
- Six tabs: overview, tasks, milestones, files, team and settings.
- Visible to the whole workspace or to the **project team only**. Team-only projects are meant to stay hidden everywhere else in AVEN.
- Gantt timeline, a list of what is ready to start, a budget in Australian dollars, and progress calculated from finished tasks.
- More than 50 starter plans, plus your own templates.

### Project Radar and scenarios
- **Radar** warns about overdue blockers, blocked tasks with no owner, crowded milestones, stalled work, heavy workloads and slow pace. Facts are shown separately from estimates.
- **Forecasts:** risk scores and a likely finish date from recent progress, a recovery plan, and a view across all projects.
- **Scenario simulator:** ask "what if we move this date?" on a copy of the project, compare the result, then apply or discard it.
- *Can't yet:* spot repeated deadline changes or calendar clashes.

### Calendar
- Day, week, month and agenda views; drag and resize with undo; repeating events; task deadlines alongside events.
- Two-way Google and Outlook sync. Imported events are **private to you** unless you share them.
- iCal import and export.
- *Can't yet:* list attendees, or send AVEN.'s repeating events to Google or Outlook.

### Planner, Workload and Focus
- **Planner** fits tasks into your free working hours. Nothing is booked until you accept. Strategies: by deadline, by priority or balanced.
- **Workload** shows who is overloaded.
- **Focus** times work sessions and charts where the time went.

### Intake
- One inbox for ideas and requests, including client requests.
- Suggests the type, project, owner, priority and date, with reasons, and flags duplicates. You turn each item into a task or decision, link it or dismiss it.
- *Can't yet:* capture from email or a browser extension.

### Meetings
- **Before:** an agenda built from the linked project. **During:** notes or a pasted transcript. **After:** AVEN. finds action items, decisions, questions and risks, and you approve each one.
- AVEN. never joins or records a call.

## 1.2 Write and store

### Documents
A block editor. Type `/` to insert any of these:

| Group | Blocks |
|---|---|
| Basic | Text, four heading sizes, bulleted, numbered and to-do lists, toggles, callouts, quotes, tables, dividers, pages and page links |
| Media | Image, video, audio, file, code, web bookmark |
| Database views | Table, board, gallery, list, calendar, timeline, feed, map, dashboard; bar, line, donut and number charts |
| Advanced | Contents list, button, breadcrumb, equation, tabs, synced block, meeting notes, Mermaid diagram, toggle headings |

- **Together:** live co-editing, comments on blocks, read-only public links.
- **Safety:** autosave, version history, offline drafts.
- **Export:** PDF and Word.
- **AI writing help:** rewrite, fix grammar, change tone, summarise, expand, outline.
- **Document Intelligence:** checks structure, gaps and contradictions, and pulls out tasks, decisions and dates with quotes.
- *Can't yet:* PDF prints emoji and non-Latin scripts as "?", and equations and diagrams export as source text. Word keeps the characters.

### Databases
- Column types: text, number, checkbox, date, status, relation, formula, rollup.
- Seven views: table, list, board, gallery, calendar, timeline, chart.
- Saved views, bulk edits, CSV import and export.
- *Can't yet:* define your own status names (built, [not merged](#22-finished-work-that-is-not-merged)).

### Whiteboards
- Sticky notes, shapes, arrows, drawing, templates, undo and redo, and **live cards** linked to real tasks, documents and projects.
- *Can't yet:* near-live editing with others (built, not merged).

### Files
- Folders, versions, trash and restore, and attachments on tasks, projects, documents and messages.
- Makes Word, PowerPoint, Excel and PDF text searchable, including scanned PDFs if the server has an OCR tool.
- 25 MB per file by default. *Can't yet:* read old `.doc` and `.xls` files.

### Offline
- **Works:** editing an open task, writing or starting a document, quick capture. Changes send on reconnect, and if someone else changed the same task field you choose which to keep.
- **Doesn't work:** everything else, including reading pages you haven't opened.

## 1.3 Find and remember

| Feature | What it does |
|---|---|
| **Search** | Across tasks, documents, projects, events, knowledge and database records. Pro and above add search by meaning, which needs a service you haven't set up |
| **Knowledge Hub** | Guides and answers, with tags, versions and links |
| **Knowledge Reviews** | An owner and review date for each item; flags outdated or conflicting information. *No automatic reminders* |
| **Decisions** | The reason, owner, history and linked work for each decision. If one changes, lists the work to re-check. Also tracks commitments |
| **Context Graph** | How people, projects, tasks, documents and decisions connect, and what a change affects |
| **Memory** | Facts and preferences AVEN. should remember. Detected ones wait for your approval |
| **Favourites** | Pin projects, documents, databases and whiteboards |

## 1.4 AVEN Intelligence (AI)

- **Assistant:** answers from what you are allowed to see, cites sources, and can search the web.
- **What it can propose:** creating tasks, documents and events, and updating tasks. It can't share, send or delete anything, or change permissions.
- **Approvals:** see before and after, then approve, edit, reject or defer. Most approved changes can be undone for 7 days.
- **Agents (Pro and above):** Project Manager, Research Analyst, Writing Assistant, Study Coach, or your own.
- **Agent teams and Mission Control:** several agents work through a job under step, time and credit limits. Pause, resume or cancel. Built-in teams: Project review and Research brief.
- **Pulse:** a daily or weekly briefing for you, a project, the team or the workspace. It uses fixed rules, so it costs no credits.
- **Universal Command:** type "create task…", "plan my week", "what's blocking…" or "what if we move…". It understands 12 kinds of command, shows a preview, and searches for anything else.
- **Learning:** turns documents into flashcards, quizzes and exams with spaced repetition.
- **Credits:** 1 credit per 1,000 tokens, with a monthly allowance per workspace. Google Gemini by default; Anthropic Claude is supported.

## 1.5 Work with others

### Messages and notifications
- Channels, group chats, direct messages, threads, reactions, mentions, files and live updates.
- **Inbox** for your notifications, **Activity** for workspace changes. Email and push notifications too.

### Client Spaces
- A separate portal where clients see only the milestones, documents and files you choose, and send requests into Intake. They don't join your workspace.
- *Can't yet:* let clients comment or edit.

### Automations
- **12 triggers:** task created, task status changed, manual, schedule, project created, project status changed, event created, database record added, approval decided, incoming webhook, Pulse insight, integration failed.
- **7 steps:** if/else, wait, create a task, update a task, notify, call a webhook, ask AI. Webhook and AI steps need Pro or above.
- Run history, test runs, version history, six templates, and suggestions from patterns in your work.

### Marketplace
- Install project templates, automations, agents, teams, dashboards and packs, or publish your own after review. Nothing is sold there.

### Analytics
- Progress, overdue work, workload and AI use. Pro and above.

## 1.6 Control and personalise

- **Roles:** Owner, Administrator, Manager, Member and Guest (read-only).
- **Business controls:** choose which roles can create projects, automations and public links; audit log.
- **Governance Centre:** access review, AI activity, alerts, retention and export.
- **Adaptive Experience:** your role and goals adjust the website wording, dock order, suggestions and AI tone. It never hides features or changes permissions.
- **Settings:** light or dark, dock position, language, time zone, notifications, connected calendars, sign-in security.
- **Your data:** download it or delete your account.

## 1.7 Plans and prices

In Australian dollars. Yearly costs ten months. The code marks these prices as provisional.

| | Free | Plus | Pro | Business | Enterprise |
|---|---|---|---|---|---|
| Per month | $0 | $9.99 | $19.99 | $29.99 per person | By agreement |
| Projects | 5 | 25 | Unlimited | Unlimited | Custom |
| Databases | 3 | 15 | Unlimited | Unlimited | Custom |
| Automations | 3 | 10 | 50 | 200 | Custom |
| Members (guests free) | 3 | 3 | 5 | Unlimited | Custom |
| Storage | 500 MB | 5 GB | 50 GB | 25 GB per person | Custom |
| AI credits a month | 200 | 2,000 | 10,000 | 5,000 per person | Custom |
| Custom AI agents | – | – | 10 | 20 | Custom |
| AI agents, analytics, advanced automation | – | – | Yes | Yes | Yes |
| Audit log, role permissions | – | – | – | Yes | Yes |

Downgrading never deletes anything. There is no paid-plan trial.

## 1.8 Connections to other services

| Service | Status |
|---|---|
| Google Calendar | Works, tested with a real account |
| Stripe, Gemini, Tavily web search | Work with test keys or accounts |
| Email (Resend) | Sandbox only; needs your own domain |
| Outlook Calendar | Built, never tested with a real account |
| Cloud file storage (S3/R2), search by meaning | Built, not set up |
| Push notifications | Browser push is set up; iPhone push is not. Real delivery isn't confirmed for either |
| Slack, Teams, Google Drive, Dropbox, GitHub, GitLab, Figma, Zoom, Linear, Trello, Jira, Salesforce, HubSpot | **Not built.** Listed in the Integration Hub as placeholders |

## 1.9 The public website

Home, Product, 21 feature pages, Pricing, Teams, Enterprise, Security, Integrations, About, Contact, FAQ, Help Centre, Privacy and Terms, with interactive demos. Your latest clarity audit scored it **88.4 out of 100**, using simulated visitors rather than real people.

## 1.10 How it is built

| Part | Technology |
|---|---|
| Web app and website | Next.js 16, React 19 (`apps/web`) |
| API | NestJS 12 (`apps/api`) |
| Database | PostgreSQL 17 with Prisma 7, 89 migrations |
| Sign-in and payments | Clerk and Stripe |
| Desktop and iPhone/iPad | Electron (`apps/desktop`) and Capacitor (`apps/mobile`); both wrap the web app |
| Live co-editing | Your own engine (`packages/collab`) |

To run it: `npm run db:up`, then `npm run dev:all`, then open `http://localhost:3000`. [AVEN_GUIDE.txt](../AVEN_GUIDE.txt) has the technical detail.

---

# Part 2: What is incomplete

## 2.1 Bugs found

I found these by reading the code and running the tests. None has been fixed.

| Severity | Problem | Where |
|---|---|---|
| **High: privacy** | In a team or workspace Pulse, a **Manager can see titles of Intake items from team-only projects they aren't in**. The Intake page hides these; Pulse doesn't. Found in the code, not yet reproduced | [pulse.service.ts:120](../apps/api/src/pulse/pulse.service.ts:120) |
| Medium | The dashboard task widget offers a **"Blocked" filter, but tasks have no Blocked status**, so it always comes up empty | [dashboard-rules.ts:111](../apps/api/src/dashboards/dashboard-rules.ts:111) |
| Low | A test that times hostile text formatting **failed once, then passed three times**. The Mac was busy; the time limit is tight | [inline-style.test.mjs:97](../apps/web/tests/inline-style.test.mjs:97) |
| Low | An offline capture the server refuses is **dropped without telling you** | [capture-sync.tsx:34](../apps/web/app/workspace/capture-sync.tsx:34) |

The 5 December roadmap suspected a wider Pulse leak. Pulse already filters meetings and knowledge, and decisions are visible to the whole workspace by design, so Intake items are the part that remains.

## 2.2 Finished work that is not merged

This is on the `phase-11` branch and **exists only on this Mac**. The AI router isn't even committed, so a disk failure would lose it.

| Work | State |
|---|---|
| Custom database statuses, read-only public API with keys, near-live whiteboards, comment moderation, calendar access ending with a role change | Committed, not pushed |
| **AI router:** sends easy work to cheaper models and hard work to stronger ones, with exact credit tracking | **Not committed**; no live AI call made |
| Privacy test across Pulse, Graph, Command and Planner | **Not committed** |

Merging the committed part into `main` conflicts in **10 files**, mostly the dock and translations. The uncommitted router will add more.

The `adaptive-experience` branch folder looks superseded by `main`. Compare it before deleting it.

## 2.3 Half-built or limited features

| Area | What is missing |
|---|---|
| Intelligence pages | They share one generic layout. You asked for a distinct design for each; not done |
| Universal Command | No multi-step requests such as "reorganise my week" |
| Radar forecasts | Accuracy never compared with what happened |
| Adaptive Experience | English only; admin screen and in-app setup not tested in a browser; some analytics missing |
| Translation | Server messages, starter plans and the website; 139 fixed English phrases counted in late November |
| Contact form | Refuses messages until `CONTACT_INBOX` and an email domain are set |
| Marketplace, Experience admin | Nobody can moderate or administer until their settings are filled in |
| Google Calendar | No instant push; checks every 10 seconds while open, otherwise about every 5 minutes |

## 2.4 Website and documentation are behind the product

- **The newest features are missing from the website and Help Centre:** Pulse, Context Graph, Mission Control, Universal Command and Marketplace aren't mentioned at all. Visitors can't see some of your strongest selling points.
- The website says webhooks are outgoing only; incoming ones now work. It also lists only the original automation triggers.
- Outlook is advertised as available but has never been tested live.
- `AVEN_GUIDE.txt` is out of date: it says 70 database tables (now 107) and doesn't cover the Intelligence systems.

## 2.5 Not tested

- **In this check:** database integration and full browser tests weren't run. Their last recorded passes were on 5 December.
- **Devices:** no physical iPhone or iPad; limited simulator coverage; no Safari or Firefox visual check; no screen reader.
- **Desktop:** the Windows installer has never been built. The Mac one is unsigned.
- **Scale:** running several API servers needs extra setup for live editing.

## 2.6 Not started

Android app, App Store release, signed desktop installers, the 13 placeholder integrations, email capture, client commenting, offline reading.

---

# Part 3: What needs to be done

## 3.1 Recommended order

### Step 1: Protect and combine the work
- [ ] **Commit and push `phase-11`, including the AI router** *(you, or tell Claude to)*
- [ ] Merge it into `main` and fix the conflicts *(Claude)*
- [ ] Run every test, including database and browser tests *(Claude)*
- [ ] Remove old branches after checking them *(Claude, with your OK)*

### Step 2: Fix the known bugs
- [ ] Close the Pulse privacy gap and add a test *(Claude)*
- [ ] Put visibility rules in one shared place so gaps like it stop appearing *(Claude)*
- [ ] Fix the "Blocked" filter, the silent capture loss and the tight test *(Claude)*

### Step 3: Make your decisions
- [ ] Everything in [3.2](#32-decisions-only-you-can-make). Hosting comes first because it blocks the most.

### Step 4: Prepare for launch
- [ ] Set up hosting, domain and HTTPS *(both)*
- [ ] Schedule backups with an off-site copy. **Uploaded files aren't backed up today** *(Claude, once hosting is chosen)*
- [ ] Turn on error tracking *(both)*
- [ ] Switch to live accounts in [3.3](#33-accounts-to-set-up) *(you)*
- [ ] Bring the website, Help Centre and guide up to date *(Claude)*
- [ ] Test at more screen sizes, and in Safari and Firefox *(Claude)*
- [ ] Rehearse a restore and a rollback *(both)*

### Step 5: Launch on the web

### Step 6: After launch
- [ ] iPhone and iPad on the App Store
- [ ] Signed Mac and Windows apps
- [ ] First new integrations: the roadmap suggests Google Drive, then Slack
- [ ] Distinct designs for the Intelligence pages
- [ ] Multi-step Universal Command
- [ ] Full translation, then Android

## 3.2 Decisions only you can make

**Blocking launch**
- [ ] **Hosting:** which provider and region? An Australian region helps with privacy.
- [ ] **Email domain:** which address should AVEN. send from?
- [ ] **Backups:** how often, kept how long, stored where?
- [ ] **Legal:** business name, address and governing law for the Privacy and Terms pages, and a lawyer's review.
- [ ] **Privacy, eight items:**
  - [ ] How long data is kept
  - [ ] Deleted data that remains in backups
  - [ ] Which overseas services may process data
  - [ ] Privacy notice and consent wording
  - [ ] Who handles a data breach
  - [ ] Shared messages in exports and deletions
  - [ ] Deleting an account that has a paid plan
  - [ ] Age limits. These matter because AVEN. is aimed partly at students

**Before turning on the AI router**
- [ ] Should cheaper models cost members fewer credits?
- [ ] Should failed AI attempts use credits?
- [ ] Should unused credits roll over?
- [ ] When should the strongest model step in?
- [ ] Is AI quality set per workspace or per person?
- [ ] Should AVEN. absorb the cost when a reply exceeds the credits left?

**Can wait**
- [ ] Are the prices final?
- [ ] Keep the headline "Your entire world, organised."? Every simulated visitor in your audit paused on it.
- [ ] Which integrations first, and is Android needed before launch?

## 3.3 Accounts to set up

| Account | Needed for | Before launch? |
|---|---|---|
| Hosting and domain | Everything | **Yes** |
| Clerk, production | Real sign-ups | **Yes** |
| Stripe, live | Real payments | **Yes** |
| Resend, verified domain | Invitations and emails | **Yes** |
| Google Gemini, **paid tier** | AI. Google's free tier may use your customers' content to improve its products; check its current terms | **Yes** |
| Error tracking (Sentry or similar) | Knowing when something breaks | **Yes** |
| Cloudflare R2 or Amazon S3 | File storage | Recommended |
| Microsoft Azure app | Testing Outlook | Yes, or stop advertising it |
| Embeddings provider | Search by meaning | Yes, or stop advertising it |
| Anthropic | All three AI router tiers | Only for the router |
| Apple Developer | iPhone app, push, signed Mac app | Later |
| Windows signing certificate | Windows app | Later |

---

*Sources: the code and Git branches, AVEN_GUIDE.txt, the 5 December roadmap, the audit reports and your NEXUS notes. Where they disagreed, the code won. Features are described from code and documentation; I didn't click through each one.*
