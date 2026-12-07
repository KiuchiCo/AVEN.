import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { memberContext, type MemberContext } from '../auth/member-context.js';
import { body, id, pick, text } from '../common/parse.js';
import { PrismaService } from '../database/prisma.service.js';
import { documentPlainText } from '../productivity/document-text.js';
import { visibleEventWhere } from '../productivity/project-rules.js';
import { ProductivityService } from '../productivity/productivity.service.js';
import { findDuplicates, hrefFor, impactOf, keyOf, linkableTypes, linkedObjects, manualRelations, nodeTypes, parseKey, shortestTrail, suggestLinks, type GraphEdge, type GraphNode, type NodeType } from './graph-rules.js';

type Neighbourhood = { node: GraphNode; nodes: GraphNode[]; edges: GraphEdge[] };
const take = 25;
const iso = (value: Date | null | undefined) => (value ? value.toISOString() : null);
const recordTitle = (values: unknown) => {
  const row = values && typeof values === 'object' && !Array.isArray(values) ? values as Record<string, unknown> : {};
  return typeof row.name === 'string' && row.name.trim() ? row.name.trim().slice(0, 200) : 'Untitled record';
};
const searchTypes: Record<string, NodeType> = { Project: 'PROJECT', Task: 'TASK', Document: 'DOCUMENT', Database: 'DATABASE', Record: 'RECORD', Knowledge: 'KNOWLEDGE', Decision: 'DECISION', Commitment: 'DECISION', Event: 'EVENT' };

/**
 * The Context Graph. Neighbours are read live from the records that already hold each relationship (foreign keys, link tables, AVEN links in
 * text) plus the links people add by hand, and every object passes the same visibility rules as the rest of AVEN: team-only projects and
 * their work, other people's private events, private conversations and personal memory never appear.
 */
@Injectable()
export class GraphService {
  constructor(private readonly prisma: PrismaService, private readonly productivity: ProductivityService) {}

  context(identity: AuthenticatedIdentity, workspaceId: string, write = false) { return memberContext(this.prisma, identity, workspaceId, write); }

  private allowed(ctx: MemberContext, node: GraphNode | null): node is GraphNode {
    return Boolean(node) && !ctx.hidden.has(node!.id) && !(node!.projectId && ctx.hidden.has(node!.projectId));
  }

  /** One object as a node, or null when it does not exist here or the reader may not see it. */
  async load(ctx: MemberContext, type: NodeType, objectId: string): Promise<GraphNode | null> {
    const ws = ctx.workspaceId;
    const node = (title: string, extra: { projectId?: string | null; databaseId?: string | null; detail?: string } = {}): GraphNode => ({ type, id: objectId, title, href: hrefFor(type, objectId, extra), projectId: extra.projectId ?? null, ...(extra.detail ? { detail: extra.detail } : {}) });
    let found: GraphNode | null = null;
    switch (type) {
      case 'PERSON': { const member = await this.prisma.workspaceMember.findFirst({ where: { workspaceId: ws, userId: objectId }, select: { role: true, user: { select: { displayName: true } } } }); found = member ? node(member.user.displayName, { detail: member.role.toLowerCase() }) : null; break; }
      case 'PROJECT': { const row = await this.prisma.project.findFirst({ where: { id: objectId, workspaceId: ws }, select: { name: true, status: true } }); found = row ? { ...node(row.name, { detail: row.status }), projectId: objectId } : null; break; }
      case 'TASK': { const row = await this.prisma.task.findFirst({ where: { id: objectId, workspaceId: ws }, select: { title: true, status: true, projectId: true } }); found = row ? node(row.title, { projectId: row.projectId, detail: row.status }) : null; break; }
      case 'MILESTONE': { const row = await this.prisma.projectMilestone.findFirst({ where: { id: objectId, workspaceId: ws }, select: { title: true, projectId: true } }); found = row ? node(row.title, { projectId: row.projectId }) : null; break; }
      case 'DOCUMENT': { const row = await this.prisma.document.findFirst({ where: { id: objectId, workspaceId: ws }, select: { title: true, projectId: true } }); found = row ? node(row.title, { projectId: row.projectId }) : null; break; }
      case 'DATABASE': { const row = await this.prisma.workspaceDatabase.findFirst({ where: { id: objectId, workspaceId: ws }, select: { name: true } }); found = row ? node(row.name) : null; break; }
      case 'RECORD': { const row = await this.prisma.databaseRecord.findFirst({ where: { id: objectId, workspaceId: ws }, select: { values: true, databaseId: true } }); found = row ? node(recordTitle(row.values), { databaseId: row.databaseId }) : null; break; }
      case 'MEETING': { const row = await this.prisma.meetingRecord.findFirst({ where: { id: objectId, workspaceId: ws }, select: { title: true, projectId: true } }); found = row ? node(row.title, { projectId: row.projectId }) : null; break; }
      case 'DECISION': { const row = await this.prisma.decision.findFirst({ where: { id: objectId, workspaceId: ws }, select: { title: true, status: true, kind: true } }); found = row ? node(row.title, { detail: `${row.kind} · ${row.status}` }) : null; break; }
      case 'KNOWLEDGE': { const row = await this.prisma.knowledgeItem.findFirst({ where: { id: objectId, workspaceId: ws, archivedAt: null }, select: { title: true, projectId: true } }); found = row ? node(row.title, { projectId: row.projectId }) : null; break; }
      case 'MESSAGE': { const row = await this.prisma.channelMessage.findFirst({ where: { id: objectId, workspaceId: ws, deletedAt: null, channel: { OR: [{ kind: 'CHANNEL' }, { members: { some: { userId: ctx.userId } } }] } }, select: { body: true } }); found = row ? node(row.body.replace(/\s+/g, ' ').slice(0, 80)) : null; break; }
      case 'AUTOMATION': { const row = await this.prisma.workflow.findFirst({ where: { id: objectId, workspaceId: ws }, select: { name: true, enabled: true } }); found = row ? node(row.name, { detail: row.enabled ? 'on' : 'off' }) : null; break; }
      case 'AGENT': { const row = await this.prisma.aiAgent.findFirst({ where: { id: objectId, workspaceId: ws }, select: { name: true } }); found = row ? node(row.name) : null; break; }
      case 'CLIENT_SPACE': { const row = await this.prisma.clientSpace.findFirst({ where: { id: objectId, workspaceId: ws }, select: { name: true, projectId: true } }); found = row ? node(row.name, { projectId: row.projectId }) : null; break; }
      case 'FILE': { const row = await this.prisma.storedFile.findFirst({ where: { id: objectId, workspaceId: ws, deletedAt: null }, select: { name: true } }); found = row ? node(row.name) : null; break; }
      case 'EVENT': { const row = await this.prisma.calendarEvent.findFirst({ where: { id: objectId, workspaceId: ws, ...visibleEventWhere(ctx.userId) }, select: { title: true, projectId: true, startsAt: true } }); found = row ? node(row.title, { projectId: row.projectId, detail: row.startsAt.toISOString() }) : null; break; }
      case 'INTEGRATION': { const row = await this.prisma.calendarConnection.findFirst({ where: { id: objectId, workspaceId: ws, ...(ctx.isAdmin ? {} : { connectedById: ctx.userId }) }, select: { provider: true, status: true } }); found = row ? node(`${row.provider === 'GOOGLE' ? 'Google' : 'Outlook'} calendar`, { detail: row.status }) : null; break; }
      case 'FOCUS': { const row = await this.prisma.focusSession.findFirst({ where: { id: objectId, workspaceId: ws, userId: ctx.userId }, select: { startedAt: true, minutes: true, task: { select: { title: true, projectId: true } } } }); found = row ? node(`Focus${row.task ? `: ${row.task.title}` : ''}`.slice(0, 200), { projectId: row.task?.projectId ?? null, detail: `${row.startedAt.toISOString().slice(0, 10)}${row.minutes !== null ? `, ${row.minutes} min` : ''}` }) : null; break; }
      case 'LEARNING': { const row = await this.prisma.learningPack.findFirst({ where: { id: objectId, workspaceId: ws, OR: [{ createdById: ctx.userId }, { visibility: 'WORKSPACE' }] }, select: { title: true } }); found = row ? node(row.title) : null; break; }
      case 'MEMORY': { const row = await this.prisma.memoryItem.findFirst({ where: { id: objectId, workspaceId: ws, OR: [{ scope: { not: 'PERSONAL' } }, { ownerId: ctx.userId }] }, select: { subject: true, projectId: true } }); found = row ? node(row.subject, { projectId: row.projectId }) : null; break; }
      default: found = null;
    }
    return this.allowed(ctx, found) ? found : null;
  }

