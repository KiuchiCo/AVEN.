import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { memberContext, type MemberContext } from '../auth/member-context.js';
import { body, bool, id, int, onlyKeys, pick, text } from '../common/parse.js';
import { PrismaService } from '../database/prisma.service.js';
import { GraphService } from '../graph/graph.service.js';
import { MemoryService } from '../memory/memory.service.js';
import { ProductivityService } from '../productivity/productivity.service.js';
import { visibleTaskWhere } from '../productivity/project-rules.js';
import { SystemEventsService } from '../systems/system-events.service.js';
import { focusStats, outcomes } from './focus-rules.js';

/** Focus sessions: a timer on a task with its context (related documents, Knowledge, decisions and remembered notes), notes, an outcome and history. */
@Injectable()
export class FocusService {
  constructor(private readonly prisma: PrismaService, private readonly graph: GraphService, private readonly memory: MemoryService, private readonly productivity: ProductivityService, private readonly events: SystemEventsService) {}

  private async open(ctx: MemberContext) {
    return this.prisma.focusSession.findFirst({ where: { workspaceId: ctx.workspaceId, userId: ctx.userId, endedAt: null }, include: { task: { select: { id: true, title: true, status: true, dueAt: true, projectId: true, description: true } } } });
  }

  /** The running session (if any) with its context, read with the person's own permissions. */
  async current(identity: AuthenticatedIdentity, workspaceId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    const session = await this.open(ctx);
    if (!session) return { session: null, context: null };
    let context: unknown = null;
    if (session.task && !ctx.hidden.has(session.task.id)) {
      const near = await this.graph.neighbours(ctx, 'TASK', session.task.id).catch(() => null);
      const related = near ? near.nodes.filter((node) => ['DOCUMENT', 'KNOWLEDGE', 'DECISION', 'TASK', 'MEETING', 'FILE'].includes(node.type)).slice(0, 12) : [];
      context = { related, remembered: await this.memory.recall(ctx, session.task.title, undefined, 4), checklist: await this.prisma.taskChecklistItem.findMany({ where: { taskId: session.task.id }, orderBy: { position: 'asc' }, take: 20, select: { id: true, title: true, completedAt: true } }).catch(() => []) };
    }
    return { session, context };
  }

  async start(identity: AuthenticatedIdentity, workspaceId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const data = body(input); onlyKeys(data, ['taskId', 'plannedMinutes']);
    const taskId = id(data.taskId, 'Task', false) ?? null;
    if (taskId && !await this.prisma.task.findFirst({ where: { id: taskId, workspaceId, ...visibleTaskWhere(ctx.viewer) }, select: { id: true } })) throw new NotFoundException('Task not found in this workspace.');
    try {
      const session = await this.prisma.focusSession.create({ data: { workspaceId, userId: ctx.userId, taskId, plannedMinutes: int(data.plannedMinutes, 'Planned minutes', 5, 240, 50) } });
      return session;
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') throw new ConflictException('You already have a focus session running. End it first.');
      throw error;
    }
  }

  async update(identity: AuthenticatedIdentity, workspaceId: string, sessionId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const session = await this.prisma.focusSession.findFirst({ where: { id: sessionId, workspaceId, userId: ctx.userId } });
    if (!session) throw new NotFoundException('Focus session not found.');
    const data = body(input); onlyKeys(data, ['notes', 'interruptions']);
    return this.prisma.focusSession.update({ where: { id: session.id }, data: { ...(data.notes !== undefined ? { notes: text(data.notes, 'Notes', 5000, false) ?? '' } : {}), ...(data.interruptions !== undefined ? { interruptions: int(data.interruptions, 'Interruptions', 0, 500) } : {}) } });
  }

  /** Ends the session, measures its length, and (only if asked) marks the task done through the normal task update. */
  async end(identity: AuthenticatedIdentity, workspaceId: string, sessionId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const session = await this.prisma.focusSession.findFirst({ where: { id: sessionId, workspaceId, userId: ctx.userId } });
    if (!session) throw new NotFoundException('Focus session not found.');
    if (session.endedAt) throw new ConflictException('This session has already ended.');
    const data = body(input); onlyKeys(data, ['outcome', 'notes', 'completeTask']);
    const outcome = pick(data.outcome, outcomes, 'Outcome', 'PROGRESS');
    const endedAt = new Date();
    const minutes = Math.min(600, Math.max(0, Math.round((endedAt.getTime() - session.startedAt.getTime()) / 60_000)));
    const ended = await this.prisma.focusSession.update({ where: { id: session.id }, data: { endedAt, minutes, outcome, ...(data.notes !== undefined ? { notes: text(data.notes, 'Notes', 5000, false) ?? '' } : {}) } });
    if (session.taskId && outcome === 'DONE' && bool(data.completeTask, 'Complete task', false)) await this.productivity.updateTask(identity, workspaceId, session.taskId, { status: 'COMPLETED' });
    await this.events.emit({ workspaceId, type: 'focus.ended', entityType: 'FOCUS', entityId: session.id, actorId: ctx.userId, data: { minutes, outcome, taskId: session.taskId } });
    return ended;
  }

  async history(identity: AuthenticatedIdentity, workspaceId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    return this.prisma.focusSession.findMany({ where: { workspaceId, userId: ctx.userId }, orderBy: { startedAt: 'desc' }, take: 60, include: { task: { select: { id: true, title: true } } } });
  }

  async stats(identity: AuthenticatedIdentity, workspaceId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    const since = new Date(Date.now() - 63 * 86_400_000);
    const [rows, user] = await Promise.all([
      this.prisma.focusSession.findMany({ where: { workspaceId, userId: ctx.userId, startedAt: { gte: since } }, select: { startedAt: true, endedAt: true, minutes: true, plannedMinutes: true, outcome: true, task: { select: { projectId: true, project: { select: { name: true } } } } } }),
      this.prisma.user.findUnique({ where: { id: ctx.userId }, select: { timeZone: true } }),
    ]);
    return focusStats(rows.map((row) => ({ ...row, projectId: row.task?.projectId && !ctx.hidden.has(row.task.projectId) ? row.task.projectId : null, projectName: row.task?.projectId && !ctx.hidden.has(row.task.projectId) ? row.task.project?.name ?? null : null })), new Date(), user?.timeZone ?? 'UTC');
  }
}
