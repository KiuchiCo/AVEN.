import { Injectable } from '@nestjs/common';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { memberContext, type MemberContext } from '../auth/member-context.js';
import { int } from '../common/parse.js';
import { PrismaService } from '../database/prisma.service.js';
import { visibleTaskWhere } from '../productivity/project-rules.js';
import { concentrations, imbalance, minutesIn, weeklyLoad, workingWindows, defaultPreference, type LoadTask } from './scheduling-rules.js';

/**
 * Workload Intelligence. Two kinds of number, always labelled: ESTIMATED (estimates people entered, due dates, working hours they set) and
 * MEASURED (what happened: tasks completed, focus minutes logged). Nothing is invented: work without an estimate is counted as "unestimated"
 * and capacity is shown only for people who set their working hours. Owners, administrators and managers see everyone; members see
 * themselves and project totals.
 */
@Injectable()
export class WorkloadService {
  constructor(private readonly prisma: PrismaService) {}

  async overview(identity: AuthenticatedIdentity, workspaceId: string, query: { weeks?: string; projectId?: string }) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    const weeks = int(query.weeks ? Number(query.weeks) : undefined, 'Weeks', 1, 12, 6);
    return this.calculate(ctx, weeks, query.projectId && /^[0-9a-f-]{36}$/i.test(query.projectId) ? query.projectId : null);
  }

  async calculate(ctx: MemberContext, weeks: number, projectId: string | null) {
    const ws = ctx.workspaceId;
    const now = new Date();
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const end = new Date(start.getTime() + weeks * 7 * 86_400_000);
    const fourWeeksAgo = new Date(start.getTime() - 28 * 86_400_000);
    const [members, tasks, completed, preferences, focus] = await Promise.all([
      this.prisma.workspaceMember.findMany({ where: { workspaceId: ws, role: { not: 'GUEST' } }, select: { userId: true, role: true, user: { select: { displayName: true } } } }),
      this.prisma.task.findMany({ where: { workspaceId: ws, status: { notIn: ['COMPLETED', 'CANCELLED'] }, ...visibleTaskWhere(ctx.viewer), ...(projectId ? { projectId } : {}) }, take: 10_000, select: { id: true, assigneeId: true, projectId: true, dueAt: true, project: { select: { name: true } }, estimate: { select: { minutes: true } } } }),
      this.prisma.task.groupBy({ by: ['assigneeId'], where: { workspaceId: ws, status: 'COMPLETED', completedAt: { gte: fourWeeksAgo }, ...visibleTaskWhere(ctx.viewer), ...(projectId ? { projectId } : {}) }, _count: true }),
      this.prisma.workPreference.findMany({ where: { workspaceId: ws } }),
      this.prisma.focusSession.groupBy({ by: ['userId'], where: { workspaceId: ws, endedAt: { not: null, gte: fourWeeksAgo } }, _sum: { minutes: true } }).catch(() => [] as { userId: string; _sum: { minutes: number | null } }[]),
    ]);
    const load: LoadTask[] = tasks.map((task) => ({ id: task.id, assigneeId: task.assigneeId, projectId: task.projectId, dueAt: task.dueAt, estimateMinutes: task.estimate?.minutes ?? null }));
    const byPerson = weeklyLoad(load, start, weeks, (task) => task.assigneeId);
    const byProject = weeklyLoad(load, start, weeks, (task) => task.projectId);
    const prefs = new Map(preferences.map((row) => [row.userId, row]));
    const done = new Map(completed.map((row) => [row.assigneeId, row._count]));
    const focused = new Map(focus.map((row) => [row.userId, row._sum.minutes ?? 0]));
    const weekStarts = Array.from({ length: weeks }, (_, index) => new Date(start.getTime() + index * 7 * 86_400_000).toISOString().slice(0, 10));
    const visiblePeople = members.filter((member) => ctx.isLead || member.userId === ctx.userId);
    const people = visiblePeople.map((member) => {
      const pref = prefs.get(member.userId);
      const capacity = pref ? minutesIn(workingWindows({ ...defaultPreference, ...pref }, start, new Date(start.getTime() + 7 * 86_400_000))) : null;
      const mine = load.filter((task) => task.assigneeId === member.userId);
      const cells = (byPerson.get(member.userId) ?? weekStarts.map(() => ({ due: 0, estimated: 0, unestimated: 0 }))).map((cell, index) => ({ week: weekStarts[index], ...cell, overloaded: capacity !== null ? cell.estimated > capacity : null }));
      return {
        userId: member.userId, name: member.user.displayName, role: member.role,
        estimated: { openTasks: mine.length, overdue: mine.filter((task) => task.dueAt && task.dueAt < now).length, estimatedMinutes: mine.reduce((sum, task) => sum + (task.estimateMinutes ?? 0), 0), unestimated: mine.filter((task) => !task.estimateMinutes).length, capacityMinutesPerWeek: capacity, capacitySource: pref ? 'working hours they set' : null, weeks: cells },
        measured: { completedLast4Weeks: done.get(member.userId) ?? 0, focusMinutesLast4Weeks: focused.get(member.userId) ?? 0 },
      };
    });
    const projectNames = new Map(tasks.filter((task) => task.projectId).map((task) => [task.projectId!, task.project?.name ?? '']));
    const projects = [...byProject].map(([id, cells]) => ({ projectId: id, name: projectNames.get(id) ?? '', weeks: cells.map((cell, index) => ({ week: weekStarts[index], ...cell })) })).sort((a, b) => b.weeks.reduce((sum, cell) => sum + cell.due, 0) - a.weeks.reduce((sum, cell) => sum + cell.due, 0));
    const open = people.map((person) => person.estimated.openTasks);
    return {
      weeks: weekStarts, people, projects,
      imbalance: ctx.isLead ? { ...imbalance(open), basis: 'Spread of open assigned tasks across people (coefficient of variation); 0.5 or more with 3+ people is imbalanced.' } : null,
      concentrations: concentrations(load).filter((item) => ctx.isLead || item.assigneeId === ctx.userId).map((item) => ({ ...item, name: members.find((member) => member.userId === item.assigneeId)?.user.displayName ?? '' })),
      forecast: weekStarts.map((week, index) => ({ week, due: people.reduce((sum, person) => sum + person.estimated.weeks[index].due, 0), estimatedMinutes: people.reduce((sum, person) => sum + person.estimated.weeks[index].estimated, 0) })),
      unassigned: load.filter((task) => !task.assigneeId).length,
      scope: ctx.isLead ? 'everyone' : 'you',
      labels: { estimated: 'From due dates, estimates people entered and working hours they set.', measured: 'From what happened: completed tasks and logged focus sessions in the last 4 weeks.' },
    };
  }
}
