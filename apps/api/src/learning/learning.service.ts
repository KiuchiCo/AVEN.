import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { memberContext, type MemberContext } from '../auth/member-context.js';
import { ApprovalsService } from '../approvals/approvals.service.js';
import { body, id, int, list, pick, text } from '../common/parse.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { blocksOf } from '../documents-intel/document-rules.js';
import { freeIntervals, workingWindows } from '../scheduling/scheduling-rules.js';
import { SchedulingService } from '../scheduling/scheduling.service.js';
import { generatePack, grade, mastery, review, type Objective, type Source } from './learning-rules.js';

/**
 * The Learning Engine (Study Coach's study system). Packs come only from documents and Knowledge the creator can read; personal packs are
 * theirs alone, workspace packs are visible to members. Progress (card states, answers, mastery) is always personal. Study sessions are
 * proposed into Approvals, never put on the calendar directly.
 */
@Injectable()
export class LearningService {
  constructor(private readonly prisma: PrismaService, private readonly approvals: ApprovalsService, private readonly scheduling: SchedulingService) {}

  private visible(ctx: MemberContext): Prisma.LearningPackWhereInput { return { workspaceId: ctx.workspaceId, OR: [{ createdById: ctx.userId }, { visibility: 'WORKSPACE' }] }; }

  /** Ids of documents and Knowledge items inside team-only projects this person is outside. A pack built from one is not theirs to see, whoever shared it. */
  private async hiddenSources(ctx: MemberContext) {
    const projects = [...ctx.hidden];
    if (!projects.length) return new Set<string>();
    const [documents, items] = await Promise.all([
      this.prisma.document.findMany({ where: { workspaceId: ctx.workspaceId, projectId: { in: projects } }, select: { id: true } }),
      this.prisma.knowledgeItem.findMany({ where: { workspaceId: ctx.workspaceId, projectId: { in: projects } }, select: { id: true } }),
    ]);
    return new Set([...documents, ...items].map((row) => row.id));
  }

  private usesHidden(pack: { sources: unknown }, hidden: Set<string>) {
    return Array.isArray(pack.sources) && (pack.sources as { id?: string }[]).some((source) => source?.id && hidden.has(source.id));
  }

  private async pack(ctx: MemberContext, packId: string) {
    const pack = await this.prisma.learningPack.findFirst({ where: { id: packId, AND: [this.visible(ctx)] }, include: { items: { orderBy: { createdAt: 'asc' } } } });
    if (!pack || this.usesHidden(pack, await this.hiddenSources(ctx))) throw new NotFoundException('Study pack not found.');
    return pack;
  }

  async list(identity: AuthenticatedIdentity, workspaceId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    const [packs, due] = await Promise.all([
      this.prisma.learningPack.findMany({ where: this.visible(ctx), orderBy: { updatedAt: 'desc' }, take: 100, select: { id: true, title: true, visibility: true, createdById: true, origin: true, sources: true, updatedAt: true, _count: { select: { items: true } } } }),
      this.prisma.learningCardState.groupBy({ by: ['packId'], where: { workspaceId, userId: ctx.userId, dueAt: { lte: new Date() } }, _count: true }),
    ]);
    const dueBy = new Map(due.map((row) => [row.packId, row._count]));
    const hidden = await this.hiddenSources(ctx);
    return packs.filter((pack) => !this.usesHidden(pack, hidden)).map((pack) => ({ ...pack, mine: pack.createdById === ctx.userId, due: dueBy.get(pack.id) ?? 0 }));
  }