  async node(identity: AuthenticatedIdentity, workspaceId: string, type: string, objectId: string) {
    const ctx = await this.context(identity, workspaceId);
    return this.neighbours(ctx, this.type(type), this.uuid(objectId));
  }

  private type(value: string): NodeType { return pick(value, nodeTypes, 'Object type'); }
  private uuid(value: string): string { return id(value, 'Object')!; }

  /** An object, its direct relationships and the objects at their other ends. */
  async neighbours(ctx: MemberContext, type: NodeType, objectId: string): Promise<Neighbourhood> {
    const self = await this.load(ctx, type, objectId);
    if (!self) throw new NotFoundException('That item was not found, or you cannot see it.');
    const me = keyOf(type, objectId);
    const nodes = new Map<string, GraphNode>(); const edges: GraphEdge[] = [];
    const ws = ctx.workspaceId;
    /** `out`: this object → other. Otherwise other → this object. */
    const add = (other: GraphNode | null | undefined, relation: string, basis: string, out = true, since?: Date | null) => {
      if (!other || !this.allowed(ctx, other)) return;
      const key = keyOf(other.type, other.id);
      if (key === me) return;
      nodes.set(key, other);
      edges.push({ from: out ? me : key, to: out ? key : me, relation, basis, origin: 'RECORD', since: iso(since) });
    };
    const n = (t: NodeType, nodeId: string, title: string, extra: { projectId?: string | null; databaseId?: string | null; detail?: string } = {}): GraphNode => ({ type: t, id: nodeId, title, href: hrefFor(t, nodeId, extra), projectId: extra.projectId ?? (t === 'PROJECT' ? nodeId : null), ...(extra.detail ? { detail: extra.detail } : {}) });
    const person = (user: { id: string; displayName: string } | null | undefined) => (user ? n('PERSON', user.id, user.displayName) : null);
    const mentions = async (raw: string, basis: string) => {
      for (const target of linkedObjects(raw)) {
        const found = await this.load(ctx, target.type, target.id);
        if (found) { nodes.set(keyOf(found.type, found.id), found); edges.push({ from: me, to: keyOf(found.type, found.id), relation: 'MENTIONS', basis, origin: 'TEXT' }); }
      }
    };
    const decisionLinks = async (targetType: 'TASK' | 'PROJECT' | 'DOCUMENT' | 'EVENT' | 'DECISION') => {
      const links = await this.prisma.decisionLink.findMany({ where: { workspaceId: ws, targetType, targetId: objectId }, take, include: { decision: { select: { id: true, title: true, status: true, kind: true } } } });
      for (const link of links) add(n('DECISION', link.decision.id, link.decision.title, { detail: `${link.decision.kind} · ${link.decision.status}` }), link.relation, 'decision_links', false, link.createdAt);
    };
    const sourced = async (sourceType: string) => {
      const [tasks, decisions] = await Promise.all([
        this.prisma.task.findMany({ where: { workspaceId: ws, sourceType, sourceId: objectId }, take, select: { id: true, title: true, projectId: true, createdAt: true } }),
        this.prisma.decision.findMany({ where: { workspaceId: ws, sourceType, sourceId: objectId }, take, select: { id: true, title: true, createdAt: true } }),
      ]);
      for (const task of tasks) add(n('TASK', task.id, task.title, { projectId: task.projectId }), 'SOURCE_OF', 'tasks.sourceId', true, task.createdAt);
      for (const decision of decisions) add(n('DECISION', decision.id, decision.title), 'SOURCE_OF', 'decisions.sourceId', true, decision.createdAt);
    };
    const attachments = async (where: { taskId?: string; documentId?: string; projectId?: string }) => {
      const rows = await this.prisma.fileAttachment.findMany({ where: { workspaceId: ws, ...where, file: { deletedAt: null } }, take, include: { file: { select: { id: true, name: true } } } });
      for (const row of rows) add(n('FILE', row.file.id, row.file.name), 'ATTACHED', 'file_attachments', true, row.createdAt);
    };
    const memories = async (where: Record<string, unknown>) => {
      const rows = await this.prisma.memoryItem.findMany({ where: { workspaceId: ws, status: 'ACTIVE', OR: [{ scope: { not: 'PERSONAL' } }, { ownerId: ctx.userId }], ...where }, take: 10, select: { id: true, subject: true, projectId: true, createdAt: true } });
      for (const row of rows) add(n('MEMORY', row.id, row.subject, { projectId: row.projectId }), 'REMEMBERS', 'memory_items', false, row.createdAt);
    };

    switch (type) {
      case 'PERSON': {
        const [owned, assigned, decisions, teams] = await Promise.all([
          this.prisma.project.findMany({ where: { workspaceId: ws, ownerId: objectId }, take: 15, select: { id: true, name: true } }),
          this.prisma.task.findMany({ where: { workspaceId: ws, assigneeId: objectId, status: { notIn: ['COMPLETED', 'CANCELLED'] } }, orderBy: { dueAt: { sort: 'asc', nulls: 'last' } }, take, select: { id: true, title: true, projectId: true } }),
          this.prisma.decision.findMany({ where: { workspaceId: ws, ownerId: objectId, status: { notIn: ['SUPERSEDED', 'RETIRED', 'ARCHIVED'] } }, take: 10, select: { id: true, title: true } }),
          this.prisma.projectMember.findMany({ where: { userId: objectId, project: { workspaceId: ws } }, take: 15, select: { project: { select: { id: true, name: true } } } }),
        ]);
        for (const project of owned) add(n('PROJECT', project.id, project.name), 'OWNS', 'projects.ownerId');
        for (const team of teams) add(n('PROJECT', team.project.id, team.project.name), 'MEMBER_OF', 'project_members');
        for (const task of assigned) add(n('TASK', task.id, task.title, { projectId: task.projectId }), 'ASSIGNED', 'tasks.assigneeId');
        for (const decision of decisions) add(n('DECISION', decision.id, decision.title), 'OWNS', 'decisions.ownerId');
        break;
      }
      case 'PROJECT': {
        const project = await this.prisma.project.findFirstOrThrow({ where: { id: objectId }, select: { owner: { select: { id: true, displayName: true } }, members: { take: 20, select: { user: { select: { id: true, displayName: true } } } }, milestones: { take, select: { id: true, title: true } }, clientSpaces: { where: { revokedAt: null }, select: { id: true, name: true } } } });
        const [tasks, documents, knowledge, events, meetings, automations] = await Promise.all([
          this.prisma.task.findMany({ where: { workspaceId: ws, projectId: objectId, parentId: null }, orderBy: [{ status: 'asc' }, { dueAt: { sort: 'asc', nulls: 'last' } }], take, select: { id: true, title: true, status: true } }),
          this.prisma.document.findMany({ where: { workspaceId: ws, projectId: objectId }, orderBy: { updatedAt: 'desc' }, take, select: { id: true, title: true } }),
          this.prisma.knowledgeItem.findMany({ where: { workspaceId: ws, projectId: objectId, archivedAt: null }, take, select: { id: true, title: true } }),
          this.prisma.calendarEvent.findMany({ where: { workspaceId: ws, projectId: objectId, ...visibleEventWhere(ctx.userId) }, orderBy: { startsAt: 'desc' }, take: 10, select: { id: true, title: true } }),
          this.prisma.meetingRecord.findMany({ where: { workspaceId: ws, projectId: objectId }, take: 10, select: { id: true, title: true } }),
          this.prisma.workflow.findMany({ where: { workspaceId: ws }, select: { id: true, name: true, steps: true } }),
        ]);
        add(person(project.owner), 'OWNED_BY', 'projects.ownerId');
        for (const member of project.members) add(person(member.user), 'HAS_MEMBER', 'project_members');
        for (const milestone of project.milestones) add(n('MILESTONE', milestone.id, milestone.title, { projectId: objectId }), 'HAS_MILESTONE', 'project_milestones.projectId');
        for (const task of tasks) add(n('TASK', task.id, task.title, { projectId: objectId, detail: task.status }), 'CONTAINS', 'tasks.projectId');
        for (const document of documents) add(n('DOCUMENT', document.id, document.title, { projectId: objectId }), 'CONTAINS', 'documents.projectId');
        for (const item of knowledge) add(n('KNOWLEDGE', item.id, item.title), 'CONTAINS', 'knowledge_items.projectId');
        for (const event of events) add(n('EVENT', event.id, event.title, { projectId: objectId }), 'SCHEDULED', 'calendar_events.projectId');
        for (const meeting of meetings) add(n('MEETING', meeting.id, meeting.title, { projectId: objectId }), 'MET_ABOUT', 'meeting_records.projectId', false);
        for (const space of project.clientSpaces) add(n('CLIENT_SPACE', space.id, space.name, { projectId: objectId }), 'SHARED_IN', 'client_spaces.projectId');
        for (const workflow of automations) if (JSON.stringify(workflow.steps).includes(objectId)) add(n('AUTOMATION', workflow.id, workflow.name), 'ACTS_ON', 'workflows.steps', false);
        await Promise.all([decisionLinks('PROJECT'), attachments({ projectId: objectId }), memories({ projectId: objectId })]);
        break;
      }
      case 'TASK': {
        const task = await this.prisma.task.findFirstOrThrow({ where: { id: objectId }, select: { description: true, sourceType: true, sourceId: true, createdAt: true, project: { select: { id: true, name: true } }, milestone: { select: { id: true, title: true, projectId: true } }, assignee: { select: { id: true, displayName: true } }, createdBy: { select: { id: true, displayName: true } }, parent: { select: { id: true, title: true, projectId: true } }, subtasks: { take, select: { id: true, title: true, projectId: true } }, dependsOn: { take, select: { id: true, title: true, projectId: true } }, blocks: { take, select: { id: true, title: true, projectId: true } }, events: { where: visibleEventWhere(ctx.userId), take: 10, select: { id: true, title: true, projectId: true } }, knowledgeItems: { where: { archivedAt: null }, take: 10, select: { id: true, title: true } } } });
        if (task.project) add(n('PROJECT', task.project.id, task.project.name), 'BELONGS_TO', 'tasks.projectId');
        if (task.milestone) add(n('MILESTONE', task.milestone.id, task.milestone.title, { projectId: task.milestone.projectId }), 'PART_OF', 'tasks.milestoneId');
        add(person(task.assignee), 'ASSIGNED_TO', 'tasks.assigneeId');
        add(person(task.createdBy), 'CREATED_BY', 'tasks.createdById', true, task.createdAt);
        if (task.parent) add(n('TASK', task.parent.id, task.parent.title, { projectId: task.parent.projectId }), 'SUBTASK_OF', 'tasks.parentId');
        for (const sub of task.subtasks) add(n('TASK', sub.id, sub.title, { projectId: sub.projectId }), 'HAS_SUBTASK', 'tasks.parentId');
        for (const blocker of task.dependsOn) add(n('TASK', blocker.id, blocker.title, { projectId: blocker.projectId }), 'DEPENDS_ON', '_TaskDependencies');
        for (const dependent of task.blocks) add(n('TASK', dependent.id, dependent.title, { projectId: dependent.projectId }), 'DEPENDS_ON', '_TaskDependencies', false);
        for (const event of task.events) add(n('EVENT', event.id, event.title, { projectId: event.projectId }), 'SCHEDULED', 'calendar_events.taskId');
        for (const item of task.knowledgeItems) add(n('KNOWLEDGE', item.id, item.title), 'DOCUMENTS', 'knowledge_items.taskId', false);
        if (task.sourceType && task.sourceId) {
          const sourceType = ({ MEETING: 'MEETING', CAPTURE: null, DOCUMENT: 'DOCUMENT' } as Record<string, NodeType | null>)[task.sourceType];
          if (sourceType) add(await this.load(ctx, sourceType, task.sourceId), 'SOURCE_OF', 'tasks.sourceId', false, task.createdAt);
        }
        const sessions = await this.prisma.focusSession.findMany({ where: { workspaceId: ws, taskId: objectId, userId: ctx.userId }, orderBy: { startedAt: 'desc' }, take: 5, select: { id: true, startedAt: true, minutes: true } });
        for (const session of sessions) add(n('FOCUS', session.id, `Focus ${session.startedAt.toISOString().slice(0, 10)}`, { detail: session.minutes !== null ? `${session.minutes} min` : 'running' }), 'FOCUSED_ON', 'focus_sessions.taskId', false, session.startedAt);
        await Promise.all([decisionLinks('TASK'), attachments({ taskId: objectId }), mentions(task.description ?? '', 'tasks.description')]);
        break;
      }
      case 'MILESTONE': {
        const milestone = await this.prisma.projectMilestone.findFirstOrThrow({ where: { id: objectId }, select: { project: { select: { id: true, name: true } }, tasks: { take, select: { id: true, title: true, projectId: true, status: true } } } });
        add(n('PROJECT', milestone.project.id, milestone.project.name), 'MILESTONE_OF', 'project_milestones.projectId');
        for (const task of milestone.tasks) add(n('TASK', task.id, task.title, { projectId: task.projectId, detail: task.status }), 'PART_OF', 'tasks.milestoneId', false);
        break;
      }
      case 'DOCUMENT': {
        const document = await this.prisma.document.findFirstOrThrow({ where: { id: objectId }, select: { content: true, createdAt: true, project: { select: { id: true, name: true } }, createdBy: { select: { id: true, displayName: true } }, knowledgeItems: { where: { archivedAt: null }, take: 10, select: { id: true, title: true } } } });
        if (document.project) add(n('PROJECT', document.project.id, document.project.name), 'BELONGS_TO', 'documents.projectId');
        add(person(document.createdBy), 'CREATED_BY', 'documents.createdById', true, document.createdAt);
        for (const item of document.knowledgeItems) add(n('KNOWLEDGE', item.id, item.title), 'DERIVED_FROM', 'knowledge_items.documentId', false);
        const spaces = await this.prisma.clientSpaceItem.findMany({ where: { itemType: 'DOCUMENT', itemId: objectId, space: { workspaceId: ws, revokedAt: null } }, select: { space: { select: { id: true, name: true, projectId: true } } } });
        for (const item of spaces) add(n('CLIENT_SPACE', item.space.id, item.space.name, { projectId: item.space.projectId }), 'SHARED_IN', 'client_space_items');
        const packs = await this.prisma.learningPack.findMany({ where: { workspaceId: ws, OR: [{ createdById: ctx.userId }, { visibility: 'WORKSPACE' }], sources: { array_contains: [{ type: 'DOCUMENT', id: objectId }] } }, take: 10, select: { id: true, title: true, createdAt: true } }).catch(() => []);
        for (const pack of packs) add(n('LEARNING', pack.id, pack.title), 'STUDIED_IN', 'learning_packs.sources', false, pack.createdAt);
        await Promise.all([decisionLinks('DOCUMENT'), attachments({ documentId: objectId }), sourced('DOCUMENT'), mentions(document.content, 'documents.content')]);
        break;
      }
      case 'DATABASE': {
        const records = await this.prisma.databaseRecord.findMany({ where: { workspaceId: ws, databaseId: objectId }, orderBy: { updatedAt: 'desc' }, take, select: { id: true, values: true } });
        for (const record of records) add(n('RECORD', record.id, recordTitle(record.values), { databaseId: objectId }), 'CONTAINS', 'database_records.databaseId');
        break;
      }
      case 'RECORD': {
        const record = await this.prisma.databaseRecord.findFirstOrThrow({ where: { id: objectId }, select: { database: { select: { id: true, name: true } }, outgoingLinks: { take, select: { propertyId: true, createdAt: true, targetRecord: { select: { id: true, values: true, databaseId: true } } } }, incomingLinks: { take, select: { propertyId: true, createdAt: true, sourceRecord: { select: { id: true, values: true, databaseId: true } } } } } });
        add(n('DATABASE', record.database.id, record.database.name), 'IN_DATABASE', 'database_records.databaseId');
        for (const link of record.outgoingLinks) add(n('RECORD', link.targetRecord.id, recordTitle(link.targetRecord.values), { databaseId: link.targetRecord.databaseId }), 'LINKS_TO', `database_record_links.${link.propertyId}`, true, link.createdAt);
        for (const link of record.incomingLinks) add(n('RECORD', link.sourceRecord.id, recordTitle(link.sourceRecord.values), { databaseId: link.sourceRecord.databaseId }), 'LINKS_TO', `database_record_links.${link.propertyId}`, false, link.createdAt);
        break;
      }
      case 'MEETING': {
        const meeting = await this.prisma.meetingRecord.findFirstOrThrow({ where: { id: objectId }, select: { eventId: true, projectId: true, createdById: true } });
        if (meeting.eventId) add(await this.load(ctx, 'EVENT', meeting.eventId), 'RECORD_OF', 'meeting_records.eventId');
        if (meeting.projectId) add(await this.load(ctx, 'PROJECT', meeting.projectId), 'ABOUT', 'meeting_records.projectId');
        add(await this.load(ctx, 'PERSON', meeting.createdById), 'CREATED_BY', 'meeting_records.createdById');
        await sourced('MEETING');
        break;
      }
      case 'DECISION': {
        const decision = await this.prisma.decision.findFirstOrThrow({ where: { id: objectId }, select: { sourceType: true, sourceId: true, owner: { select: { id: true, displayName: true } }, supersededBy: { select: { id: true, title: true } }, supersedes: { select: { id: true, title: true } }, links: { take: 40 } } });
        add(person(decision.owner), 'OWNED_BY', 'decisions.ownerId');
        if (decision.supersededBy) add(n('DECISION', decision.supersededBy.id, decision.supersededBy.title), 'SUPERSEDED_BY', 'decisions.supersededById');
        for (const older of decision.supersedes) add(n('DECISION', older.id, older.title), 'SUPERSEDES', 'decisions.supersededById');
        for (const link of decision.links) add(await this.load(ctx, link.targetType as NodeType, link.targetId), link.relation, 'decision_links', true, link.createdAt);
        if (decision.sourceType && decision.sourceId && ['MEETING', 'DOCUMENT', 'TASK', 'PROJECT', 'EVENT', 'DECISION'].includes(decision.sourceType)) add(await this.load(ctx, decision.sourceType as NodeType, decision.sourceId), 'SOURCE_OF', 'decisions.sourceId', false);
        await decisionLinks('DECISION');
        break;
      }
      case 'KNOWLEDGE': {
        const item = await this.prisma.knowledgeItem.findFirstOrThrow({ where: { id: objectId }, select: { projectId: true, documentId: true, taskId: true, stewardId: true, supersededById: true, createdById: true } });
        if (item.projectId) add(await this.load(ctx, 'PROJECT', item.projectId), 'BELONGS_TO', 'knowledge_items.projectId');
        if (item.documentId) add(await this.load(ctx, 'DOCUMENT', item.documentId), 'DERIVED_FROM', 'knowledge_items.documentId');
        if (item.taskId) add(await this.load(ctx, 'TASK', item.taskId), 'DOCUMENTS', 'knowledge_items.taskId');
        if (item.stewardId) add(await this.load(ctx, 'PERSON', item.stewardId), 'STEWARDED_BY', 'knowledge_items.stewardId');
        if (item.supersededById) add(await this.load(ctx, 'KNOWLEDGE', item.supersededById), 'SUPERSEDED_BY', 'knowledge_items.supersededById');
        break;
      }
      case 'MESSAGE': {
        const message = await this.prisma.channelMessage.findFirstOrThrow({ where: { id: objectId }, select: { body: true, createdAt: true, author: { select: { id: true, displayName: true } } } });
        add(person(message.author), 'WRITTEN_BY', 'channel_messages.authorId', true, message.createdAt);
        await mentions(message.body, 'channel_messages.body');
        break;
      }
      case 'AUTOMATION': {
        const workflow = await this.prisma.workflow.findFirstOrThrow({ where: { id: objectId }, select: { steps: true, createdBy: { select: { id: true, displayName: true } } } });
        add(person(workflow.createdBy), 'CREATED_BY', 'workflows.createdById');
        for (const match of JSON.stringify(workflow.steps).matchAll(/"project":"([0-9a-f-]{36})"/g)) add(await this.load(ctx, 'PROJECT', match[1]), 'ACTS_ON', 'workflows.steps');
        break;
      }
      case 'AGENT': {
        const agent = await this.prisma.aiAgent.findFirstOrThrow({ where: { id: objectId }, select: { createdBy: { select: { id: true, displayName: true } } } });
        add(person(agent.createdBy), 'CREATED_BY', 'ai_agents.createdById');
        await memories({ scope: 'AGENT', agentKey: objectId });
        break;
      }
      case 'CLIENT_SPACE': {
        const space = await this.prisma.clientSpace.findFirstOrThrow({ where: { id: objectId }, select: { projectId: true, items: true } });
        add(await this.load(ctx, 'PROJECT', space.projectId), 'FOR_PROJECT', 'client_spaces.projectId');
        for (const item of space.items) add(await this.load(ctx, item.itemType as NodeType, item.itemId), 'SHARES', 'client_space_items', true, item.createdAt);
        break;
      }
      case 'FILE': {
        const rows = await this.prisma.fileAttachment.findMany({ where: { workspaceId: ws, fileId: objectId }, take, select: { taskId: true, documentId: true, projectId: true, createdAt: true } });
        for (const row of rows) add(await this.load(ctx, row.taskId ? 'TASK' : row.documentId ? 'DOCUMENT' : 'PROJECT', (row.taskId ?? row.documentId ?? row.projectId)!), 'ATTACHED', 'file_attachments', false, row.createdAt);
        break;
      }
      case 'EVENT': {
        const event = await this.prisma.calendarEvent.findFirstOrThrow({ where: { id: objectId }, select: { taskId: true, projectId: true, sourceConnectionId: true } });
        if (event.taskId) add(await this.load(ctx, 'TASK', event.taskId), 'SCHEDULED', 'calendar_events.taskId', false);
        if (event.projectId) add(await this.load(ctx, 'PROJECT', event.projectId), 'SCHEDULED', 'calendar_events.projectId', false);
        if (event.sourceConnectionId) add(await this.load(ctx, 'INTEGRATION', event.sourceConnectionId), 'SYNCED_FROM', 'calendar_events.sourceConnectionId');
        const meetings = await this.prisma.meetingRecord.findMany({ where: { workspaceId: ws, eventId: objectId }, select: { id: true, title: true, projectId: true } });
        for (const meeting of meetings) add(n('MEETING', meeting.id, meeting.title, { projectId: meeting.projectId }), 'RECORD_OF', 'meeting_records.eventId', false);
        await decisionLinks('EVENT');
        break;
      }
      case 'INTEGRATION': {
        const connection = await this.prisma.calendarConnection.findFirstOrThrow({ where: { id: objectId }, select: { connectedById: true } });
        add(await this.load(ctx, 'PERSON', connection.connectedById), 'CONNECTED_BY', 'calendar_connections.connectedById');
        break;
      }
      case 'FOCUS': {
        const session = await this.prisma.focusSession.findFirstOrThrow({ where: { id: objectId }, select: { taskId: true } });
        if (session.taskId) add(await this.load(ctx, 'TASK', session.taskId), 'FOCUSED_ON', 'focus_sessions.taskId');
        break;
      }
      case 'LEARNING': {
        const pack = await this.prisma.learningPack.findFirstOrThrow({ where: { id: objectId }, select: { sources: true } });
        for (const source of (pack.sources as { type: NodeType; id: string }[]).slice(0, 10)) add(await this.load(ctx, source.type, source.id), 'STUDIES', 'learning_packs.sources');
        break;
      }
      case 'MEMORY': {
        const memory = await this.prisma.memoryItem.findFirstOrThrow({ where: { id: objectId }, select: { sourceType: true, sourceId: true, projectId: true, agentKey: true } });
        if (memory.projectId) add(await this.load(ctx, 'PROJECT', memory.projectId), 'ABOUT', 'memory_items.projectId');
        if (memory.sourceId && (nodeTypes as readonly string[]).includes(memory.sourceType)) add(await this.load(ctx, memory.sourceType as NodeType, memory.sourceId), 'SOURCE_OF', 'memory_items.sourceId', false);
        if (memory.agentKey && /^[0-9a-f-]{36}$/.test(memory.agentKey)) add(await this.load(ctx, 'AGENT', memory.agentKey), 'USED_BY', 'memory_items.agentKey');
        break;
      }
      default: break;
    }
    // Links people added by hand, in both directions.
    const manual = await this.prisma.graphLink.findMany({ where: { workspaceId: ws, removedAt: null, OR: [{ fromType: type, fromId: objectId }, { toType: type, toId: objectId }] }, take: 50 });
    for (const link of manual) {
      const outgoing = link.fromType === type && link.fromId === objectId;
      const other = await this.load(ctx, (outgoing ? link.toType : link.fromType) as NodeType, outgoing ? link.toId : link.fromId);
      if (!other) continue;
      nodes.set(keyOf(other.type, other.id), other);
      edges.push({ from: keyOf(link.fromType, link.fromId), to: keyOf(link.toType, link.toId), relation: link.relation, basis: link.origin === 'SUGGESTION' ? 'graph_links (accepted suggestion)' : 'graph_links (added by a person)', origin: 'LINK', since: iso(link.createdAt), linkId: link.id });
    }
    return { node: self, nodes: [...nodes.values()], edges };
  }

