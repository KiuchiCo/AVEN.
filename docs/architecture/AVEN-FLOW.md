# How AVEN. works: flowcharts

Drawn from the code on `main` (commit `de80ec3`, 16 December 2026), not from marketing text. Every box and arrow was checked against a file; what could not be confirmed is listed at the end. Arrows point in the direction things flow, and the label says what flows.

Contents: [1 Big picture](#1-the-big-picture) · [2 Sign-in and first load](#2-sign-in-and-first-load) · [3 One API request](#3-the-life-of-one-api-request) · [4 Plan limits and permissions](#4-permissions-and-plan-limits) · [5 The workspace](#5-the-workspace-and-how-its-apps-connect) · [6 Events and automations](#6-events-and-automations) · [7 Live documents](#7-live-documents-and-messages) · [8 AI](#8-aven-intelligence-ai-proposes-a-person-decides) · [9 Approvals](#9-approvals) · [10 Billing](#10-billing) · [11 Background jobs and services](#11-background-jobs-and-outside-services) · [12 Files and sharing](#12-files-sharing-and-the-client-portal) · [13 Offline and shells](#13-offline-desktop-and-iphone) · [14 Motion setting](#14-the-motion-setting) · [Legend](#legend) · [Unconfirmed](#what-could-not-be-confirmed)

---

## 1. The big picture

Everyone reaches the same API. The web app is the only screen layer: the desktop app and the iPhone/iPad app open it. Only the API talks to the database, storage, email, payments and the AI provider.

```mermaid
flowchart LR
  subgraph People["People and their devices"]
    B["Browser"]
    D["Desktop app<br/>Electron"]
    M["iPhone / iPad app<br/>Capacitor"]
    V["Visitor with a<br/>public document link"]
    C["Client in a<br/>Client Space"]
    S["Stripe<br/>(calls back)"]
  end

  subgraph Web["Web app (Next.js)"]
    PUB["Public website<br/>and help pages"]
    WS["Signed-in workspace<br/>/workspace/..."]
    PT["Client portal<br/>/portal/..."]
    SH["Shared document page"]
  end

  CL["Clerk<br/>sign-in and tokens"]

  subgraph API["API (NestJS, /api/v1)"]
    G["Global layer:<br/>security headers, rate limit,<br/>text guard, error filter"]
    MODS["About 45 modules:<br/>productivity, documents, messaging,<br/>AI, billing, files, workflows, ..."]
    JOBS["Timer jobs<br/>one instance at a time"]
  end

  DB[("PostgreSQL<br/>all records, rate limits,<br/>job leases, live-event bus")]
  FS[("File storage<br/>local disk or S3 / R2")]
  AI["AI provider<br/>Gemini default,<br/>Claude supported"]
  EM["Email<br/>Resend"]
  PU["Push<br/>web push and Apple"]
  CAL["Google and<br/>Outlook calendars"]
  WEB["Tavily<br/>web search"]
  HOOK["Customer webhook<br/>(automation step)"]

  B --> PUB
  B --> WS
  D -->|"loads the web app"| WS
  M -->|"loads the web app"| WS
  C --> PT
  V --> SH
  B -.->|"sign in"| CL
  WS -->|"session token (JWT)"| API
  WS -.->|"first load, server side:<br/>POST /session/bootstrap"| API
  PT -->|"portal requests"| API
  SH -->|"GET /shared/documents/:token"| API
  CL -.->|"public key used to<br/>verify each token"| API
  S -->|"POST /billing/webhook<br/>signed events"| API
  API --> DB
  API --> FS
  API -->|"prompts, tool calls"| AI
  API -->|"mail"| EM
  API -->|"notifications"| PU
  API <-->|"events both ways"| CAL
  API -->|"search queries"| WEB
  API -->|"JSON"| HOOK
  API -->|"checkout, portal, seats"| S
  G --> MODS
  JOBS --> MODS
```

Notes: the Next.js app has no `/api` routes of its own; anything under its `/api` answers a JSON 404. The browser calls the API directly at `NEXT_PUBLIC_API_BASE_URL`.

---

## 2. Sign-in and first load

The server renders the workspace shell only after it has asked the API who you are. The token it used is handed to the page so the first data calls do not wait for Clerk's scripts.

```mermaid
sequenceDiagram
  autonumber
  participant U as Person
  participant W as Web app (server)
  participant CL as Clerk
  participant A as API
  participant DB as PostgreSQL
  participant P as Page in the browser

  U->>W: open /workspace
  W->>CL: auth() and getToken()
  alt no signed-in user or no token
    W-->>U: redirect to /sign-in
    U->>CL: sign in (Clerk screens)
    CL-->>U: session cookie
  end
  W->>A: POST /session/bootstrap (Bearer token, saved workspace id from cookie)
  Note over W,A: one retry after 500 ms on a server error
  A->>CL: verify the token (issuer, allowed origins, session active)
  A->>DB: find or create user, pick workspace, read profile
  A-->>W: user (language, time zone, dock, motion level) and workspace
  alt API unreachable or 401
    W-->>U: "workspace unavailable" page with retry
  else bootstrap ok
    W-->>P: HTML of the shell with the session inside
    Note over P: InitialTokenProvider gives the page the same token
    P->>A: first data calls with that token
    A-->>P: JSON for the screen
  end
```

---

## 3. The life of one API request

Every change or read goes through the same chain. The first failing check ends the request.

```mermaid
flowchart TD
  R["Request from the page<br/>Bearer token + workspace id in the address"] --> H["Express layer<br/>security headers, compression, request log,<br/>JSON body up to 4 MB (raw body kept for Stripe)"]
  H --> RL{"RateLimitGuard<br/>(global; strict 90 per minute<br/>on AI routes)"}
  RL -->|"too many"| E429["429 + Retry-After"]
  RL -->|"ok"| AG{"ClerkAuthGuard<br/>verify JWT"}
  AG -->|"missing, invalid, expired,<br/>sign-in steps unfinished"| E401["401"]
  AG -->|"ok: identity = issuer + subject"| TG["TextGuardInterceptor<br/>checks text input"]
  TG --> CT["Controller<br/>validates ids and body"]
  CT --> SV["Service"]
  SV --> WM{"requireWorkspaceMember<br/>user exists? member of this workspace?<br/>Guest and a write?"}
  WM -->|"not a member"| E404["404 (does not reveal the workspace)"]
  WM -->|"guest writing"| E403["403 read-only"]
  WM -->|"ok"| PM{"PermissionsService.assert<br/>role allowed for this action<br/>(projects, automations, ...)"}
  PM -->|"no"| E403
  PM -->|"yes"| EN{"EntitlementsService<br/>plan limit or feature?"}
  EN -->|"over limit or not in plan"| E402["402 plan_limit / feature"]
  EN -->|"ok"| TX["Prisma query or transaction<br/>(limit checks re-run inside the transaction)"]
  TX --> DB[("PostgreSQL")]
  TX --> SIDE["Side effects<br/>activity row, system event,<br/>live event, notification, audit"]
  SIDE --> RES["JSON response"]
  RES --> F["AllExceptionsFilter shapes any error<br/>with a request id"]
```

---

## 4. Permissions and plan limits

Three separate questions are asked in order: *are you in this workspace and what role do you have*, *does this workspace's rule let your role do it*, *does the plan allow it*.

```mermaid
flowchart LR
  ID["Identity from the token"] --> USR["User row"]
  USR --> MEM["WorkspaceMember<br/>role: Owner, Administrator,<br/>Manager, Member, Guest"]
  MEM --> Q1{"Guest + write?"}
  Q1 -->|"yes"| X1["refuse: read-only"]
  Q1 -->|"no"| POL["Workspace permission policy<br/>(Business and Enterprise can change it;<br/>other plans use the default)"]
  POL --> Q2{"role allowed for<br/>this policy key?"}
  Q2 -->|"no"| X2["refuse: only owners and<br/>administrators / managers and up"]
  Q2 -->|"yes"| SUB["Subscription row<br/>plan, seats, status"]
  SUB --> ENT["Entitlements for the plan<br/>limits and feature flags"]
  ENT --> Q3{"adding something counted?<br/>(projects, databases, automations,<br/>members, storage, agents)"}
  Q3 -->|"over the limit"| X3["402: upgrade message"]
  Q3 -->|"within"| Q4{"feature in plan?<br/>(analytics, AI agents,<br/>audit log, advanced automation)"}
  Q4 -->|"no"| X3
  Q4 -->|"yes"| OK["allowed"]
```

---

## 5. The workspace and how its apps connect

The apps are screens over the same workspace records; the dock lists them. The links below are the ones found in code (foreign keys, graph links, linked blocks).

```mermaid
flowchart TB
  subgraph Plan["Plan work"]
    HOME["Home and dashboards<br/>50 widgets, 10 templates"]
    TASKS["Tasks<br/>subtasks, checklists,<br/>dependencies, labels"]
    PROJ["Projects<br/>milestones, team, files,<br/>Gantt, budget"]
    CALE["Calendar<br/>events + task deadlines"]
    PLAN["Planner, Workload, Focus"]
    INTAKE["Intake<br/>ideas and client requests"]
    MEET["Meetings<br/>agenda, notes, actions"]
  end
  subgraph Write["Write and store"]
    DOCS["Documents<br/>block editor, versions,<br/>comments, shares"]
    DBS["Databases<br/>7 views, relations, formulas"]
    WB["Whiteboards<br/>live cards"]
    FILES["Files<br/>folders, versions, trash"]
  end
  subgraph Know["Find and remember"]
    SRCH["Search"]
    KN["Knowledge Hub and reviews"]
    DEC["Decisions"]
    GR["Context Graph"]
    MEMY["Memory"]
  end
  subgraph Talk["Work with others"]
    MSG["Messages<br/>channels, DMs, threads"]
    INB["Inbox and Activity"]
    AUTO["Automations"]
    APPR["Approvals"]
    PORTAL["Client Spaces"]
  end
  subgraph Intel["AVEN Intelligence"]
    AIC["Assistant and agents"]
    PULSE["Pulse and Radar"]
    CMD["Universal Command"]
    MC["Mission Control"]
  end
  SET["Settings, members, billing,<br/>governance, audit log"]

  TASKS -->|"belongs to"| PROJ
  TASKS -->|"deadline shown on"| CALE
  PROJ -->|"milestones, due dates on"| CALE
  PROJ -->|"has"| FILES
  TASKS -->|"attachments"| FILES
  DOCS -->|"embeds views of"| DBS
  DOCS -->|"links to"| TASKS
  WB -->|"live cards read"| TASKS
  WB -->|"live cards read"| DOCS
  WB -->|"live cards read"| PROJ
  INTAKE -->|"turn into"| TASKS
  INTAKE -->|"turn into"| DEC
  MEET -->|"approved items become"| TASKS
  MEET -->|"approved items become"| DEC
  PLAN -->|"proposes time for"| TASKS
  DEC -->|"linked work"| TASKS
  GR -.->|"relationship history from"| EV["System events"]
  SRCH -->|"reads"| TASKS
  SRCH -->|"reads"| DOCS
  SRCH -->|"reads"| KN
  SRCH -->|"reads"| DBS
  AIC -->|"reads what you may see,<br/>proposes changes"| APPR
  PULSE -->|"reads"| EV
  CMD -->|"preview then propose"| APPR
  MC -->|"shows runs of"| AIC
  APPR -->|"approved change applied through<br/>the normal services"| TASKS
  APPR -->|"..."| CALE
  APPR -->|"..."| DOCS
  AUTO -->|"create / update"| TASKS
  EV --> AUTO
  PORTAL -->|"requests land in"| INTAKE
  PORTAL -->|"shows chosen"| PROJ
  PORTAL -->|"shows chosen"| DOCS
  PORTAL -->|"shows chosen"| FILES
  MSG --> INB
  TASKS -->|"changes recorded in"| INB
  SET -->|"rules for everything"| TASKS
```

---

## 6. Events and automations

One record, `SystemEvent`, says "something happened". It never fails the change that caused it. Automations, Pulse and the graph all read from it.

```mermaid
flowchart TD
  CH["A change in a service<br/>project created, status changed,<br/>event created, task changed,<br/>database record added,<br/>approval decided, ..."] --> EM["SystemEventsService.emit"]
  EM --> ROW[("SystemEvent row")]
  EM --> LST["Listeners, each in its own try / catch"]
  LST --> TRG["Workflow triggers<br/>match enabled workflows<br/>of this workspace"]
  ROW --> PUL["Pulse reads recent events"]
  ROW --> GRA["Graph shows relationship history"]
  WEBH["Incoming webhook<br/>POST to an automation"] --> TRG
  CLK["Schedule trigger<br/>(due schedules enqueued each tick)"] --> RUNQ
  MAN["Run manually or test run"] --> RUNQ
  TRG --> RUNQ["WorkflowRun created"]
  RUNQ --> TICK["Runner tick (timer, job lease)<br/>picks runs that are due"]
  TICK --> ADV["Advance the run step by step<br/>acting as the automation's owner"]
  ADV --> ST{"step type"}
  ST -->|"branch"| BR["if / else on the trigger data"]
  ST -->|"delay"| WAIT["wait N minutes, run is parked"]
  ST -->|"create_task / update_task"| TK["task service (same checks as a person)"]
  ST -->|"notify"| NO["notify the assignee"]
  ST -->|"webhook"| WH{"policy allows webhook steps<br/>and plan is Pro or above?"}
  WH -->|"yes"| SEND["send JSON to the URL"]
  WH -->|"no"| FAIL
  ST -->|"ai"| AIS["ask AI with the run's variables"]
  BR --> REC
  WAIT --> TICK
  TK --> REC
  NO --> REC
  SEND --> REC
  AIS --> REC["WorkflowStepRun recorded"]
  REC --> NEXT{"more steps?"}
  NEXT -->|"yes"| ADV
  NEXT -->|"no"| OKR["run SUCCEEDED"]
  REC -->|"step error"| RETRY{"retries left?"}
  RETRY -->|"yes: RETRYING with delay"| TICK
  RETRY -->|"no"| FAIL["run FAILED<br/>(shown in run history)"]
```

---

## 7. Live documents and messages

Both use Server-Sent Events (a long GET) for what comes down, and ordinary POSTs for what goes up. Membership is re-checked while a stream is open, and streams are closed after a maximum lifetime so the browser reconnects with a fresh token.

```mermaid
sequenceDiagram
  autonumber
  participant P1 as Editor A
  participant A as API instance 1
  participant DB as PostgreSQL
  participant BUS as Realtime bus (LISTEN / NOTIFY)
  participant A2 as API instance 2
  participant P2 as Editor B

  P1->>A: GET /documents/:id/stream (SSE, token)
  P2->>A2: GET /documents/:id/stream (SSE, token)
  Note over A,A2: every few seconds: is this person still allowed here?
  P1->>A: POST /documents/:id/text/:blockId/ops (an operation: retain / insert / delete)
  A->>A: SyncDocument (packages/collab) transforms against edits it has not seen
  A->>DB: save the block text and revision
  A-->>P1: acknowledge with the new revision
  A-->>P1: event on the stream (same instance)
  A->>BUS: NOTIFY (best effort, payload under 8 KB, else a "refetch" hint)
  BUS->>A2: event
  A2-->>P2: event on the stream
  P2->>P2: apply the transformed operation, show remote cursor
  P1->>A: POST .../cursor (position, shared as an event)
  Note over P1,P2: if the bus is down, people on the same instance still hear each other,<br/>clients resynchronise when they reconnect
```

Messages use the same pattern: `GET /messaging/stream` for new messages, reactions and threads, with the realtime bus carrying events between instances.

---

## 8. AVEN Intelligence: AI proposes, a person decides

The model can read what you may see and can *propose* changes. It cannot apply them.

```mermaid
flowchart TD
  U["Person asks in the Assistant,<br/>Command bar, an agent or a team"] --> POST["POST .../ai/conversations/:id/messages<br/>(or /ai/assist for writing help)"]
  POST --> GUARDS["Guards: sign-in, strict rate limit,<br/>per-workspace AI limit per minute"]
  GUARDS --> PRE["prepare(): member check, find agent,<br/>load history, create an AgentRun<br/>(shown in Mission Control)"]
  PRE --> CRED{"credits left in this month's allowance?<br/>(assertCanSpend)"}
  CRED -->|"no"| STOP["fails as a normal error, no stream"]
  CRED -->|"yes"| POLICY["Workspace AI policy<br/>narrows which tools the model is offered"]
  POLICY --> ROUTE["Router classifies the request<br/>simple / normal / complex (no model call)<br/>and picks a model tier by quality setting"]
  ROUTE --> LLM["Model call, metered<br/>(credits recorded in AiUsage)"]
  LLM --> OUT{"model output"}
  OUT -->|"text"| STREAM["streamed to the page<br/>as server-sent events"]
  OUT -->|"read tool call"| READ["runTool: search, read task, project,<br/>document, web search ...<br/>only what this person may see"]
  READ --> LLM
  OUT -->|"write tool call<br/>create_task, update_task,<br/>create_document, create_event"| CHECK{"tool allowed for this agent?<br/>input valid?"}
  CHECK -->|"invalid"| FAILN["counts as a failed attempt"]
  FAILN --> MANY{"several failures?"}
  MANY -->|"yes"| EXPERT["Ask the expert model once, no tools:<br/>why did it fail? Advice is added to the next call"]
  EXPERT --> LLM
  MANY -->|"no"| LLM
  CHECK -->|"valid"| PROP["recorded as a proposal (ActionRecord)<br/>with the exact before / after fields"]
  PROP --> PEND["PendingAction card in the chat:<br/>Confirm or Decline"]
  PEND --> DEC["Person decides, see the Approvals chart"]
  STREAM --> DONE["done: message saved, credits used,<br/>AgentRun finished"]
  PEND --> DONE
```

---

## 9. Approvals

Proposals from the Assistant, Pulse, Radar recovery, Planner, Scenarios, Documents, Agent teams and Commands all end up in one list and are applied the same way.

```mermaid
flowchart TD
  P["Something proposes a change<br/>(AI tool, Pulse, Radar, Planner, Scenario,<br/>Document Intelligence, Agent team, Command)"] --> REC["ActionRecord status PROPOSED<br/>who proposed, tool, summary, before and after"]
  REC --> LIST["Approvals page and chat card"]
  LIST --> WHO{"person deciding<br/>= the person it was proposed to?"}
  WHO -->|"no"| NO1["refuse"]
  WHO -->|"yes"| ACT{"choice"}
  ACT -->|"Reject"| REJ["status REJECTED"]
  ACT -->|"Defer"| DEF["status DEFERRED, stays in the list"]
  ACT -->|"Approve (may edit allowed fields)"| CLAIM["atomic claim: only one decision can win<br/>already handled: conflict"]
  CLAIM --> RECHK{"re-check at apply time:<br/>AI policy still allows it?<br/>task unchanged since it was proposed?"}
  RECHK -->|"no"| NO2["refuse (changed after proposed)"]
  RECHK -->|"yes"| APPLY["apply through the normal services,<br/>as the approving person<br/>(same permissions and plan checks)"]
  APPLY --> LOGA["WorkspaceActivity entry (AI_ACTION)"]
  APPLY --> EVT["system event: approval decided<br/>(can start an automation)"]
  APPLY --> UNDO["undo available within the undo window<br/>(proposer, or an owner / administrator)"]
```

---

## 10. Billing

Stripe is the source of truth for payment; the API stores the result in `Subscription` and reads limits from the plan catalogue.

```mermaid
flowchart TD
  OWN["Workspace owner<br/>Settings, Billing"] -->|"Choose a plan"| CO["POST billing/checkout"]
  CO --> CHK{"already has a subscription?"}
  CHK -->|"yes"| PORT["use Manage billing instead:<br/>Stripe customer portal"]
  CHK -->|"no"| SCO["Stripe Checkout session<br/>(seats, monthly or yearly)"]
  SCO --> PAY["Person pays on Stripe's page"]
  PAY --> WH["Stripe sends a signed event<br/>POST /billing/webhook"]
  PORT --> WH
  WH --> SIG{"signature valid<br/>(raw body + secret)?"}
  SIG -->|"no"| BAD["400"]
  SIG -->|"yes"| TXN["transaction: BillingEvent already seen?"]
  TXN -->|"yes"| DUP["result: duplicate"]
  TXN -->|"no"| SUBU["update Subscription<br/>plan, status, seats, period end"]
  SUBU --> ENT["EntitlementsService reads the plan<br/>from here on"]
  MEMB["Members added or removed"] --> SEAT["syncSeats: tell Stripe the new quantity<br/>(per-seat plans)"]
  SEAT --> SUBU
  ENT --> LIM["limits and features enforced in every service<br/>(see Permissions and plan limits)"]
  LIM --> USE["Usage shown in Settings:<br/>projects, storage, AI credits this month"]
```

---

## 11. Background jobs and outside services

Several timers run inside the API. Each one asks `JobLease` (a row in PostgreSQL) for the lease first, so with many API instances only one runs it at a time.

```mermaid
flowchart LR
  subgraph Timers["Timer-driven jobs in the API"]
    WFR["Workflow runner"]
    CSR["Calendar sync<br/>first run 20 s after start,<br/>then every 60 s"]
    SSR["Storage sweep"]
    PRN["Retention and pruning<br/>(system events 90 days, ...)"]
    NEM["Notification emails"]
  end
  JL[("JobLease table")]
  WFR -->|"take lease"| JL
  CSR -->|"take lease"| JL
  SSR -->|"take lease"| JL
  JL -->|"granted: run once<br/>across all instances"| RUN["job body"]

  CSR --> SYNC["syncDue: for each connected calendar"]
  SYNC --> TOK["decrypt stored tokens<br/>(encrypted at rest)"]
  TOK --> PROV{"provider"}
  PROV -->|"Google"| GC["Google Calendar API"]
  PROV -->|"Outlook"| OC["Microsoft Graph<br/>built, never tested with a real account"]
  GC --> IMP["pull remote events,<br/>push local changes"]
  OC --> IMP
  IMP --> CAL[("CalendarEvent rows<br/>imported ones are private to the person")]

  NEM --> MAIL["Resend HTTP API<br/>(idempotency key per email)"]
  EV2["Mentions, assignments,<br/>team activity"] --> PUSHQ["Push service"]
  PUSHQ --> WP["Browser web push"]
  PUSHQ --> AP["Apple push (APNs)<br/>not set up yet"]
  EV2 --> MAIL
```

---

## 12. Files, sharing and the client portal

```mermaid
flowchart TD
  UP["Upload (task, project, document, message, Files)"] --> FC["Files controller<br/>member check, size limit (25 MB default),<br/>plan storage limit"]
  FC --> ST["Storage driver<br/>local disk or S3 / R2 object storage<br/>(keys made by the API, path escape refused)"]
  FC --> SF[("StoredFile row<br/>name, size, version, folder")]
  FC --> TX["Text extraction<br/>Office files, PDF, OCR for scans if installed"]
  TX --> SIDX["searchable text for Search"]
  SF --> TR["Trash and restore"]
  SWP["Storage sweep job"] -->|"removes orphaned or expired objects"| ST

  DOCS["Document"] -->|"owner creates a share"| SHC["POST .../documents/:id/shares"]
  SHC --> DS[("DocumentShare<br/>token stored only as a hash,<br/>optional expiry, revoke, allow download")]
  SHC --> LINK["public link with the token"]
  VIS["Visitor opens the link"] --> PUBR["GET /shared/documents/:token"]
  PUBR --> TCHK{"token hash found,<br/>not revoked, not expired?"}
  TCHK -->|"no"| GONE["not available"]
  TCHK -->|"yes"| RO["read-only document (+ images,<br/>and export if download is allowed)"]

  CLI["Client"] --> PRT["Portal (separate frame, no workspace navigation)"]
  PRT --> PCTRL["Portal controller and service"]
  PCTRL --> CH["only the milestones, documents<br/>and files the team chose to share"]
  PRT -->|"client sends a request"| INT["Intake"]
```

---

## 13. Offline, desktop and iPhone

```mermaid
flowchart TD
  subgraph Shells["Ways to open AVEN."]
    BR["Browser"]
    EL["Desktop app<br/>Electron, main.cjs<br/>macOS dmg / zip, Windows installer"]
    CAP["iPhone / iPad app<br/>Capacitor shell with server.url = the web address<br/>only the app's own address and Clerk sign-in open inside;<br/>other links open in Safari"]
  end
  BR --> WEB["The same web app"]
  EL --> WEB
  CAP --> WEB
  WEB --> SW["Service worker registered"]

  subgraph Offline["What works without a connection"]
    OT["Editing an open task<br/>(task-offline.ts)"]
    OD["Writing or starting a document"]
    OC["Quick capture (capture-offline.ts)"]
  end
  WEB --> Offline
  Offline --> Q["changes kept on the device"]
  Q -->|"connection returns"| SYNC["task-sync / capture-sync send them to the API"]
  SYNC --> CF{"someone changed the same task field meanwhile?"}
  CF -->|"yes"| CHO["person chooses which to keep"]
  CF -->|"no"| APPL["applied"]
  WEB -->|"no connection and page not cached"| OFFP["Offline page"]
```

---

## 14. The motion setting

Added by the motion overhaul. The level comes from the account, is rendered on the server, and can be forced down by the device.

```mermaid
flowchart LR
  SETC["Settings, Motion card<br/>Full / Balanced / Minimal"] -->|"profile update"| API["API profile validation"]
  API --> COL[("users.motionLevel<br/>empty means Full")]
  COL --> BOOT["session/bootstrap returns user.motionLevel"]
  BOOT --> LAY["Workspace layout (server) passes the session"]
  LAY --> SHELL["WorkspaceShell<br/>useMotionState(saved level)"]
  OS["Device setting:<br/>prefers-reduced-motion"] -->|"always wins: Minimal"| SHELL
  SHELL --> ATTR["data-motion on .workspace-app<br/>(in the server HTML, so no flash)"]
  ATTR --> CSS["motion.css tokens resolve per level<br/>durations, easing, distances"]
  CSS --> UI["Every animation reads the tokens"]
  SHELL --> HOOKS["useMotionLevel() for script-driven motion:<br/>glide on reorder, count-up, celebration"]
  EXP["Account export and deletion"] --- COL
```

---

## Legend

- **Solid arrow**: the normal direction of flow. **Dotted arrow**: a one-off or indirect step (sign-in, first load, relationship history).
- **Cylinder**: stored data. **Diamond**: a check that can say no.
- **Sequence diagrams** read top to bottom; the person or system on the left starts it.
- Roles: Owner, Administrator, Manager, Member, Guest (read-only).
- Plans: Free, Plus, Pro, Business, Enterprise. Limits and features come from the plan catalogue in the API.

## What could not be confirmed

- **Notification storage.** No dedicated notification table was found. The Inbox appears to be built from activity and mentions; whether anything else feeds it is unclear. The exact moments emails and pushes are sent were not traced one by one.
- **Which modules emit which system events.** Project, event, approval, webhook, Pulse and integration events were seen; the full list of event types was not exhaustively checked.
- **The save route for the motion setting.** It goes through the profile update (the field is validated in `auth/profile.ts`); the exact request was not traced.
- **Section 5 links.** Only links with a clear basis in code or the schema are drawn. Apps not drawn as connected may still share data (for example via the graph or search).
- **Outlook, Apple push, S3 / R2, and search by meaning** exist in code but have never run against a real account or service, so their arrows show intended flow.
- **Desktop and iPhone offline behaviour** is shown as the web app's; nothing separate was found in the shells.
- **Deployment.** Nothing is deployed; `deploy/` holds Dockerfiles, an nginx example and a backup note, which are not drawn.
- **Parsing.** The diagrams were checked by reading against Mermaid's syntax rules, not rendered by a Mermaid tool (installing one was not allowed here). If GitHub shows an error on one, the text of that block is where to look.
