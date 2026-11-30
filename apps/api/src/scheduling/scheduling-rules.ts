import { zonedToUtc } from '../productivity/ics.js';

/**
 * Smart Scheduling and Workload rules that need no database. Times are real instants; working hours are read in the person's own time zone.
 * Estimates only come from people (TaskEstimate). A task without one uses the person's own default duration and is marked "assumed".
 */
export type Preference = { timeZone: string; dayStart: string; dayEnd: string; workDays: number[]; focusBlockMinutes: number; protectFocus: boolean; defaultTaskMinutes: number };
export const defaultPreference: Preference = { timeZone: 'UTC', dayStart: '09:00', dayEnd: '17:00', workDays: [1, 2, 3, 4, 5], focusBlockMinutes: 90, protectFocus: true, defaultTaskMinutes: 60 };
export type Interval = { start: Date; end: Date };
const minute = 60_000;

function localDate(at: Date, timeZone: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(at).map((part) => [part.type, Number(part.value)]));
  return { year: parts.year, month: parts.month, day: parts.day };
}

/** The person's working hours between two instants, as real intervals, day by day in their own time zone. */
export function workingWindows(preference: Preference, from: Date, to: Date): Interval[] {
  const [sh, sm] = preference.dayStart.split(':').map(Number); const [eh, em] = preference.dayEnd.split(':').map(Number);
  const first = localDate(from, preference.timeZone);
  const out: Interval[] = [];
  for (let offset = 0; offset < 400; offset += 1) {
    const date = new Date(Date.UTC(first.year, first.month - 1, first.day + offset));
    const start = zonedToUtc(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), sh, sm), preference.timeZone);
    const end = zonedToUtc(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), eh, em), preference.timeZone);
    if (!start || !end) break;
    if (start >= to) break;
    if (!preference.workDays.includes(date.getUTCDay())) continue;
    const clipped = { start: start < from ? from : start, end: end > to ? to : end };
    if (clipped.end > clipped.start) out.push(clipped);
  }
  return out;
}

/** Working time with busy intervals (existing events) taken out. */
export function freeIntervals(windows: Interval[], busy: Interval[]): Interval[] {
  const sorted = [...busy].sort((a, b) => a.start.getTime() - b.start.getTime());
  const out: Interval[] = [];
  for (const window of windows) {
    let cursor = window.start;
    for (const block of sorted) {
      if (block.end <= cursor || block.start >= window.end) continue;
      if (block.start > cursor) out.push({ start: cursor, end: block.start });
      if (block.end > cursor) cursor = block.end;
    }
    if (cursor < window.end) out.push({ start: cursor, end: window.end });
  }
  return out.filter((interval) => interval.end.getTime() - interval.start.getTime() >= 15 * minute);
}

export const minutesIn = (intervals: Interval[]) => Math.round(intervals.reduce((sum, item) => sum + (item.end.getTime() - item.start.getTime()), 0) / minute);

export type PlanTask = { id: string; title: string; priority: string; dueAt: Date | null; estimateMinutes: number | null; blockedBy: string[] };
export type Block = { id: string; taskId: string; title: string; startsAt: string; endsAt: string; locked: boolean; assumed: boolean; late: boolean };
export type Unscheduled = { taskId: string; title: string; reason: string };
export type Strategy = 'DEADLINE' | 'PRIORITY' | 'BALANCED';
export const strategies: Strategy[] = ['DEADLINE', 'PRIORITY', 'BALANCED'];
const priorityRank: Record<string, number> = { URGENT: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };

/**
 * Orders the work. DEADLINE: earliest due first, then priority. PRIORITY: highest priority first, then due date. BALANCED: priority rank
 * plus one rank per 3 days until due, lowest first — urgent near-term work leads, low-priority distant work trails.
 */
export function order(tasks: PlanTask[], strategy: Strategy, now: Date): PlanTask[] {
  const due = (task: PlanTask) => task.dueAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
  const balanced = (task: PlanTask) => (priorityRank[task.priority] ?? 2) + (task.dueAt ? Math.max(0, (task.dueAt.getTime() - now.getTime()) / (3 * 86_400_000)) : 10);
  return [...tasks].sort((a, b) => strategy === 'DEADLINE' ? due(a) - due(b) || (priorityRank[a.priority] ?? 2) - (priorityRank[b.priority] ?? 2)
    : strategy === 'PRIORITY' ? (priorityRank[a.priority] ?? 2) - (priorityRank[b.priority] ?? 2) || due(a) - due(b)
    : balanced(a) - balanced(b) || due(a) - due(b));
}

