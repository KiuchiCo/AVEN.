# AI Intelligence Router: Haiku, Sonnet and Opus

## What existed before

- One model provider (`LLM_PROVIDER`: Gemini by default, Anthropic with `AI_PROVIDER=anthropic`) and one model, `AI_MODEL`.
- Several services called it; some wrote their own `ai_usage` rows, and the "out of credits" check was repeated.
- Credits: 1 per 1,000 tokens per call, the same for every model, counted per UTC calendar month.
- Plan allowances already matched the approved numbers. Business credits were already pooled per workspace (5,000 per paid seat).

## Architecture

One path for every model call: **router → `AiBudgetService.metered` → provider**.

| Part | File |
|---|---|
| Model IDs, weights, limits, prices | `apps/api/src/config/api-environment.ts` (`aiRouting`) |
| Routing and escalation rules (no model call) | `apps/api/src/ai/router.ts` |
| Credits, reservations, fallback, call tracking | `apps/api/src/systems/ai-budget.service.ts` |
| Allowance and billing-cycle window | `apps/api/src/billing/entitlements.service.ts`, `creditWindow` in `ai/ai-rules.ts` |
| Chat runs and the expert consultation | `apps/api/src/ai/ai.service.ts` |
| Verified attempts for agent teams | `apps/api/src/mission/team-runner.service.ts` |

Callers on the router: chat, writing actions, agent teams, document suggestions, workflow AI steps and the multi-step command planner (`POST /command/plan`, purpose `command`). Typed commands and learning do not call a model. Models never execute anything: chat and agent teams only propose (a person approves in Approvals), workflow AI steps and the command planner get no tools, and the command planner's output is validated against the 12 fixed command patterns, previewed, and run only after a person confirms.

## Routing

- **Economy:** fast model unless the request is complex.
- **Balanced** (default): writing actions and document wording → fast. Agent teams → main. Otherwise simple requests → fast, everything else → main. Technical words (build, workflow, database, API, debug, design …) keep a request off the fast model.
- **Highest:** always the main model; the expert is consulted one attempt sooner.
- **Manual:** the fast or main model, picked by an owner or administrator. The expert cannot be picked.

The quality setting is per workspace (Approvals → AI policy), changed by owners and administrators only.

## Verification and escalation

A model saying it is done is not proof. AVEN checks:

- agent-team answers: not empty; the planner's output must parse as a plan;
- tool calls: the tool must exist for the role and the input must validate; changes still need a person's approval.

AVEN does not run code, so there are no type-check, lint or test steps inside the product.

- Each retry is told what failed and asked for a materially different approach.
- After 3 failed attempts (`AI_ESCALATE_AFTER`) the expert (Opus) is consulted once, with the task, every attempt's failure and any earlier advice.
- If the attempt that had the advice also fails, the expert is consulted again at once with that new evidence.
- The model can ask earlier by answering with a line starting `ESCALATE:`.
- The expert has no tools. It is asked for root cause, why attempts failed, solution (including finished work), risks and checks. That advice goes into the next attempt.
- At most 2 consultations per run (`AI_EXPERT_CALLS_PER_RUN`), always inside the run's credit budget.
- Authentication, rate limit, overload and network errors, spending limits and cancellation never count towards escalation.
- A step whose check still fails ends the run as failed. One exception: a plan that stays unreadable falls back to every specialist working on the whole request, and the log says so.
- Chat answers have no retry loop; invalid tool calls are what count there.

## Credits and billing policy

- Free 200, Plus 2,000, Pro 10,000, Business 5,000 per paid seat (pooled; guests add none), Enterprise custom. Numbers unchanged.
- Charge = (input + output tokens) ÷ 1,000 × tier weight, rounded up, at least 1. Defaults: fast 1, main 1, expert 2.
- Every call reserves an estimate under a per-workspace lock, then settles that row once. The row id is the transaction id.
- A call that produced nothing costs nothing. One that wrote part of an answer is charged (`AI_CHARGE_PARTIAL`).
- Retries and expert consultations are separate calls, each charged at its tier. **Attempts that fail AVEN's checks are charged**, because the provider charged for them.
- A charge never takes a balance below zero; a call that used more than was left costs what was left.
- Holds with no result are released after 10 minutes.
- A fast or expert call that fails before writing anything is tried once on the main model (`AI_MODEL_FALLBACK`), except for a rejected key.
- Limits an administrator sets: credits per run and per member per month.