  /** Builds a pack from sources the person can read (documents in visible projects, Knowledge items). */
  async create(identity: AuthenticatedIdentity, workspaceId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const data = body(input);
    const refs = list(data.sources, 'Sources', 10, (raw) => { const row = body(raw); return { type: pick(row.type, ['DOCUMENT', 'KNOWLEDGE'] as const, 'Source type'), id: id(row.id, 'Source')! }; });
    if (!refs.length) throw new ForbiddenException('Choose at least one document or Knowledge item to study.');
    const sources: Source[] = [];
    for (const ref of refs) {
      if (ref.type === 'DOCUMENT') {
        const doc = await this.prisma.document.findFirst({ where: { id: ref.id, workspaceId }, select: { id: true, title: true, content: true, projectId: true } });
        if (!doc || (doc.projectId && ctx.hidden.has(doc.projectId))) throw new NotFoundException('A document was not found, or you cannot see it.');
        sources.push({ type: 'DOCUMENT', id: doc.id, title: doc.title, blocks: blocksOf(doc.content) });
      } else {
        const item = await this.prisma.knowledgeItem.findFirst({ where: { id: ref.id, workspaceId, archivedAt: null }, select: { id: true, title: true, content: true, projectId: true } });
        if (!item || (item.projectId && ctx.hidden.has(item.projectId))) throw new NotFoundException('A Knowledge item was not found, or you cannot see it.');
        sources.push({ type: 'KNOWLEDGE', id: item.id, title: item.title, blocks: item.content.split(/\n+/).map((line, index) => ({ id: `k${index}`, type: /^#{1,3}\s/.test(line) ? 'HEADING_2' : 'PARAGRAPH', text: line.replace(/^#{1,3}\s/, '') })) });
      }
    }
    const generated = generatePack(sources);
    const visibility = pick(data.visibility, ['PERSONAL', 'WORKSPACE'] as const, 'Visibility', 'PERSONAL');
    const pack = await this.prisma.learningPack.create({ data: { workspaceId, createdById: ctx.userId, title: text(data.title, 'Title', 200, false) ?? `Study: ${sources[0].title}`.slice(0, 200), visibility, sources: sources.map((source) => ({ type: source.type, id: source.id, title: source.title })), objectives: generated.objectives as unknown as Prisma.InputJsonValue, summary: generated.summary, items: { create: generated.items.map((item) => ({ ...item, citation: item.citation as Prisma.InputJsonValue })) } }, include: { items: true } });
    if (pack.items.length) await this.prisma.learningCardState.createMany({ data: pack.items.map((item) => ({ itemId: item.id, userId: ctx.userId, workspaceId, packId: pack.id })) });
    return { ...pack, note: pack.items.length ? `Made ${pack.items.length} items from ${sources.length} source${sources.length === 1 ? '' : 's'}.` : 'No definitions, figures or dated facts were found to make cards from. Add “term: definition” lines or headings to the source.' };
  }

  async get(identity: AuthenticatedIdentity, workspaceId: string, packId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    const pack = await this.pack(ctx, packId);
    const [states, reviews] = await Promise.all([
      this.prisma.learningCardState.findMany({ where: { packId, userId: ctx.userId } }),
      this.prisma.learningReview.findMany({ where: { userId: ctx.userId, itemId: { in: pack.items.map((item) => item.id) } }, select: { itemId: true, correct: true, createdAt: true } }),
    ]);
    return { ...pack, mine: pack.createdById === ctx.userId, states, mastery: mastery(pack.objectives as unknown as Objective[], pack.items, reviews, new Map(states.map((state) => [state.itemId, state.lapses]))) };
  }

  async remove(identity: AuthenticatedIdentity, workspaceId: string, packId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const pack = await this.pack(ctx, packId);
    if (pack.createdById !== ctx.userId && !ctx.isAdmin) throw new ForbiddenException('Only the pack’s creator or an administrator can delete it.');
    await this.prisma.learningPack.delete({ where: { id: pack.id } });
    return { deleted: true };
  }

  /** Cards due now across the person's packs (new cards from workspace packs join at up to 10 a day). */
  async due(identity: AuthenticatedIdentity, workspaceId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    const states = await this.prisma.learningCardState.findMany({ where: { workspaceId, userId: ctx.userId, dueAt: { lte: new Date() } }, orderBy: { dueAt: 'asc' }, take: 30, include: { item: { select: { id: true, kind: true, prompt: true, answer: true, choices: true, citation: true, packId: true } } } });
    const week = await this.prisma.learningCardState.findMany({ where: { workspaceId, userId: ctx.userId, dueAt: { lte: new Date(Date.now() + 7 * 86_400_000) } }, select: { dueAt: true } });
    const forecast = Array.from({ length: 7 }, (_, index) => { const end = Date.now() + (index + 1) * 86_400_000; return { day: new Date(end - 86_400_000).toISOString().slice(0, 10), due: week.filter((state) => state.dueAt.getTime() <= end && (index === 0 || state.dueAt.getTime() > end - 86_400_000)).length }; });
    // A card from a pack whose source the person can no longer see (they left the project) is not shown.
    const hidden = await this.hiddenSources(ctx);
    const blocked = hidden.size ? new Set((await this.prisma.learningPack.findMany({ where: { id: { in: [...new Set(states.map((state) => state.packId))] } }, select: { id: true, sources: true } })).filter((pack) => this.usesHidden(pack, hidden)).map((pack) => pack.id)) : new Set<string>();
    return { cards: states.filter((state) => !blocked.has(state.packId)).map((state) => ({ ...state.item, dueAt: state.dueAt, repetitions: state.repetitions })), forecast };
  }

  private async record(ctx: MemberContext, itemId: string, packId: string, result: { correct: boolean; grade: number }, mode: 'STUDY' | 'EXAM') {
    const existing = await this.prisma.learningCardState.findUnique({ where: { itemId_userId: { itemId, userId: ctx.userId } } });
    const next = review(existing ?? { easiness: 2.5, interval: 0, repetitions: 0, lapses: 0, dueAt: new Date() }, result.grade, new Date());
    await this.prisma.learningCardState.upsert({ where: { itemId_userId: { itemId, userId: ctx.userId } }, create: { itemId, userId: ctx.userId, workspaceId: ctx.workspaceId, packId, ...next, lastReviewedAt: new Date(), lastGrade: result.grade }, update: { ...next, lastReviewedAt: new Date(), lastGrade: result.grade } });
    await this.prisma.learningReview.create({ data: { itemId, userId: ctx.userId, workspaceId: ctx.workspaceId, grade: result.grade, correct: result.correct, mode } });
    return next;
  }

  /** A study answer: either a self-grade (0–5, after seeing the answer) or a typed answer marked by the rules. */
  async answer(identity: AuthenticatedIdentity, workspaceId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    const data = body(input);
    const item = await this.prisma.learningItem.findFirst({ where: { id: id(data.itemId, 'Card')!, pack: this.visible(ctx) } });
    if (!item) throw new NotFoundException('Card not found.');
    const result = data.grade !== undefined ? { grade: int(data.grade, 'Grade', 0, 5), correct: (data.grade as number) >= 3 } : grade(item, text(data.answer, 'Answer', 2000)!);
    const next = await this.record(ctx, item.id, item.packId, result, 'STUDY');
    return { ...result, answer: item.answer, citation: item.citation, nextDue: next.dueAt };
  }

  /** An exam: a fixed set of questions without their answers; marked on submission and counted as evidence. */
  async exam(identity: AuthenticatedIdentity, workspaceId: string, packId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    const pack = await this.pack(ctx, packId);
    const count = int(body(input ?? {}).count, 'Questions', 1, 50, 10);
    const questions = [...pack.items].sort(() => Math.random() - 0.5).slice(0, count).map((item) => ({ id: item.id, kind: item.kind, prompt: item.prompt, choices: item.choices }));
    return { packId, questions };
  }

  async submitExam(identity: AuthenticatedIdentity, workspaceId: string, packId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    const pack = await this.pack(ctx, packId);
    const answers = list(body(input).answers, 'Answers', 50, (raw) => { const row = body(raw); return { itemId: id(row.itemId, 'Question')!, answer: typeof row.answer === 'string' ? row.answer.slice(0, 2000) : '' }; });
    const byId = new Map(pack.items.map((item) => [item.id, item]));
    const results = [];
    for (const answer of answers) {
      const item = byId.get(answer.itemId); if (!item) continue;
      const result = grade(item, answer.answer);
      await this.record(ctx, item.id, pack.id, result, 'EXAM');
      results.push({ itemId: item.id, prompt: item.prompt, given: answer.answer, answer: item.answer, correct: result.correct, citation: item.citation });
    }
    return { score: results.length ? Math.round(results.filter((row) => row.correct).length / results.length * 100) : 0, results };
  }

  /**
   * Proposes study sessions (30 minutes, in free working time) on the next days that have cards due. Each one goes to Approvals as a
   * proposed calendar event; nothing is added until the person approves it.
   */
  async scheduleStudy(identity: AuthenticatedIdentity, workspaceId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const days = int(body(input ?? {}).days, 'Days', 1, 7, 5);
    const preference = await this.scheduling.preference(workspaceId, ctx.userId);
    const from = new Date(); const to = new Date(from.getTime() + days * 86_400_000);
    const free = freeIntervals(workingWindows(preference, from, to), await this.scheduling.busy(ctx, from, to));
    const states = await this.prisma.learningCardState.findMany({ where: { workspaceId, userId: ctx.userId, dueAt: { lte: to } }, select: { dueAt: true } });
    const proposed: { id: string; startsAt: string; cards: number }[] = [];
    for (let offset = 0; offset < days; offset += 1) {
      const dayEnd = new Date(from.getTime() + (offset + 1) * 86_400_000);
      const cards = states.filter((state) => state.dueAt <= dayEnd).length - proposed.reduce((sum, item) => sum + item.cards, 0);
      if (cards <= 0) continue;
      const slot = free.find((interval) => interval.start >= new Date(from.getTime() + offset * 86_400_000) && interval.start < dayEnd && interval.end.getTime() - interval.start.getTime() >= 30 * 60_000);
      if (!slot) continue;
      const startsAt = slot.start.toISOString(); const endsAt = new Date(slot.start.getTime() + 30 * 60_000).toISOString();
      const actionId = await this.approvals.propose({ workspaceId, source: 'LEARNING', initiator: 'Learning Engine', proposedById: ctx.userId, tool: 'create_event', summary: `Study session: ${cards} card${cards === 1 ? '' : 's'} due`, toolInput: { title: 'Study session', startsAt, endsAt, type: 'FOCUS', description: `Review ${cards} due card${cards === 1 ? '' : 's'} in AVEN Learning.` } });
      proposed.push({ id: actionId, startsAt, cards });
    }
    return { proposed, note: proposed.length ? 'Review the proposed sessions in Approvals. Nothing is on your calendar yet.' : 'No cards are due in that time, or there is no free working time.' };
  }
}
