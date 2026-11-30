import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { requireWorkspaceMember } from '../auth/workspace-access.js';
import { PrismaService } from '../database/prisma.service.js';
import { AiService } from '../ai/ai.service.js';
import { DecisionsService } from '../decisions/decisions.service.js';
import { ProductivityService } from '../productivity/productivity.service.js';
import { hiddenLinksFor, visibleEventWhere } from '../productivity/project-rules.js';
import { extractProposals, proposalsFromAi, similarity, type Proposal } from './meeting-rules.js';

type PrepItem = { type: 'TASK' | 'MILESTONE' | 'DOCUMENT' | 'DECISION' | 'ACTIVITY' | 'QUESTION' | 'PERSON'; id: string; title: string; href: string | null; why: string };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const object = (value: unknown) => { if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException('A JSON object is required.'); return value as Record<string, unknown>; };

/**
 * Meeting-to-work. Preparation gathers context the person may already see (team-only projects they are outside stay out) and says why each item is there.
 * Notes or transcripts are only what a person typed or pasted. Proposals never change anything until the person confirms each one; confirmed tasks and
 * decisions are created through the normal services (same validation and permissions) and point back at the meeting.
 */
@Injectable()
export class MeetingsService {
  constructor(private readonly prisma: PrismaService, private readonly productivity: ProductivityService, private readonly decisions: DecisionsService, private readonly ai: AiService) {}

