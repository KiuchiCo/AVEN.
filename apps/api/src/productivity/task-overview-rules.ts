import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';

/**
 * My Tasks, counted and grouped by the database instead of the browser. The browser sends its own calendar day (`today`)
 * and the last day of its week (`weekEnd`) as YYYY-MM-DD, because "due today" depends on where the person is; a task's day
 * is the date part of its due time, exactly as the screen showed it before.
 */
export const groupings = ['DUE', 'PROJECT', 'PRIORITY', 'STATUS'] as const;
export type Grouping = (typeof groupings)[number];
const statusFilters = ['OPEN', 'ALL', 'COMPLETED'] as const;
const quickFilters = ['TODAY', 'WEEK', 'HIGH'] as const;
const priorities = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const;
const statuses = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'COMPLETED', 'CANCELLED'] as const;
export const boardColumns = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'COMPLETED'] as const;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const day = 86_400_000;

export type OverviewQuery = {
  today: string; weekEnd: string; groupBy: Grouping; status: (typeof statusFilters)[number]; board: boolean; mine: boolean;
  projectId?: string; priority?: (typeof priorities)[number]; label?: string; q?: string; quick?: (typeof quickFilters)[number];
  limit: number; group?: string; skip: number;
};

const dayKey = (value: unknown, name: string) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) throw new BadRequestException(`${name} must be a date (YYYY-MM-DD).`);
  return value;
};
const oneOf = <T extends readonly string[]>(value: unknown, allowed: T, name: string): T[number] | undefined => {
  if (value === undefined || value === '') return undefined;
  if (typeof value !== 'string' || !(allowed as readonly string[]).includes(value)) throw new BadRequestException(`${name} must be one of ${allowed.join(', ')}.`);
  return value as T[number];
};
const count = (value: unknown, name: string, fallback: number, max: number) => {
  if (value === undefined || value === '') return fallback;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 0 || number > max) throw new BadRequestException(`${name} must be a whole number up to ${max}.`);
  return number;
};

export function parseOverviewQuery(query: Record<string, unknown>): OverviewQuery {
  const today = dayKey(query.today, 'today'); const weekEnd = dayKey(query.weekEnd, 'weekEnd');
  if (weekEnd < today) throw new BadRequestException('weekEnd cannot be before today.');
  const projectId = typeof query.projectId === 'string' && query.projectId !== '' ? query.projectId : undefined;
  if (projectId && !uuid.test(projectId)) throw new BadRequestException('projectId must be a project id.');
  const label = typeof query.label === 'string' && query.label.trim() ? query.label.trim().toLocaleLowerCase() : undefined;
  if (label && (label.length > 32 || !/^[\p{L}\p{N}_-]+$/u.test(label))) throw new BadRequestException('Task label must be 1–32 letters, numbers, underscores, or hyphens.');
  const q = typeof query.q === 'string' && query.q.trim() ? query.q.trim().slice(0, 100) : undefined;
  const group = typeof query.group === 'string' && query.group !== '' ? query.group : undefined;
  if (group !== undefined && group.length > 40) throw new BadRequestException('group is not valid.');
  return {
    today, weekEnd, groupBy: oneOf(query.groupBy, groupings, 'groupBy') ?? 'DUE', status: oneOf(query.status, statusFilters, 'status') ?? 'OPEN',
    board: query.board === 'true', mine: query.mine === 'true', projectId, priority: oneOf(query.priority, priorities, 'priority'), label, q,
    quick: oneOf(query.quick, quickFilters, 'quick'), limit: count(query.limit, 'limit', 50, 200) || 50, group, skip: count(query.skip, 'skip', 0, 100_000),
  };
}

/** The UTC instants that bound each day bucket (a task's day is the date part of its due time). */
export function dayBounds(today: string, weekEnd: string) {
  const start = Date.parse(`${today}T00:00:00.000Z`);
  return { todayStart: new Date(start), tomorrow: new Date(start + day), afterWeek: new Date(Date.parse(`${weekEnd}T00:00:00.000Z`) + day) };
}

