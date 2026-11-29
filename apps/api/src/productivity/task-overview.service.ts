import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { requireWorkspaceMember } from '../auth/workspace-access.js';
import { PrismaService } from '../database/prisma.service.js';
import { viewerOf, visibleTaskSql, visibleTaskWhere, type ProjectAccessor } from './project-rules.js';
import { boardColumns, dayBounds, dueBuckets, groupWhere, matchingWhere, openWhere, parseOverviewQuery, rowOrder, statusWhere, taskSummarySelect, type OverviewQuery } from './task-overview-rules.js';

/** More project groups than this get their counts but load their rows only when opened. */
const PROJECT_GROUPS_WITH_ROWS = 40;

/**
 * My Tasks without sending the workspace's tasks to the browser: the counts, the label list, the next task to focus on,
 * and each group's first rows, all worked out in PostgreSQL. Every query starts from what this person may see
 * (visibleTaskWhere), so a team-only project's tasks never reach a count, a label or a group.
 */
@Injectable()
export class TaskOverviewService {
  constructor(private readonly prisma: PrismaService) {}

  private async scope(identity: AuthenticatedIdentity, workspaceId: string) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId);
    const viewer = await viewerOf(this.prisma, workspaceId, userId);
    return { userId, viewer, visible: { workspaceId, AND: [visibleTaskWhere(viewer)] } satisfies Prisma.TaskWhereInput };
  }

  /** Labels on the tasks this person may see, with how many tasks carry each: counted in PostgreSQL (unnest), not by fetching every labelled task. */
  async labelCounts(workspaceId: string, viewer: ProjectAccessor) {
    const rows = await this.prisma.$queryRaw<{ label: string; taskCount: number }[]>`
      SELECT label, count(*)::int AS "taskCount" FROM tasks t LEFT JOIN projects p ON p.id = t."projectId" CROSS JOIN unnest(t.labels) AS label
      WHERE t."workspaceId" = ${workspaceId}::uuid AND ${visibleTaskSql(viewer, 't', 'p')}
      GROUP BY label`;
    return rows.sort((a, b) => a.label.localeCompare(b.label));
  }

  async overview(identity: AuthenticatedIdentity, workspaceId: string, raw: Record<string, unknown>) {
    const { userId, viewer, visible } = await this.scope(identity, workspaceId); // membership first: an outsider gets 404, never a validation message
    const query = parseOverviewQuery(raw);
    const bounds = dayBounds(query.today, query.weekEnd);
    const labels = await this.labelCounts(workspaceId, viewer);
    const needle = query.q?.toLocaleLowerCase();
    const matching: Prisma.TaskWhereInput = { AND: [visible, ...matchingWhere(query, userId, bounds, needle ? labels.map((row) => row.label).filter((label) => label.includes(needle)) : [])] };
    const listed: Prisma.TaskWhereInput = { AND: [matching, ...statusWhere(query)] };
    const open: Prisma.TaskWhereInput = { AND: [visible, openWhere] };

    const [openCount, todayCount, weekCount, highCount, focus, groups] = await Promise.all([
      this.prisma.task.count({ where: open }),
      this.prisma.task.count({ where: { AND: [open, { dueAt: { gte: bounds.todayStart, lt: bounds.tomorrow } }] } }),
      this.prisma.task.count({ where: { AND: [open, { dueAt: { gte: bounds.tomorrow, lt: bounds.afterWeek } }] } }),
      this.prisma.task.count({ where: { AND: [open, { priority: { in: ['HIGH', 'URGENT'] } }] } }),
      this.prisma.task.findFirst({ where: open, orderBy: rowOrder, select: { id: true, title: true } }),
      this.groups(query, listed, bounds),
    ]);
    return { stats: { open: openCount, today: todayCount, week: weekCount, high: highCount }, labels, focus, groups };
  }

  /** More rows of one group, after the ones already shown. */
  async groupRows(identity: AuthenticatedIdentity, workspaceId: string, raw: Record<string, unknown>) {
    const { userId, viewer, visible } = await this.scope(identity, workspaceId);
    const query = parseOverviewQuery(raw);
    const bounds = dayBounds(query.today, query.weekEnd);
    const extra = query.group === undefined ? null : groupWhere(query.board ? 'STATUS' : query.groupBy, query.group, bounds);
    if (!extra) return { items: [] };
    const needle = query.q?.toLocaleLowerCase();
    const labels = needle ? (await this.labelCounts(workspaceId, viewer)).map((row) => row.label).filter((label) => label.includes(needle)) : [];
    const where: Prisma.TaskWhereInput = { AND: [visible, ...matchingWhere(query, userId, bounds, labels), ...statusWhere(query), extra] };
    return { items: await this.prisma.task.findMany({ where, orderBy: rowOrder, skip: query.skip, take: query.limit, select: taskSummarySelect }) };
  }

  private rows(where: Prisma.TaskWhereInput, take: number) {
    return this.prisma.task.findMany({ where, orderBy: rowOrder, take, select: taskSummarySelect });
  }

  private async groups(query: OverviewQuery, listed: Prisma.TaskWhereInput, bounds: ReturnType<typeof dayBounds>) {
    const take = query.limit;
    if (query.board) {
      const counts = await this.prisma.task.groupBy({ by: ['status'], where: listed, _count: { _all: true } });
      return Promise.all(boardColumns.map(async (status) => ({ key: status, count: counts.find((row) => row.status === status)?._count._all ?? 0, items: await this.rows({ AND: [listed, { status }] }, take) })));
    }
    if (query.groupBy === 'DUE') {
      const groups = await Promise.all(dueBuckets(bounds).map(async ([key, extra]) => {
        const where = { AND: [listed, extra] };
        const [count, items] = await Promise.all([this.prisma.task.count({ where }), this.rows(where, take)]);
        return { key, count, items };
      }));
      return groups.filter((group) => group.count > 0);
    }
    const field = query.groupBy === 'PROJECT' ? 'projectId' : query.groupBy === 'PRIORITY' ? 'priority' : 'status';
    const counts = await this.prisma.task.groupBy({ by: [field], where: listed, _count: { _all: true } });
    const keyOf = (value: string | null) => value ?? '_';
    const groups = await Promise.all(counts.map(async (row, index) => {
      const key = keyOf((row as unknown as Record<string, string | null>)[field]);
      const withRows = field !== 'projectId' || index < PROJECT_GROUPS_WITH_ROWS;
      return { key, count: row._count._all, items: withRows ? await this.rows({ AND: [listed, groupWhere(query.groupBy, key, bounds)!] }, take) : [] };
    }));
    if (field === 'projectId') { // titles for every project group, including those whose rows load later
      const names = new Map((await this.prisma.project.findMany({ where: { id: { in: groups.map((group) => group.key).filter((key) => key !== '_') } }, select: { id: true, name: true } })).map((project) => [project.id, project.name]));
      for (const group of groups) Object.assign(group, { title: names.get(group.key) ?? null });
    }
    if (query.groupBy === 'PRIORITY') return groups.sort((a, b) => ['URGENT', 'HIGH', 'MEDIUM', 'LOW'].indexOf(a.key) - ['URGENT', 'HIGH', 'MEDIUM', 'LOW'].indexOf(b.key));
    // Project and status groups appear in the order of their first row, as the list always ordered them.
    const firstDue = (group: (typeof groups)[number]) => group.items[0]?.dueAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
    return groups.sort((a, b) => firstDue(a) - firstDue(b));
  }
}