  async prep(identity: AuthenticatedIdentity, workspaceId: string, eventId: string) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId);
    if (!uuid.test(eventId)) throw new BadRequestException('Choose an event.');
    const hidden = await hiddenLinksFor(this.prisma, workspaceId, userId);
    const event = await this.prisma.calendarEvent.findFirst({ where: { id: eventId, workspaceId, ...visibleEventWhere(userId) }, include: { project: { select: { id: true, name: true } }, task: { select: { id: true, title: true, projectId: true } } } });
    if (!event || (event.projectId && hidden.has(event.projectId))) throw new NotFoundException('Event not found in this workspace.');
    const items: PrepItem[] = [];
    const project = event.project;
    if (event.task && !hidden.has(event.task.id)) items.push({ type: 'TASK', id: event.task.id, title: event.task.title, href: `/workspace/tasks/${event.task.id}`, why: 'The event is linked to this task.' });
    if (project) {
      const now = new Date(); const fortnight = new Date(now.getTime() - 14 * 86_400_000);
      const [tasks, milestones, documents, team] = await Promise.all([
        this.prisma.task.findMany({ where: { workspaceId, projectId: project.id, status: { notIn: ['COMPLETED', 'CANCELLED'] } }, orderBy: [{ dueAt: { sort: 'asc', nulls: 'last' } }], take: 8, select: { id: true, title: true, dueAt: true, status: true } }),
        this.prisma.projectMilestone.findMany({ where: { workspaceId, projectId: project.id, completedAt: null }, orderBy: { dueAt: { sort: 'asc', nulls: 'last' } }, take: 4, select: { id: true, title: true, dueAt: true } }),
        this.prisma.document.findMany({ where: { workspaceId, projectId: project.id }, orderBy: { updatedAt: 'desc' }, take: 4, select: { id: true, title: true, updatedAt: true } }),
        this.prisma.projectMember.findMany({ where: { projectId: project.id }, take: 20, select: { user: { select: { id: true, displayName: true } } } }),
      ]);
      const lead = await this.prisma.project.findUnique({ where: { id: project.id }, select: { owner: { select: { id: true, displayName: true } } } });
      if (lead?.owner && !team.some((member) => member.user.id === lead.owner!.id)) team.unshift({ user: lead.owner });
      for (const task of tasks) items.push({ type: 'TASK', id: task.id, title: task.title, href: `/workspace/tasks/${task.id}`, why: task.dueAt && task.dueAt < now ? `Open in “${project.name}” and overdue since ${task.dueAt.toISOString().slice(0, 10)}.` : `Open in “${project.name}”${task.dueAt ? `, due ${task.dueAt.toISOString().slice(0, 10)}` : ''}.` });
      for (const milestone of milestones) items.push({ type: 'MILESTONE', id: milestone.id, title: milestone.title, href: `/workspace/projects/${project.id}/milestones`, why: `Next milestone in “${project.name}”${milestone.dueAt ? `, due ${milestone.dueAt.toISOString().slice(0, 10)}` : ''}.` });
      for (const document of documents) items.push({ type: 'DOCUMENT', id: document.id, title: document.title, href: `/workspace/documents/${document.id}`, why: `Document in “${project.name}”, updated ${document.updatedAt.toISOString().slice(0, 10)}.` });
      const recent = await this.prisma.workspaceActivity.findMany({ where: { workspaceId, recipientScoped: false, createdAt: { gte: fortnight }, entityId: { in: [project.id, ...tasks.map((task) => task.id)] } }, orderBy: { createdAt: 'desc' }, take: 6, include: { actor: { select: { displayName: true } } } });
      for (const entry of recent) items.push({ type: 'ACTIVITY', id: entry.id, title: `${entry.actor.displayName} ${entry.message}`, href: null, why: `Recent change in “${project.name}” (${entry.createdAt.toISOString().slice(0, 10)}).` });
      for (const member of team) items.push({ type: 'PERSON', id: member.user.id, title: member.user.displayName, href: null, why: `On the “${project.name}” team. (AVEN. events do not store an attendee list.)` });
    }
    const decisionLinks = await this.prisma.decisionLink.findMany({ where: { workspaceId, OR: [{ targetType: 'EVENT', targetId: event.id }, ...(project ? [{ targetType: 'PROJECT' as const, targetId: project.id }] : [])] }, take: 10, include: { decision: { select: { id: true, title: true, status: true } } } });
    for (const link of decisionLinks) if (link.decision.status !== 'SUPERSEDED' && !items.some((item) => item.id === link.decision.id)) items.push({ type: 'DECISION', id: link.decision.id, title: link.decision.title, href: `/workspace/decisions/${link.decision.id}`, why: `A ${link.decision.status.toLowerCase()} decision linked to this ${link.targetType === 'EVENT' ? 'event' : 'project'}.` });
    // Questions left open in earlier meetings about the same event or project.
    const earlier = await this.prisma.meetingRecord.findMany({ where: { workspaceId, OR: [{ eventId: event.id }, ...(project ? [{ projectId: project.id }] : [])] }, orderBy: { updatedAt: 'desc' }, take: 5, select: { id: true, title: true, proposals: true } });
    for (const record of earlier) for (const proposal of record.proposals as Proposal[]) if (proposal.kind === 'QUESTION' && proposal.state === 'PROPOSED') items.push({ type: 'QUESTION', id: proposal.id, title: proposal.title, href: `/workspace/meetings/${record.id}`, why: `Left open in “${record.title}”.` });
    return { event: { id: event.id, title: event.title, startsAt: event.startsAt, endsAt: event.endsAt, location: event.location, description: event.description }, project: project ?? null, items, limited: !project };
  }

  async list(identity: AuthenticatedIdentity, workspaceId: string) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId);
    const hidden = await hiddenLinksFor(this.prisma, workspaceId, userId);
    const rows = await this.prisma.meetingRecord.findMany({ where: { workspaceId }, orderBy: { updatedAt: 'desc' }, take: 100, select: { id: true, title: true, eventId: true, projectId: true, occurredOn: true, updatedAt: true, proposals: true } });
    return rows.filter((row) => !(row.projectId && hidden.has(row.projectId))).map(({ proposals, ...row }) => ({ ...row, pending: (proposals as Proposal[]).filter((proposal) => proposal.state === 'PROPOSED').length }));
  }

  async create(identity: AuthenticatedIdentity, workspaceId: string, input: unknown) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId, true);
    const body = object(input);
    let eventId: string | null = null; let projectId: string | null = null; let title = typeof body.title === 'string' ? body.title.trim() : ''; let occurredOn: Date | null = null;
    if (body.eventId !== undefined && body.eventId !== null) {
      if (typeof body.eventId !== 'string' || !uuid.test(body.eventId)) throw new BadRequestException('Choose an event.');
      const prep = await this.prep(identity, workspaceId, body.eventId);
      eventId = prep.event.id; projectId = prep.project?.id ?? null; title ||= prep.event.title; occurredOn = new Date(`${new Date(prep.event.startsAt).toISOString().slice(0, 10)}T00:00:00.000Z`);
    }
    if (!title) throw new BadRequestException('Give the meeting a title.');
    const agenda = Array.isArray(body.agenda) ? body.agenda.slice(0, 60).filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object').map((item) => ({ type: String(item.type ?? '').slice(0, 16), id: String(item.id ?? '').slice(0, 64), title: String(item.title ?? '').slice(0, 240), href: typeof item.href === 'string' && item.href.startsWith('/workspace/') ? item.href.slice(0, 200) : null, why: String(item.why ?? '').slice(0, 300) })) : [];
    const record = await this.prisma.meetingRecord.create({ data: { workspaceId, createdById: userId, eventId, projectId, title: title.slice(0, 200), occurredOn, agenda } });
    await this.prisma.workspaceActivity.create({ data: { workspaceId, actorId: userId, entityType: 'MEETING', entityId: record.id, message: `prepared the meeting “${record.title.slice(0, 160)}”` } });
    return this.get(identity, workspaceId, record.id);
  }

  async get(identity: AuthenticatedIdentity, workspaceId: string, meetingId: string) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId);
    const record = await this.prisma.meetingRecord.findFirst({ where: { id: meetingId, workspaceId } });
    if (!record || (record.projectId && (await hiddenLinksFor(this.prisma, workspaceId, userId)).has(record.projectId))) throw new NotFoundException('Meeting not found in this workspace.');
    const project = record.projectId ? await this.prisma.project.findFirst({ where: { id: record.projectId, workspaceId }, select: { id: true, name: true } }) : null;
    const event = record.eventId ? await this.prisma.calendarEvent.findFirst({ where: { id: record.eventId, workspaceId, ...visibleEventWhere(userId) }, select: { id: true, title: true, startsAt: true } }) : null;
    return { ...record, project, event };
  }

  async update(identity: AuthenticatedIdentity, workspaceId: string, meetingId: string, input: unknown) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId, true);
    await this.get(identity, workspaceId, meetingId);
    const body = object(input); const data: Record<string, unknown> = {};
    if (body.title !== undefined) { if (typeof body.title !== 'string' || !body.title.trim() || body.title.length > 200) throw new BadRequestException('A title of up to 200 characters is required.'); data.title = body.title.trim(); }
    if (body.notes !== undefined) { if (typeof body.notes !== 'string' || body.notes.length > 100_000) throw new BadRequestException('Notes can be up to 100,000 characters.'); data.notes = body.notes; }
    if (body.notesKind !== undefined) { if (body.notesKind !== 'NOTES' && body.notesKind !== 'TRANSCRIPT') throw new BadRequestException('Choose notes or a transcript.'); data.notesKind = body.notesKind; }
    if (body.summary !== undefined) { if (body.summary !== null && (typeof body.summary !== 'string' || body.summary.length > 20_000)) throw new BadRequestException('The summary can be up to 20,000 characters.'); data.summary = body.summary; }
    await this.prisma.meetingRecord.update({ where: { id: meetingId }, data });
    if ('notes' in data) await this.prisma.workspaceActivity.create({ data: { workspaceId, actorId: userId, entityType: 'MEETING', entityId: meetingId, message: 'added notes to a meeting' } });
    return this.get(identity, workspaceId, meetingId);
  }

  /** Finds proposals in the notes: by pattern (always), or with AVEN Intelligence when asked (uses AI credits; results marked as AI suggestions). Keeps already-reviewed proposals. */
  async extract(identity: AuthenticatedIdentity, workspaceId: string, meetingId: string, input: unknown) {
    await requireWorkspaceMember(this.prisma, identity, workspaceId, true);
    const record = await this.get(identity, workspaceId, meetingId);
    if (!record.notes.trim()) throw new BadRequestException('Add notes or a transcript first.');
    const useAi = Boolean(input && typeof input === 'object' && (input as { ai?: unknown }).ai === true);
    let found: Proposal[];
    if (useAi) {
      const { text } = await this.ai.assist(identity, workspaceId, { action: 'actions', text: record.notes.slice(0, 24_000) }) as { text: string };
      found = proposalsFromAi(text, record.projectId);
    } else {
      const members = (await this.prisma.workspaceMember.findMany({ where: { workspaceId, role: { not: 'GUEST' } }, select: { userId: true, user: { select: { displayName: true } } } })).map((member) => ({ userId: member.userId, displayName: member.user.displayName }));
      found = extractProposals(record.notes, { today: new Date(), projectId: record.projectId, members });
    }
    const kept = (record.proposals as Proposal[]).filter((proposal) => proposal.state !== 'PROPOSED');
    const known = new Set(kept.map((proposal) => `${proposal.kind}:${proposal.title.toLowerCase()}`));
    const proposals = [...kept, ...found.filter((proposal) => !known.has(`${proposal.kind}:${proposal.title.toLowerCase()}`))];
    await this.prisma.meetingRecord.update({ where: { id: meetingId }, data: { proposals } });
    return this.get(identity, workspaceId, meetingId);
  }

  /** Open tasks that look like the same piece of work, with why they matched. */
  async duplicates(identity: AuthenticatedIdentity, workspaceId: string, title: string) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId);
    const hidden = await hiddenLinksFor(this.prisma, workspaceId, userId);
    const open = await this.prisma.task.findMany({ where: { workspaceId, status: { notIn: ['COMPLETED', 'CANCELLED'] } }, orderBy: { updatedAt: 'desc' }, take: 2000, select: { id: true, title: true, projectId: true } });
    return open.filter((task) => !hidden.has(task.id) && !(task.projectId && hidden.has(task.projectId)))
      .map((task) => ({ id: task.id, title: task.title, score: similarity(title, task.title) }))
      .filter((task) => task.score >= 0.5).sort((a, b) => b.score - a.score).slice(0, 3)
      .map((task) => ({ id: task.id, title: task.title, why: `${Math.round(task.score * 100)}% of the words match an open task.` }));
  }

  /** Confirm (with the person's edits), link to an existing task instead, or dismiss one proposal. Nothing happens to any other proposal. */
  async decide(identity: AuthenticatedIdentity, workspaceId: string, meetingId: string, proposalId: string, input: unknown) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId, true);
    const record = await this.get(identity, workspaceId, meetingId);
    const proposals = record.proposals as Proposal[];
    const proposal = proposals.find((item) => item.id === proposalId);
    if (!proposal) throw new NotFoundException('Proposal not found.');
    if (proposal.state !== 'PROPOSED') throw new ConflictException('This proposal has already been reviewed.');
    const body = object(input);
    const action = body.action;
    if (action === 'dismiss') { proposal.state = 'DISMISSED'; }
    else if (action === 'link' && proposal.kind === 'ACTION') {
      const taskId = typeof body.taskId === 'string' && uuid.test(body.taskId) ? body.taskId : null;
      const task = taskId ? await this.prisma.task.findFirst({ where: { id: taskId, workspaceId }, select: { id: true, projectId: true } }) : null;
      const hidden = await hiddenLinksFor(this.prisma, workspaceId, userId);
      if (!task || hidden.has(task.id) || (task.projectId && hidden.has(task.projectId))) throw new NotFoundException('Task not found in this workspace.');
      Object.assign(proposal, { state: 'CONFIRMED', resultType: 'TASK', resultId: taskId! });
    } else if (action === 'confirm') {
      const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 200) : proposal.title;
      if (proposal.kind === 'ACTION') {
        if (body.force !== true) {
          const similar = await this.duplicates(identity, workspaceId, title);
          if (similar.length) return { ...(await this.get(identity, workspaceId, meetingId)), duplicates: { proposalId, candidates: similar } };
        }
        const task = await this.productivity.createTask(identity, workspaceId, { title, projectId: body.projectId === undefined ? proposal.projectId : body.projectId, assigneeId: body.ownerId === undefined ? proposal.ownerId : body.ownerId, dueAt: body.dueAt === undefined ? proposal.dueAt : body.dueAt, description: `From the meeting “${record.title}”.` }) as { id: string };
        await this.prisma.task.update({ where: { id: task.id }, data: { sourceType: 'MEETING', sourceId: meetingId } });
        Object.assign(proposal, { state: 'CONFIRMED', resultType: 'TASK', resultId: task.id, title });
      } else if (proposal.kind === 'DECISION') {
        const links = [...(record.eventId ? [{ targetType: 'EVENT', targetId: record.eventId, relation: 'EVIDENCE_FOR' }] : []), ...(record.projectId ? [{ targetType: 'PROJECT', targetId: record.projectId, relation: 'DECIDES' }] : [])];
        const decision = await this.decisions.create(identity, workspaceId, { title, details: proposal.text, sourceType: 'MEETING', sourceId: meetingId, sourceLabel: record.title, links });
        Object.assign(proposal, { state: 'CONFIRMED', resultType: 'DECISION', resultId: decision.id, title });
      } else {
        Object.assign(proposal, { state: 'CONFIRMED', title }); // a question or risk is kept on the meeting record as reviewed
      }
    } else throw new BadRequestException('Choose confirm, link or dismiss.');
    await this.prisma.meetingRecord.update({ where: { id: meetingId }, data: { proposals } });
    await this.prisma.workspaceActivity.create({ data: { workspaceId, actorId: userId, entityType: 'MEETING', entityId: meetingId, message: `${proposal.state === 'DISMISSED' ? 'dismissed' : 'confirmed'} a ${proposal.kind.toLowerCase()} from “${record.title.slice(0, 120)}”` } });
    return this.get(identity, workspaceId, meetingId);
  }
}
