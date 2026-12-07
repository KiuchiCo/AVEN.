# Agent 4 report: AVEN Intelligence, AI agents and automation

Base verified (`a2b91b5` is an ancestor of HEAD). Database `aven_integration_a4`, created and migrated by me. Nothing committed. No live model or provider call was made anywhere (no Anthropic key; every model is a stand-in).

## 1. Work completed

Router and credits
- Reviewed `router.ts`, `ai-budget.service.ts`, `docs/ai-router.md`; no defect found in the router. Added tests for cancelled and aborted streams, partial charging on and off, fallback exactly once, timeout, one hold settled or released from many places at once, per-person cap under parallel calls, per-run ceiling, no-provider refusal, Business seat pooling.
- The AI-credit 402 now names the plan and keeps the reset date ("This workspace has used the AI credits included in the Free plan for this billing month. They reset on ..."). No limit or weight changed. One assertion added.

Automations (matrix)
- All 12 triggers start a run that completes; all 7 step types run (branch both arms, delay and resume, create/update task, notify, webhook to a stand-in receiver, AI step with a stand-in model). Plan gating (at save and at run time after a downgrade), workspace AI/automation policy switches, empty credits, owner demoted to guest, admin-only automation policy, and visibility are each tested. Incoming webhooks, outgoing SSRF refusal, versions/restore, test runs and cancel were already covered by `phase3-systems` and `workflows` tests (rerun, green).
- Defects found and fixed (each test failed first):
  1. The `project_created` trigger could never fire (nothing emitted `project.created`). Now emitted in `createProject`.
  2. A workflow whose owner could not see a team-only project's task still put that task's title into notifications, webhook payloads and AI prompts. The run now reads the task with the owner's visibility filter; a hidden task is treated as absent.
  3. Project events started workflows whose owner could not see the team-only project (its name leaked into run data). Such workflows are no longer started.

Mission Control
- All 9 states x pause/resume/cancel: legal ones succeed, every illegal one is 409. Who may control (starter and administrators; not another member, guest or other workspace). The runner honours pause, resume and cancel at the next safe point; step, credit and time limits end a run as failed with the reason; one outage is retried and completes, a persistent one fails with no hold left; start-up refusals (404, 503, 402, 403, plan).
- Defect fixed: cancelling a run waiting for approval or input returned success but left it waiting. It is now cancelled.

Universal Command, multi-step (new, API only)
- `POST /api/v1/workspaces/:workspaceId/command/plan`. The model (no tools) proposes a JSON list of ordinary commands. Each must match one of the fixed command patterns or is shown as refused; accepted ones are planned by the same code and permissions as a typed command (hidden projects do not resolve). One preview; nothing runs until `execute` (existing path: runs as the person, undoable task records in Approvals, partial failure stops the rest and reports PARTIAL, once only, 30-minute expiry, skip per step). Metered on the router (purpose `command`); refused before any call with no provider (503), no credits (402), or AI proposals switched off in policy (400).

Assistant (review; tests only, no defect found)
- Search results and citations contain only what the asker may see; provider errors of every kind surface plainly, cost nothing and leave no hold; an empty answer is stored as "(No answer was returned.)"; a stopped answer keeps and charges what was written and the run is cancelled; guests get no change tools; policy switches remove tools from what the model is offered; 503/402 before any call.

Document Intelligence, Learning, Memory, Pulse
- Document Intelligence: an outsider reaches nothing of a team-only document on any route; AI suggestions are stored open and the document is unchanged until a person applies one; unreadable output adds nothing; policy can stop AI reading.
- Learning: a wrong answer comes back sooner than a right one; scheduling only proposes. Defect fixed: a workspace-shared study pack built from a team-only project's document was listed and readable, and its cards shown as due, to people outside the project. Such packs are now hidden from list, get, exam and due.
- Memory: a hidden project's memory cannot be listed, read, edited, approved, deleted or created against by an outsider; scanning creates only candidates.
- Pulse: briefings (personal, team, workspace) change nothing else. Pulse query filtering untouched (Agent 2).

Docs
- `docs/ai-router.md`: seven owner decisions as exact actions (the six open ones plus cross-provider fallback, deliberately not built), test inventory, command planner and "models never execute" statement.