### Monthly reset

- Paid plans: monthly, on the day of the billing period's end (days 29–31 clamp to short months; yearly plans too).
- Free, cancelled or no period recorded: the UTC calendar month.
- There is no reset job. Usage is counted inside the current window, so nothing can reset twice and history stays.
- Upgrades, downgrades and seat changes change the limit at once; usage already counted stays.
- Past-due keeps the paid allowance; cancelled or expired falls back to Free.
- Rollover is off (`AI_CREDIT_ROLLOVER_PERCENT=0`).

## What people see

- Chat: credits used, fast or main model, and whether the expert was consulted, under each new answer. Remaining credits and reset date as before.
- Mission Control (administrators): credits, calls, failures, tokens, average time and a list-price cost estimate per model, expert consultations, and use by person and purpose.
- Logs and the ledger hold codes and counts only, never prompts or document text.

## Decisions awaiting the owner (not decided by engineering)

Ten items. Each is a server setting or a policy; the code works with today's defaults, so nothing is blocked while they wait. The owner picks, then (where it is a setting) sets it in the API environment and restarts. "Recommendation" is engineering's suggestion only.

1. **Credit weights per tier.** Today fast = 1, main = 1, expert = 2 credits per 1,000 tokens (`AI_CREDIT_WEIGHT_FAST`, `_STANDARD`, `_EXPERT`). Options: (a) keep, AVEN keeps the saving of the cheap model; (b) price-ratio weights (about 0.05 fast, 2 expert), members pay less on the fast model, and `AI_TOKENS_PER_CREDIT` and `AI_MINIMUM_CREDITS` (1,000 and 1) must be decided too because a 0.05 weight rounds up to the minimum. Recommendation: keep (a) until real usage data exists. A measured fact from the live Gemini check: a one-word question costs about 1,460 input tokens (system prompt and tool list), so the minimum and the per-call overhead dominate small questions; 2 credits for "pong". Publish nothing about credits per answer until this is decided.
2. **Charging attempts that fail AVEN's checks.** Today charged (the provider charged AVEN). Options: charge, or absorb (needs a code change, not a setting). Recommendation: charge, and say so in the plan description.
3. **Rollover.** `AI_CREDIT_ROLLOVER_PERCENT` is 0. Options 0 to 100. Recommendation: 0 until the plan prices are final.
4. **Escalation limits.** `AI_ESCALATE_AFTER` (3) and `AI_EXPERT_CALLS_PER_RUN` (2). Trades quality against expert-model cost. Recommendation: keep; revisit after the first live Claude run shows how often the expert is used.
5. **Quality scope.** Per workspace (Approvals, AI policy), not per person. Per-person is a product change. Recommendation: keep per workspace.
6. **Overshoot.** A call that used more than was left is clamped at zero; AVEN absorbs the rest. Options: accept, or refuse calls whose estimate exceeds the remainder (worse for members). Recommendation: accept; the amount is at most one call.
7. **Falling back to another provider.** Not built. Today a failed fast or expert call is retried once on the main model of the same provider. If the owner wants the other provider (for example Gemini when Anthropic is down), decide (a) whether members' data may go to the second provider (privacy and contract), (b) which model and credit weight apply, (c) whether members are told. Recommendation: do not build until a real outage has happened; same-provider retry covers most cases.
8. **Retention and visibility of Mission Control run output.** Run output is free text kept until the governance retention for agent runs deletes it. It is now hidden at read time from anyone who cannot see the work it touched (`a4-run-privacy`), but administrators read every run they can see. Options: (a) keep as is; (b) expire run output after N days (owner picks N; the retention setting for agent runs already deletes whole runs); (c) administrators see only their own runs plus other people's runs redacted. Recommendation: (a) with the retention setting set to a stated number of days.
9. **Output length per tier and the workspace request allowance.** Now settings with today's values as defaults: `AI_MAX_OUTPUT_TOKENS_FAST` and `_STANDARD` (default `AI_MAX_OUTPUT_TOKENS`, 2,048), `AI_MAX_OUTPUT_TOKENS_EXPERT` (4,000), and `AI_WORKSPACE_REQUESTS_PER_MINUTE` (600, all members together, over and above 90 a minute per account). Recommendation: keep the defaults; lower the workspace allowance only if abuse appears. Raise the expert limit if live checks show truncated advice.
10. **Anthropic account.** There is no Anthropic key, so no Claude tier has ever run. The owner must: (a) create an Anthropic API account with billing and a spend limit; (b) set `ANTHROPIC_API_KEY` and `AI_PROVIDER=anthropic` in the API environment (never in the repository); (c) confirm the model ids in `AI_MODEL_FAST`, `AI_MODEL`, `AI_MODEL_EXPERT` against the account; (d) run the single live check (`npm run check:live --workspace @aven/api`, owned by Agent 6) and then the three things in "Not verified" below. Until then Claude tiers are verified with stand-in providers only (blocked by owner). Gemini is configured today.

