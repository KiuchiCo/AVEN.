import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { memberContext, type MemberContext } from '../auth/member-context.js';
import { aiPolicyFor } from '../approvals/approvals.service.js';
import { body, date, id, onlyKeys, pick, text } from '../common/parse.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { documentPlainText } from '../productivity/document-text.js';
import { SystemEventsService } from '../systems/system-events.service.js';
import { conflictsOf, detectCandidates, fingerprint, isExpired, kinds, limits, normalise, rank, scopes, sensitivity, subjectFrom, type Scope } from './memory-rules.js';

type Row = Prisma.MemoryItemGetPayload<object>;

/**
 * Structured memory. Who sees what: workspace and agent memory every member; project memory those who can see the project; personal memory
 * only its owner. Who decides: a person's own memory is theirs; shared memory proposed by members waits as a candidate until an owner,
 * administrator, manager or the project's own lead approves it. Every change is versioned.
 */
@Injectable()
export class MemoryService {
  constructor(private readonly prisma: PrismaService, private readonly events: SystemEventsService) {}

  private visible(ctx: MemberContext): Prisma.MemoryItemWhereInput {
    return { workspaceId: ctx.workspaceId, OR: [{ scope: { in: ['WORKSPACE', 'AGENT'] } }, { scope: 'PERSONAL', ownerId: ctx.userId }, { scope: 'PROJECT', projectId: { notIn: [...ctx.hidden] } }] };
  }

  /** May this person approve, edit or delete shared memory in this scope? Owners of personal memory always may. */
  private async canDecide(ctx: MemberContext, memory: { scope: string; ownerId: string | null; projectId: string | null; createdById?: string | null }) {
    if (memory.scope === 'PERSONAL') return memory.ownerId === ctx.userId;
    if (ctx.isLead) return true;
    if (memory.scope === 'PROJECT' && memory.projectId) {
      const project = await this.prisma.project.findFirst({ where: { id: memory.projectId, workspaceId: ctx.workspaceId }, select: { ownerId: true, createdById: true } });
      return Boolean(project && (project.ownerId === ctx.userId || project.createdById === ctx.userId));
    }
    return false;
  }

  private async own(ctx: MemberContext, memoryId: string) {
    const memory = await this.prisma.memoryItem.findFirst({ where: { id: memoryId, AND: [this.visible(ctx)] } });
    if (!memory) throw new NotFoundException('Memory not found.');
    return memory;
  }

  private shape(memory: Row, all: Row[], ctx: MemberContext, canDecide: boolean) {
    return { ...memory, expired: isExpired(memory), conflicts: conflictsOf(memory, all).map((other) => ({ id: other.id, content: other.content })), mine: memory.createdById === ctx.userId, canDecide };
  }

