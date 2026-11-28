import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { requireWorkspaceMember } from '../auth/workspace-access.js';
import { PrismaService } from '../database/prisma.service.js';
import { ProductivityService } from '../productivity/productivity.service.js';
import { hiddenLinksFor } from '../productivity/project-rules.js';
import { snapshot, unchanged, undoWindowMs } from './approval-rules.js';

export type Policy = { allowRead: boolean; allowProposals: boolean; allowWebhookSteps: boolean; allowAiSteps: boolean };
const defaults: Policy = { allowRead: true, allowProposals: true, allowWebhookSteps: true, allowAiSteps: true };

/** The workspace's AI policy; a workspace that never changed it gets the defaults. Used by AVEN Intelligence and the automation runner. */
export async function aiPolicyFor(prisma: PrismaService, workspaceId: string): Promise<Policy> {
  const row = await prisma.workspaceAiPolicy.findUnique({ where: { workspaceId } });
  return row ? { allowRead: row.allowRead, allowProposals: row.allowProposals, allowWebhookSteps: row.allowWebhookSteps, allowAiSteps: row.allowAiSteps } : defaults;
}

/** The workspace's AI action policy, the record of every proposed AI change, and safe undo. Every check runs on the server. */
@Injectable()
export class ApprovalsService {
  constructor(private readonly prisma: PrismaService, private readonly productivity: ProductivityService) {}

  policyFor(workspaceId: string) { return aiPolicyFor(this.prisma, workspaceId); }