/**
 * Builds a plan: tasks in strategy order (a task waits for the tasks it depends on), each split into sessions of at most the person's focus
 * length (at least 25 minutes), placed in the earliest free working time. Locked blocks kept from an earlier plan are placed first and
 * never moved. Never overlaps existing events. A task that cannot fit before the plan ends is listed with the reason; one that fits only
 * after its due date is placed and marked late.
 */
export function buildPlan(input: { tasks: PlanTask[]; free: Interval[]; preference: Preference; strategy: Strategy; now: Date; locked?: Block[]; idFor?: (index: number) => string }): { blocks: Block[]; unscheduled: Unscheduled[]; stats: { planned: number; minutes: number; late: number; assumed: number; freeMinutes: number } } {
  const locked = input.locked ?? [];
  let free = freeIntervals(input.free, locked.map((block) => ({ start: new Date(block.startsAt), end: new Date(block.endsAt) })));
  const freeMinutes = minutesIn(input.free);
  const blocks: Block[] = [...locked];
  const unscheduled: Unscheduled[] = [];
  const finish = new Map<string, Date>();
  for (const block of locked) { const end = new Date(block.endsAt); if (!finish.has(block.taskId) || finish.get(block.taskId)! < end) finish.set(block.taskId, end); }
  const inPlan = new Set(input.tasks.map((task) => task.id));
  const lockedTasks = new Set(locked.map((block) => block.taskId));
  let counter = 0;
  const pending = order(input.tasks.filter((task) => !lockedTasks.has(task.id)), input.strategy, input.now);
  const placed = new Set<string>(lockedTasks);
  // Dependencies first: keep passing over the list until nothing more can be placed.
  for (let pass = 0; pass < pending.length + 1; pass += 1) {
    let progress = false;
    for (const task of pending) {
      if (placed.has(task.id) || unscheduled.some((item) => item.taskId === task.id)) continue;
      const outside = task.blockedBy.filter((id) => !inPlan.has(id));
      if (outside.length) { unscheduled.push({ taskId: task.id, title: task.title, reason: 'It waits on unfinished work that is not in your plan.' }); continue; }
      if (task.blockedBy.some((id) => !placed.has(id))) continue;
      const earliest = task.blockedBy.reduce((latest, id) => (finish.get(id) && finish.get(id)! > latest ? finish.get(id)! : latest), input.now);
      const assumed = !task.estimateMinutes;
      let remaining = task.estimateMinutes ?? input.preference.defaultTaskMinutes;
      const mine: Block[] = [];
      for (const interval of free) {
        let start = interval.start < earliest ? earliest : interval.start;
        while (remaining > 0 && interval.end.getTime() - start.getTime() >= 25 * minute) {
          const length = Math.min(remaining, input.preference.focusBlockMinutes, Math.floor((interval.end.getTime() - start.getTime()) / minute));
          const end = new Date(start.getTime() + Math.max(length, Math.min(25, remaining)) * minute);
          mine.push({ id: input.idFor ? input.idFor(counter++) : `b${counter++}`, taskId: task.id, title: task.title, startsAt: start.toISOString(), endsAt: end.toISOString(), locked: false, assumed, late: Boolean(task.dueAt && end > task.dueAt) });
          remaining -= length; start = end;
        }
        if (remaining <= 0) break;
      }
      if (remaining > 0) { unscheduled.push({ taskId: task.id, title: task.title, reason: 'Not enough free working time before the end of this plan.' }); continue; }
      free = freeIntervals(free, mine.map((block) => ({ start: new Date(block.startsAt), end: new Date(block.endsAt) })));
      blocks.push(...mine); placed.add(task.id); finish.set(task.id, new Date(mine[mine.length - 1].endsAt)); progress = true;
    }
    if (!progress) break;
  }
  for (const task of pending) if (!placed.has(task.id) && !unscheduled.some((item) => item.taskId === task.id)) unscheduled.push({ taskId: task.id, title: task.title, reason: 'It depends on work that could not be scheduled (or on itself).' });
  blocks.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const lateTasks = new Set(blocks.filter((block) => block.late).map((block) => block.taskId));
  return { blocks, unscheduled, stats: { planned: new Set(blocks.map((block) => block.taskId)).size, minutes: Math.round(blocks.reduce((sum, block) => sum + (Date.parse(block.endsAt) - Date.parse(block.startsAt)), 0) / minute), late: lateTasks.size, assumed: new Set(blocks.filter((block) => block.assumed).map((block) => block.taskId)).size, freeMinutes } };
}

