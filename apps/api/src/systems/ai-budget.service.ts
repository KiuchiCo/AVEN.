import { HttpException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { aiPolicyFor } from '../approvals/approvals.service.js';
import { creditsFor, estimateTokens } from '../ai/ai-rules.js';
import { LlmError, type LlmEvent, type LlmProvider, type LlmRequest } from '../ai/llm.js';
import { EntitlementsService } from '../billing/entitlements.service.js';
import { readApiEnvironment, type AiTier } from '../config/api-environment.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';

export type Budget = { plan?: string; perRun: number; workspaceLeft: number | null; memberLeft: number | null; resetsAt: Date };
/** One model call: who pays, what for, on which tier. credits and model are filled in once the call ends. */
export type Meter = { workspaceId: string; userId: string; purpose: string; tier: AiTier; reason?: string | null; conversationId?: string | null; runId?: string | null; attempt?: number | null; escalation?: string | null; credits?: number; model?: string; id?: string };
type Db = PrismaService | Prisma.TransactionClient;

/** A stale reservation is one whose call never reported back (the process stopped mid-call). */
export const STALE_RESERVATION_MS = 10 * 60_000;

const resetDay = (date: Date) => date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });

/** What a call of this size costs on a tier, under the configured conversion. */
export function priceCredits(tier: AiTier, inputTokens: number, outputTokens: number) {
  const { tokensPerCredit, minimumCredits } = readApiEnvironment().aiRouting;
  return creditsFor(inputTokens, outputTokens, tierModel(tier).weight, tokensPerCredit, minimumCredits);
}

/** The model and credit weight for a tier. A tier that uses the same model as Standard costs what Standard costs. */
export function tierModel(tier: AiTier) {
  const { models, weights } = readApiEnvironment().aiRouting;
  return { model: models[tier], weight: tier !== 'standard' && models[tier] === models.standard ? weights.standard : weights[tier] };
}

/**
 * AI credits for every system that calls a model (chat, writing, agent teams, commands, documents, learning, workflows): the workspace's
 * monthly allowance, the optional per-person cap and the per-run ceiling from the AI policy. ai_usage is the only ledger. Each call reserves
 * an estimate first, under a per-workspace lock so calls running at once cannot overspend, then settles that same row with what it used.
 */
@Injectable()
export class AiBudgetService {
  constructor(private readonly prisma: PrismaService, private readonly entitlements: EntitlementsService) {}

  async budget(workspaceId: string, userId: string, db: Db = this.prisma): Promise<Budget> {
    const [allowance, policy, entitlements] = await Promise.all([this.entitlements.aiAllowance(workspaceId, db), aiPolicyFor(db, workspaceId), this.entitlements.forWorkspace(workspaceId, db)]);
    const memberCap = policy.memberMonthlyCredits;
    const memberUsed = memberCap === null ? 0 : (await db.aiUsage.aggregate({ where: { workspaceId, userId, createdAt: { gte: allowance.start, lt: allowance.end } }, _sum: { credits: true } }))._sum.credits ?? 0;
    return { plan: entitlements.plan.name, perRun: policy.maxCreditsPerRun, workspaceLeft: allowance.limit === null ? null : Math.max(0, allowance.limit - allowance.used), memberLeft: memberCap === null ? null : Math.max(0, memberCap - memberUsed), resetsAt: allowance.end };
  }

  private refuse(budget: Budget, spentThisRun = 0) {
    if (budget.workspaceLeft !== null && budget.workspaceLeft <= 0) { const date = resetDay(budget.resetsAt); throw new HttpException({ message: `This workspace has used the AI credits included in the ${budget.plan ?? 'current'} plan for this billing month. They reset on ${date}.`, code: 'ai_credits_workspace', params: { date } }, 402); }
    if (budget.memberLeft !== null && budget.memberLeft <= 0) throw new HttpException({ message: 'You have used your personal AI credits for this month, as set in the workspace’s AI policy.', code: 'ai_credits_member' }, 402);
    if (spentThisRun >= budget.perRun) throw new HttpException({ message: `This run reached its limit of ${budget.perRun} credits, set in the workspace’s AI policy.`, code: 'ai_credits_run', params: { limit: budget.perRun } }, 402);
  }

  /** Refuses (402) before a model call when the workspace allowance or the person's cap is used up, or this run has reached its ceiling. */
  async assertCanSpend(workspaceId: string, userId: string, spentThisRun = 0, configured = true): Promise<Budget> {
    if (!configured) throw new ServiceUnavailableException('AVEN Intelligence needs a model provider. Set GOOGLE_AI_API_KEY for the API and restart it.');
    const budget = await this.budget(workspaceId, userId);
    this.refuse(budget, spentThisRun);
    return budget;
  }

