import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { memberContext, type MemberContext } from '../auth/member-context.js';
import { body, bool, id, int, list, onlyKeys, pick, text } from '../common/parse.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { zonedToUtc } from '../productivity/ics.js';
import { expandRecurringEvent } from '../productivity/intelligence.service.js';
import { ProductivityService } from '../productivity/productivity.service.js';
import { visibleEventWhere, visibleTaskWhere } from '../productivity/project-rules.js';
import { SystemEventsService } from '../systems/system-events.service.js';
import { buildPlan, checkBlocks, comparePlans, defaultPreference, freeIntervals, strategies, workingWindows, type Block, type Interval, type PlanTask, type Preference, type Strategy } from './scheduling-rules.js';

const time = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Smart Scheduling: plans a person's own open work into their free working time. Every event they can see counts as busy (AVEN events
 * have no attendee list), so a plan never overlaps a commitment. Plans are drafts until accepted; accepting only adds focus events, each
 * recorded and undoable for 7 days in Approvals. Existing events are never moved or replaced.
 */
@Injectable()
export class SchedulingService {
  constructor(private readonly prisma: PrismaService, private readonly productivity: ProductivityService, private readonly events: SystemEventsService) {}

  async preference(workspaceId: string, userId: string): Promise<Preference & { saved: boolean }> {
    const row = await this.prisma.workPreference.findUnique({ where: { workspaceId_userId: { workspaceId, userId } } });
    if (row) return { timeZone: row.timeZone, dayStart: row.dayStart, dayEnd: row.dayEnd, workDays: row.workDays, focusBlockMinutes: row.focusBlockMinutes, protectFocus: row.protectFocus, defaultTaskMinutes: row.defaultTaskMinutes, saved: true };
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { timeZone: true } });
    return { ...defaultPreference, timeZone: user?.timeZone ?? 'UTC', saved: false };
  }

  async getPreference(identity: AuthenticatedIdentity, workspaceId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    return this.preference(workspaceId, ctx.userId);
  }

  async setPreference(identity: AuthenticatedIdentity, workspaceId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const data = body(input);
    onlyKeys(data, ['timeZone', 'dayStart', 'dayEnd', 'workDays', 'focusBlockMinutes', 'protectFocus', 'defaultTaskMinutes']);
    const current = await this.preference(workspaceId, ctx.userId);
    const next = {
      timeZone: data.timeZone === undefined ? current.timeZone : text(data.timeZone, 'Time zone', 64)!,
      dayStart: data.dayStart === undefined ? current.dayStart : String(data.dayStart), dayEnd: data.dayEnd === undefined ? current.dayEnd : String(data.dayEnd),
      workDays: data.workDays === undefined ? current.workDays : [...new Set(list(data.workDays, 'Working days', 7, (day) => int(day, 'Working day', 0, 6)))].sort(),
      focusBlockMinutes: data.focusBlockMinutes === undefined ? current.focusBlockMinutes : int(data.focusBlockMinutes, 'Focus length', 25, 240),
      protectFocus: data.protectFocus === undefined ? current.protectFocus : bool(data.protectFocus, 'Protect focus'),
      defaultTaskMinutes: data.defaultTaskMinutes === undefined ? current.defaultTaskMinutes : int(data.defaultTaskMinutes, 'Default task length', 15, 480),
    };
    if (!zonedToUtc(0, next.timeZone)) throw new BadRequestException('Choose a valid time zone.');
    if (!time.test(next.dayStart) || !time.test(next.dayEnd) || next.dayStart >= next.dayEnd) throw new BadRequestException('Working hours must look like 09:00–17:00, with the start before the end.');
    if (!next.workDays.length) throw new BadRequestException('Choose at least one working day.');
    await this.prisma.workPreference.upsert({ where: { workspaceId_userId: { workspaceId, userId: ctx.userId } }, create: { workspaceId, userId: ctx.userId, ...next }, update: next });
    return this.preference(workspaceId, ctx.userId);
  }

  /** Sets or clears a person's estimate for a task they can see. Estimates are never made up by AVEN. */
  async setEstimate(identity: AuthenticatedIdentity, workspaceId: string, taskId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const task = await this.prisma.task.findFirst({ where: { id: taskId, workspaceId, ...visibleTaskWhere(ctx.viewer) }, select: { id: true } });
    if (!task) throw new NotFoundException('Task not found in this workspace.');
    const minutes = body(input).minutes;
    if (minutes === null) { await this.prisma.taskEstimate.deleteMany({ where: { taskId } }); return { taskId, minutes: null }; }
    const value = int(minutes, 'Estimate (minutes)', 5, 6000);
    await this.prisma.taskEstimate.upsert({ where: { taskId }, create: { taskId, workspaceId, minutes: value, setById: ctx.userId }, update: { minutes: value, setById: ctx.userId } });
    return { taskId, minutes: value };
  }

  /** Everything on the person's calendar between two instants (recurring events expanded), as busy time. */
  async busy(ctx: MemberContext, from: Date, to: Date): Promise<Interval[]> {
    const rows = await this.prisma.calendarEvent.findMany({ where: { workspaceId: ctx.workspaceId, AND: [visibleEventWhere(ctx.userId), { OR: [{ startsAt: { gte: new Date(from.getTime() - 86_400_000), lt: to } }, { recurrence: { not: null } }] }] }, take: 2000, select: { id: true, title: true, startsAt: true, endsAt: true, isAllDay: true, recurrence: true, recurrenceInterval: true, recurrenceUntil: true, recurrenceTimeZone: true, task: { select: { title: true } }, projectId: true, taskId: true } });
    return rows.flatMap((row) => row.isAllDay ? [] : expandRecurringEvent(row as never, from, to).map((occurrence) => ({ start: occurrence.startsAt, end: occurrence.endsAt ?? new Date(occurrence.startsAt.getTime() + 30 * 60_000) })));
  }

  private async candidates(ctx: MemberContext, taskIds?: string[]): Promise<PlanTask[]> {
    const rows = await this.prisma.task.findMany({ where: { workspaceId: ctx.workspaceId, assigneeId: ctx.userId, status: { notIn: ['COMPLETED', 'CANCELLED'] }, ...visibleTaskWhere(ctx.viewer), ...(taskIds ? { id: { in: taskIds } } : {}) }, orderBy: [{ dueAt: { sort: 'asc', nulls: 'last' } }], take: 80, select: { id: true, title: true, priority: true, dueAt: true, estimate: { select: { minutes: true } }, dependsOn: { where: { status: { notIn: ['COMPLETED', 'CANCELLED'] } }, select: { id: true } } } });
    return rows.map((row) => ({ id: row.id, title: row.title, priority: row.priority, dueAt: row.dueAt, estimateMinutes: row.estimate?.minutes ?? null, blockedBy: row.dependsOn.map((item) => item.id) }));
  }

  async candidateList(identity: AuthenticatedIdentity, workspaceId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    return { tasks: await this.candidates(ctx), preference: await this.preference(workspaceId, ctx.userId) };
  }

  private horizon(days: number, preference: Preference) {
    const now = new Date(Math.ceil(Date.now() / (15 * 60_000)) * 15 * 60_000);
    return { from: now, to: new Date(now.getTime() + days * 86_400_000), windows: workingWindows(preference, now, new Date(now.getTime() + days * 86_400_000)) };
  }

  /** Previews of the same work under each strategy, with a per-task comparison of the first two picked. Nothing is saved. */
  async compare(identity: AuthenticatedIdentity, workspaceId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    const data = body(input);
    const days = int(data.days, 'Days', 1, 14, 5);
    const preference = await this.preference(workspaceId, ctx.userId);
    const { from, to, windows } = this.horizon(days, preference);
    const free = freeIntervals(windows, await this.busy(ctx, from, to));
    const tasks = await this.candidates(ctx);
    const pair = list(data.strategies ?? ['DEADLINE', 'PRIORITY'], 'Strategies', 3, (item) => pick(item, strategies, 'Strategy'));
    const plans = Object.fromEntries(strategies.map((strategy) => [strategy, buildPlan({ tasks, free, preference, strategy, now: from })]));
    return { plans, comparison: pair.length >= 2 ? comparePlans(plans[pair[0]], plans[pair[1]]) : [], horizon: { from, to }, preference, busyRule: 'Every event you can see counts as busy, because AVEN events have no attendee list.' };
  }

  /** Builds and saves a draft plan. Earlier drafts stay until another plan is accepted. */
  async create(identity: AuthenticatedIdentity, workspaceId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const data = body(input);
    onlyKeys(data, ['strategy', 'days', 'taskIds', 'name']);
    const strategy = pick(data.strategy, strategies, 'Strategy', 'BALANCED');
    const days = int(data.days, 'Days', 1, 14, 5);
    const taskIds = data.taskIds === undefined ? undefined : list(data.taskIds, 'Tasks', 80, (item) => id(item, 'Task')!);
    const preference = await this.preference(workspaceId, ctx.userId);
    const { from, to, windows } = this.horizon(days, preference);
    const free = freeIntervals(windows, await this.busy(ctx, from, to));
    const plan = buildPlan({ tasks: await this.candidates(ctx, taskIds), free, preference, strategy, now: from, idFor: () => randomUUID() });
    return this.prisma.schedulePlan.create({ data: { workspaceId, userId: ctx.userId, name: text(data.name, 'Name', 80, false) ?? `${strategy.charAt(0)}${strategy.slice(1).toLowerCase()} plan, ${days} day${days === 1 ? '' : 's'}`, strategy, horizonStart: from, horizonEnd: to, blocks: plan.blocks as unknown as Prisma.InputJsonValue, unscheduled: plan.unscheduled as unknown as Prisma.InputJsonValue, stats: plan.stats } });
  }

  async list(identity: AuthenticatedIdentity, workspaceId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    return this.prisma.schedulePlan.findMany({ where: { workspaceId, userId: ctx.userId }, orderBy: { createdAt: 'desc' }, take: 20 });
  }

  private async own(ctx: MemberContext, planId: string) {
    const plan = await this.prisma.schedulePlan.findFirst({ where: { id: planId, workspaceId: ctx.workspaceId, userId: ctx.userId } });
    if (!plan) throw new NotFoundException('Plan not found.');
    return plan;
  }

  async get(identity: AuthenticatedIdentity, workspaceId: string, planId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    return this.own(ctx, planId);
  }

  /** Edits a draft: move (drag), resize, lock or remove blocks. Every block is re-checked against the calendar and each other. */
  async edit(identity: AuthenticatedIdentity, workspaceId: string, planId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const plan = await this.own(ctx, planId);
    if (plan.status !== 'DRAFT') throw new ConflictException('Only a draft plan can be changed.');
    const current = new Map((plan.blocks as unknown as Block[]).map((block) => [block.id, block]));
    const blocks = list(body(input).blocks, 'Blocks', 200, (raw) => {
      const row = body(raw);
      const existing = current.get(String(row.id));
      if (!existing) throw new BadRequestException('A block in the change is not part of this plan.');
      const startsAt = typeof row.startsAt === 'string' ? new Date(row.startsAt).toISOString() : existing.startsAt;
      const endsAt = typeof row.endsAt === 'string' ? new Date(row.endsAt).toISOString() : existing.endsAt;
      return { ...existing, startsAt, endsAt, locked: row.locked === undefined ? existing.locked : bool(row.locked, 'Locked') };
    });
    if (blocks.some((block) => Date.parse(block.startsAt) < plan.horizonStart.getTime() - 86_400_000)) throw new BadRequestException('Blocks cannot be moved into the past.');
    const problem = checkBlocks(blocks, await this.busy(ctx, plan.horizonStart, new Date(Math.max(plan.horizonEnd.getTime(), ...blocks.map((block) => Date.parse(block.endsAt))))));
    if (problem) throw new ConflictException(problem);
    return this.prisma.schedulePlan.update({ where: { id: plan.id }, data: { blocks: blocks as unknown as Prisma.InputJsonValue } });
  }

  /** Re-plans a draft around its locked blocks, which never move. */
  async rebuild(identity: AuthenticatedIdentity, workspaceId: string, planId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const plan = await this.own(ctx, planId);
    if (plan.status !== 'DRAFT') throw new ConflictException('Only a draft plan can be re-planned.');
    const strategy = pick(body(input ?? {}).strategy, strategies, 'Strategy', plan.strategy as Strategy);
    const preference = await this.preference(workspaceId, ctx.userId);
    const from = new Date(Math.max(Date.now(), plan.horizonStart.getTime()));
    const free = freeIntervals(workingWindows(preference, from, plan.horizonEnd), await this.busy(ctx, from, plan.horizonEnd));
    const locked = (plan.blocks as unknown as Block[]).filter((block) => block.locked);
    const result = buildPlan({ tasks: await this.candidates(ctx), free, preference, strategy, now: from, locked, idFor: () => randomUUID() });
    return this.prisma.schedulePlan.update({ where: { id: plan.id }, data: { strategy, blocks: result.blocks as unknown as Prisma.InputJsonValue, unscheduled: result.unscheduled as unknown as Prisma.InputJsonValue, stats: result.stats } });
  }

  /**
   * Accepts a draft: checks the calendar again (it may have changed), then adds one focus event per block, linked to its task. Each event is
   * recorded in Approvals as applied by this person, so it can be undone for 7 days. Other drafts are marked superseded.
   */
  async accept(identity: AuthenticatedIdentity, workspaceId: string, planId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const plan = await this.own(ctx, planId);
    if (plan.status !== 'DRAFT') throw new ConflictException('This plan has already been decided.');
    const blocks = (plan.blocks as unknown as Block[]).filter((block) => Date.parse(block.endsAt) > Date.now());
    if (!blocks.length) throw new BadRequestException('This plan has nothing left to schedule.');
    const problem = checkBlocks(blocks, await this.busy(ctx, new Date(Math.min(...blocks.map((block) => Date.parse(block.startsAt)))), new Date(Math.max(...blocks.map((block) => Date.parse(block.endsAt))))));
    if (problem) throw new ConflictException(`Your calendar changed since this plan was made: ${problem} Re-plan it first.`);
    const claimed = await this.prisma.schedulePlan.updateMany({ where: { id: plan.id, status: 'DRAFT' }, data: { status: 'ACCEPTED', acceptedAt: new Date() } });
    if (!claimed.count) throw new ConflictException('This plan has already been decided.');
    const created: { id: string; title: string }[] = [];
    for (const block of blocks) {
      const event = await this.productivity.createCalendarEvent(identity, workspaceId, { title: `Focus: ${block.title}`.slice(0, 200), startsAt: block.startsAt, endsAt: block.endsAt, type: 'FOCUS', taskId: block.taskId, description: 'Planned with Smart Scheduling.' }) as { id: string; title: string };
      await this.prisma.actionRecord.create({ data: { id: randomUUID(), workspaceId, source: 'SCHEDULER', initiator: 'Smart Scheduling', proposedById: ctx.userId, tool: 'create_event', summary: `Focus time for “${block.title.slice(0, 200)}”`, targetType: 'EVENT', targetId: event.id, after: { startsAt: block.startsAt, endsAt: block.endsAt, taskId: block.taskId }, status: 'APPLIED', reversible: true, decidedById: ctx.userId, decidedAt: new Date(), appliedAt: new Date() } });
      created.push(event);
    }
    await this.prisma.schedulePlan.updateMany({ where: { workspaceId, userId: ctx.userId, status: 'DRAFT', id: { not: plan.id } }, data: { status: 'SUPERSEDED' } });
    await this.events.emit({ workspaceId, type: 'schedule.accepted', entityType: 'PLAN', entityId: plan.id, actorId: ctx.userId, data: { events: created.length } });
    return { accepted: true, events: created.length };
  }

  async reject(identity: AuthenticatedIdentity, workspaceId: string, planId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const plan = await this.own(ctx, planId);
    if (plan.status !== 'DRAFT') throw new ConflictException('This plan has already been decided.');
    return this.prisma.schedulePlan.update({ where: { id: plan.id }, data: { status: 'REJECTED' } });
  }
}
