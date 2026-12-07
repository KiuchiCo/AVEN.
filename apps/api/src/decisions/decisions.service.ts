import { ForbiddenException, BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { requireWorkspaceMember } from '../auth/workspace-access.js';
import { PrismaService } from '../database/prisma.service.js';
import { hiddenLinksFor } from '../productivity/project-rules.js';
import { decisionsVisibleTo } from './decision-visibility.js';
import { diffDecision, directReason, fingerprint, indirectReason, isMaterial, parseDecision, parseLink, type TargetType } from './decision-rules.js';
import { canMove, decisionConflicts, decisionStatuses, lifecycle } from './decision-rules.js';
import { similarity } from '../graph/graph-rules.js';

const include = {
  owner: { select: { id: true, displayName: true } },
  createdBy: { select: { id: true, displayName: true } },
  supersededBy: { select: { id: true, title: true, status: true } },
  supersedes: { select: { id: true, title: true, status: true } },
} as const;

type Target = { type: TargetType; id: string; title: string; href: string; projectId: string | null };

/**
 * Decisions and commitments, linked to the canonical work they affect. Every read and write is scoped to the workspace on the server;
 * links to team-only projects (and their tasks) the reader is outside are left out, never just hidden in the interface. A change never edits
 * linked work: it raises impact items a person accepts, dismisses or defers.
 */
@Injectable()
export class DecisionsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(identity: AuthenticatedIdentity, workspaceId: string, input: { q?: string; status?: string; targetType?: string; targetId?: string }) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId);
    const query = input.q?.trim();
    if (query && query.length > 100) throw new BadRequestException('Search must be 100 characters or fewer.');
    const statuses: readonly string[] = decisionStatuses;
    if (input.status && !statuses.includes(input.status)) throw new BadRequestException('Unknown status.');
    if (input.targetType && !['TASK', 'PROJECT', 'DOCUMENT', 'EVENT', 'DECISION'].includes(input.targetType)) throw new BadRequestException('Unknown target type.');
    // Asking which decisions touch a team-only project (or its task) you are outside would confirm it exists and what was decided about it.
    if (input.targetId && (await hiddenLinksFor(this.prisma, workspaceId, userId)).has(input.targetId)) return [];
    const where: Prisma.DecisionWhereInput = {
      workspaceId,
      AND: [await decisionsVisibleTo(this.prisma, workspaceId, userId)],
      ...(input.status ? { status: input.status as never } : {}),
      ...(query ? { OR: [{ title: { contains: query, mode: 'insensitive' } }, { details: { contains: query, mode: 'insensitive' } }] } : {}),
      ...(input.targetType && input.targetId ? { links: { some: { targetType: input.targetType as never, targetId: input.targetId } } } : {}),
    };
    const rows = await this.prisma.decision.findMany({ where, orderBy: { updatedAt: 'desc' }, take: 200, include: { ...include, _count: { select: { links: true, impacts: { where: { state: 'OPEN' } } } } } });
    return rows;
  }

  async get(identity: AuthenticatedIdentity, workspaceId: string, decisionId: string) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId);
    const decision = await this.prisma.decision.findFirst({ where: { id: decisionId, workspaceId, AND: [await decisionsVisibleTo(this.prisma, workspaceId, userId)] }, include: { ...include, links: { orderBy: { createdAt: 'asc' } }, revisions: { orderBy: { createdAt: 'desc' }, take: 100, include: { actor: { select: { displayName: true } } } }, impacts: { where: { state: { in: ['OPEN', 'DEFERRED'] } }, orderBy: { createdAt: 'desc' } } } });
    if (!decision) throw new NotFoundException('Decision not found in this workspace.');
    const hidden = await hiddenLinksFor(this.prisma, workspaceId, userId);
    const resolve = await this.resolver(workspaceId, hidden);
    const links = (await Promise.all(decision.links.map(async (link) => ({ ...link, target: await resolve(link.targetType as TargetType, link.targetId) })))).filter((link) => link.target);
    const impacts = (await Promise.all(decision.impacts.map(async (impact) => ({ ...impact, target: await resolve(impact.targetType as TargetType, impact.targetId) })))).filter((impact) => impact.target);
    const meeting = decision.sourceType === 'MEETING' && decision.sourceId ? await this.prisma.meetingRecord.findFirst({ where: { id: decision.sourceId, workspaceId }, select: { id: true, title: true, projectId: true } }) : null;
    const source = meeting ? (meeting.projectId && hidden.has(meeting.projectId) ? null : { type: 'MEETING', id: meeting.id, title: meeting.title, href: `/workspace/meetings/${meeting.id}`, projectId: meeting.projectId })
      : decision.sourceType && decision.sourceId ? await resolve(decision.sourceType as TargetType, decision.sourceId) : null;
    // Other decisions that link to this one (for example one that depends on it).
    const inbound = await this.prisma.decisionLink.findMany({ where: { workspaceId, targetType: 'DECISION', targetId: decision.id }, include: { decision: { select: { id: true, title: true, status: true } } } });
    return { ...decision, links, impacts, source, inbound: inbound.map((link) => ({ relation: link.relation, decision: link.decision })) };
  }

  async create(identity: AuthenticatedIdentity, workspaceId: string, input: unknown) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId, true);
    const data = parseDecision(input, true);
    await this.checkPeople(workspaceId, data.ownerId);
    const links = Array.isArray((input as { links?: unknown }).links) ? ((input as { links: unknown[] }).links).slice(0, 20).map(parseLink) : [];
    const hidden = await hiddenLinksFor(this.prisma, workspaceId, userId);
    for (const link of links) await this.checkTarget(workspaceId, link.targetType, link.targetId, hidden);
    if (data.sourceType && data.sourceId && ['TASK', 'PROJECT', 'DOCUMENT', 'EVENT'].includes(data.sourceType)) await this.checkTarget(workspaceId, data.sourceType as TargetType, data.sourceId, hidden);
    const decision = await this.prisma.$transaction(async (tx) => {
      const created = await tx.decision.create({ data: { workspaceId, createdById: userId, title: data.title!, details: data.details ?? '', rationale: data.rationale ?? null, kind: data.kind ?? 'DECISION', status: data.status ?? 'ACTIVE', options: data.options ?? [], risks: data.risks ?? [], ownerId: data.ownerId ?? null, decidedBy: data.decidedBy ?? null, decidedOn: data.decidedOn ?? null, reviewOn: data.reviewOn ?? null, sourceType: data.sourceType ?? null, sourceId: data.sourceId ?? null, sourceLabel: data.sourceLabel ?? null } });
      if (links.length) await tx.decisionLink.createMany({ data: links.map((link) => ({ ...link, workspaceId, decisionId: created.id, createdById: userId })), skipDuplicates: true });
      await tx.decisionRevision.create({ data: { workspaceId, decisionId: created.id, actorId: userId, changes: { created: { from: '—', to: created.title } } } });
      await tx.workspaceActivity.create({ data: { workspaceId, actorId: userId, entityType: 'DECISION', entityId: created.id, message: `recorded ${created.kind === 'COMMITMENT' ? 'a commitment' : 'a decision'}: “${created.title.slice(0, 160)}”` } });
      return created;
    });
    return this.get(identity, workspaceId, decision.id);
  }

  /** Saves a change, records it in the history, and (for a change that matters) raises impact items for linked work. Linked work itself is never edited. */
  async update(identity: AuthenticatedIdentity, workspaceId: string, decisionId: string, input: unknown) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId, true);
    const existing = await this.prisma.decision.findFirst({ where: { id: decisionId, workspaceId } });
    if (!existing) throw new NotFoundException('Decision not found in this workspace.');
    if (existing.status === 'SUPERSEDED') throw new ConflictException('This decision has been superseded. Change the decision that replaced it instead.');
    const parsed = parseDecision(input, false);
    await this.checkPeople(workspaceId, parsed.ownerId);
    const data: typeof parsed & { approvedById?: string; approvedAt?: Date; outcomeAt?: Date } = { ...parsed };
    if (data.status && data.status !== existing.status) {
      if (!canMove(existing.status, data.status)) throw new ConflictException(`A decision that is ${existing.status.toLowerCase().replace('_', ' ')} cannot become ${data.status.toLowerCase().replace('_', ' ')}.`);
      if (data.status === 'APPROVED') {
        const role = (await this.prisma.workspaceMember.findUniqueOrThrow({ where: { workspaceId_userId: { workspaceId, userId } }, select: { role: true } })).role;
        if (!['OWNER', 'ADMINISTRATOR', 'MANAGER'].includes(role) && existing.ownerId !== userId) throw new ForbiddenException('Only the decision’s owner, or an owner, administrator or manager, can approve it.');
        data.approvedById = userId; data.approvedAt = new Date();
      }
    }
    if (data.outcome !== undefined || data.outcomeStatus !== undefined) data.outcomeAt = new Date();
    const changes = diffDecision(existing as unknown as Record<string, unknown>, parsed);
    if (!Object.keys(changes).length) return this.get(identity, workspaceId, decisionId);
    await this.prisma.$transaction(async (tx) => {
      await tx.decision.update({ where: { id: decisionId }, data: data as Prisma.DecisionUpdateInput });
      const revision = await tx.decisionRevision.create({ data: { workspaceId, decisionId, actorId: userId, changes } });
      await tx.workspaceActivity.create({ data: { workspaceId, actorId: userId, entityType: 'DECISION', entityId: decisionId, message: `changed “${existing.title.slice(0, 120)}” (${Object.keys(changes).join(', ')})` } });
      if (isMaterial(changes)) await this.raiseImpacts(tx, workspaceId, decisionId, revision.id, changes);
    });
    return this.get(identity, workspaceId, decisionId);
  }

  /** Possible conflicts between live decisions, and decisions whose review date has passed without a recorded outcome. Nothing is changed. */
  async insights(identity: AuthenticatedIdentity, workspaceId: string) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId);
    const hidden = await hiddenLinksFor(this.prisma, workspaceId, userId);
    const live = await this.prisma.decision.findMany({ where: { workspaceId, status: { in: ['APPROVED', 'ACTIVE'] }, AND: [await decisionsVisibleTo(this.prisma, workspaceId, userId)] }, take: 300, select: { id: true, title: true, status: true, reviewOn: true, outcome: true, outcomeStatus: true, links: { select: { targetType: true, targetId: true, relation: true } } } });
    const visibleLinks = live.map((decision) => ({ ...decision, links: decision.links.filter((link) => !hidden.has(link.targetId)) }));
    const titles = new Map(live.map((decision) => [decision.id, decision.title]));
    const today = new Date();
    const outcomes = await this.prisma.decision.groupBy({ by: ['outcomeStatus'], where: { workspaceId, outcomeStatus: { not: null } }, _count: true });
    return {
      conflicts: decisionConflicts(visibleLinks, similarity).map((pair) => ({ ...pair, aTitle: titles.get(pair.a), bTitle: titles.get(pair.b) })),
      reviewDue: live.filter((decision) => decision.reviewOn && decision.reviewOn <= today && !decision.outcome).map((decision) => ({ id: decision.id, title: decision.title, reviewOn: decision.reviewOn })),
      outcomes: Object.fromEntries(outcomes.map((row) => [row.outcomeStatus, row._count])),
      lifecycle,
    };
  }

  /** Replaces a decision with a new one. The old one keeps its history and points to its replacement; linked work is offered for review. */
  async supersede(identity: AuthenticatedIdentity, workspaceId: string, decisionId: string, input: unknown) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId, true);
    const existing = await this.prisma.decision.findFirst({ where: { id: decisionId, workspaceId } });
    if (!existing) throw new NotFoundException('Decision not found in this workspace.');
    if (existing.status === 'SUPERSEDED') throw new ConflictException('This decision has already been superseded.');
    const data = parseDecision(input, true);
    const replacementId = await this.prisma.$transaction(async (tx) => {
      const replacement = await tx.decision.create({ data: { workspaceId, createdById: userId, title: data.title!, details: data.details ?? '', rationale: data.rationale ?? null, kind: existing.kind, status: 'ACTIVE', ownerId: data.ownerId ?? existing.ownerId, decidedBy: data.decidedBy ?? null, decidedOn: data.decidedOn ?? null, reviewOn: data.reviewOn ?? null, sourceType: 'DECISION' as never, sourceId: existing.id, sourceLabel: existing.title.slice(0, 200) } });
      await tx.decisionLink.create({ data: { workspaceId, decisionId: replacement.id, targetType: 'DECISION', targetId: existing.id, relation: 'SUPERSEDES', createdById: userId } });
      const changes = { status: { from: existing.status, to: 'SUPERSEDED' }, title: { from: existing.title, to: `replaced by “${replacement.title}”` } };
      await tx.decision.update({ where: { id: existing.id }, data: { status: 'SUPERSEDED', supersededById: replacement.id } });
      const revision = await tx.decisionRevision.create({ data: { workspaceId, decisionId: existing.id, actorId: userId, changes } });
      await tx.decisionRevision.create({ data: { workspaceId, decisionId: replacement.id, actorId: userId, changes: { created: { from: '—', to: `replaces “${existing.title}”` } } } });
      await tx.workspaceActivity.create({ data: { workspaceId, actorId: userId, entityType: 'DECISION', entityId: existing.id, message: `superseded “${existing.title.slice(0, 100)}” with “${replacement.title.slice(0, 100)}”` } });
      await this.raiseImpacts(tx, workspaceId, existing.id, revision.id, changes);
      return replacement.id;
    });
    return this.get(identity, workspaceId, replacementId);
  }

  async link(identity: AuthenticatedIdentity, workspaceId: string, decisionId: string, input: unknown) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId, true);
    const decision = await this.prisma.decision.findFirst({ where: { id: decisionId, workspaceId }, select: { id: true, title: true } });
    if (!decision) throw new NotFoundException('Decision not found in this workspace.');
    const link = parseLink(input);
    if (link.targetType === 'DECISION' && link.targetId === decisionId) throw new BadRequestException('A decision cannot link to itself.');
    await this.checkTarget(workspaceId, link.targetType, link.targetId, await hiddenLinksFor(this.prisma, workspaceId, userId));
    await this.prisma.decisionLink.upsert({ where: { decisionId_targetType_targetId_relation: { decisionId, targetType: link.targetType, targetId: link.targetId, relation: link.relation } }, create: { ...link, workspaceId, decisionId, createdById: userId }, update: { note: link.note } });
    await this.prisma.workspaceActivity.create({ data: { workspaceId, actorId: userId, entityType: 'DECISION', entityId: decisionId, message: `linked “${decision.title.slice(0, 120)}” to a ${link.targetType.toLowerCase()}` } });
    return this.get(identity, workspaceId, decisionId);
  }

  async unlink(identity: AuthenticatedIdentity, workspaceId: string, decisionId: string, linkId: string) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId, true);
    const removed = await this.prisma.decisionLink.deleteMany({ where: { id: linkId, decisionId, workspaceId } });
    if (!removed.count) throw new NotFoundException('Link not found.');
    await this.prisma.workspaceActivity.create({ data: { workspaceId, actorId: userId, entityType: 'DECISION', entityId: decisionId, message: 'removed a link from a decision' } });
    return this.get(identity, workspaceId, decisionId);
  }

  /** Accept (reviewed, follow-up is yours), dismiss (not affected) or defer (look again later). Recorded with who and when. */
  async resolveImpact(identity: AuthenticatedIdentity, workspaceId: string, decisionId: string, impactId: string, input: unknown) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId, true);
    const state = (input as { state?: unknown } | null)?.state;
    if (state !== 'ACCEPTED' && state !== 'DISMISSED' && state !== 'DEFERRED') throw new BadRequestException('Choose accept, dismiss or defer.');
    const updated = await this.prisma.decisionImpact.updateMany({ where: { id: impactId, decisionId, workspaceId }, data: { state, resolvedById: userId, resolvedAt: new Date() } });
    if (!updated.count) throw new NotFoundException('Review item not found.');
    await this.prisma.workspaceActivity.create({ data: { workspaceId, actorId: userId, entityType: 'DECISION', entityId: decisionId, message: `${state === 'ACCEPTED' ? 'accepted' : state === 'DISMISSED' ? 'dismissed' : 'deferred'} an impact review item` } });
    return this.get(identity, workspaceId, decisionId);
  }

  /** Impact items for directly linked work, and (one step removed, labelled indirect) for work linked to decisions that depend on this one. */
  private async raiseImpacts(tx: Prisma.TransactionClient, workspaceId: string, decisionId: string, revisionId: string, changes: Record<string, { from: string; to: string }>) {
    const print = fingerprint(changes);
    const direct = await tx.decisionLink.findMany({ where: { decisionId, NOT: { relation: 'SUPERSEDES' } } });
    const dependents = await tx.decisionLink.findMany({ where: { workspaceId, targetType: 'DECISION', targetId: decisionId, relation: 'DEPENDS_ON' }, include: { decision: { select: { id: true, title: true } } } });
    const rows: Prisma.DecisionImpactCreateManyInput[] = direct.map((link) => ({ workspaceId, decisionId, revisionId, targetType: link.targetType, targetId: link.targetId, basis: 'LINK', reason: directReason(link.relation as never, changes), fingerprint: print }));
    for (const dependent of dependents) {
      rows.push({ workspaceId, decisionId, revisionId, targetType: 'DECISION', targetId: dependent.decision.id, basis: 'LINK', reason: directReason('DECIDES', changes).replace('is decided by this decision', 'depends on this decision'), fingerprint: print });
      const theirs = await tx.decisionLink.findMany({ where: { decisionId: dependent.decision.id, NOT: { targetType: 'DECISION', targetId: decisionId } }, take: 50 });
      for (const link of theirs) rows.push({ workspaceId, decisionId, revisionId, targetType: link.targetType, targetId: link.targetId, basis: 'INDIRECT', reason: indirectReason(dependent.decision.title, changes), fingerprint: print });
    }
    // skipDuplicates + the unique (decision, target, fingerprint): the same change never raises the same item twice, and a dismissed one stays dismissed.
    if (rows.length) await tx.decisionImpact.createMany({ data: rows, skipDuplicates: true });
  }

  private async checkPeople(workspaceId: string, ownerId: string | null | undefined) {
    if (!ownerId) return;
    const member = await this.prisma.workspaceMember.findUnique({ where: { workspaceId_userId: { workspaceId, userId: ownerId } }, select: { role: true } });
    if (!member) throw new BadRequestException('The owner must be a member of this workspace.');
  }

  /** The target must exist in this workspace and be visible to the person linking it. */
  private async checkTarget(workspaceId: string, type: TargetType, targetId: string, hidden: ReadonlySet<string>) {
    const resolve = await this.resolver(workspaceId, hidden);
    if (!await resolve(type, targetId)) throw new NotFoundException(`That ${type.toLowerCase()} was not found in this workspace.`);
  }

  /** Looks up a linked object's name and address, or null when it is gone, in another workspace, in a team-only project the reader is outside, or a private calendar event. */
  private async resolver(workspaceId: string, hidden: ReadonlySet<string>) {
    return async (type: TargetType, targetId: string): Promise<Target | null> => {
      if (hidden.has(targetId)) return null;
      if (type === 'TASK') { const row = await this.prisma.task.findFirst({ where: { id: targetId, workspaceId }, select: { id: true, title: true, projectId: true } }); return row && !(row.projectId && hidden.has(row.projectId)) ? { type, id: row.id, title: row.title, href: `/workspace/tasks/${row.id}`, projectId: row.projectId } : null; }
      if (type === 'PROJECT') { const row = await this.prisma.project.findFirst({ where: { id: targetId, workspaceId }, select: { id: true, name: true } }); return row ? { type, id: row.id, title: row.name, href: `/workspace/projects/${row.id}`, projectId: row.id } : null; }
      if (type === 'DOCUMENT') { const row = await this.prisma.document.findFirst({ where: { id: targetId, workspaceId }, select: { id: true, title: true, projectId: true } }); return row && !(row.projectId && hidden.has(row.projectId)) ? { type, id: row.id, title: row.title, href: `/workspace/documents/${row.id}`, projectId: row.projectId } : null; }
      if (type === 'EVENT') { const row = await this.prisma.calendarEvent.findFirst({ where: { id: targetId, workspaceId, privateToId: null }, select: { id: true, title: true, projectId: true, startsAt: true } }); return row && !(row.projectId && hidden.has(row.projectId)) ? { type, id: row.id, title: row.title, href: `/workspace/calendar?date=${row.startsAt.toISOString().slice(0, 10)}`, projectId: row.projectId } : null; }
      if (type !== 'DECISION') return null; // other sources (a meeting record, a capture) are resolved by their own modules
      const row = await this.prisma.decision.findFirst({ where: { id: targetId, workspaceId }, select: { id: true, title: true } });
      return row ? { type, id: row.id, title: row.title, href: `/workspace/decisions/${row.id}`, projectId: null } : null;
    };
  }
}
