import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { hiddenRunIds } from './run-privacy.js';
import { memberContext, type MemberContext } from '../auth/member-context.js';
import { AiService } from '../ai/ai.service.js';
import { EntitlementsService } from '../billing/entitlements.service.js';
import { body, text } from '../common/parse.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { AiBudgetService } from '../systems/ai-budget.service.js';
import { builtInTeams, canCancel, canPause, canResume, parseTeam, type Role } from './agent-team-rules.js';
import { TeamRunner } from './team-runner.service.js';

/**
 * Mission Control: every AI and automation run a person may see, with its state, log, credits and controls. People see their own runs;
 * owners and administrators see the workspace's. Controls act at the next safe point: a team run stops between steps, a chat answer stops
 * streaming, a queued or waiting workflow run is cancelled before its next step.
 */
@Injectable()
export class MissionService {
  constructor(private readonly prisma: PrismaService, private readonly runner: TeamRunner, private readonly budget: AiBudgetService, private readonly entitlements: EntitlementsService) {}

  /** Runs this person may not see because they touched, or quote, work they cannot see (see run-privacy.ts). Owners and administrators see every project, so nothing is hidden from them. */
  private async hiddenFrom(ctx: MemberContext, runs: { id: string; conversationIds: string[]; title: string; request: string; result: string | null; error: string | null }[]) {
    if (!ctx.hidden.size || !runs.length) return new Set<string>();
    const steps = await this.prisma.agentRunStep.findMany({ where: { runId: { in: runs.map((run) => run.id) } }, select: { runId: true, summary: true, output: true }, take: 5000 });
    return hiddenRunIds(this.prisma, ctx.workspaceId, ctx.hidden, runs.map((run) => ({ id: run.id, conversationIds: run.conversationIds, texts: [run.title, run.request, run.result ?? '', run.error ?? '', ...steps.filter((step) => step.runId === run.id).flatMap((step) => [step.summary, step.output ?? ''])] })));
  }

  private scope(ctx: MemberContext): Prisma.AgentRunWhereInput { return { workspaceId: ctx.workspaceId, ...(ctx.isAdmin ? {} : { userId: ctx.userId }) }; }

