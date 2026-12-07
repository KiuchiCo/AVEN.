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

Callers on the router: chat, writing actions, agent teams, document suggestions and workflow AI steps. (Commands and learning only check the budget; they do not call a model.)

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

## Decisions awaiting approval

1. Credit weights. Fast is 1 today, so routing to Haiku saves AVEN money but not the member. Price-ratio weights would be about 0.05 (fast) and 2 (expert).
2. Charging attempts that fail AVEN's checks.
3. Rollover (off).
4. Escalation after 3 attempts, 2 consultations per run.
5. Quality set per workspace, not per person.
6. Clamping at zero means AVEN absorbs any overshoot.

## Not built

- Editing model IDs, weights or thresholds in the app: they are server environment settings.
- Switching to a different provider when one is down (only the tier fallback above).
- Per-subscription usage across all workspaces (no platform admin console exists).
- Recognising a double-submitted message as the same request.
- Verification of answers beyond the checks above.

## Not verified

- All tests use stand-in providers. **No live Anthropic or Gemini call was made.**
- Claude 5.5 models think by default and the Anthropic provider drops thinking blocks. Chat tool loops resend assistant turns without them; whether Sonnet 5.5 and Haiku 5.5 accept that needs one live test. This predates the router.
- The `ESCALATE:` signal depends on how a live model behaves.
- The consultation allows 4,000 output tokens. Opus 5.5 always thinks, so its advice could come back truncated; only a live call can show this.

## Setup

- `AI_PROVIDER=anthropic` and `ANTHROPIC_API_KEY` for three tiers (see `.env.example`). With Gemini, set `AI_MODEL_FAST` / `AI_MODEL_EXPERT` to get more than one tier.
- Apply the migration `20261220095000_ai_router`.
