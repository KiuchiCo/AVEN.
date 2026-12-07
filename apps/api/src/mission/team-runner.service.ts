import { registerJob, markJobRun } from '../observability/job-health.js';
import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { LLM_PROVIDER, type OptionalProvider } from '../ai/tokens.js';
import type { Prisma } from '../generated/prisma/client.js';
import { AiService } from '../ai/ai.service.js';
import { clip } from '../ai/ai-rules.js';
import { PrismaService } from '../database/prisma.service.js';
import { reportJobFailure } from '../observability/error-reporter.js';
import { aiPolicyFor } from '../approvals/approvals.service.js';
import { asksForExpert, attemptsBeforeExpert, escalationDue, failureCode, GUIDANCE_CHARS, VerificationError, withFailure, withGuidance } from '../ai/router.js';
import { readApiEnvironment } from '../config/api-environment.js';
import { AiBudgetService } from '../systems/ai-budget.service.js';
import { SystemEventsService } from '../systems/system-events.service.js';
import { extractPlan, plannerPrompt, specialistPrompt, synthesisPrompt, type PlanStep, type Role } from './agent-team-rules.js';

/** The role's prompt with what went wrong last time and the expert's advice, within the message limit (the prompt gives way, not the advice). */
function compose(prompt: string, failure: string, guidance: string) {
  const add = (text: string) => { const failed = failure ? withFailure(text, failure) : text; return guidance ? withGuidance(failed, guidance.slice(0, GUIDANCE_CHARS)) : failed; };
  return add(prompt.slice(0, Math.max(1000, 7900 - add('').length)));
}

class Stop extends Error { constructor(readonly status: string, message: string) { super(message); } }

/**
 * Runs agent-team requests in the background, one claimed run at a time per pass. Each role answers through the normal AVEN Intelligence
 * pipeline (same tools, permissions, policy and approvals) as the person who asked. Before every step the runner checks cancellation,
 * pause, the deadline, the step limit and the credit budget, so a run can never loop or spend without bound.
 */