  /** Holds an estimate of a call's credits (at most what is left) before it starts. Refuses (402) when nothing is left. */
  async reserve(meter: Meter, model: string, estimate: number): Promise<string> {
    return this.prisma.$transaction(async (db) => {
      await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${meter.workspaceId}:ai-credits`}))`;
      const budget = await this.budget(meter.workspaceId, meter.userId, db);
      this.refuse({ ...budget, perRun: Infinity });
      const hold = Math.max(1, Math.min(estimate, budget.workspaceLeft ?? Infinity, budget.memberLeft ?? Infinity));
      const row = await db.aiUsage.create({ data: { workspaceId: meter.workspaceId, userId: meter.userId, conversationId: meter.conversationId ?? null, model: model.slice(0, 100), inputTokens: 0, outputTokens: 0, credits: hold, purpose: meter.purpose.slice(0, 24), status: 'RESERVED', tier: meter.tier, reason: meter.reason?.slice(0, 40) ?? null, runId: meter.runId ?? null, attempt: meter.attempt ?? null, escalation: meter.escalation?.slice(0, 60) ?? null }, select: { id: true } });
      return row.id;
    }, { maxWait: 15_000, timeout: 15_000 });
  }

  /**
   * Replaces the hold with what the call used. Only a reservation can be settled, so settling twice charges once. The charge never takes
   * the workspace or the person below zero: a call that used more than was left costs what was left.
   */
  async settle(id: string, tier: AiTier, inputTokens: number, outputTokens: number, outcome: { durationMs?: number; failure?: string | null } = {}): Promise<number> {
    const row = await this.prisma.aiUsage.findUnique({ where: { id }, select: { workspaceId: true, userId: true } });
    if (!row) return 0;
    return this.prisma.$transaction(async (db) => {
      await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${row.workspaceId}:ai-credits`}))`;
      const current = await db.aiUsage.findUniqueOrThrow({ where: { id }, select: { status: true, credits: true } });
      if (current.status !== 'RESERVED') return current.credits;
      const budget = await this.budget(row.workspaceId, row.userId, db);
      const room = current.credits + Math.min(budget.workspaceLeft ?? Infinity, budget.memberLeft ?? Infinity);
      const credits = Math.min(priceCredits(tier, inputTokens, outputTokens), room);
      await db.aiUsage.update({ where: { id }, data: { status: 'SETTLED', tier, credits, inputTokens: Math.max(0, inputTokens), outputTokens: Math.max(0, outputTokens), durationMs: outcome.durationMs ?? null, failure: outcome.failure?.slice(0, 40) ?? null } });
      return credits;
    }, { maxWait: 15_000, timeout: 15_000 });
  }

  /** Drops a hold for a call that produced nothing (a request the provider refused up front costs nothing). */
  async release(id: string, outcome: { durationMs?: number; failure?: string | null } = {}) {
    await this.prisma.aiUsage.updateMany({ where: { id, status: 'RESERVED' }, data: { status: 'RELEASED', credits: 0, durationMs: outcome.durationMs ?? null, failure: outcome.failure?.slice(0, 40) ?? null } });
  }

  /** Releases holds whose call never reported back. Nothing measured, nothing charged. Run by the agent-team tick. */
  async releaseStale(now = new Date()) {
    return (await this.prisma.aiUsage.updateMany({ where: { status: 'RESERVED', createdAt: { lt: new Date(now.getTime() - STALE_RESERVATION_MS) } }, data: { status: 'RELEASED', credits: 0, failure: 'stale' } })).count;
  }

  /** Notes that an answer failed AVEN's checks after the call itself succeeded (a code only). */
  async markFailed(where: { id?: string; conversationId?: string }, failure: string) {
    if (where.id || where.conversationId) await this.prisma.aiUsage.updateMany({ where, data: { failure: failure.slice(0, 40) } });
  }

