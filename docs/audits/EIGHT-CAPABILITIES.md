# Eight connected capabilities

Date: 2026-11-29. Base commit `b58499b` (Phase 7) plus the uncommitted Phase 8 work. Nothing here is committed, pushed or deployed.

## Summary

Eight capabilities are built as complete working features. Each one stores its data, enforces its rules on the server, has screens, records who did what, and is covered by tests. Every change AI suggests waits for a person to approve it, and nothing records a meeting. People outside the workspace see only what was explicitly shared with them. No new external service is used: client-space invitations go through the email service the app already uses for workspace invitations.

## Status of each capability

| # | Capability | Status | Where |
| --- | --- | --- | --- |
| 1 | Decision and commitment graph | Done | `apps/api/src/decisions`, `/workspace/decisions`, project overview panel |
| 2 | Meeting-to-work workflow | Done | `apps/api/src/meetings`, `/workspace/meetings`, "Prepare meeting" on calendar events |
| 3 | Early-warning project radar | Done | `apps/api/src/radar`, project overview panel |
| 4 | Universal capture inbox | Done | `apps/api/src/capture`, `/workspace/intake` |
| 5 | AI action policies, approvals and recovery | Done | `apps/api/src/approvals`, `ai.service.ts`, `/workspace/approvals` |
| 6 | Knowledge freshness and conflict checks | Done | `apps/api/src/freshness`, knowledge card "Freshness", `/workspace/knowledge/review` |
| 7 | End-to-end offline workspace | Done, with limits | `capture-offline.ts`, `capture-sync.tsx`, `/workspace/offline`, `docs/OFFLINE.md` |
| 8 | External client and partner spaces | Done | `apps/api/src/portal`, project overview panel, `/portal/*` |

### 1. Decision and commitment graph

- **Records:** decisions and commitments, with an owner, the date decided, a review date and the source they came from (a meeting, capture, document or task).
- **Links:** each one links to tasks, projects, documents, events and other decisions, and says what the link means.
- **History and supersession:** every edit is kept as a revision. A decision can be marked as replaced by a newer one.
- **Impact items:** a material change (status, details, dates, or being replaced) creates an impact item on each linked piece of work. A person then accepts, dismisses or defers it.
- **Search:** workspace search includes decisions.

### 2. Meeting-to-work

- **Preparation from an event:** you pick which agenda items to keep. Each suggested item (open tasks, milestones, documents, recent activity, team, decisions, open questions) says why it was included.
- **Notes:** the record holds notes a person types or pastes. There is no audio and no recording.
- **Extraction:** "Find" uses fixed patterns. "Find with AI" uses the existing AI provider. Both only produce proposals.
- **Review:** each proposal is confirmed, edited, linked to an existing task or dismissed. Likely duplicate tasks are suggested before anything is created.
- **Provenance:** tasks created this way record the meeting they came from.

### 3. Project radar

- **Rules:** six fixed rules:
  - overdue work that other work depends on;
  - blocked work with no owner;
  - a milestone close at hand with a lot still open;
  - stalled in-progress work;
  - one person's workload;
  - the recent pace against the target date.
- **How each risk reads:** facts are kept apart from estimates. Each risk names its rule and the objects behind it, and suggests next steps.
- **Responses:** you can dismiss, snooze or mark a risk understood. It stays hidden until its evidence changes.
- **Gaps stated plainly:** signals AVEN cannot support yet (a history of date changes, calendar conflicts) are listed as unsupported rather than guessed.

### 4. Universal capture

- **Capture:** each request is stored once. Retrying with the same key returns the existing capture.
- **Classification:** a suggested type, project, owner, priority and due date, each with its reasons and a confidence level.
- **Routing:** nothing is routed until a person chooses to make it a task, a proposed decision, a link to an existing task, or dismisses it (and can reopen it).
- **History and duplicates:** each item keeps a history, and likely duplicates are suggested rather than merged.
- **Client requests:** requests from client spaces arrive here too, as channel `PORTAL`.

### 5. AI action policies, approvals and recovery

- **Workspace AI policy (owners and administrators only):**
  - turns off reading workspace content, proposing changes, webhook steps in automations, or AI steps in automations;
  - narrows the tools the model is even offered, and every tool call is checked again on the server.
- **What the policy can't loosen:**
  - every change needs a person's approval;
  - AI cannot share, send, delete or change permissions;
  - a change never goes beyond the approver's own access.
- **Action records:** every AI proposal gets one, with the agent, the person, the exact before and after of the changed fields, the status and who decided.
- **At approval:**
  - the policy is checked again;
  - a task edited after the proposal is refused with 409 rather than overwritten;
  - edits before approving are limited to fields the proposal already has, and the target can't be changed.
- **Who decides:** only the person a proposal was made to can approve, reject or defer it, because it runs with their access. Administrators can still see every proposal.
- **Undo:**
  - reverses exactly that change, for 7 days;
  - refuses if anyone has changed the result since.
- **Activity:** approving, rejecting, a failure and undoing each write an entry.

### 6. Knowledge freshness and conflict checks

- **Fields:** each knowledge item can have a steward (a member, not a guest), a review schedule (30, 60, 90, 180 or 365 days), a last-reviewed date and person, and the item that replaced it.
- **States:** overdue, due soon, replaced, current or not reviewed.
- **Signals (all fixed rules):**
  - a linked document changed since the last review;
  - a linked task or project was closed;
  - a decision about the linked work changed;
  - the steward has left;
  - possible conflict: another item has a near-identical title but different figures, and both sets of figures are shown.