@Injectable()
export class TeamRunner implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('AgentTeams');
  private timer?: NodeJS.Timeout;
  private ticking = false;

  constructor(private readonly prisma: PrismaService, private readonly ai: AiService, private readonly budget: AiBudgetService, private readonly events: SystemEventsService, @Inject(LLM_PROVIDER) private readonly provider: OptionalProvider) {}

  configured() { return this.provider !== null; }

  onModuleInit() {
    if (process.env.NODE_ENV === 'test' || process.env.WORKFLOWS_DISABLED === 'true') return;
    this.timer = setInterval(() => { void this.tick().catch((error) => reportJobFailure('agent-teams', error)); }, 5000);
    this.timer.unref(); registerJob('agent-teams', 5000);
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }
  kick() { if (process.env.NODE_ENV !== 'test') void this.tick().catch(() => undefined); }

  async tick() {
    if (this.ticking) return;
    this.ticking = true;
    try {
      await this.prisma.$executeRaw`UPDATE agent_runs SET status = 'QUEUED', "lockedAt" = NULL WHERE kind = 'TEAM' AND status IN ('PLANNING', 'WORKING') AND "lockedAt" < ${new Date(Date.now() - 10 * 60_000)}`;
      await this.budget.releaseStale();
      for (let index = 0; index < 3; index += 1) {
        const claimed = await this.prisma.$queryRaw<{ id: string }[]>`UPDATE agent_runs SET status = 'PLANNING', "lockedAt" = now(), "startedAt" = COALESCE("startedAt", now()) WHERE id = (SELECT id FROM agent_runs WHERE kind = 'TEAM' AND status = 'QUEUED' ORDER BY "createdAt" LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING id`;
        if (!claimed.length) break;
        await this.execute(claimed[0].id);
      }
    } finally { this.ticking = false; markJobRun('agent-teams'); }
  }

  /** Runs one claimed run to its end, a pause, or a stop. Exposed so tests can drive it without the timer. */
  async execute(runId: string) {
    const run = await this.prisma.agentRun.findUniqueOrThrow({ where: { id: runId } });
    const team = await this.teamRoles(run);
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: run.userId }, select: { identityIssuer: true, identitySubject: true } });
    const identity = { issuer: user.identityIssuer ?? '', subject: user.identitySubject ?? '' };
    let state = run.plan as unknown as { roles: Role[]; steps: PlanStep[]; findings: { role: string; summary: string }[]; fallback?: boolean };
    state = { roles: team, steps: state.steps ?? [], findings: state.findings ?? [], fallback: state.fallback };
    const save = (data: Prisma.AgentRunUpdateInput) => this.prisma.agentRun.update({ where: { id: runId }, data });
    const log = (data: { role: string; agentKey: string | null; kind: string; status: string; summary: string; output?: string; credits?: number; conversationId?: string }) => this.prisma.agentRunStep.count({ where: { runId } }).then((index) => this.prisma.agentRunStep.create({ data: { runId, index, ...data, summary: data.summary.slice(0, 2000), finishedAt: new Date() } }));

    /** Checks every limit before a model call; throws Stop to end the run cleanly. */
    const guard = async () => {
      const fresh = await this.prisma.agentRun.findUniqueOrThrow({ where: { id: runId }, select: { cancelRequested: true, pausedAt: true, stepsUsed: true, creditsUsed: true, maxSteps: true, creditBudget: true, deadlineAt: true } });
      if (fresh.cancelRequested) throw new Stop('CANCELLED', 'Cancelled by a person.');
      if (fresh.pausedAt) throw new Stop('PAUSED', 'Paused by a person.');
      if (fresh.deadlineAt && fresh.deadlineAt < new Date()) throw new Stop('FAILED', 'The run reached its time limit.');
      if (fresh.stepsUsed >= fresh.maxSteps) throw new Stop('FAILED', `The run reached its limit of ${fresh.maxSteps} steps.`);
      if (fresh.creditsUsed >= fresh.creditBudget) throw new Stop('FAILED', `The run reached its credit budget of ${fresh.creditBudget}.`);
      await this.budget.assertCanSpend(run.workspaceId, run.userId, fresh.creditsUsed).catch((error: Error) => { throw new Stop('FAILED', error.message); });
    };
    const { escalateAfter, expertCallsPerRun } = readApiEnvironment().aiRouting;
    const { quality } = await aiPolicyFor(this.prisma, run.workspaceId);
    // The expert cap is per run, so consultations before a pause or restart count too.
    let expertUsed = await this.prisma.aiUsage.count({ where: { runId, escalation: { not: null } } });
    /**
     * One role answers one prompt in its own conversation. An attempt succeeds only when its answer passes the check (not empty, and
     * `verify` if given). A failed check is told to the next attempt, and gets enough attempts to reach AI_ESCALATE_AFTER even when the
     * team allows fewer retries; then the expert model is consulted and its advice goes into one more attempt. Provider outages and
     * spending limits never count as failures. The run's credit budget bounds all of it.
     * A step succeeds only when its check passes; otherwise the run fails. One exception: a plan that stays unreadable falls back to
     * every specialist working on the whole request, which the log says. Returns text, credits and proposal count.
     */
    const ask = async (role: Role, prompt: string, verify?: (text: string) => string | null) => {
      let attempt = 0; let guidance = ''; let last: { text: string; credits: number; proposals: number; conversationId: string } | null = null;
      let previous = '';
      const failures: string[] = []; const notes: string[] = [];
      for (;;) {
        await guard();
        try {
          const conversation = await this.ai.create(identity, run.workspaceId, { agentKey: role.agentKey });
          await save({ conversationIds: { push: conversation.id } });
          const go = await this.ai.prepare(identity, run.workspaceId, conversation.id, { text: compose(prompt, previous, guidance) }, { purpose: 'agent-team', runId, attempt: attempt + 1 });
          let text = ''; let proposals = 0;
          const timeout = new AbortController();
          const timer = setTimeout(() => timeout.abort(), Math.max(10, run.timeoutSeconds) * 1000);
          try { await go((event) => { if (event.type === 'delta') text += event.text; if (event.type === 'action') proposals += 1; }, timeout.signal); } finally { clearTimeout(timer); }
          const used = await this.prisma.aiUsage.aggregate({ where: { conversationId: conversation.id }, _sum: { credits: true } });
          const credits = used._sum.credits ?? 0;
          await save({ creditsUsed: { increment: credits } });
          last = { text: text.trim(), credits, proposals, conversationId: conversation.id };
          const problem = asksForExpert(last.text) ? 'model-asked' : !last.text && !proposals ? 'empty-answer' : verify?.(last.text) ?? null;
          if (problem) { await this.budget.markFailed({ conversationId: conversation.id }, problem); throw new VerificationError(`the answer did not pass AVEN’s check (${problem})`, problem); }
          await save({ stepsUsed: { increment: 1 } });
          return last;
        } catch (error) {
          if (error instanceof Stop) throw error;
          const code = failureCode(error);
          if (code) {
            failures.push(code);
            previous = `${code}: ${error instanceof Error ? error.message.slice(0, 200) : 'failed'}${error instanceof VerificationError && last?.text ? `\nThat answer began: ${clip(last.text, 400)}` : ''}`;
            notes.push(previous);
          }
          const reason = code ? escalationDue({ failures, threshold: escalateAfter, quality, expertUsed, expertCap: expertCallsPerRun, guided: guidance !== '' }) : null;
          if (reason) {
            await guard();
            expertUsed += 1;
            const evidence = guidance ? [`earlier advice that did not work: ${clip(guidance, 1000)}`, ...notes] : notes;
            const advice = await this.ai.consult({ workspaceId: run.workspaceId, userId: run.userId, purpose: 'agent-team', runId, attempt: attempt + 1 }, reason, prompt, evidence).catch(() => null);
            if (advice) {
              guidance = advice.guidance || guidance;
              await save({ creditsUsed: { increment: advice.credits } });
              await log({ role: 'Expert reviewer', agentKey: null, kind: 'NOTE', status: 'ESCALATED', summary: `${role.label}: ${failures.length} attempt${failures.length === 1 ? '' : 's'} failed AVEN’s checks (${reason}), so the expert model was consulted; its advice goes into the next attempt.`, credits: advice.credits });
            }
            failures.length = 0; notes.length = 0;
            // The consultation earns the attempt that follows it, even past maxRetries.
            attempt += 1; await save({ retries: { increment: 1 } });
            continue;
          }
          // Only a failed check earns extra attempts; provider trouble keeps the team's own retry limit.
          const allowed = code && expertUsed < expertCallsPerRun ? Math.max(run.maxRetries, attemptsBeforeExpert(escalateAfter, quality) - 1) : run.maxRetries;
          if (attempt >= allowed) { if (error instanceof VerificationError && error.code === 'unreadable-plan' && last) { await save({ stepsUsed: { increment: 1 } }); return last; } throw error; }
          attempt += 1; await save({ retries: { increment: 1 } });
          await log({ role: role.label, agentKey: role.agentKey, kind: 'NOTE', status: 'RETRYING', summary: `Attempt ${attempt} failed (${error instanceof Error ? error.message.slice(0, 200) : 'error'}); trying again.` });
        }
      }
    };

    try {
      const planner = state.roles.find((role) => role.kind === 'PLANNER')!;
      const specialists = state.roles.filter((role) => role.kind === 'SPECIALIST');
      const synthesiser = state.roles.find((role) => role.kind === 'SYNTHESISER')!;
      if (!state.steps.length) {
        await save({ status: 'PLANNING' });
        const answer = await ask(planner, plannerPrompt(run.request, specialists, Math.max(1, run.maxSteps - 2)), (text) => extractPlan(text, specialists, run.request, Math.max(1, run.maxSteps - 2)).fallback ? 'unreadable-plan' : null);
        const plan = extractPlan(answer.text, specialists, run.request, Math.max(1, run.maxSteps - 2));
        state = { ...state, steps: plan.steps, fallback: plan.fallback };
        await save({ plan: state as unknown as Prisma.InputJsonValue });
        await log({ role: planner.label, agentKey: planner.agentKey, kind: 'PLAN', status: 'DONE', summary: plan.fallback ? 'The plan could not be read, so each specialist works on the whole request.' : `Planned ${plan.steps.length} step${plan.steps.length === 1 ? '' : 's'}.`, output: clip(answer.text, 4000), credits: answer.credits, conversationId: answer.conversationId });
      }
      await save({ status: 'WORKING' });
      let proposals = 0;
      for (const step of state.steps) {
        if (step.status !== 'PENDING') continue;
        const role = specialists.find((item) => item.key === step.role) ?? specialists[0];
        const answer = await ask(role, specialistPrompt(run.request, step.instruction, state.findings));
        proposals += answer.proposals;
        step.status = 'DONE';
        state.findings.push({ role: role.label, summary: clip(answer.text, 1500) });
        await save({ plan: state as unknown as Prisma.InputJsonValue });
        await log({ role: role.label, agentKey: role.agentKey, kind: 'WORK', status: 'DONE', summary: `${step.instruction.slice(0, 300)}${answer.proposals ? ` — proposed ${answer.proposals} change${answer.proposals === 1 ? '' : 's'} for approval` : ''}`, output: clip(answer.text, 6000), credits: answer.credits, conversationId: answer.conversationId });
      }
      const final = await ask(synthesiser, synthesisPrompt(run.request, state.findings));
      await log({ role: synthesiser.label, agentKey: synthesiser.agentKey, kind: 'SYNTHESIS', status: 'DONE', summary: 'Wrote the answer.', output: clip(final.text, 6000), credits: final.credits, conversationId: final.conversationId });
      const waiting = proposals + final.proposals > 0;
      await save({ status: waiting ? 'WAITING_APPROVAL' : 'COMPLETED', result: final.text.slice(0, 20_000), finishedAt: waiting ? null : new Date(), lockedAt: null });
      await this.events.emit({ workspaceId: run.workspaceId, type: 'agent_run.finished', entityType: 'AGENT_RUN', entityId: runId, actorId: run.userId, data: { status: waiting ? 'WAITING_APPROVAL' : 'COMPLETED' } });
    } catch (error) {
      const stop = error instanceof Stop ? error : new Stop('FAILED', error instanceof Error ? error.message.slice(0, 400) : 'The run failed.');
      await save({ status: stop.status, ...(stop.status === 'PAUSED' ? {} : { error: stop.message, finishedAt: new Date() }), lockedAt: null, plan: state as unknown as Prisma.InputJsonValue });
      await log({ role: 'Runner', agentKey: null, kind: 'NOTE', status: stop.status, summary: stop.message });
      if (stop.status === 'FAILED') this.logger.warn(`Agent run ${runId} stopped: ${stop.message}`);
    }
  }

  private async teamRoles(run: { teamId: string | null; agentKey: string | null; plan: unknown }): Promise<Role[]> {
    const stored = (run.plan as { roles?: Role[] }).roles;
    if (stored?.length) return stored;
    if (run.teamId) { const team = await this.prisma.agentTeam.findUnique({ where: { id: run.teamId } }); if (team) return team.roles as unknown as Role[]; }
    throw new Error('The team for this run no longer exists.');
  }
}