  /**
   * Streams one model call on the meter's tier: reserves, calls the tier's model, then settles with the provider's token counts
   * (estimated from the text when it reports none) or releases if nothing came back. A fast or expert call that fails before writing
   * anything is tried once on the standard model (AI_MODEL_FALLBACK). meter.credits, model, tier and id say what happened.
   */
  async *metered(provider: LlmProvider, request: LlmRequest, meter: Meter): AsyncGenerator<LlmEvent> {
    const { timeoutSeconds, fallback, chargePartial, models } = readApiEnvironment().aiRouting;
    const promptTokens = estimateTokens(request.system + JSON.stringify(request.messages));
    const id = await this.reserve(meter, tierModel(meter.tier).model, priceCredits(meter.tier, promptTokens, request.maxTokens));
    meter.id = id; meter.credits = 0;
    const started = Date.now();
    let inputTokens = 0; let outputTokens = 0; let reported = false; let written = 0; let produced = false; let failure: string | null = null; let finished = false;
    try {
      for (;;) {
        const { model } = tierModel(meter.tier);
        meter.model = model;
        const signal = AbortSignal.any([...(request.signal ? [request.signal] : []), AbortSignal.timeout(timeoutSeconds * 1000)]);
        try {
          for await (const event of provider.stream({ ...request, model, signal })) {
            if (event.type === 'usage') { reported = true; inputTokens = event.inputTokens; outputTokens = event.outputTokens; }
            else if (event.type === 'text') { produced = true; written += event.text.length; }
            else if (event.type === 'tool_use') { produced = true; written += JSON.stringify(event.input).length; }
            yield event;
          }
          finished = true;
          break;
        } catch (error) {
          failure = error instanceof LlmError ? error.kind : 'error';
          const retry = fallback && meter.tier !== 'standard' && model !== models.standard && !produced && !request.signal?.aborted && error instanceof LlmError && error.kind !== 'auth';
          if (!retry) throw error;
          meter.tier = 'standard'; meter.reason = `fallback:${failure}`; failure = null; inputTokens = 0; outputTokens = 0; reported = false;
          await this.prisma.aiUsage.updateMany({ where: { id }, data: { tier: 'standard', model: models.standard.slice(0, 100), reason: meter.reason.slice(0, 40) } });
        }
      }
    } finally {
      const outcome = { durationMs: Date.now() - started, failure: finished ? null : failure ?? 'cancelled' };
      if ((produced || inputTokens || outputTokens) && (finished || chargePartial)) meter.credits = await this.settle(id, meter.tier, reported ? inputTokens : promptTokens, reported ? outputTokens : Math.ceil(written / 4), outcome);
      else await this.release(id, outcome);
    }
  }

  /** This billing month's credits by person, purpose and tier, and how often the expert model was consulted (Mission Control, Governance). */
  async summary(workspaceId: string) {
    const { start, end } = await this.entitlements.creditWindow(workspaceId);
    const all = { workspaceId, createdAt: { gte: start, lt: end } };
    const where = { ...all, status: { not: 'RELEASED' } };
    const [byUser, byPurpose, byTier, escalations] = await Promise.all([
      this.prisma.aiUsage.groupBy({ by: ['userId'], where, _sum: { credits: true }, _count: true }),
      this.prisma.aiUsage.groupBy({ by: ['purpose'], where, _sum: { credits: true }, _count: true }),
      this.prisma.aiUsage.groupBy({ by: ['tier'], where: all, _sum: { credits: true, inputTokens: true, outputTokens: true }, _avg: { durationMs: true }, _count: { _all: true, failure: true } }),
      this.prisma.aiUsage.count({ where: { ...where, escalation: { not: null } } }),
    ]);
    const names = new Map((await this.prisma.user.findMany({ where: { id: { in: byUser.map((row) => row.userId) } }, select: { id: true, displayName: true } })).map((user) => [user.id, user.displayName]));
    // Calls from before the router have no tier; they ran on the standard model.
    const { prices } = readApiEnvironment().aiRouting;
    const tiers = new Map<AiTier, { tier: AiTier; credits: number; calls: number; failed: number; inputTokens: number; outputTokens: number; ms: number; timed: number }>();
    for (const row of byTier) {
      const tier = (row.tier ?? 'standard') as AiTier;
      const item = tiers.get(tier) ?? { tier, credits: 0, calls: 0, failed: 0, inputTokens: 0, outputTokens: 0, ms: 0, timed: 0 };
      item.credits += row._sum.credits ?? 0; item.calls += row._count._all; item.failed += row._count.failure; item.inputTokens += row._sum.inputTokens ?? 0; item.outputTokens += row._sum.outputTokens ?? 0;
      if (row._avg.durationMs !== null) { item.ms += row._avg.durationMs * row._count._all; item.timed += row._count._all; }
      tiers.set(tier, item);
    }
    const tierRows = [...tiers.values()].map(({ ms, timed, ...item }) => ({ ...item, model: tierModel(item.tier).model, averageMs: timed ? Math.round(ms / timed) : null,
      // An estimate from list prices on today's model for the tier, not an invoice.
      estimatedCostUsd: prices[item.tier] ? Math.round((item.inputTokens * prices[item.tier]![0] + item.outputTokens * prices[item.tier]![1]) / 100) / 10_000 : null }));
    return {
      periodStart: start, periodEnd: end, escalations,
      byPerson: byUser.map((row) => ({ userId: row.userId, name: names.get(row.userId) ?? 'Former member', credits: row._sum.credits ?? 0, calls: row._count })).sort((a, b) => b.credits - a.credits),
      byPurpose: byPurpose.map((row) => ({ purpose: row.purpose, credits: row._sum.credits ?? 0, calls: row._count })).sort((a, b) => b.credits - a.credits),
      byTier: tierRows.sort((a, b) => b.credits - a.credits),
    };
  }
}
