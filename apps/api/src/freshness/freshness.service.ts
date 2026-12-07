import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { requireWorkspaceMember } from '../auth/workspace-access.js';
import { PrismaService } from '../database/prisma.service.js';
import { hiddenLinksFor, viewerOf, visibleProjectWhere, visibleTaskWhere } from '../productivity/project-rules.js';
import { serverText } from '../email/server-text.js';
import { conflictWith, freshnessOf, needsReminder, type Signal } from './freshness-rules.js';

type Item = { id: string; title: string; content: string; createdAt: Date; updatedAt: Date; reviewedAt: Date | null; reviewEveryDays: number | null; supersededById: string | null; stewardId: string | null; reviewedById: string | null; projectId: string | null; documentId: string | null; taskId: string | null };
const cadences = [30, 60, 90, 180, 365];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const select = { id: true, title: true, content: true, createdAt: true, updatedAt: true, reviewedAt: true, reviewEveryDays: true, supersededById: true, stewardId: true, reviewedById: true, projectId: true, documentId: true, taskId: true } as const;

/** Knowledge freshness: review cadence, stewardship, supersession and signals that something an item relies on changed since it was last checked. */
@Injectable()
export class FreshnessService {
  constructor(private readonly prisma: PrismaService) {}

  /** Everything that needs a look: overdue or due soon, superseded, or with a signal. Each comes with why. */
  async review(identity: AuthenticatedIdentity, workspaceId: string) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId);
    // shortcut: checks the 500 most recently updated items, page this if a workspace keeps far more knowledge.
    const items = await this.prisma.knowledgeItem.findMany({ where: { workspaceId, archivedAt: null, ...visibleTaskWhere(await viewerOf(this.prisma, workspaceId, userId)) }, orderBy: { updatedAt: 'desc' }, take: 500, select });
    const signals = await this.signalsFor(workspaceId, userId, items, items);
    const names = await this.names([...new Set(items.flatMap((item) => [item.stewardId, item.reviewedById]).filter((id): id is string => Boolean(id)))]);
    const now = new Date();
    return items.map((item) => this.view(item, now, signals.get(item.id) ?? [], names, items))
      .filter((item) => item.freshness.state === 'OVERDUE' || item.freshness.state === 'DUE_SOON' || item.freshness.state === 'SUPERSEDED' || item.signals.length)
      .sort((a, b) => rank(a.freshness.state) - rank(b.freshness.state) || b.signals.length - a.signals.length);
  }

  async detail(identity: AuthenticatedIdentity, workspaceId: string, itemId: string) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId);
    const item = await this.prisma.knowledgeItem.findFirst({ where: { id: itemId, workspaceId }, select });
    if (!item) throw new NotFoundException('Knowledge item not found in this workspace.');
    const others = await this.prisma.knowledgeItem.findMany({ where: { workspaceId, archivedAt: null, id: { not: itemId }, ...visibleTaskWhere(await viewerOf(this.prisma, workspaceId, userId)) }, orderBy: { updatedAt: 'desc' }, take: 500, select });
    const signals = await this.signalsFor(workspaceId, userId, [item], [item, ...others]);
    return this.view(item, new Date(), signals.get(item.id) ?? [], await this.names([item.stewardId, item.reviewedById].filter((id): id is string => Boolean(id))), others);
  }

  async setStewardship(identity: AuthenticatedIdentity, workspaceId: string, itemId: string, input: unknown) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId, true);
    const body = input && typeof input === 'object' && !Array.isArray(input) ? input as Record<string, unknown> : {};
    const data: { stewardId?: string | null; reviewEveryDays?: number | null } = {};
    if ('stewardId' in body) {
      if (body.stewardId === null) data.stewardId = null;
      else if (typeof body.stewardId === 'string' && uuid.test(body.stewardId) && await this.prisma.workspaceMember.findFirst({ where: { workspaceId, userId: body.stewardId, role: { not: 'GUEST' } } })) data.stewardId = body.stewardId;
      else throw new BadRequestException('The steward must be a member of this workspace (not a guest).');
    }
    if ('reviewEveryDays' in body) {
      if (body.reviewEveryDays === null || cadences.includes(body.reviewEveryDays as number)) data.reviewEveryDays = body.reviewEveryDays as number | null;
      else throw new BadRequestException(`Review every ${cadences.join(', ')} days, or never.`);
    }
    if (!Object.keys(data).length) throw new BadRequestException('Set a steward or a review cadence.');
    const item = await this.item(workspaceId, itemId);
    await this.prisma.knowledgeItem.update({ where: { id: item.id }, data });
    await this.activity(workspaceId, userId, item.id, `set who looks after Knowledge item “${item.title}” and how often it is reviewed`);
    return this.detail(identity, workspaceId, itemId);
  }

  /** A person confirms the item is still right. Clears every signal raised before now. */
  async markReviewed(identity: AuthenticatedIdentity, workspaceId: string, itemId: string) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId, true);
    const item = await this.item(workspaceId, itemId);
    // updatedAt is left alone, so a review is not mistaken for an edit.
    await this.prisma.$executeRaw`UPDATE knowledge_items SET "reviewedAt" = now(), "reviewedById" = ${userId}::uuid WHERE id = ${item.id}::uuid`;
    await this.activity(workspaceId, userId, item.id, `confirmed Knowledge item “${item.title}” is still current`);
    return this.detail(identity, workspaceId, itemId);
  }

  async supersede(identity: AuthenticatedIdentity, workspaceId: string, itemId: string, input: unknown) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId, true);
    const by = input && typeof input === 'object' && !Array.isArray(input) ? (input as { byId?: unknown }).byId : undefined;
    const item = await this.item(workspaceId, itemId);
    if (by !== null && (typeof by !== 'string' || !uuid.test(by) || by === itemId)) throw new BadRequestException('Choose the item that replaces this one.');
    const replacement = by ? await this.prisma.knowledgeItem.findFirst({ where: { id: by, workspaceId, archivedAt: null }, select: { id: true, title: true, supersededById: true } }) : null;
    if (by && !replacement) throw new NotFoundException('The replacing item was not found in this workspace.');
    if (replacement?.supersededById === itemId) throw new BadRequestException('Those two items would replace each other.');
    await this.prisma.knowledgeItem.update({ where: { id: item.id }, data: { supersededById: replacement?.id ?? null } });
    await this.activity(workspaceId, userId, item.id, replacement ? `marked Knowledge item “${item.title}” as replaced by “${replacement.title}”` : `marked Knowledge item “${item.title}” as no longer replaced`);
    return this.detail(identity, workspaceId, itemId);
  }

  /** Freshness for knowledge items found by search, for AVEN Intelligence to say how current its sources are. */
  /**
   * Tells each steward about items due or overdue, once per review cycle, through the normal notification path (so email and push settings apply).
   * Skips a steward who is gone, a guest, or who may not see the item's team-only project. Returns how many reminders were sent.
   */
  async remindDue(now = new Date()): Promise<number> {
    const items = await this.prisma.knowledgeItem.findMany({ where: { archivedAt: null, supersededById: null, stewardId: { not: null }, reviewEveryDays: { not: null } }, orderBy: { updatedAt: 'desc' }, take: 1000, select: { ...select, workspaceId: true, reviewRemindedAt: true } });
    let sent = 0;
    for (const item of items) {
      if (!needsReminder(item, now) || !item.stewardId) continue;
      const member = await this.prisma.workspaceMember.findFirst({ where: { workspaceId: item.workspaceId, userId: item.stewardId, role: { not: 'GUEST' } }, select: { role: true } });
      if (!member) continue;
      if (item.projectId && !await this.prisma.project.findFirst({ where: { id: item.projectId, ...visibleProjectWhere({ userId: item.stewardId, role: member.role }) }, select: { id: true } })) continue;
      // The claim comes first, so two servers running at once cannot both send.
      const claim = await this.prisma.knowledgeItem.updateMany({ where: { id: item.id, reviewRemindedAt: item.reviewRemindedAt }, data: { reviewRemindedAt: now } });
      if (!claim.count) continue;
      const state = freshnessOf(item, now);
      const language = (await this.prisma.user.findUnique({ where: { id: item.stewardId }, select: { language: true } }))?.language;
      const words = serverText(language);
      const message = (state.state === 'OVERDUE' ? words.reminderOverdue : words.reminderDue)(item.title.slice(0, 120), state.dueOn);
      const activity = await this.prisma.workspaceActivity.create({ data: { workspaceId: item.workspaceId, actorId: item.stewardId, entityType: 'KNOWLEDGE', entityId: item.id, message, recipientScoped: true } });
      await this.prisma.activityReceipt.create({ data: { activityId: activity.id, userId: item.stewardId, isNotificationTarget: true } });
      sent += 1;
    }
    return sent;
  }

  async notesFor(workspaceId: string, ids: string[]): Promise<Map<string, string>> {
    if (!ids.length) return new Map();
    const items = await this.prisma.knowledgeItem.findMany({ where: { workspaceId, id: { in: ids } }, select });
    const now = new Date();
    return new Map(items.flatMap((item) => {
      const { state, dueOn } = freshnessOf(item, now);
      const note = state === 'SUPERSEDED' ? 'Replaced by a newer item: prefer the newer one.' : state === 'OVERDUE' ? `Review overdue since ${dueOn}: it may be out of date.` : item.reviewedAt ? `Last confirmed current on ${item.reviewedAt.toISOString().slice(0, 10)}.` : null;
      return note ? [[item.id, note] as const] : [];
    }));
  }

  private view(item: Item, now: Date, signals: Signal[], names: Map<string, string>, all: Pick<Item, 'id' | 'title'>[]) {
    const replacement = item.supersededById ? all.find((other) => other.id === item.supersededById) : null;
    return { id: item.id, title: item.title, freshness: freshnessOf(item, now), reviewEveryDays: item.reviewEveryDays, reviewedAt: item.reviewedAt, reviewedBy: item.reviewedById ? names.get(item.reviewedById) ?? null : null, steward: item.stewardId ? { id: item.stewardId, name: names.get(item.stewardId) ?? null } : null, supersededBy: item.supersededById ? { id: item.supersededById, title: replacement?.title ?? null } : null, signals };
  }

  private async signalsFor(workspaceId: string, userId: string, items: Item[], pool: Item[]): Promise<Map<string, Signal[]>> {
    const hidden = await hiddenLinksFor(this.prisma, workspaceId, userId);
    const ids = (key: 'projectId' | 'documentId' | 'taskId') => [...new Set(items.map((item) => item[key]).filter((id): id is string => Boolean(id) && !hidden.has(id!)))];
    const [documents, tasks, projects, members] = await Promise.all([
      this.prisma.document.findMany({ where: { workspaceId, id: { in: ids('documentId') } }, select: { id: true, title: true, updatedAt: true } }),
      this.prisma.task.findMany({ where: { workspaceId, id: { in: ids('taskId') } }, select: { id: true, title: true, status: true, completedAt: true, updatedAt: true } }),
      this.prisma.project.findMany({ where: { workspaceId, id: { in: ids('projectId') } }, select: { id: true, name: true, status: true, updatedAt: true } }),
      this.prisma.workspaceMember.findMany({ where: { workspaceId }, select: { userId: true } }),
    ]);
    const links = await this.prisma.decisionLink.findMany({ where: { decision: { workspaceId, status: { in: ['ACTIVE', 'SUPERSEDED'] } }, OR: [{ targetType: 'PROJECT', targetId: { in: projects.map((row) => row.id) } }, { targetType: 'DOCUMENT', targetId: { in: documents.map((row) => row.id) } }, { targetType: 'TASK', targetId: { in: tasks.map((row) => row.id) } }] }, select: { targetId: true, decision: { select: { id: true, title: true, status: true, updatedAt: true } } } });
    const memberIds = new Set(members.map((row) => row.userId));
    const day = (date: Date) => date.toISOString().slice(0, 10);
    const result = new Map<string, Signal[]>();
    for (const item of items) {
      const since = item.reviewedAt ?? item.updatedAt; const found: Signal[] = [];
      const document = documents.find((row) => row.id === item.documentId);
      if (document && document.updatedAt > since) found.push({ kind: 'SOURCE_CHANGED', text: `The linked document “${document.title}” changed on ${day(document.updatedAt)}, after this was last ${item.reviewedAt ? 'reviewed' : 'edited'}.`, objects: [{ type: 'DOCUMENT', id: document.id, title: document.title, href: `/workspace/documents/${document.id}` }] });
      const task = tasks.find((row) => row.id === item.taskId);
      if (task && (task.status === 'COMPLETED' || task.status === 'CANCELLED') && (task.completedAt ?? task.updatedAt) > since) found.push({ kind: 'WORK_CLOSED', text: `The linked task “${task.title}” was ${task.status === 'COMPLETED' ? 'completed' : 'cancelled'} on ${day(task.completedAt ?? task.updatedAt)}.`, objects: [{ type: 'TASK', id: task.id, title: task.title, href: `/workspace/tasks/${task.id}` }] });
      const project = projects.find((row) => row.id === item.projectId);
      if (project && (project.status === 'COMPLETED' || project.status === 'ARCHIVED') && project.updatedAt > since) found.push({ kind: 'WORK_CLOSED', text: `The linked project “${project.name}” is ${project.status.toLowerCase()}.`, objects: [{ type: 'PROJECT', id: project.id, title: project.name, href: `/workspace/projects/${project.id}` }] });
      for (const link of links.filter((row) => [item.projectId, item.documentId, item.taskId].includes(row.targetId) && row.decision.updatedAt > since).slice(0, 3)) found.push({ kind: 'DECISION_CHANGED', text: `The decision “${link.decision.title}” about linked work was ${link.decision.status === 'SUPERSEDED' ? 'superseded' : 'recorded or changed'} on ${day(link.decision.updatedAt)}.`, objects: [{ type: 'DECISION', id: link.decision.id, title: link.decision.title, href: `/workspace/decisions/${link.decision.id}` }] });
      if (item.stewardId && !memberIds.has(item.stewardId)) found.push({ kind: 'STEWARD_GONE', text: 'Its steward is no longer in this workspace, so nobody is looking after it.', objects: [] });
      if (!item.supersededById) { const conflict = conflictWith(item, pool.filter((other) => !other.supersededById && other.supersededById !== item.id)); if (conflict) found.push(conflict); }
      if (found.length) result.set(item.id, found);
    }
    return result;
  }

  private async item(workspaceId: string, itemId: string) {
    const item = await this.prisma.knowledgeItem.findFirst({ where: { id: itemId, workspaceId }, select: { id: true, title: true } });
    if (!item) throw new NotFoundException('Knowledge item not found in this workspace.');
    return item;
  }
  private async names(ids: string[]) { return new Map((await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, displayName: true } })).map((user) => [user.id, user.displayName])); }
  private activity(workspaceId: string, actorId: string, entityId: string, message: string) { return this.prisma.workspaceActivity.create({ data: { workspaceId, actorId, entityType: 'KNOWLEDGE', entityId, message } }); }
}

const rank = (state: string) => ({ OVERDUE: 0, SUPERSEDED: 1, DUE_SOON: 2, UNREVIEWED: 3, REVIEWED: 4 } as Record<string, number>)[state] ?? 5;