Round 2: audited gaps, web UI, history leaks
- Workflow event triggers now check visibility: `record_created`/`event_created` (and project events) are not queued for a workflow whose owner cannot see the project, task or private event behind them. `applyProjectTemplate` now emits `project.created`. Both tests failed with the fix switched off (3 of 9 matrix tests) and pass with it.
- Web: the Universal Command bar has "Plan several steps with AI" (`/command/plan`): one preview of the steps, what the model suggested (included or refused, with reason), which write steps can be undone in Approvals, Confirm and Cancel, nothing runs before Confirm, plain messages for partial or failed runs and for provider/credit errors. Keyboard operable, labelled list, `role=status`/`alert`, axe check passes. Only `a4-*.ts` keys (16, four languages); no new CSS was needed.
- Leak review of stored AI output. Two real defects, both fixed with a test: (1) the Assistant conversation history kept returning citations and proposals naming a project or task the person had since lost access to; they are now dropped when the history is read. (2) Pulse digest history did the same with stored insight titles; digests now store the referenced ids and drop hidden ones on read (older rows without ids are returned unchanged).
- Checked and found sound (existing tests): another member, even the workspace owner, cannot read or delete someone's conversation; pending proposals only run through Approvals; Pulse `pulse.insight` events carry no titles; Memory scanning only proposes and a hidden project's memory is unreachable.

Round 3: honesty audit, cost and abuse guards, failure UX, credit error codes
- Honesty: prompts, built-in agents and teams, automation templates, tool descriptions, the Integration Hub registry and Marketplace built-ins were read; only the registry names unbuilt providers, and it marks them NOT_BUILT. Two website claims were unconditional ("it can search the web", Integrations table) and now say web search needs to be switched on for the installation. New `a4-honesty` test scans these sources and the website, help, FAQ and `en` dictionaries for claimed integrations, unconditional web access and invented memory, with a self-test of the scanner. Not changed: the Webhooks row says "outgoing only" although incoming webhooks exist (an understatement).
- Guards gap fixed: the history sent to the model was bounded by turn count only (40), so long turns could make one call very large. It is now also capped at 100,000 characters (oldest turns first). Gaps documented, not built: no separate output-token limit per tier (one setting plus 4,000 for the expert and 1,500 for writing help); no per-minute limit per workspace (bounded by 6 answers at once, credits and the per-account route limits). Details in `docs/ai-router.md`.
- Failure UX tested: step ceiling (runaway loop stops after 6 rounds with a plain message, no run or hold left open), unknown tool, unusable tool arguments, a 60,000-character tool result (cut at the limit), over-long message (refused before storage), plus the earlier provider 429/5xx/timeout/empty-answer/cancel tests. Provider and planner JSON errors were already covered.
- Credit 402s now carry the codes Agent 3 maps (`ai_credits_workspace` with `{ date }`, `ai_credits_member`, `ai_credits_run` with `{ limit }`) and keep the English text with the plan name; see MERGE-PLAN.md section 2.1.