/** Blocks must not overlap each other or anything already on the calendar. Returns the first problem, or null. */
export function checkBlocks(blocks: { startsAt: string; endsAt: string; title: string }[], busy: Interval[]): string | null {
  const sorted = [...blocks].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  for (let index = 0; index < sorted.length; index += 1) {
    const start = Date.parse(sorted[index].startsAt); const end = Date.parse(sorted[index].endsAt);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return `“${sorted[index].title}” needs an end after its start.`;
    if (end - start > 8 * 60 * minute) return `“${sorted[index].title}” is longer than 8 hours.`;
    if (index && Date.parse(sorted[index - 1].endsAt) > start) return `“${sorted[index].title}” overlaps “${sorted[index - 1].title}”.`;
    if (busy.some((item) => item.start.getTime() < end && item.end.getTime() > start)) return `“${sorted[index].title}” overlaps an event already on your calendar.`;
  }
  return null;
}

/** Side-by-side comparison of two plans: per task, when it would finish in each and whether it is late. */
export function comparePlans(a: { blocks: Block[]; unscheduled: Unscheduled[] }, b: { blocks: Block[]; unscheduled: Unscheduled[] }) {
  const finishOf = (plan: { blocks: Block[] }) => { const map = new Map<string, { end: string; late: boolean; title: string }>(); for (const block of plan.blocks) { const current = map.get(block.taskId); if (!current || current.end < block.endsAt) map.set(block.taskId, { end: block.endsAt, late: block.late, title: block.title }); } return map; };
  const left = finishOf(a); const right = finishOf(b);
  const ids = [...new Set([...left.keys(), ...right.keys(), ...a.unscheduled.map((item) => item.taskId), ...b.unscheduled.map((item) => item.taskId)])];
  return ids.map((taskId) => ({ taskId, title: left.get(taskId)?.title ?? right.get(taskId)?.title ?? a.unscheduled.find((item) => item.taskId === taskId)?.title ?? b.unscheduled.find((item) => item.taskId === taskId)?.title ?? '', a: left.get(taskId) ?? null, b: right.get(taskId) ?? null }));
}

// ---- workload ------------------------------------------------------------------------------------------------------

export type LoadTask = { id: string; assigneeId: string | null; projectId: string | null; dueAt: Date | null; estimateMinutes: number | null };

/**
 * Weekly load per person for `weeks` weeks from `start`: tasks due, estimated minutes (estimates people entered) and how many due tasks
 * have no estimate. Estimated minutes are never filled in for tasks without one; the count says how much is unknown.
 */
export function weeklyLoad(tasks: LoadTask[], start: Date, weeks: number, key: (task: LoadTask) => string | null) {
  const out = new Map<string, { due: number; estimated: number; unestimated: number }[]>();
  for (const task of tasks) {
    const who = key(task); if (!who || !task.dueAt) continue;
    const index = Math.floor((task.dueAt.getTime() - start.getTime()) / (7 * 86_400_000));
    if (index < 0 || index >= weeks) continue;
    if (!out.has(who)) out.set(who, Array.from({ length: weeks }, () => ({ due: 0, estimated: 0, unestimated: 0 })));
    const cell = out.get(who)![index];
    cell.due += 1; if (task.estimateMinutes) cell.estimated += task.estimateMinutes; else cell.unestimated += 1;
  }
  return out;
}

/** Coefficient of variation (spread ÷ mean) of open work across people; 0.5 or more with at least 3 people counts as imbalanced. */
export function imbalance(values: number[]): { cv: number; imbalanced: boolean } {
  if (values.length < 2) return { cv: 0, imbalanced: false };
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  if (!mean) return { cv: 0, imbalanced: false };
  const cv = Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length) / mean;
  return { cv: Number(cv.toFixed(2)), imbalanced: values.length >= 3 && cv >= 0.5 };
}

/** Days on which one person has 3 or more open tasks due. */
export function concentrations(tasks: LoadTask[], timeZone = 'UTC'): { assigneeId: string; day: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const task of tasks) if (task.assigneeId && task.dueAt) { const local = localDate(task.dueAt, timeZone); const key = `${task.assigneeId}|${local.year}-${String(local.month).padStart(2, '0')}-${String(local.day).padStart(2, '0')}`; counts.set(key, (counts.get(key) ?? 0) + 1); }
  return [...counts].filter(([, count]) => count >= 3).map(([key, count]) => ({ assigneeId: key.split('|')[0], day: key.split('|')[1], count })).sort((a, b) => a.day.localeCompare(b.day));
}
