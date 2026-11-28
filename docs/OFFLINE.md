# Offline and sync

What AVEN. does without a connection. The in-app page **Offline and sync** (`/workspace/offline`) shows the same thing per device, plus what is waiting to be sent.

| Area | Offline | How it is kept and sent |
| --- | --- | --- |
| Tasks (edit an open task) | Kept | `app/workspace/task-offline.ts` + `task-sync.tsx`: each edit stores the fields and their values at edit time (`base`). On reconnect the server's 409 with `current` lets clean fields apply and clashing ones become a choice for the person. Re-sending an edit already applied is a no-op. |
| Documents (edit an open document) | Kept | Draft in local storage (`offline-draft.ts`), saved with `baseUpdatedAt` when back online. |
| Documents (create new) | Kept | `local-documents.ts` keeps it under a `local-…` id. Its first save sends `clientRef` = that id; the API returns the same document for a repeated create by the same person (unique `workspaceId, createdById, clientRef`), so a lost reply never makes a copy. It is sent when the document is opened again. |
| Intake (quick capture) | Kept | `capture-offline.ts` + `capture-sync.tsx`: queued with the idempotency key made when Capture was pressed; sent on reconnect and every 15 s; the API returns the existing capture for a repeated key. |
| Everything else | Online only | Projects, calendar, messages, files, decisions, meetings, approvals, automations, AI, settings. |

Not done, on purpose:

- **No offline reading.** The service worker (`public/sw.js`) stores only `offline.html`; it never caches workspace pages or API responses, so nothing stays on a shared device after sign-out.
- Queued items live in `localStorage`, keyed by user and workspace, and are removed once the server accepts them. A capture the server refuses (for example after access was removed) is dropped.
