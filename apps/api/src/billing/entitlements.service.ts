import { HttpException, Injectable } from '@nestjs/common';
import { creditWindow } from '../ai/ai-rules.js';
import { readApiEnvironment } from '../config/api-environment.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { ACTIVE_STATUSES, buildCatalog, limitMessage, resolveEntitlements, withinLimit, type Entitlements, type Feature, type LimitKey, type Plan, type PlanKey } from './plans.js';

type Db = PrismaService | Prisma.TransactionClient;
export type CountedResource = 'projects' | 'databases' | 'workflows' | 'customAgents';

/** What a workspace's plan allows, and the checks that enforce it. Refusals are 402 (payment required) with a plain message. */
@Injectable()
export class EntitlementsService {
  constructor(private readonly prisma: PrismaService) {}

  catalog(): Record<PlanKey, Plan> {
    const env = readApiEnvironment();
    return buildCatalog({ storageBytes: env.storageQuotaBytes, aiCredits: env.aiMonthlyCredits }, env.billingPlanOverrides);
  }

  async forWorkspace(workspaceId: string, db: Db = this.prisma): Promise<Entitlements> {
    const subscription = await db.subscription.findUnique({ where: { workspaceId }, select: { planKey: true, status: true, seats: true, limitsOverride: true } });
    return resolveEntitlements(subscription, this.catalog());
  }