- **Still current:** "Still current" records the review without counting as an edit, and clears the date-based signals.
- **AI answers:** search results for knowledge items carry a freshness note. The assistant is told to mention it, and the chat shows the note under the source.

### 7. Offline

- **Already kept offline (now documented):**
  - task edits, with conflict choice on reconnect;
  - drafts of open documents;
  - new documents.
- **Added:**
  - a retried offline-document create can no longer make a copy: the API returns the earlier document for the same `clientRef`;
  - quick captures are queued offline under their own key and sent once on reconnect;
  - a status page lists what is waiting on the device and what works offline;
  - the offline banner now says accurately what is kept.
- **Online only, stated in the app and in `docs/OFFLINE.md`:**
  - everything else;
  - reading offline: the service worker deliberately stores no workspace data.

### 8. Client and partner spaces

- **The access problem:** today a workspace guest can read the whole workspace. Inviting clients as guests would give them far more than intended.
- **What a client space is instead:**
  - a space per project, with its own invitation, bound to the invited email when accepted;
  - outside people never become workspace members or guests;
  - every workspace route answers 404 for them (tested).
- **What the portal shows and does:**
  - only the milestones, documents (as text) and files listed for the space, and only while they still belong to the project;
  - access is checked on every request;
  - requests go into the capture inbox for that project.
- **Who manages it:** the project owner, project creator, or a workspace owner or administrator. Only that project's items can be shared.
- **Ending access:** removing a person or closing the space ends access immediately.
- **Audit trail:** the space keeps one, covering creation, sharing changes, invitations, joins, document opens, downloads and removals.

## Architecture changes

- **New API modules:**
  - `decisions`, `meetings`, `radar`, `capture`, `approvals`, `freshness`, `portal`;
  - `AiModule` now imports `ApprovalsModule` and `FreshnessModule`;
  - `PortalModule` imports the Capture, Files and Email modules.
- **Changes to existing code:**
  - `ai.service.ts`: policy, action records, edits on approval, and freshness notes in search results;
  - `workflow-runner.service.ts`: policy checks on webhook and AI steps;
  - `productivity.service.ts` `createDocument`: `clientRef` replay;
  - `knowledge.service.ts`: the list includes freshness;
  - `files.service.ts`: `openShared` for portal downloads;
  - `email-templates.ts`: `renderClientSpaceEmail`.
- **New web routes:** `/workspace/decisions`, `/workspace/meetings`, `/workspace/intake`, `/workspace/approvals`, `/workspace/knowledge/review`, `/workspace/offline`, `/portal`, `/portal/invite`, `/portal/[spaceId]`.
- **Sign-in:** `proxy.ts` now requires sign-in for `/portal` as well as `/workspace`.
- **Translations:** all new text is in English, German, French and Spanish.

## Setup

Run the migrations:

```bash
cd apps/api && npx prisma migrate deploy
```

New migrations, in order:

1. `20261213090000_decision_graph`
2. `20261213100000_meeting_records`
3. `20261213110000_project_radar`
4. `20261213120000_capture_inbox`
5. `20261213130000_ai_action_policies`
6. `20261213140000_knowledge_freshness`
7. `20261213150000_offline_document_ref`
8. `20261213160000_client_spaces`

- **Environment variables:** none are new.
  - Client-space invitation emails use the existing email settings.
  - Without them, the invitation link is shown to the person who sent the invite so they can share it themselves.
  - "Find with AI" in meetings uses the existing AI provider settings.
- **Already applied locally:** all eight migrations are on the local development database and on the `aven_integration` test database.

## Checks actually run (2026-11-29)

| Check | Result |
| --- | --- |
| API typecheck (`npm run typecheck`) | pass |
| API unit and integration tests (all files) | 620 / 620 pass |
| Web lint (`npm run lint`) | pass |
| Web typecheck (`tsc --noEmit`) | pass |
| Web unit tests | 206 / 206 pass (includes the hardcoded-text ratchet, still 139) |
| Web component tests | 63 / 63 pass |
| Web production build | pass (new routes listed) |
| Full e2e suite (`npm run test:e2e`) | 144 passed, 1 skipped, 0 failed (7.5 min) |

New e2e journeys, one per capability:

- decision and commitment graph
- meeting-to-work
- early-warning project radar
- universal capture inbox
- AI action policies and approvals
- knowledge freshness
- offline workspace
- client and partner spaces

## Known limitations

- **Decisions:** impact items come from links and fixed rules. AI doesn't suggest impacts.
- **Radar:** risk text is written by the server in English only. Date-change history and calendar conflicts are not supported (and are listed as such in the app).
- **Capture:** only the quick and form channels exist inside the app. There is no email or browser-extension capture.
- **Approvals e2e:** e2e runs without a live model, so the proposal, approval and undo path is covered by the API integration test with a stand-in model. The e2e covers the page and the policy.
- **Knowledge conflicts:** the check is a fixed rule (similar title plus different figures) and only checks the 500 most recently updated items. There are no AI conflict suggestions.
- **Offline:**
  - there is no offline reading;
  - an offline-created document is sent when it is next opened, not in the background;
  - a capture the server refuses after reconnecting (for example, access removed) is dropped without notice.
- **Client spaces:**
  - documents are shown as plain text;
  - outside people cannot comment;
  - a first-time outsider's normal account set-up creates an empty personal workspace of their own;
  - the e2e covers the full portal path by inviting the test account's own email (one Clerk test user), while the outsider boundary is covered by the API integration test.