## Cost and abuse guards (what exists, tested in `a4-ai-guards`)
- Input: a member message is limited to 8,000 characters (refused before it is stored or sent). The history sent to the model is the last 40 turns and at most 100,000 characters (the oldest turns go first); tool results are cut at 12,000 characters.
- Output: one limit for every chat call (`AI_MAX_OUTPUT_TOKENS`), 4,000 for the expert's advice, 1,500 for writing help. There is no separate output limit per tier; the owner can ask for one.
- Per run: 6 model rounds in one answer, the expert at most `AI_EXPERT_CALLS_PER_RUN` times, the AI policy's credit limit per run, and the step, credit and time limits of a team run.
- Concurrency and rate: 2 answers at once per person and 6 per workspace (per API instance), and the AI, Command and Mission routes allow 90 or 120 requests a minute per account, refusing (not allowing) when the limit store is down. There is no per-minute limit per workspace: the workspace is bounded by its credits and the 6 at once.
- Cancel: a stopped stream charges what was written, or nothing if nothing was written, and leaves no hold (`a4-ai-hardening`).
- Failure messages: an unknown or badly formed tool call, a cut-off answer, an empty answer, a provider timeout, 429, overload and 5xx each give the person a plain message, charge nothing unless text was produced, and leave no run open.

## How this is tested (stand-in providers, no live call)

- `apps/api/test/ai-router.test.mjs` (unit): routing, escalation rules, weights, billing window, model ids.
- `apps/api/test/integration/ai-router.test.mjs`: reserve, settle once, release, estimate from text, stale holds, parallel reservations on one workspace, billing window and Business pooling, expert escalation and cap, fallback by error kind, below-zero clamp, Mission Control figures.
- `apps/api/test/integration/a4-ai-hardening.test.mjs`: a consumer that stops reading mid-answer is charged for what was produced, and a call cancelled before output is not; `AI_CHARGE_PARTIAL=false`; fallback happens once, never after text was written, and can be turned off; the request timeout; one hold settled or released from many places at once; the per-person cap under parallel calls, the per-run ceiling (402) and the no-provider refusal (503); Business seat pooling; workflow AI steps send no tools, are charged and are plan-gated; an agent team's tool call is only a proposal (the run waits for approval and no task is created).
- Chat proposals, confirm-once and prompt injection: `test/integration/ai.test.mjs` and `approvals.test.mjs`.

## Not built

- Editing model IDs, weights or thresholds in the app: they are server environment settings.
- Switching to a different provider when one is down. Fallback is between tiers of the same provider only; with one key the other provider is never tried. A cross-provider setting would need both providers' keys and model ids.
- Per-subscription usage across all workspaces (no platform admin console exists).
- Recognising a double-submitted message as the same request.
- Verification of answers beyond the checks above.

## Not verified

- Anthropic: all tests use stand-in providers; **no live Anthropic call was made** (no key).
- Gemini was validated live on a small scale (`apps/api/test/integration/a4-live-provider.test.mjs`, off unless `A4_LIVE=1` and a key are set): see the results in `docs/release/AGENT-4-REPORT.md`.
- Claude 5.5 models think by default and the Anthropic provider drops thinking blocks. Chat tool loops resend assistant turns without them; whether Sonnet 5.5 and Haiku 5.5 accept that needs one live test. This predates the router.
- The `ESCALATE:` signal depends on how a live model behaves.
- The consultation allows 4,000 output tokens. Opus 5.5 always thinks, so its advice could come back truncated; only a live call can show this.

## Setup

- `AI_PROVIDER=anthropic` and `ANTHROPIC_API_KEY` for three tiers (see `.env.example`). With Gemini, set `AI_MODEL_FAST` / `AI_MODEL_EXPERT` to get more than one tier.
- Apply the migration `20261220095000_ai_router`.