  async getPolicy(identity: AuthenticatedIdentity, workspaceId: string) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId);
    const role = (await this.prisma.workspaceMember.findUniqueOrThrow({ where: { workspaceId_userId: { workspaceId, userId } }, select: { role: true } })).role;
    return { ...(await this.policyFor(workspaceId)), canEdit: role === 'OWNER' || role === 'ADMINISTRATOR', fixed: ['Applying any change needs a person’s approval.', 'AVEN Intelligence cannot share, send, delete or change permissions.', 'Nothing it proposes can exceed the approving person’s own access.'] };
  }

  async setPolicy(identity: AuthenticatedIdentity, workspaceId: string, input: unknown) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId, true);
    const role = (await this.prisma.workspaceMember.findUniqueOrThrow({ where: { workspaceId_userId: { workspaceId, userId } }, select: { role: true } })).role;
    if (role !== 'OWNER' && role !== 'ADMINISTRATOR') throw new ForbiddenException('Only owners and administrators can change the AI policy.');
    const body = input && typeof input === 'object' && !Array.isArray(input) ? input as Record<string, unknown> : {};
    const data: Partial<Policy> = {};
    for (const key of Object.keys(defaults) as (keyof Policy)[]) if (key in body) { if (typeof body[key] !== 'boolean') throw new BadRequestException(`${key} must be true or false.`); data[key] = body[key] as boolean; }
    if (!Object.keys(data).length) throw new BadRequestException('Change at least one setting.');
    await this.prisma.workspaceAiPolicy.upsert({ where: { workspaceId }, create: { workspaceId, ...defaults, ...data, updatedById: userId }, update: { ...data, updatedById: userId } });
    await this.prisma.workspaceActivity.create({ data: { workspaceId, actorId: userId, entityType: 'WORKSPACE', entityId: workspaceId, message: `changed the AI action policy (${Object.entries(data).map(([key, value]) => `${key} ${value ? 'on' : 'off'}`).join(', ')})` } });
    return this.getPolicy(identity, workspaceId);
  }

  /** Called when AVEN Intelligence proposes a change: records it with the exact fields it would change. */
  async recordProposal(input: { id: string; workspaceId: string; initiator: string; proposedById: string; conversationId: string; tool: string; summary: string; toolInput: Record<string, unknown> }) {
    let before: Record<string, unknown> | null = null; let targetType: string | null = null; let targetId: string | null = null; let after = input.toolInput;
    if (input.tool === 'update_task') {
      const { taskId, ...changes } = input.toolInput;
      const task = await this.prisma.task.findFirst({ where: { id: taskId as string, workspaceId: input.workspaceId } });
      if (task) { before = snapshot(task as unknown as Record<string, unknown>, changes); after = changes; targetType = 'TASK'; targetId = task.id; }
    }
    await this.prisma.actionRecord.create({ data: { id: input.id, workspaceId: input.workspaceId, source: 'AI', initiator: input.initiator.slice(0, 120), proposedById: input.proposedById, conversationId: input.conversationId, tool: input.tool, summary: input.summary.slice(0, 300), targetType, targetId, before: (before ?? undefined) as Prisma.InputJsonValue | undefined, after: after as Prisma.InputJsonValue, status: 'PROPOSED', reversible: ['create_task', 'create_event', 'create_document', 'update_task'].includes(input.tool) } });
  }

  /** Before applying: the policy still allows it, and an update would not overwrite a change made after it was proposed. */
  async checkBeforeApply(workspaceId: string, actionId: string) {
    if (!(await this.policyFor(workspaceId)).allowProposals) throw new ForbiddenException('This workspace’s AI policy no longer allows AI changes, so this proposal cannot be applied.');
    const record = await this.prisma.actionRecord.findFirst({ where: { id: actionId, workspaceId } });
    if (record?.tool === 'update_task' && record.targetId && record.before) {
      const task = await this.prisma.task.findFirst({ where: { id: record.targetId, workspaceId } });
      if (!task) throw new NotFoundException('The task no longer exists.');
      if (!unchanged(task as unknown as Record<string, unknown>, record.before as Record<string, unknown>)) throw new ConflictException('The task changed after this was proposed, so applying it could overwrite someone’s edit. Ask AVEN Intelligence again for a fresh proposal.');
    }
  }

  async recordOutcome(workspaceId: string, actionId: string, outcome: { status: 'APPLIED' | 'REJECTED' | 'FAILED' | 'DEFERRED'; decidedById: string; result?: { id: string }; error?: string; tool: string }) {
    const record = await this.prisma.actionRecord.findFirst({ where: { id: actionId, workspaceId } });
    if (!record) return;
    await this.prisma.actionRecord.update({ where: { id: actionId }, data: { status: outcome.status, decidedById: outcome.decidedById, decidedAt: new Date(), ...(outcome.status === 'APPLIED' ? { appliedAt: new Date(), ...(outcome.result ? { targetId: outcome.result.id, targetType: record.targetType ?? ({ create_task: 'TASK', create_event: 'EVENT', create_document: 'DOCUMENT' } as Record<string, string>)[outcome.tool] ?? null } : {}) } : {}), error: outcome.error?.slice(0, 300) ?? null } });
    if (outcome.status !== 'DEFERRED') await this.prisma.workspaceActivity.create({ data: { workspaceId, actorId: outcome.decidedById, entityType: 'AI_ACTION', entityId: actionId, message: `${outcome.status === 'APPLIED' ? 'approved' : outcome.status === 'REJECTED' ? 'rejected' : 'tried to apply'} an AVEN Intelligence proposal: ${record.summary.slice(0, 160)}${outcome.status === 'FAILED' ? ' (it failed)' : ''}` } });
  }

  async updateAfter(workspaceId: string, actionId: string, after: Record<string, unknown>) {
    await this.prisma.actionRecord.updateMany({ where: { id: actionId, workspaceId, status: { in: ['PROPOSED', 'DEFERRED'] } }, data: { after: after as Prisma.InputJsonValue } });
  }

  /** Approvals: everyone sees their own; owners and administrators see the workspace's. Items about team-only work the reader is outside are left out. */
  async list(identity: AuthenticatedIdentity, workspaceId: string, input: { status?: string }) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId);
    const role = (await this.prisma.workspaceMember.findUniqueOrThrow({ where: { workspaceId_userId: { workspaceId, userId } }, select: { role: true } })).role;
    const pending = input.status === 'pending';
    const rows = await this.prisma.actionRecord.findMany({ where: { workspaceId, ...(role === 'OWNER' || role === 'ADMINISTRATOR' ? {} : { proposedById: userId }), status: pending ? { in: ['PROPOSED', 'DEFERRED'] } : { notIn: ['PROPOSED', 'DEFERRED'] } }, orderBy: { createdAt: 'desc' }, take: 100 });
    const hidden = await hiddenLinksFor(this.prisma, workspaceId, userId);
    const names = new Map((await this.prisma.user.findMany({ where: { id: { in: [...new Set(rows.flatMap((row) => [row.proposedById, row.decidedById].filter((id): id is string => Boolean(id))))] } }, select: { id: true, displayName: true } })).map((user) => [user.id, user.displayName]));
    return rows.filter((row) => !(row.targetId && hidden.has(row.targetId)) && !(typeof (row.after as { projectId?: unknown }).projectId === 'string' && hidden.has((row.after as { projectId: string }).projectId)))
      .map((row) => ({ ...row, mine: row.proposedById === userId, proposedBy: names.get(row.proposedById) ?? null, decidedBy: row.decidedById ? names.get(row.decidedById) ?? null : null, canUndo: (row.proposedById === userId || role === 'OWNER' || role === 'ADMINISTRATOR') && row.status === 'APPLIED' && row.reversible && !row.undoneAt && Boolean(row.appliedAt) && Date.now() - row.appliedAt!.getTime() < undoWindowMs }));
  }

  /** Puts a proposal aside without deciding it. Only the person it was proposed to can decide it, because it runs with their access. */
  async defer(identity: AuthenticatedIdentity, workspaceId: string, actionId: string) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId, true);
    const record = await this.prisma.actionRecord.findFirst({ where: { id: actionId, workspaceId } });
    if (!record) throw new NotFoundException('Action not found.');
    if (record.proposedById !== userId) throw new ForbiddenException('Only the person it was proposed to can decide this.');
    if (record.status !== 'PROPOSED') throw new ConflictException('Only a proposal waiting for review can be deferred.');
    await this.prisma.actionRecord.update({ where: { id: actionId }, data: { status: 'DEFERRED' } });
    return { deferred: true };
  }

  /** Reverses exactly what this action did, and only if nobody has changed it since. Never deletes or overwrites later work. */
  async undo(identity: AuthenticatedIdentity, workspaceId: string, actionId: string) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId, true);
    const record = await this.prisma.actionRecord.findFirst({ where: { id: actionId, workspaceId } });
    if (!record) throw new NotFoundException('Action not found.');
    const role = (await this.prisma.workspaceMember.findUniqueOrThrow({ where: { workspaceId_userId: { workspaceId, userId } }, select: { role: true } })).role;
    if (record.proposedById !== userId && role !== 'OWNER' && role !== 'ADMINISTRATOR') throw new ForbiddenException('Only the person who approved it, or an administrator, can undo this.');
    if (record.status !== 'APPLIED' || !record.reversible || record.undoneAt || !record.appliedAt || !record.targetId) throw new ConflictException('This action cannot be undone.');
    if (Date.now() - record.appliedAt.getTime() > undoWindowMs) throw new ConflictException('Actions can be undone for 7 days.');
    const grace = record.appliedAt.getTime() + 5_000;
    const untouched = (updatedAt: Date) => updatedAt.getTime() <= grace;
    const edited = () => new ConflictException('It has been changed since, so undoing could lose someone’s work. Change it by hand instead.');
    if (record.tool === 'create_task') { const task = await this.prisma.task.findFirst({ where: { id: record.targetId, workspaceId }, select: { updatedAt: true } }); if (task) { if (!untouched(task.updatedAt)) throw edited(); await this.productivity.deleteTask(identity, workspaceId, record.targetId); } }
    else if (record.tool === 'create_event') { const event = await this.prisma.calendarEvent.findFirst({ where: { id: record.targetId, workspaceId }, select: { updatedAt: true } }); if (event) { if (!untouched(event.updatedAt)) throw edited(); await this.productivity.deleteCalendarEvent(identity, workspaceId, record.targetId); } }
    else if (record.tool === 'create_document') { const document = await this.prisma.document.findFirst({ where: { id: record.targetId, workspaceId }, select: { updatedAt: true } }); if (document) { if (!untouched(document.updatedAt)) throw edited(); await this.productivity.deleteDocument(identity, workspaceId, record.targetId); } }
    else if (record.tool === 'update_task') {
      const task = await this.prisma.task.findFirst({ where: { id: record.targetId, workspaceId } });
      if (!task) throw new NotFoundException('The task no longer exists.');
      if (!unchanged(task as unknown as Record<string, unknown>, record.after as Record<string, unknown>)) throw edited();
      await this.productivity.updateTask(identity, workspaceId, record.targetId, record.before);
    } else throw new ConflictException('This action cannot be undone.');
    await this.prisma.actionRecord.update({ where: { id: actionId }, data: { status: 'UNDONE', undoneAt: new Date() } });
    await this.prisma.workspaceActivity.create({ data: { workspaceId, actorId: userId, entityType: 'AI_ACTION', entityId: actionId, message: `undid an AVEN Intelligence change: ${record.summary.slice(0, 180)}` } });
    return { undone: true };
  }
}
