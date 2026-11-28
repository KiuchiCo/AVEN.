import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { requireWorkspaceMember } from '../auth/workspace-access.js';
import { PrismaService } from '../database/prisma.service.js';
import { DecisionsService } from '../decisions/decisions.service.js';
import { similarity } from '../meetings/meeting-rules.js';
import { ProductivityService } from '../productivity/productivity.service.js';
import { hiddenLinksFor } from '../productivity/project-rules.js';
import { classify, parseCapture, type Suggestion } from './capture-rules.js';

type HistoryEntry = { at: string; actor: string; action: string };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Intake and triage. Items are scoped to the workspace on the server and to projects the reader may see. Routing creates the canonical task or
 * decision through the normal services (with their checks) and records the source; duplicates are only ever suggested, never merged.
 */
@Injectable()
export class CaptureService {
  constructor(private readonly prisma: PrismaService, private readonly productivity: ProductivityService, private readonly decisions: DecisionsService) {}

  /** Used by members (quick capture, intake form) and, through the external space, by invited guests (channel PORTAL). */
  async capture(workspaceId: string, by: { userId: string | null; name?: string | null; email?: string | null; actorLabel: string }, input: unknown, forced?: { channel: 'PORTAL'; projectId: string }) {
    const parsed = parseCapture(input);
    const channel = forced?.channel ?? (parsed.channel === 'PORTAL' ? 'QUICK' : parsed.channel);
    const projectId = forced?.projectId ?? parsed.projectId;
    if (parsed.idempotencyKey) {
      const existing = await this.prisma.captureItem.findUnique({ where: { workspaceId_idempotencyKey: { workspaceId, idempotencyKey: parsed.idempotencyKey } } });
      if (existing) return existing; // a retry of the same submission: no second item, no second notification
    }
    const [projects, members] = await Promise.all([
      this.prisma.project.findMany({ where: { workspaceId, visibility: 'WORKSPACE' }, select: { id: true, name: true }, take: 500 }),
      this.prisma.workspaceMember.findMany({ where: { workspaceId, role: { not: 'GUEST' } }, select: { userId: true, user: { select: { displayName: true } } } }),
    ]);
    const suggestion = classify(`${parsed.title}\n${parsed.content}`, { today: new Date(), projects, members: members.map((member) => ({ userId: member.userId, displayName: member.user.displayName })), projectId });
    suggestion.title = parsed.title;
    const history: HistoryEntry[] = [{ at: new Date().toISOString(), actor: by.actorLabel, action: `captured via ${channel.toLowerCase()}` }];
    try {
      return await this.prisma.captureItem.create({ data: { workspaceId, channel, title: parsed.title, content: parsed.content, projectId, submitterId: by.userId, submitterName: by.name ?? null, submitterEmail: by.email ?? null, suggestion: suggestion as unknown as Prisma.InputJsonValue, history: history as unknown as Prisma.InputJsonValue, idempotencyKey: parsed.idempotencyKey } });
    } catch (error) {
      if (parsed.idempotencyKey && (error as { code?: string }).code === 'P2002') return this.prisma.captureItem.findUniqueOrThrow({ where: { workspaceId_idempotencyKey: { workspaceId, idempotencyKey: parsed.idempotencyKey } } });
      throw error;
    }
  }