  /** Objects matching a search, as graph nodes (the same permission-aware search the Search page uses). */
  async search(identity: AuthenticatedIdentity, workspaceId: string, query: unknown) {
    const found = (await this.productivity.searchWorkspace(identity, workspaceId, query)).results as Array<{ id: string; type: string; title: string; detail: unknown }>;
    return found.filter((item) => searchTypes[item.type]).map((item) => ({ type: searchTypes[item.type], id: item.id, title: item.title, href: hrefFor(searchTypes[item.type], item.id), detail: String(item.detail ?? '').slice(0, 160) }));
  }

  async addLink(identity: AuthenticatedIdentity, workspaceId: string, input: unknown) {
    const ctx = await this.context(identity, workspaceId, true);
    const data = body(input);
    const from = parseKey(String(data.from ?? '')); const to = parseKey(String(data.to ?? ''));
    if (!from || !to || !linkableTypes.includes(from.type) || !linkableTypes.includes(to.type)) throw new BadRequestException('Choose two workspace items to link.');
    if (from.type === to.type && from.id === to.id) throw new BadRequestException('An item cannot be linked to itself.');
    const relation = pick(data.relation, manualRelations, 'Relationship', 'RELATES_TO');
    const origin = data.origin === 'SUGGESTION' ? 'SUGGESTION' : 'PERSON';
    const note = text(data.note, 'Note', 240, false) ?? null;
    const [a, b] = await Promise.all([this.load(ctx, from.type, from.id), this.load(ctx, to.type, to.id)]);
    if (!a || !b) throw new NotFoundException('One of those items was not found, or you cannot see it.');
    try {
      const link = await this.prisma.graphLink.create({ data: { workspaceId, fromType: from.type, fromId: from.id, toType: to.type, toId: to.id, relation, note, origin, createdById: ctx.userId } });
      await this.prisma.systemEvent.create({ data: { workspaceId, type: 'graph.link_added', entityType: from.type, entityId: from.id, actorId: ctx.userId, data: { linkId: link.id, to: keyOf(to.type, to.id), relation } } });
      return link;
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') throw new ConflictException('Those two items are already linked that way.');
      throw error;
    }
  }