  async list(identity: AuthenticatedIdentity, workspaceId: string, query: { scope?: string; status?: string; q?: string }) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    const where: Prisma.MemoryItemWhereInput = { AND: [this.visible(ctx)], ...(query.scope ? { scope: pick(query.scope, scopes, 'Scope') } : {}), ...(query.status ? { status: pick(query.status, ['CANDIDATE', 'ACTIVE', 'REJECTED', 'ARCHIVED'] as const, 'Status') } : { status: { in: ['CANDIDATE', 'ACTIVE'] } }) };
    const rows = await this.prisma.memoryItem.findMany({ where, orderBy: [{ status: 'asc' }, { updatedAt: 'desc' }], take: 300 });
    const filtered = query.q ? rank(query.q, rows, 300) : rows;
    const active = rows.filter((row) => row.status === 'ACTIVE');
    const decide = new Map<string, boolean>();
    for (const row of filtered) decide.set(row.id, await this.canDecide(ctx, row));
    const projects = new Map((await this.prisma.project.findMany({ where: { id: { in: [...new Set(filtered.map((row) => row.projectId).filter((value): value is string => Boolean(value)))] } }, select: { id: true, name: true } })).map((project) => [project.id, project.name]));
    return {
      items: filtered.map((row) => ({ ...this.shape(row, active, ctx, decide.get(row.id) ?? false), projectName: row.projectId ? projects.get(row.projectId) ?? null : null })),
      counts: { candidates: rows.filter((row) => row.status === 'CANDIDATE').length, active: active.length, conflicts: active.filter((row) => conflictsOf(row, active).length).length },
      allowMemory: (await aiPolicyFor(this.prisma, workspaceId)).allowMemory,
      canReview: ctx.isLead,
    };
  }

  async get(identity: AuthenticatedIdentity, workspaceId: string, memoryId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    const memory = await this.own(ctx, memoryId);
    const versions = await this.prisma.memoryVersion.findMany({ where: { memoryId }, orderBy: { version: 'desc' } });
    const others = await this.prisma.memoryItem.findMany({ where: { AND: [this.visible(ctx)], status: 'ACTIVE', subject: memory.subject } });
    return { ...this.shape(memory, others, ctx, await this.canDecide(ctx, memory)), versions };
  }

  async create(identity: AuthenticatedIdentity, workspaceId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const data = body(input);
    onlyKeys(data, ['scope', 'kind', 'subject', 'content', 'projectId', 'agentKey', 'expiresAt', 'consent', 'sourceType', 'sourceId', 'sourceLabel']);
    const scope = pick(data.scope, scopes, 'Scope', 'PERSONAL');
    const content = text(data.content, 'Memory', limits.content)!;
    const subject = normalise(text(data.subject, 'Subject', limits.subject, false) ?? subjectFrom(content));
    const projectId = scope === 'PROJECT' ? id(data.projectId, 'Project')! : null;
    const agentKey = scope === 'AGENT' ? text(data.agentKey, 'Agent', 64)! : null;
    if (projectId && (ctx.hidden.has(projectId) || !await this.prisma.project.findFirst({ where: { id: projectId, workspaceId }, select: { id: true } }))) throw new NotFoundException('Project not found in this workspace.');
    if (agentKey && !/^(general|system:[a-z-]+|[0-9a-f-]{36})$/.test(agentKey)) throw new BadRequestException('Choose one of the workspace’s agents.');
    const flagged = sensitivity(`${subject} ${content}`);
    if (flagged.length && data.consent !== true) throw new BadRequestException(`This looks like it contains ${flagged.join(' and ')}. AVEN only remembers sensitive information if you confirm it should.`);
    if (scope !== 'PERSONAL' && !(await aiPolicyFor(this.prisma, workspaceId)).allowMemory) throw new ForbiddenException('This workspace’s AI policy has turned shared memory off.');
    const ownerId = scope === 'PERSONAL' ? ctx.userId : null;
    const direct = scope === 'PERSONAL' || await this.canDecide(ctx, { scope, ownerId, projectId });
    const source = { sourceType: typeof data.sourceType === 'string' && /^[A-Z_]{2,24}$/.test(data.sourceType) ? data.sourceType : 'PERSON', sourceId: id(data.sourceId, 'Source', false) ?? null, sourceLabel: text(data.sourceLabel, 'Source', 200, false) ?? null };
    const print = fingerprint({ scope, ownerId, projectId, agentKey, content });
    const existing = await this.prisma.memoryItem.findUnique({ where: { workspaceId_fingerprint: { workspaceId, fingerprint: print } }, select: { id: true, status: true } });
    if (existing) throw new ConflictException({ message: 'AVEN already remembers this.', existingId: existing.id, statusCode: 409 });
    const memory = await this.prisma.$transaction(async (tx) => {
      const created = await tx.memoryItem.create({ data: { workspaceId, scope, ownerId, projectId, agentKey, kind: pick(data.kind, kinds, 'Kind', 'FACT'), subject, content, status: direct ? 'ACTIVE' : 'CANDIDATE', sensitive: flagged.length > 0, consentAt: flagged.length ? new Date() : null, ...source, reason: direct ? null : 'Suggested by a member; waiting for review.', fingerprint: print, expiresAt: date(data.expiresAt, 'Expiry'), createdById: ctx.userId, ...(direct ? { reviewedById: ctx.userId, reviewedAt: new Date() } : {}) } });
      await tx.memoryVersion.create({ data: { memoryId: created.id, version: 1, subject, content, status: created.status, changedById: ctx.userId, note: 'Created' } });
      return created;
    });
    if (scope !== 'PERSONAL') await this.events.emit({ workspaceId, type: 'memory.created', entityType: 'MEMORY', entityId: memory.id, actorId: ctx.userId, data: { scope, status: memory.status } });
    return memory;
  }

  /** A correction: a new version, never an overwrite of the history. Sensitive text still needs consent. */
  async update(identity: AuthenticatedIdentity, workspaceId: string, memoryId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const memory = await this.own(ctx, memoryId);
    if (!await this.canDecide(ctx, memory) && !(memory.status === 'CANDIDATE' && memory.createdById === ctx.userId)) throw new ForbiddenException('You cannot change this memory.');
    const data = body(input);
    onlyKeys(data, ['subject', 'content', 'kind', 'expiresAt', 'consent', 'note']);
    const content = data.content === undefined ? memory.content : text(data.content, 'Memory', limits.content)!;
    const subject = data.subject === undefined ? memory.subject : normalise(text(data.subject, 'Subject', limits.subject)!);
    const flagged = sensitivity(`${subject} ${content}`);
    if (flagged.length && !memory.consentAt && data.consent !== true) throw new BadRequestException(`This looks like it contains ${flagged.join(' and ')}. Confirm AVEN should remember it.`);
    const print = fingerprint({ ...memory, content });
    if (print !== memory.fingerprint && await this.prisma.memoryItem.findUnique({ where: { workspaceId_fingerprint: { workspaceId, fingerprint: print } }, select: { id: true } })) throw new ConflictException('AVEN already remembers exactly this.');
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.memoryItem.update({ where: { id: memory.id }, data: { subject, content, fingerprint: print, version: { increment: 1 }, ...(data.kind !== undefined ? { kind: pick(data.kind, kinds, 'Kind') } : {}), ...(data.expiresAt !== undefined ? { expiresAt: date(data.expiresAt, 'Expiry') } : {}), sensitive: flagged.length > 0, ...(flagged.length && !memory.consentAt ? { consentAt: new Date() } : {}) } });
      await tx.memoryVersion.create({ data: { memoryId: memory.id, version: updated.version, subject, content, status: updated.status, changedById: ctx.userId, note: text(data.note, 'Note', 200, false) ?? 'Corrected' } });
      return updated;
    });
  }

  /** Approve or reject a candidate, or archive (expire) an active memory. */
  async review(identity: AuthenticatedIdentity, workspaceId: string, memoryId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const memory = await this.own(ctx, memoryId);
    if (!await this.canDecide(ctx, memory)) throw new ForbiddenException('Only an owner, administrator, manager or the project’s lead can decide shared memory.');
    const decision = pick(body(input).decision, ['approve', 'reject', 'archive', 'restore'] as const, 'Decision');
    const next = { approve: 'ACTIVE', reject: 'REJECTED', archive: 'ARCHIVED', restore: 'ACTIVE' }[decision];
    const allowed = { approve: ['CANDIDATE'], reject: ['CANDIDATE'], archive: ['ACTIVE'], restore: ['ARCHIVED', 'REJECTED'] }[decision];
    if (!allowed.includes(memory.status)) throw new ConflictException(`A ${memory.status.toLowerCase()} memory cannot be ${decision}d.`);
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.memoryItem.update({ where: { id: memory.id }, data: { status: next, version: { increment: 1 }, reviewedById: ctx.userId, reviewedAt: new Date() } });
      await tx.memoryVersion.create({ data: { memoryId: memory.id, version: row.version, subject: row.subject, content: row.content, status: next, changedById: ctx.userId, note: `${decision[0].toUpperCase()}${decision.slice(1)}d` } });
      return row;
    });
    if (memory.scope !== 'PERSONAL') await this.events.emit({ workspaceId, type: `memory.${decision}d`, entityType: 'MEMORY', entityId: memory.id, actorId: ctx.userId });
    return updated;
  }

  /** Goes back to an earlier version's text (as a new version, so nothing is lost). */
  async revert(identity: AuthenticatedIdentity, workspaceId: string, memoryId: string, raw: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const version = /^\d{1,6}$/.test(raw) ? Number(raw) : NaN;
    if (!Number.isInteger(version)) throw new NotFoundException('That version does not exist.');
    const memory = await this.own(ctx, memoryId);
    const earlier = await this.prisma.memoryVersion.findUnique({ where: { memoryId_version: { memoryId, version } } });
    if (!earlier) throw new NotFoundException('That version does not exist.');
    return this.update(identity, workspaceId, memory.id, { content: earlier.content, subject: earlier.subject, note: `Reverted to version ${version}`, consent: memory.consentAt ? true : undefined });
  }

  /** Deletes for good, with its history. Personal memory by its owner; shared memory by owners and administrators. */
  async remove(identity: AuthenticatedIdentity, workspaceId: string, memoryId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const memory = await this.own(ctx, memoryId);
    if (memory.scope === 'PERSONAL' ? memory.ownerId !== ctx.userId : !ctx.isAdmin && !(memory.status === 'CANDIDATE' && memory.createdById === ctx.userId)) throw new ForbiddenException('You cannot delete this memory.');
    await this.prisma.memoryItem.delete({ where: { id: memory.id } });
    if (memory.scope !== 'PERSONAL') await this.events.emit({ workspaceId, type: 'memory.deleted', entityType: 'MEMORY', entityId: memory.id, actorId: ctx.userId });
    return { deleted: true };
  }

  /**
   * Looks through stored data for things worth remembering and saves them as candidates only (see memory-rules.ts for the rules).
   * Shared candidates need the AI policy's memory switch; your own come from your own conversations and settings only.
   */
  async scan(identity: AuthenticatedIdentity, workspaceId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const shared = (await aiPolicyFor(this.prisma, workspaceId)).allowMemory;
    const since = new Date(Date.now() - 90 * 86_400_000);
    const [decisions, chat, glossaryDocs, preference] = await Promise.all([
      shared ? this.prisma.decision.findMany({ where: { workspaceId, status: { in: ['ACTIVE', 'APPROVED'] }, updatedAt: { gte: since } }, orderBy: { updatedAt: 'desc' }, take: 30, select: { id: true, title: true, details: true, rationale: true, kind: true, links: { where: { targetType: 'PROJECT' }, take: 1, select: { targetId: true } } } }) : [],
      this.prisma.aiMessage.findMany({ where: { role: 'user', kind: 'text', createdAt: { gte: since }, conversation: { workspaceId, userId: ctx.userId } }, orderBy: { createdAt: 'desc' }, take: 200, select: { content: true, conversationId: true } }),
      shared ? this.prisma.document.findMany({ where: { workspaceId, OR: [{ title: { contains: 'glossary', mode: 'insensitive' } }, { title: { contains: 'definitions', mode: 'insensitive' } }] }, take: 5, select: { id: true, title: true, projectId: true, content: true } }) : [],
      this.prisma.workPreference.findUnique({ where: { workspaceId_userId: { workspaceId, userId: ctx.userId } } }).catch(() => null),
    ]);
    const { candidates, skippedSensitive } = detectCandidates({
      decisions: decisions.map((row) => ({ id: row.id, title: row.title, details: row.details, rationale: row.rationale, kind: row.kind, projectId: row.links[0] && !ctx.hidden.has(row.links[0].targetId) ? row.links[0].targetId : null })),
      chat: chat.map((row) => ({ conversationId: row.conversationId, userId: ctx.userId, text: (row.content as { type: string; text?: string }[]).filter((block) => block.type === 'text').map((block) => block.text ?? '').join(' ') })),
      glossary: glossaryDocs.filter((doc) => !(doc.projectId && ctx.hidden.has(doc.projectId))).map((doc) => ({ documentId: doc.id, title: doc.title, projectId: doc.projectId, text: documentPlainTextLines(doc.content) })),
      preferences: preference ? [{ userId: ctx.userId, label: 'Working hours', value: `${preference.dayStart}–${preference.dayEnd} on ${preference.workDays.map((day) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][day]).join(', ')}`, sourceId: null }] : [],
    });
    let created = 0;
    for (const candidate of candidates) {
      const print = fingerprint({ scope: candidate.scope, ownerId: candidate.ownerId, projectId: candidate.projectId, agentKey: null, content: candidate.content });
      const result = await this.prisma.memoryItem.createMany({ data: [{ workspaceId, scope: candidate.scope, ownerId: candidate.ownerId, projectId: candidate.projectId, kind: candidate.kind, subject: candidate.subject, content: candidate.content, status: 'CANDIDATE', sourceType: candidate.sourceType, sourceId: candidate.sourceId, sourceLabel: candidate.sourceLabel.slice(0, 200), reason: candidate.reason.slice(0, 300), fingerprint: print, createdById: null }], skipDuplicates: true });
      if (result.count) {
        created += 1;
        const row = await this.prisma.memoryItem.findUniqueOrThrow({ where: { workspaceId_fingerprint: { workspaceId, fingerprint: print } }, select: { id: true } });
        await this.prisma.memoryVersion.create({ data: { memoryId: row.id, version: 1, subject: candidate.subject, content: candidate.content, status: 'CANDIDATE', note: 'Detected' } });
      }
    }
    return { found: candidates.length, created, alreadyKnown: candidates.length - created, skippedSensitive, sharedDetection: shared };
  }

  /**
   * Memories for AVEN Intelligence (the recall_memory tool) and the command bar: active, unexpired, visible to this person, and for agent
   * memory only the agent asking. Marks them used. Returns nothing when the AI policy has memory switched off (except personal memory).
   */
  async recall(ctx: MemberContext, query: string, agentKey?: string, limit = 8) {
    const shared = (await aiPolicyFor(this.prisma, ctx.workspaceId)).allowMemory;
    const rows = await this.prisma.memoryItem.findMany({ where: { AND: [this.visible(ctx)], status: 'ACTIVE', OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }], ...(shared ? {} : { scope: 'PERSONAL' }) }, orderBy: { updatedAt: 'desc' }, take: 400 });
    const usable = rows.filter((row) => row.scope !== 'AGENT' || row.agentKey === agentKey);
    const found = rank(query, usable, limit);
    if (found.length) await this.prisma.memoryItem.updateMany({ where: { id: { in: found.map((row) => row.id) } }, data: { lastUsedAt: new Date(), useCount: { increment: 1 } } });
    return found.map((row) => ({ id: row.id, scope: row.scope as Scope, kind: row.kind, subject: row.subject, content: row.content, source: row.sourceLabel ?? row.sourceType, updatedAt: row.updatedAt }));
  }
}

/** Document text split into its blocks, one per line, so "term: definition" lines stay separate. */
function documentPlainTextLines(content: string): string {
  try {
    const parsed = JSON.parse(content) as { blocks?: { text?: unknown }[] };
    if (Array.isArray(parsed.blocks)) return parsed.blocks.map((block) => (typeof block.text === 'string' ? block.text : '')).join('\n');
  } catch { /* plain text */ }
  return documentPlainText(content);
}