## 2. Files and systems changed
Source, `apps/api/src/`: `workflows/workflow-runner.service.ts`, `workflows/workflow-triggers.service.ts`, `productivity/productivity.service.ts` (one line, Agent 3's file), `mission/mission.service.ts`, `learning/learning.service.ts`, `command/command.service.ts` (preview split into `buildPlan`, behaviour unchanged; new `proposePlan`), `command/command-rules.ts`, `command/command.module.ts` (imports `AiModule`), `systems/ai-budget.service.ts` (plan name in the 402).
New tests, `apps/api/test/integration/`: `a4-ai-hardening`, `a4-automation-matrix`, `a4-mission-control`, `a4-command-multistep`, `a4-assistant`, `a4-intelligence-systems` (`.test.mjs`).
Docs: `docs/ai-router.md`, this report.
New route: `POST /workspaces/:workspaceId/command/plan`. No migration (window `20261224...` unused); one comment edited in `schema.prisma` (the digest JSON now carries `refs`). Round 2 also touched `ai/ai.service.ts` (history filter), `pulse/pulse.service.ts` (digest refs and history filter; the Pulse query filtering itself was not touched), `apps/web/app/workspace/intelligence/command-bar.tsx`, `apps/web/app/i18n/a4-{en,de,es,fr}.ts`, `apps/web/component-tests/a4-command-bar.test.tsx`, `apps/web/e2e/tests/a4-command-plan.spec.ts`.

## 3. Tests executed
From `apps/api`, `INTEGRATION_DATABASE_URL` = `aven_integration_a4`: `npm run build`; each new file with `node --test test/integration/<file>.test.mjs`; `npm run test:integration` (full); `node --experimental-strip-types --test test/*.test.mjs` (unit); `npm run typecheck`.

## 4. Test results
- Full API integration: 412 tests, 412 pass, 0 fail (round 3 adds 7 in `a4-ai-guards`; round 1: 401; round 2 added 4: two in the matrix file, one history test in assistant, one Pulse digest test in intelligence-systems).
- API unit: 424 of 425 (round 3 adds 5 in `a4-honesty`); the one failure is a timing test in `export.test.mjs`, which passes alone (15 of 15) and failed under a machine load of about 39. API typecheck and build: clean. Web unit (`npm test`): 225 of 225. Web component tests: 86 of 86 (5 new). Web typecheck and lint: clean.
- Browser spec `a4-command-plan.spec.ts`: passed (`E2E_WEB_PROD=1`, ports 3440/4440, one worker; the run also executed the experience specs first: 9 of 9 passed).
- New files alone: ai-hardening 9, automation-matrix 9, mission-control 7, command-multistep 6, assistant 7, intelligence-systems 7.
- Fail-before shown for the trigger and template fixes (3 matrix tests) and the Assistant history fix. The Pulse history test was written with the fix and not run against the old code; the old code returned stored rows unfiltered.

## 5. Outstanding problems
- Mission Control run output (free text) and administrators reading every run: recorded as owner decision 8 in `docs/ai-router.md` with options (keep, expire after N days, administrators see only their own runs plus redacted others). Not built.
- Pulse digests saved before `refs` existed: for anyone who is not an owner or administrator their titles are now hidden rather than returned (tested); owners and administrators still get them.
- Integration test files that start workflow or team runners share one database and can claim each other's queued runs (all full runs passed).
- The Pulse digest change is in `pulse.service.ts`, which Agent 2 also edits: expect a small merge to resolve.
- Pulse query filtering is Agent 2's and was not examined.

## 6. Dependencies on other agents or the owner
- Owner: the seven decisions in `docs/ai-router.md` (credit weights, charging failed attempts, rollover, escalation limits, quality scope, overshoot, cross-provider fallback); an Anthropic API key.
- Agent 3: one line in `productivity.service.ts` (`createProject` emits `project.created`).
- Agent 5: nothing required; the UI uses existing classes and added no CSS. Agent 2: the `history()` edit in `pulse.service.ts`.

## 7. Risks
- Claude tiers never run live: thinking-block handling, the `ESCALATE:` signal and the 4,000-token expert limit are unproven.
- Failed-check attempts are charged and overshoot is absorbed by AVEN until the owner decides.
- The planner relies on a live model returning a JSON list; bad output is handled (no steps, no change) but quality is unmeasured.

## 8. Remaining tasks
Live verification of Claude tiers once a key exists; a shared helper to isolate workflow runners between test files.

## 9. Evidence table
| Requirement | Status | Proof |
|---|---|---|
| Tier choice per quality setting | Completed and independently verified | `test/ai-router.test.mjs` |
| Reserve, settle, release exactly once; concurrency | Completed and independently verified | `ai-router` and `a4-ai-hardening` integration |
| 402 before any call; per-run and per-person ceilings | Completed and independently verified | `a4-ai-hardening` |
| 402 names plan and reset date | Completed and independently verified | `a4-ai-hardening` |
| Cancelled or interrupted charges only what was produced; timeout | Completed and independently verified | `a4-ai-hardening` |
| Fallback once; expert limits; seat pooling; billing windows | Completed and independently verified | `ai-router`, `a4-ai-hardening` |
| Provider fallback across providers | Not completed (owner decision 7, documented) | `docs/ai-router.md` |
| Claude (Anthropic) tiers live | Blocked by an external dependency | needs `ANTHROPIC_API_KEY` |
| Assistant: scoped retrieval, citations, tools, error paths | Completed and independently verified | `a4-assistant`, `ai.test.mjs` |
| AI only proposes: chat, agent teams, automations, command | Completed and independently verified | `ai.test.mjs`, `approvals.test.mjs`, `a4-ai-hardening`, `a4-automation-matrix`, `a4-command-multistep` |
| Mission Control transitions, limits, retry, recovery | Completed and independently verified | `a4-mission-control` |
| Expert escalation | Completed and independently verified | `ai-router` integration |
| Multi-step Command (plan, validate, preview, confirm, partial failure, undo) | Completed and independently verified | `a4-command-multistep`, `a4-command-bar` component test, `a4-command-plan` browser spec |
| 12 triggers x 7 step types, plan, policy, role and visibility gates | Completed and independently verified | `a4-automation-matrix` |
| Webhooks in and out (SSRF), versions/restore, cancel | Completed and independently verified | `phase3-systems`, `workflows` tests (rerun) |
| Document Intelligence, Learning, Memory visibility and approval | Completed and independently verified | `a4-intelligence-systems`, `phase4-systems`, `graph-memory` |
| Pulse side effects | Completed and independently verified (query filtering is Agent 2's) | `a4-intelligence-systems` |
| Record and event trigger visibility; template `project.created` | Completed and independently verified | `a4-automation-matrix` |
| Stored AI output after access is lost (Assistant history, Pulse digests) | Completed and independently verified; team-run output not redacted | `a4-assistant`, `a4-intelligence-systems`, section 5 |
| Full API integration suite | Completed and independently verified | 405 of 405 |