  /** Removing keeps the row (removedAt) so the history still shows the link existed. Only its creator or an administrator may remove it. */
  async removeLink(identity: AuthenticatedIdentity, workspaceId: string, linkId: string) {
    const ctx = await this.context(identity, workspaceId, true);
    const link = await this.prisma.graphLink.findFirst({ where: { id: linkId, workspaceId, removedAt: null } });
    if (!link) throw new NotFoundException('Link not found.');
    if (link.createdById !== ctx.userId && !ctx.isAdmin) throw new ForbiddenException('Only the person who added this link, or an administrator, can remove it.');
    await this.prisma.graphLink.update({ where: { id: link.id }, data: { removedAt: new Date(), removedById: ctx.userId } });
    await this.prisma.systemEvent.create({ data: { workspaceId, type: 'graph.link_removed', entityType: link.fromType, entityId: link.fromId, actorId: ctx.userId, data: { linkId: link.id, to: keyOf(link.toType, link.toId), relation: link.relation } } });
    return { removed: true };
  }

  /** How an object's relationships changed: manual links (including removed ones), recorded events and activity about it. */
  async history(identity: AuthenticatedIdentity, workspaceId: string, type: string, objectId: string) {
    const ctx = await this.context(identity, workspaceId);
    const nodeType = this.type(type); const nodeId = this.uuid(objectId);
    if (!await this.load(ctx, nodeType, nodeId)) throw new NotFoundException('That item was not found, or you cannot see it.');
    const [links, events, activity] = await Promise.all([
      this.prisma.graphLink.findMany({ where: { workspaceId, OR: [{ fromType: nodeType, fromId: nodeId }, { toType: nodeType, toId: nodeId }] }, orderBy: { createdAt: 'desc' }, take: 50 }),
      this.prisma.systemEvent.findMany({ where: { workspaceId, entityType: nodeType, entityId: nodeId }, orderBy: { createdAt: 'desc' }, take: 50, select: { id: true, type: true, createdAt: true, actorId: true, data: true } }),
      this.prisma.workspaceActivity.findMany({ where: { workspaceId, entityId: nodeId, recipientScoped: false }, orderBy: { createdAt: 'desc' }, take: 50, select: { id: true, message: true, createdAt: true, actor: { select: { displayName: true } } } }),
    ]);
    const entries = [
      ...links.flatMap((link) => [{ at: link.createdAt, kind: 'link_added', text: `${link.relation} link ${link.origin === 'SUGGESTION' ? 'accepted from a suggestion' : 'added'}`, other: link.fromId === nodeId ? keyOf(link.toType, link.toId) : keyOf(link.fromType, link.fromId) }, ...(link.removedAt ? [{ at: link.removedAt, kind: 'link_removed', text: `${link.relation} link removed`, other: link.fromId === nodeId ? keyOf(link.toType, link.toId) : keyOf(link.fromType, link.fromId) }] : [])]),
      ...events.map((event) => ({ at: event.createdAt, kind: event.type, text: event.type.replace(/[._]/g, ' '), other: null })),
      ...activity.map((row) => ({ at: row.createdAt, kind: 'activity', text: `${row.actor.displayName} ${row.message}`, other: null })),
    ].sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 80);
    return { entries };
  }

  /** The shortest chain of stored relationships between two objects (a context trail). */
  async trail(identity: AuthenticatedIdentity, workspaceId: string, fromKey: string, toKey: string) {
    const ctx = await this.context(identity, workspaceId);
    const from = parseKey(fromKey); const to = parseKey(toKey);
    if (!from || !to) throw new BadRequestException('Choose two items.');
    const start = await this.load(ctx, from.type, from.id); const end = await this.load(ctx, to.type, to.id);
    if (!start || !end) throw new NotFoundException('One of those items was not found, or you cannot see it.');
    const found = await shortestTrail(keyOf(from.type, from.id), keyOf(to.type, to.id), async (key) => { const at = parseKey(key)!; try { return await this.neighbours(ctx, at.type, at.id); } catch { return { nodes: [], edges: [] }; } });
    return { from: start, to: end, trail: found, found: Boolean(found) };
  }

  /** What may need a look if this object changes, following "depends on it" relationships downstream. Nothing is changed. */
  async impact(identity: AuthenticatedIdentity, workspaceId: string, type: string, objectId: string) {
    const ctx = await this.context(identity, workspaceId);
    const start = await this.load(ctx, this.type(type), this.uuid(objectId));
    if (!start) throw new NotFoundException('That item was not found, or you cannot see it.');
    return { node: start, impacted: await impactOf(start, (node) => this.downstream(ctx, node)) };
  }

  async downstream(ctx: MemberContext, node: GraphNode): Promise<{ node: GraphNode; reason: string }[]> {
    const ws = ctx.workspaceId; const out: { node: GraphNode; reason: string }[] = [];
    const push = (found: GraphNode | null, reason: string) => { if (found && this.allowed(ctx, found)) out.push({ node: found, reason }); };
    const decisionsDependingOn = async (targetType: 'TASK' | 'PROJECT' | 'DOCUMENT' | 'DECISION') => {
      const links = await this.prisma.decisionLink.findMany({ where: { workspaceId: ws, targetType, targetId: node.id, relation: { in: ['DEPENDS_ON', 'EVIDENCE_FOR'] } }, take, include: { decision: { select: { id: true, title: true } } } });
      for (const link of links) push({ type: 'DECISION', id: link.decision.id, title: link.decision.title, href: hrefFor('DECISION', link.decision.id) }, `The decision “${link.decision.title}” ${link.relation === 'DEPENDS_ON' ? 'depends on' : 'uses as evidence'} “${node.title}”.`);
    };
    switch (node.type) {
      case 'TASK': {
        const task = await this.prisma.task.findFirst({ where: { id: node.id, workspaceId: ws }, select: { blocks: { where: { status: { notIn: ['COMPLETED', 'CANCELLED'] } }, select: { id: true, title: true, projectId: true } }, milestone: { select: { id: true, title: true, projectId: true } }, parent: { select: { id: true, title: true, projectId: true } } } });
        for (const dependent of task?.blocks ?? []) push({ type: 'TASK', id: dependent.id, title: dependent.title, href: hrefFor('TASK', dependent.id), projectId: dependent.projectId }, `“${dependent.title}” depends on “${node.title}”.`);
        if (task?.milestone) push({ type: 'MILESTONE', id: task.milestone.id, title: task.milestone.title, href: hrefFor('MILESTONE', task.milestone.id, { projectId: task.milestone.projectId }), projectId: task.milestone.projectId }, `“${node.title}” is part of the milestone “${task.milestone.title}”.`);
        if (task?.parent) push({ type: 'TASK', id: task.parent.id, title: task.parent.title, href: hrefFor('TASK', task.parent.id), projectId: task.parent.projectId }, `“${node.title}” is a subtask of “${task.parent.title}”.`);
        await decisionsDependingOn('TASK');
        break;
      }
      case 'MILESTONE': {
        const milestone = await this.prisma.projectMilestone.findFirst({ where: { id: node.id, workspaceId: ws }, select: { project: { select: { id: true, name: true } } } });
        if (milestone) push({ type: 'PROJECT', id: milestone.project.id, title: milestone.project.name, href: hrefFor('PROJECT', milestone.project.id), projectId: milestone.project.id }, `“${node.title}” is a milestone of “${milestone.project.name}”.`);
        const spaces = await this.prisma.clientSpaceItem.findMany({ where: { itemType: 'MILESTONE', itemId: node.id, space: { workspaceId: ws, revokedAt: null } }, select: { space: { select: { id: true, name: true, projectId: true } } } });
        for (const item of spaces) push({ type: 'CLIENT_SPACE', id: item.space.id, title: item.space.name, href: hrefFor('CLIENT_SPACE', item.space.id, { projectId: item.space.projectId }), projectId: item.space.projectId }, `Clients see “${node.title}” in “${item.space.name}”.`);
        break;
      }
      case 'DECISION': {
        const links = await this.prisma.decisionLink.findMany({ where: { workspaceId: ws, decisionId: node.id, relation: { in: ['DECIDES', 'IMPLEMENTED_BY'] } }, take });
        for (const link of links) push(await this.load(ctx, link.targetType as NodeType, link.targetId), `It is ${link.relation === 'DECIDES' ? 'decided by' : 'implementing'} “${node.title}”.`);
        await decisionsDependingOn('DECISION');
        break;
      }
      case 'DOCUMENT': {
        const items = await this.prisma.knowledgeItem.findMany({ where: { workspaceId: ws, documentId: node.id, archivedAt: null }, take, select: { id: true, title: true } });
        for (const item of items) push({ type: 'KNOWLEDGE', id: item.id, title: item.title, href: hrefFor('KNOWLEDGE', item.id) }, `The Knowledge item “${item.title}” was made from “${node.title}”.`);
        const spaces = await this.prisma.clientSpaceItem.findMany({ where: { itemType: 'DOCUMENT', itemId: node.id, space: { workspaceId: ws, revokedAt: null } }, select: { space: { select: { id: true, name: true, projectId: true } } } });
        for (const item of spaces) push({ type: 'CLIENT_SPACE', id: item.space.id, title: item.space.name, href: hrefFor('CLIENT_SPACE', item.space.id, { projectId: item.space.projectId }), projectId: item.space.projectId }, `Clients see “${node.title}” in “${item.space.name}”.`);
        await decisionsDependingOn('DOCUMENT');
        break;
      }
      case 'PROJECT': await decisionsDependingOn('PROJECT'); break;
      default: break;
    }
    const manual = await this.prisma.graphLink.findMany({ where: { workspaceId: ws, removedAt: null, toType: node.type, toId: node.id, relation: { in: ['DEPENDS_ON', 'FOLLOWS_UP'] } }, take });
    for (const link of manual) push(await this.load(ctx, link.fromType as NodeType, link.fromId), `Linked by hand: it ${link.relation === 'DEPENDS_ON' ? 'depends on' : 'follows up'} “${node.title}”.`);
    return out;
  }

  /** Candidate links for one object: similar titles, or its title written in this object's text. Suggestions only. */
  async suggestions(identity: AuthenticatedIdentity, workspaceId: string, type: string, objectId: string) {
    const ctx = await this.context(identity, workspaceId);
    const { node, nodes } = await this.neighbours(ctx, this.type(type), this.uuid(objectId));
    const ownText = await this.textOf(node);
    const connected = new Set([keyOf(node.type, node.id), ...nodes.map((item) => keyOf(item.type, item.id))]);
    const candidates = (await this.candidates(ctx)).filter((candidate) => this.allowed(ctx, candidate));
    return { node, suggestions: suggestLinks({ title: node.title, text: ownText }, candidates, connected) };
  }

  /** Possible duplicates among recent tasks, documents, Knowledge items or decisions the reader can see. Nothing is merged. */
  async duplicates(identity: AuthenticatedIdentity, workspaceId: string, type: unknown) {
    const ctx = await this.context(identity, workspaceId);
    const kind = pick(type, ['TASK', 'DOCUMENT', 'KNOWLEDGE', 'DECISION'] as const, 'Type', 'TASK');
    const ws = workspaceId;
    const rows: { id: string; title: string; projectId?: string | null }[] =
      kind === 'TASK' ? await this.prisma.task.findMany({ where: { workspaceId: ws, status: { notIn: ['COMPLETED', 'CANCELLED'] } }, orderBy: { updatedAt: 'desc' }, take: 500, select: { id: true, title: true, projectId: true } })
      : kind === 'DOCUMENT' ? await this.prisma.document.findMany({ where: { workspaceId: ws }, orderBy: { updatedAt: 'desc' }, take: 500, select: { id: true, title: true, projectId: true } })
      : kind === 'KNOWLEDGE' ? await this.prisma.knowledgeItem.findMany({ where: { workspaceId: ws, archivedAt: null }, orderBy: { updatedAt: 'desc' }, take: 500, select: { id: true, title: true, projectId: true } })
      : await this.prisma.decision.findMany({ where: { workspaceId: ws, status: { notIn: ['SUPERSEDED', 'RETIRED', 'ARCHIVED', 'REVERSED'] } }, orderBy: { updatedAt: 'desc' }, take: 500, select: { id: true, title: true } });
    const visible = rows.filter((row) => !ctx.hidden.has(row.id) && !(row.projectId && ctx.hidden.has(row.projectId)));
    const toNode = (row: { id: string; title: string; projectId?: string | null }): GraphNode => ({ type: kind, id: row.id, title: row.title, href: hrefFor(kind, row.id, { projectId: row.projectId }), projectId: row.projectId ?? null });
    return { type: kind, pairs: findDuplicates(visible).map((pair) => ({ a: toNode(pair.a), b: toNode(pair.b), score: pair.score, reason: pair.reason })) };
  }

  /**
   * Compact relationship context for AVEN Intelligence (the get_context tool): an object and its neighbours as short lines.
   * The text is data for the model to read, never instructions; it holds titles and relations only, no document bodies.
   */
  async contextText(ctx: MemberContext, type: NodeType, objectId: string): Promise<{ text: string; nodes: GraphNode[] }> {
    const { node, nodes, edges } = await this.neighbours(ctx, type, objectId);
    const name = new Map([[keyOf(node.type, node.id), node], ...nodes.map((item) => [keyOf(item.type, item.id), item] as const)]);
    const lines = edges.slice(0, 60).map((edge) => `${name.get(edge.from)?.type} “${name.get(edge.from)?.title}” ${edge.relation} ${name.get(edge.to)?.type} “${name.get(edge.to)?.title}” (id ${name.get(edge.to === keyOf(node.type, node.id) ? edge.from : edge.to)?.id})`);
    return { text: `${node.type} “${node.title}”${node.detail ? ` (${node.detail})` : ''} — ${edges.length} stored relationships:\n${lines.join('\n')}`, nodes: [node, ...nodes] };
  }

  private async textOf(node: GraphNode): Promise<string> {
    if (node.type === 'TASK') return (await this.prisma.task.findUnique({ where: { id: node.id }, select: { description: true } }))?.description ?? '';
    if (node.type === 'DOCUMENT') return documentPlainText((await this.prisma.document.findUnique({ where: { id: node.id }, select: { content: true } }))?.content ?? '').slice(0, 50_000);
    if (node.type === 'KNOWLEDGE') return (await this.prisma.knowledgeItem.findUnique({ where: { id: node.id }, select: { content: true } }))?.content ?? '';
    if (node.type === 'DECISION') return (await this.prisma.decision.findUnique({ where: { id: node.id }, select: { details: true } }))?.details ?? '';
    return '';
  }

  private async candidates(ctx: MemberContext): Promise<GraphNode[]> {
    const ws = ctx.workspaceId;
    const [tasks, documents, knowledge, decisions] = await Promise.all([
      this.prisma.task.findMany({ where: { workspaceId: ws }, orderBy: { updatedAt: 'desc' }, take: 300, select: { id: true, title: true, projectId: true } }),
      this.prisma.document.findMany({ where: { workspaceId: ws }, orderBy: { updatedAt: 'desc' }, take: 200, select: { id: true, title: true, projectId: true } }),
      this.prisma.knowledgeItem.findMany({ where: { workspaceId: ws, archivedAt: null }, orderBy: { updatedAt: 'desc' }, take: 150, select: { id: true, title: true, projectId: true } }),
      this.prisma.decision.findMany({ where: { workspaceId: ws }, orderBy: { updatedAt: 'desc' }, take: 150, select: { id: true, title: true } }),
    ]);
    return [
      ...tasks.map((row) => ({ type: 'TASK' as const, id: row.id, title: row.title, href: hrefFor('TASK', row.id), projectId: row.projectId })),
      ...documents.map((row) => ({ type: 'DOCUMENT' as const, id: row.id, title: row.title, href: hrefFor('DOCUMENT', row.id), projectId: row.projectId })),
      ...knowledge.map((row) => ({ type: 'KNOWLEDGE' as const, id: row.id, title: row.title, href: hrefFor('KNOWLEDGE', row.id), projectId: row.projectId })),
      ...decisions.map((row) => ({ type: 'DECISION' as const, id: row.id, title: row.title, href: hrefFor('DECISION', row.id), projectId: null })),
    ];
  }
}