/** Due-date groups in the order the screen shows them: overdue, today, this week, upcoming, no date. */
export function dueBuckets(bounds: ReturnType<typeof dayBounds>): [string, Prisma.TaskWhereInput][] {
  return [
    ['1', { dueAt: { lt: bounds.todayStart } }],
    ['2', { dueAt: { gte: bounds.todayStart, lt: bounds.tomorrow } }],
    ['3', { dueAt: { gte: bounds.tomorrow, lt: bounds.afterWeek } }],
    ['4', { dueAt: { gte: bounds.afterWeek } }],
    ['5', { dueAt: null }],
  ];
}

/** Every filter except status: the board shows status as its columns. `matchingLabels` are the visible labels containing the search text. */
export function matchingWhere(query: OverviewQuery, userId: string, bounds: ReturnType<typeof dayBounds>, matchingLabels: string[]): Prisma.TaskWhereInput[] {
  const parts: Prisma.TaskWhereInput[] = [];
  if (query.label) parts.push({ labels: { has: query.label } });
  if (query.mine) parts.push({ assigneeId: userId });
  if (query.projectId) parts.push({ projectId: query.projectId });
  if (query.priority) parts.push({ priority: query.priority });
  if (query.q) parts.push({ OR: [{ title: { contains: query.q, mode: 'insensitive' } }, ...(matchingLabels.length ? [{ labels: { hasSome: matchingLabels } }] : [])] });
  if (query.quick === 'TODAY') parts.push({ dueAt: { gte: bounds.todayStart, lt: bounds.tomorrow } });
  if (query.quick === 'WEEK') parts.push({ dueAt: { gte: bounds.tomorrow, lt: bounds.afterWeek } });
  if (query.quick === 'HIGH') parts.push({ priority: { in: ['HIGH', 'URGENT'] } });
  return parts;
}

export const openWhere: Prisma.TaskWhereInput = { status: { notIn: ['COMPLETED', 'CANCELLED'] } };

/** The list's status filter (quick filters always mean open work). The board has none: its columns are the statuses. */
export function statusWhere(query: OverviewQuery): Prisma.TaskWhereInput[] {
  if (query.board) return [{ status: { in: [...boardColumns] } }];
  if (query.quick || query.status === 'OPEN') return [openWhere];
  if (query.status === 'COMPLETED') return [{ status: 'COMPLETED' }];
  return [];
}

/** The extra condition for one group, or null if the key is not a group of this grouping. */
export function groupWhere(groupBy: Grouping, key: string, bounds: ReturnType<typeof dayBounds>): Prisma.TaskWhereInput | null {
  if (groupBy === 'DUE') return dueBuckets(bounds).find(([bucket]) => bucket === key)?.[1] ?? null;
  if (groupBy === 'PRIORITY') return (priorities as readonly string[]).includes(key) ? { priority: key as (typeof priorities)[number] } : null;
  if (groupBy === 'STATUS') return (statuses as readonly string[]).includes(key) ? { status: key as (typeof statuses)[number] } : null;
  if (key === '_') return { projectId: null };
  return uuid.test(key) ? { projectId: key } : null;
}

/** Rows inside a group: by due day (no date last), then most urgent first; id keeps pages stable. */
export const rowOrder: Prisma.TaskOrderByWithRelationInput[] = [{ dueAt: { sort: 'asc', nulls: 'last' } }, { priority: 'desc' }, { id: 'asc' }];

/** What task lists, boards, pickers and charts show: no description, dependencies or milestone, and events only counted by id. */
export const taskSummarySelect = {
  id: true, title: true, status: true, priority: true, labels: true, dueAt: true, startAt: true, recurrence: true, createdAt: true, updatedAt: true,
  project: { select: { id: true, name: true } },
  assignee: { select: { id: true, displayName: true } },
  parent: { select: { id: true, title: true } },
  subtasks: { select: { id: true, status: true } },
  events: { select: { id: true } },
} satisfies Prisma.TaskSelect;