  async create(identity: AuthenticatedIdentity, workspaceId: string, input: unknown) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId, true);
    const parsed = parseCapture(input);
    if (parsed.projectId) {
      const hidden = await hiddenLinksFor(this.prisma, workspaceId, userId);
      if (hidden.has(parsed.projectId) || !await this.prisma.project.findFirst({ where: { id: parsed.projectId, workspaceId }, select: { id: true } })) throw new NotFoundException('Project not found in this workspace.');
    }
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { displayName: true } });
    const item = await this.capture(workspaceId, { userId, actorLabel: user.displayName }, input);
    await this.prisma.workspaceActivity.create({ data: { workspaceId, actorId: userId, entityType: 'CAPTURE', entityId: item.id, message: `captured “${item.title.slice(0, 160)}”` } });
    return this.get(identity, workspaceId, item.id);
  }

  async list(identity: AuthenticatedIdentity, workspaceId: string, input: { status?: string; q?: string; mine?: string }) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId);
    if (input.status && !['NEW', 'ROUTED', 'DISMISSED'].includes(input.status)) throw new BadRequestException('Unknown status.');
    const query = input.q?.trim();
    const rows = await this.prisma.captureItem.findMany({
      where: { workspaceId, ...(input.status ? { status: input.status } : {}), ...(input.mine === 'true' ? { assigneeId: userId } : {}), ...(query ? { OR: [{ title: { contains: query, mode: 'insensitive' } }, { content: { contains: query, mode: 'insensitive' } }] } : {}) },
      orderBy: { createdAt: 'desc' }, take: 200,
    });
    const hidden = await hiddenLinksFor(this.prisma, workspaceId, userId);
    return rows.filter((row) => !(row.projectId && hidden.has(row.projectId)));
  }

  async get(identity: AuthenticatedIdentity, workspaceId: string, itemId: string) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId);
    const item = await this.prisma.captureItem.findFirst({ where: { id: itemId, workspaceId } });
    const hidden = await hiddenLinksFor(this.prisma, workspaceId, userId);
    if (!item || (item.projectId && hidden.has(item.projectId))) throw new NotFoundException('Captured item not found in this workspace.');
    // Possible duplicates: open tasks and other new captures with similar wording. Suggestions only.
    const [tasks, captures] = await Promise.all([
      this.prisma.task.findMany({ where: { workspaceId, status: { notIn: ['COMPLETED', 'CANCELLED'] } }, orderBy: { updatedAt: 'desc' }, take: 2000, select: { id: true, title: true, projectId: true } }),
      this.prisma.captureItem.findMany({ where: { workspaceId, status: 'NEW', id: { not: item.id } }, take: 500, select: { id: true, title: true, projectId: true } }),
    ]);
    const duplicates = [
      ...tasks.filter((task) => !hidden.has(task.id) && !(task.projectId && hidden.has(task.projectId))).map((task) => ({ type: 'TASK' as const, id: task.id, title: task.title, score: similarity(item.title, task.title), href: `/workspace/tasks/${task.id}` })),
      ...captures.filter((other) => !(other.projectId && hidden.has(other.projectId))).map((other) => ({ type: 'CAPTURE' as const, id: other.id, title: other.title, score: similarity(item.title, other.title), href: `/workspace/intake?item=${other.id}` })),
    ].filter((candidate) => candidate.score >= 0.5).sort((a, b) => b.score - a.score).slice(0, 4)
      .map(({ score, ...candidate }) => ({ ...candidate, why: `${Math.round(score * 100)}% of the words match.` }));
    const project = item.projectId ? await this.prisma.project.findFirst({ where: { id: item.projectId, workspaceId }, select: { id: true, name: true } }) : null;
    return { ...item, project, duplicates };
  }

  /** Triage: who looks after it. */
  async assign(identity: AuthenticatedIdentity, workspaceId: string, itemId: string, input: unknown) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId, true);
    const item = await this.get(identity, workspaceId, itemId);
    const assigneeId = (input as { assigneeId?: unknown } | null)?.assigneeId ?? null;
    if (assigneeId !== null && (typeof assigneeId !== 'string' || !uuid.test(assigneeId) || !await this.prisma.workspaceMember.findUnique({ where: { workspaceId_userId: { workspaceId, userId: assigneeId } }, select: { role: true } }))) throw new BadRequestException('Choose a member of this workspace.');
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { displayName: true } });
    await this.prisma.captureItem.update({ where: { id: itemId }, data: { assigneeId: assigneeId as string | null, history: [...(item.history as HistoryEntry[]), { at: new Date().toISOString(), actor: actor.displayName, action: assigneeId ? 'assigned for triage' : 'left unassigned' }] as unknown as Prisma.InputJsonValue } });
    return this.get(identity, workspaceId, itemId);
  }

  /** Route to a new task or decision (with the person's edits), link to an existing task, or dismiss. Recorded in the item's history. */
  async route(identity: AuthenticatedIdentity, workspaceId: string, itemId: string, input: unknown) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId, true);
    const item = await this.get(identity, workspaceId, itemId);
    if (item.status === 'ROUTED') throw new ConflictException('This item has already been routed.');
    const body = input && typeof input === 'object' && !Array.isArray(input) ? input as Record<string, unknown> : {};
    const suggestion = item.suggestion as unknown as Suggestion;
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { displayName: true } });
    let routedType: string | null = null; let routedId: string | null = null; let action: string; let status = 'ROUTED';
    if (body.as === 'DISMISS') { status = 'DISMISSED'; action = 'dismissed'; }
    else if (body.as === 'REOPEN') { status = 'NEW'; action = 'reopened'; }
    else if (body.as === 'LINK') {
      const taskId = typeof body.taskId === 'string' && uuid.test(body.taskId) ? body.taskId : '';
      const hidden = await hiddenLinksFor(this.prisma, workspaceId, userId);
      const task = taskId ? await this.prisma.task.findFirst({ where: { id: taskId, workspaceId }, select: { id: true, title: true, projectId: true } }) : null;
      if (!task || hidden.has(task.id) || (task.projectId && hidden.has(task.projectId))) throw new NotFoundException('Task not found in this workspace.');
      routedType = 'TASK'; routedId = task.id; action = `linked to the existing task “${task.title.slice(0, 120)}”`;
    } else if (body.as === 'TASK') {
      const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : item.title;
      const task = await this.productivity.createTask(identity, workspaceId, { title, description: item.content.slice(0, 5000), projectId: body.projectId === undefined ? suggestion.projectId : body.projectId, assigneeId: body.ownerId === undefined ? suggestion.ownerId : body.ownerId, priority: body.priority ?? suggestion.priority, dueAt: body.dueAt === undefined ? suggestion.dueAt : body.dueAt }) as { id: string };
      await this.prisma.task.update({ where: { id: task.id }, data: { sourceType: 'CAPTURE', sourceId: item.id } });
      routedType = 'TASK'; routedId = task.id; action = 'routed to a new task';
    } else if (body.as === 'DECISION') {
      const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : item.title;
      const decision = await this.decisions.create(identity, workspaceId, { title, details: item.content, status: 'PROPOSED', sourceType: 'CAPTURE', sourceId: item.id, sourceLabel: item.title, links: item.projectId ? [{ targetType: 'PROJECT', targetId: item.projectId, relation: 'DECIDES' }] : [] });
      routedType = 'DECISION'; routedId = decision.id; action = 'routed to a proposed decision';
    } else throw new BadRequestException('Choose task, decision, link or dismiss.');
    await this.prisma.captureItem.update({ where: { id: itemId }, data: { status, routedType, routedId, history: [...(item.history as HistoryEntry[]), { at: new Date().toISOString(), actor: actor.displayName, action }] as unknown as Prisma.InputJsonValue } });
    await this.prisma.workspaceActivity.create({ data: { workspaceId, actorId: userId, entityType: 'CAPTURE', entityId: itemId, message: `${action}: “${item.title.slice(0, 120)}”` } });
    return this.get(identity, workspaceId, itemId);
  }
}