  async overview(identity: AuthenticatedIdentity, workspaceId: string, query: { status?: string; kind?: string }) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    await this.reconcile(ctx);
    const where: Prisma.AgentRunWhereInput = { ...this.scope(ctx), ...(query.status ? { status: query.status } : {}), ...(query.kind ? { kind: query.kind } : {}) };
    const workflowWhere: Prisma.WorkflowRunWhereInput = { workspaceId, ...(ctx.isAdmin ? {} : { workflow: { createdById: ctx.userId } }) };
    const [runs, byStatus, workflowRuns, queue, approvals, budget, usage, names] = await Promise.all([
      this.prisma.agentRun.findMany({ where, orderBy: { createdAt: 'desc' }, take: 60, select: { id: true, kind: true, title: true, status: true, agentKey: true, creditsUsed: true, creditBudget: true, stepsUsed: true, maxSteps: true, error: true, createdAt: true, startedAt: true, finishedAt: true, userId: true, request: true, result: true, conversationIds: true } }),
      this.prisma.agentRun.groupBy({ by: ['status'], where: this.scope(ctx), _count: true }),
      this.prisma.workflowRun.findMany({ where: workflowWhere, orderBy: { createdAt: 'desc' }, take: 40, select: { id: true, status: true, error: true, attempts: true, createdAt: true, finishedAt: true, runAt: true, workflow: { select: { id: true, name: true } } } }),
      this.prisma.workflowRun.groupBy({ by: ['status'], where: { ...workflowWhere, status: { in: ['QUEUED', 'RUNNING', 'WAITING'] } }, _count: true }),
      this.prisma.actionRecord.count({ where: { workspaceId, status: { in: ['PROPOSED', 'DEFERRED'] }, ...(ctx.isAdmin ? {} : { proposedById: ctx.userId }) } }),
      this.budget.budget(workspaceId, ctx.userId),
      ctx.isAdmin ? this.budget.summary(workspaceId) : null,
      this.prisma.user.findMany({ where: { memberships: { some: { workspaceId } } }, select: { id: true, displayName: true } }),
    ]);
    const who = new Map(names.map((user) => [user.id, user.displayName]));
    const gone = await this.hiddenFrom(ctx, runs);
    let shownCounts = Object.fromEntries(byStatus.map((row) => [row.status, row._count]));
    if (ctx.hidden.size) {
      const every = await this.prisma.agentRun.findMany({ where: this.scope(ctx), select: { id: true, status: true, title: true, request: true, result: true, error: true, conversationIds: true }, take: 500 });
      const goneAll = await this.hiddenFrom(ctx, every);
      shownCounts = every.filter((run) => !goneAll.has(run.id)).reduce<Record<string, number>>((all, run) => ({ ...all, [run.status]: (all[run.status] ?? 0) + 1 }), {});
    }
    return {
      runs: runs.filter((run) => !gone.has(run.id)).map(({ request: _request, result: _result, conversationIds: _conversationIds, ...run }) => ({ ...run, person: who.get(run.userId) ?? null, mine: run.userId === ctx.userId, controls: { pause: run.kind === 'TEAM' && canPause(run.status), resume: run.kind === 'TEAM' && canResume(run.status), cancel: canCancel(run.status) && run.status !== 'WAITING_APPROVAL' } })),
      counts: shownCounts,
      workflowRuns: workflowRuns.map((run) => ({ ...run, canCancel: ['QUEUED', 'WAITING'].includes(run.status) })),
      queue: Object.fromEntries(queue.map((row) => [row.status, row._count])),
      approvalsWaiting: approvals,
      credits: { ...budget, ...(usage ? { byPerson: usage.byPerson, byPurpose: usage.byPurpose, byTier: usage.byTier, escalations: usage.escalations } : {}) },
      scope: ctx.isAdmin ? 'workspace' : 'you',
    };
  }

  /** A run waiting for approval becomes completed once nothing it proposed is still open. */
  private async reconcile(ctx: MemberContext) {
    const waiting = await this.prisma.agentRun.findMany({ where: { ...this.scope(ctx), status: 'WAITING_APPROVAL' }, take: 50, select: { id: true, conversationIds: true } });
    for (const run of waiting) {
      const open = run.conversationIds.length ? await this.prisma.actionRecord.count({ where: { workspaceId: ctx.workspaceId, conversationId: { in: run.conversationIds }, status: { in: ['PROPOSED', 'DEFERRED'] } } }) : 0;
      if (!open) await this.prisma.agentRun.update({ where: { id: run.id }, data: { status: 'COMPLETED', finishedAt: new Date() } });
    }
  }

  private async own(ctx: MemberContext, runId: string) {
    const run = await this.prisma.agentRun.findFirst({ where: { id: runId, ...this.scope(ctx) } });
    if (!run || (await this.hiddenFrom(ctx, [run])).has(run.id)) throw new NotFoundException('Run not found.');
    return run;
  }

  async run(identity: AuthenticatedIdentity, workspaceId: string, runId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    const run = await this.own(ctx, runId);
    const [steps, proposals] = await Promise.all([
      this.prisma.agentRunStep.findMany({ where: { runId }, orderBy: [{ index: 'asc' }, { startedAt: 'asc' }] }),
      run.conversationIds.length ? this.prisma.actionRecord.findMany({ where: { workspaceId, conversationId: { in: run.conversationIds } }, orderBy: { createdAt: 'asc' }, select: { id: true, summary: true, status: true, tool: true, conversationId: true } }) : [],
    ]);
    return { ...run, steps, proposals };
  }

  async control(identity: AuthenticatedIdentity, workspaceId: string, runId: string, action: 'pause' | 'resume' | 'cancel') {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const run = await this.own(ctx, runId);
    if (run.userId !== ctx.userId && !ctx.isAdmin) throw new ForbiddenException('Only the person who started this run, or an administrator, can control it.');
    if (action === 'pause') {
      if (run.kind !== 'TEAM' || !canPause(run.status)) throw new ConflictException('Only a team run that has not finished can be paused.');
      await this.prisma.agentRun.update({ where: { id: run.id }, data: { pausedAt: new Date(), ...(run.status === 'QUEUED' ? { status: 'PAUSED' } : {}) } });
    } else if (action === 'resume') {
      if (!canResume(run.status)) throw new ConflictException('Only a paused run can be resumed.');
      await this.prisma.agentRun.update({ where: { id: run.id }, data: { pausedAt: null, status: 'QUEUED', deadlineAt: new Date(Date.now() + run.timeoutSeconds * 1000) } });
      this.runner.kick();
    } else {
      if (!canCancel(run.status)) throw new ConflictException('This run has already finished.');
      await this.prisma.agentRun.update({ where: { id: run.id }, data: { cancelRequested: true, ...(['QUEUED', 'PAUSED', 'WAITING_APPROVAL', 'WAITING_INPUT'].includes(run.status) || run.kind !== 'TEAM' ? { status: 'CANCELLED', finishedAt: new Date() } : {}) } });
      if (run.kind === 'CHAT') AiService.abort(run.id);
    }
    await this.prisma.workspaceActivity.create({ data: { workspaceId, actorId: ctx.userId, entityType: 'AI_RUN', entityId: run.id, message: `${action === 'cancel' ? 'cancelled' : action === 'pause' ? 'paused' : 'resumed'} the AI run “${run.title.slice(0, 120)}”` } });
    return this.run(identity, workspaceId, runId);
  }

  /** Cancels a workflow run that has not started its next step. Running steps finish; nothing already done is undone. */
  async cancelWorkflowRun(identity: AuthenticatedIdentity, workspaceId: string, runId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const run = await this.prisma.workflowRun.findFirst({ where: { id: runId, workspaceId }, include: { workflow: { select: { createdById: true, name: true } } } });
    if (!run) throw new NotFoundException('Run not found.');
    if (run.workflow.createdById !== ctx.userId && !ctx.isAdmin) throw new ForbiddenException('Only the workflow’s creator or an administrator can cancel its runs.');
    const result = await this.prisma.workflowRun.updateMany({ where: { id: runId, status: { in: ['QUEUED', 'WAITING'] } }, data: { status: 'CANCELLED', finishedAt: new Date(), error: 'Cancelled from Mission Control.' } });
    if (!result.count) throw new ConflictException('Only a queued or waiting run can be cancelled.');
    return { cancelled: true };
  }

  // ---- agent teams ----------------------------------------------------------------------------------------------

  async teams(identity: AuthenticatedIdentity, workspaceId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    const custom = await this.prisma.agentTeam.findMany({ where: { workspaceId }, orderBy: { name: 'asc' } });
    return [...builtInTeams.map((team) => ({ ...team, id: team.key, builtIn: true, canManage: false })), ...custom.map((team) => ({ ...team, builtIn: false, canManage: ctx.isAdmin || team.createdById === ctx.userId }))];
  }

  private async checkAgents(workspaceId: string, roles: Role[]) {
    const custom = roles.map((role) => role.agentKey).filter((key) => /^[0-9a-f-]{36}$/.test(key));
    if (custom.length && await this.prisma.aiAgent.count({ where: { workspaceId, id: { in: custom } } }) !== new Set(custom).size) throw new BadRequestException('A role uses an agent that is not in this workspace.');
  }

  async createTeam(identity: AuthenticatedIdentity, workspaceId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    await this.entitlements.assertFeature(workspaceId, 'aiAgents', 'Agent teams');
    const data = parseTeam(input) as Required<ReturnType<typeof parseTeam>>;
    await this.checkAgents(workspaceId, data.roles);
    try { return await this.prisma.agentTeam.create({ data: { workspaceId, createdById: ctx.userId, ...data, roles: data.roles as unknown as Prisma.InputJsonValue } }); }
    catch (error) { if ((error as { code?: string }).code === 'P2002') throw new ConflictException('A team with that name already exists.'); throw error; }
  }

  async updateTeam(identity: AuthenticatedIdentity, workspaceId: string, teamId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const team = await this.prisma.agentTeam.findFirst({ where: { id: teamId, workspaceId } });
    if (!team) throw new NotFoundException('Team not found.');
    if (team.createdById !== ctx.userId && !ctx.isAdmin) throw new ForbiddenException('Only the team’s creator or an administrator can change it.');
    const data = parseTeam(input, true);
    if (data.roles) await this.checkAgents(workspaceId, data.roles);
    return this.prisma.agentTeam.update({ where: { id: team.id }, data: { ...data, ...(data.roles ? { roles: data.roles as unknown as Prisma.InputJsonValue } : {}) } });
  }

  async removeTeam(identity: AuthenticatedIdentity, workspaceId: string, teamId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const team = await this.prisma.agentTeam.findFirst({ where: { id: teamId, workspaceId } });
    if (!team) throw new NotFoundException('Team not found.');
    if (team.createdById !== ctx.userId && !ctx.isAdmin) throw new ForbiddenException('Only the team’s creator or an administrator can delete it.');
    await this.prisma.agentTeam.delete({ where: { id: team.id } });
    return { deleted: true };
  }

  /**
   * Queues a team run for the asking person. Its budget is the smaller of the team's and the AI policy's per-run ceiling. Refused up front
   * when no model provider is configured or the credits are used up, so a run never starts that cannot finish.
   */
  async startTeamRun(identity: AuthenticatedIdentity, workspaceId: string, teamId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    await this.entitlements.assertFeature(workspaceId, 'aiAgents', 'Agent teams');
    const request = text(body(input).request, 'Request', 4000)!;
    const team = builtInTeams.find((item) => item.key === teamId) ?? await this.prisma.agentTeam.findFirst({ where: { id: /^[0-9a-f-]{36}$/.test(teamId) ? teamId : undefined, workspaceId } });
    if (!team) throw new NotFoundException('Team not found.');
    const budget = await this.budget.assertCanSpend(workspaceId, ctx.userId, 0, this.runner.configured());
    const roles = team.roles as unknown as Role[];
    const run = await this.prisma.agentRun.create({ data: { workspaceId, userId: ctx.userId, kind: 'TEAM', title: `${team.name}: ${request.replace(/\s+/g, ' ').slice(0, 150)}`, teamId: 'id' in team && /^[0-9a-f-]{36}$/.test(String(team.id)) ? String(team.id) : null, request, plan: { roles, steps: [], findings: [] } as unknown as Prisma.InputJsonValue, creditBudget: Math.min(team.creditBudget, budget.perRun, budget.workspaceLeft ?? Infinity, budget.memberLeft ?? Infinity), maxSteps: team.maxSteps, maxRetries: team.maxRetries, timeoutSeconds: team.timeoutSeconds, deadlineAt: new Date(Date.now() + team.timeoutSeconds * 1000) } });
    this.runner.kick();
    return run;
  }
}