  /**
   * Which workspaces a person can use, from the best plan among the workspaces they own (a workspace that is not paid for counts as Free).
   * Their personal workspace comes first, then the rest oldest first; those beyond the plan's number stay readable but cannot be changed.
   * Nothing is deleted: upgrading again, or an older one being removed, makes them usable again.
   */
  async allowance(userId: string, db: Db = this.prisma): Promise<{ cap: number | null; owned: string[]; usable: Set<string> }> {
    const rows = await db.workspaceMember.findMany({
      where: { userId, role: 'OWNER' },
      select: { workspace: { select: { id: true, createdAt: true, personalOwnerId: true, subscription: { select: { planKey: true, status: true, seats: true, limitsOverride: true } } } } },
    });
    const owned = rows.map((row) => row.workspace).sort((a, b) => Number(Boolean(b.personalOwnerId)) - Number(Boolean(a.personalOwnerId)) || a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
    const catalog = this.catalog();
    let cap: number | null = 1;
    for (const workspace of owned) {
      const limit = resolveEntitlements(workspace.subscription, catalog).limits.workspaces;
      if (limit === null) { cap = null; break; }
      cap = Math.max(cap ?? 1, limit);
    }
    const ids = owned.map((workspace) => workspace.id);
    return { cap, owned: ids, usable: new Set(cap === null ? ids : ids.slice(0, cap)) };
  }

  /** True when the workspace's owner has more workspaces than their plan allows and this is one of the extra ones. A personal workspace is never one of them. */
  async isReadOnly(workspaceId: string, db: Db = this.prisma): Promise<boolean> {
    const workspace = await db.workspace.findUnique({ where: { id: workspaceId }, select: { personalOwnerId: true, members: { where: { role: 'OWNER' }, orderBy: { createdAt: 'asc' }, take: 1, select: { userId: true } } } });
    const owner = workspace?.members[0]?.userId;
    if (!workspace || workspace.personalOwnerId || !owner) return false;
    return !(await this.allowance(owner, db)).usable.has(workspaceId);
  }

  async limit(workspaceId: string, key: LimitKey): Promise<number | null> {
    return (await this.forWorkspace(workspaceId)).limits[key];
  }

  /** People other than Guests, counting invitations that have not been accepted yet. */
  async memberCount(workspaceId: string, options: { includePending?: boolean } = {}, db: Db = this.prisma): Promise<number> {
    const members = await db.workspaceMember.count({ where: { workspaceId, role: { not: 'GUEST' } } });
    if (!options.includePending) return members;
    const pending = await db.workspaceInvite.count({ where: { workspaceId, status: 'PENDING', expiresAt: { gt: new Date() }, role: { not: 'GUEST' } } });
    return members + pending;
  }

  private count(workspaceId: string, resource: CountedResource, db: Db = this.prisma): Promise<number> {
    switch (resource) {
      case 'projects': return db.project.count({ where: { workspaceId } });
      case 'databases': return db.workspaceDatabase.count({ where: { workspaceId } });
      case 'workflows': return db.workflow.count({ where: { workspaceId } });
      case 'customAgents': return db.aiAgent.count({ where: { workspaceId } });
    }
  }

  /** Refuses with 402 when the workspace already has as many as its plan allows. Existing items are never touched. */
  async assertCanAdd(workspaceId: string, resource: CountedResource, db: Db = this.prisma): Promise<void> {
    const entitlements = await this.forWorkspace(workspaceId, db);
    const limit = entitlements.limits[resource];
    if (!withinLimit(await this.count(workspaceId, resource, db), limit)) throw new HttpException({ message: limitMessage(resource, limit ?? 0, entitlements.plan.name), code: 'plan_limit', params: { plan: entitlements.plan.name, limit: limit ?? 0, resource } }, 402);
  }

  /**
   * Checks the plan limit and creates the item as one step that others wait for. Without it, ten parallel requests could all pass the check
   * before any of them saved, and a Free workspace would end up far over its limit. `work` must do its writes with the transaction it is given.
   */
  async addWithinLimit<T>(workspaceId: string, resource: CountedResource, work: (transaction: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async (transaction) => {
      await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${workspaceId}:${resource}`}))`;
      await this.assertCanAdd(workspaceId, resource, transaction); // on the same connection: a second one per waiting request would starve the pool
      return work(transaction);
    });
  }

  /** The same for adding a person (or an invitation, when `includePending` is set). */
  async addMemberWithinLimit<T>(workspaceId: string, options: { includePending: boolean }, work: (transaction: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async (transaction) => {
      await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${workspaceId}:members`}))`;
      await this.assertCanAddMember(workspaceId, options, transaction);
      return work(transaction);
    });
  }

  /** `extra` is how many people are about to be added besides those already counted. */
  async assertCanAddMember(workspaceId: string, options: { includePending: boolean }, db: Db = this.prisma): Promise<void> {
    const entitlements = await this.forWorkspace(workspaceId, db);
    const limit = entitlements.limits.members;
    if (!withinLimit(await this.memberCount(workspaceId, options, db), limit)) throw new HttpException({ message: `${limitMessage('members', limit ?? 0, entitlements.plan.name)} Guests don’t count.`, code: 'plan_limit', params: { plan: entitlements.plan.name, limit: limit ?? 0, resource: 'members', guestsFree: true } }, 402);
  }

  async hasFeature(workspaceId: string, feature: Feature): Promise<boolean> {
    return (await this.forWorkspace(workspaceId)).features.has(feature);
  }

  async assertFeature(workspaceId: string, feature: Feature, what: string): Promise<void> {
    const entitlements = await this.forWorkspace(workspaceId);
    if (!entitlements.features.has(feature)) {
      const upgrade = Object.values(this.catalog()).filter((plan) => plan.selfServe && plan.features.includes(feature)).map((plan) => plan.name);
      throw new HttpException({ message: `${what} isn’t included in the ${entitlements.plan.name} plan${upgrade.length ? `. It’s available on ${upgrade.join(' and ')}` : ''}.`, code: 'plan_feature', params: { plan: entitlements.plan.name, feature, upgrade: upgrade.join(' and ') } }, 402);
    }
  }

  /** The month the AI allowance is counted in: the billing cycle's for a paid plan, the calendar month otherwise (see creditWindow). */
  async creditWindow(workspaceId: string, db: Db = this.prisma, now = new Date()) {
    const subscription = await db.subscription.findUnique({ where: { workspaceId }, select: { planKey: true, status: true, currentPeriodEnd: true } });
    const paid = subscription && subscription.planKey !== 'FREE' && ACTIVE_STATUSES.includes(subscription.status);
    return { ...creditWindow(paid ? subscription.currentPeriodEnd : null, now), periodEnd: paid ? subscription.currentPeriodEnd : null };
  }

  /** Credits charged or held in a window. Reservations count, so calls running at once cannot overspend; released ones are 0. */
  async aiCreditsUsed(workspaceId: string, window?: { start: Date; end: Date }, db: Db = this.prisma): Promise<number> {
    const { start, end } = window ?? await this.creditWindow(workspaceId, db);
    const total = await db.aiUsage.aggregate({ where: { workspaceId, createdAt: { gte: start, lt: end } }, _sum: { credits: true } });
    return total._sum.credits ?? 0;
  }

  /**
   * This window's AI allowance: the plan's credits (pooled per paid seat on Business), plus any rollover from last window when
   * AI_CREDIT_ROLLOVER_PERCENT is above 0 (off by default), and what has been used. null limit means unlimited.
   */
  async aiAllowance(workspaceId: string, db: Db = this.prisma, now = new Date()) {
    const window = await this.creditWindow(workspaceId, db, now);
    const [entitlements, used] = await Promise.all([this.forWorkspace(workspaceId, db), this.aiCreditsUsed(workspaceId, window, db)]);
    const base = entitlements.limits.aiCredits;
    const percent = readApiEnvironment().aiRouting.rolloverPercent;
    let rollover = 0;
    if (base !== null && percent > 0) {
      // shortcut: last window's unused credits are measured against today's plan, so a mid-cycle plan change rolls over against the new plan; record the allowance per window if that matters.
      const previous = creditWindow(window.periodEnd, new Date(window.start.getTime() - 1));
      rollover = Math.floor(Math.max(0, base - await this.aiCreditsUsed(workspaceId, previous, db)) * percent / 100);
    }
    return { limit: base === null ? null : base + rollover, base, rollover, used, start: window.start, end: window.end };
  }

  /** Current use of everything a plan limits. */
  async usage(workspaceId: string) {
    const [projects, databases, workflows, customAgents, members, files, versions, aiCreditsUsed] = await Promise.all([
      this.count(workspaceId, 'projects'), this.count(workspaceId, 'databases'), this.count(workspaceId, 'workflows'), this.count(workspaceId, 'customAgents'), this.memberCount(workspaceId),
      this.prisma.storedFile.aggregate({ where: { workspaceId }, _sum: { sizeBytes: true } }), this.prisma.fileVersion.aggregate({ where: { workspaceId }, _sum: { sizeBytes: true } }), this.aiCreditsUsed(workspaceId),
    ]);
    return { projects, databases, workflows, customAgents, members, storageBytes: (files._sum.sizeBytes ?? 0) + (versions._sum.sizeBytes ?? 0), aiCredits: aiCreditsUsed };
  }
}
