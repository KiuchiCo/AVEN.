import { HttpException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { aiPolicyFor } from '../approvals/approvals.service.js';
import { creditsFor, monthWindow } from '../ai/ai-rules.js';
import { EntitlementsService } from '../billing/entitlements.service.js';
import { PrismaService } from '../database/prisma.service.js';

export type Budget = { perRun: number; workspaceLeft: number | null; memberLeft: number | null };

/**
 * AI usage controls shared by every system that calls a model (agent teams, commands, document and learning analysis): the workspace's
 * monthly allowance, the optional per-person cap and the per-run ceiling from the AI policy. Every model call is recorded with its purpose,
 * so Mission Control can show where credits went.
 */
@Injectable()
export class AiBudgetService {
  constructor(private readonly prisma: PrismaService, private readonly entitlements: EntitlementsService) {}

  async budget(workspaceId: string, userId: string): Promise<Budget> {
    const { start, end } = monthWindow();
    const [limit, policy, workspaceUsed, memberUsed] = await Promise.all([
      this.entitlements.limit(workspaceId, 'aiCredits'), aiPolicyFor(this.prisma, workspaceId),
      this.entitlements.aiCreditsUsed(workspaceId),
      this.prisma.aiUsage.aggregate({ where: { workspaceId, userId, createdAt: { gte: start, lt: end } }, _sum: { credits: true } }),
    ]);
    const memberCap = policy.memberMonthlyCredits;
    return { perRun: policy.maxCreditsPerRun, workspaceLeft: limit === null ? null : Math.max(0, limit - workspaceUsed), memberLeft: memberCap === null ? null : Math.max(0, memberCap - (memberUsed._sum.credits ?? 0)) };
  }

  /** Refuses (402) before a model call when the workspace allowance or the person's cap is used up, or this run has reached its ceiling. */
  async assertCanSpend(workspaceId: string, userId: string, spentThisRun = 0, configured = true): Promise<Budget> {
    if (!configured) throw new ServiceUnavailableException('AVEN Intelligence needs a model provider. Set GOOGLE_AI_API_KEY for the API and restart it.');
    const budget = await this.budget(workspaceId, userId);
    if (budget.workspaceLeft !== null && budget.workspaceLeft <= 0) throw new HttpException('This workspace has used its AI credits for the month. They reset at the start of next month.', 402);
    if (budget.memberLeft !== null && budget.memberLeft <= 0) throw new HttpException('You have used your personal AI credits for this month, as set in the workspace’s AI policy.', 402);
    if (spentThisRun >= budget.perRun) throw new HttpException(`This run reached its limit of ${budget.perRun} credits, set in the workspace’s AI policy.`, 402);
    return budget;
  }

  async record(input: { workspaceId: string; userId: string; model: string; inputTokens: number; outputTokens: number; purpose: string; conversationId?: string | null }) {
    const credits = creditsFor(input.inputTokens, input.outputTokens);
    await this.prisma.aiUsage.create({ data: { workspaceId: input.workspaceId, userId: input.userId, conversationId: input.conversationId ?? null, model: input.model.slice(0, 100), inputTokens: input.inputTokens, outputTokens: input.outputTokens, credits, purpose: input.purpose.slice(0, 24) } });
    return credits;
  }

  /** This month's credits by person and by purpose (Mission Control and Governance). */
  async summary(workspaceId: string) {
    const { start, end } = monthWindow();
    const where = { workspaceId, createdAt: { gte: start, lt: end } };
    const [byUser, byPurpose] = await Promise.all([
      this.prisma.aiUsage.groupBy({ by: ['userId'], where, _sum: { credits: true }, _count: true }),
      this.prisma.aiUsage.groupBy({ by: ['purpose'], where, _sum: { credits: true }, _count: true }),
    ]);
    const names = new Map((await this.prisma.user.findMany({ where: { id: { in: byUser.map((row) => row.userId) } }, select: { id: true, displayName: true } })).map((user) => [user.id, user.displayName]));
    return {
      periodStart: start, periodEnd: end,
      byPerson: byUser.map((row) => ({ userId: row.userId, name: names.get(row.userId) ?? 'Former member', credits: row._sum.credits ?? 0, calls: row._count })).sort((a, b) => b.credits - a.credits),
      byPurpose: byPurpose.map((row) => ({ purpose: row.purpose, credits: row._sum.credits ?? 0, calls: row._count })).sort((a, b) => b.credits - a.credits),
    };
  }
}
