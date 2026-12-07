import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { memberContext, type MemberContext } from '../auth/member-context.js';
import { body, id, pick, text } from '../common/parse.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { visibleProjectWhere, visibleTaskWhere } from '../productivity/project-rules.js';
import { build, parseLayout, presets, readLayout, recommend, sized, themeFor, widgets, type LayoutItem, type WidgetKey } from './dashboard-rules.js';

const json = (layout: LayoutItem[]) => layout as unknown as Prisma.InputJsonValue;
const maxOwned = 30;

/** Personal and workspace dashboards: create from templates, arrange, duplicate, reorder, reset, delete and choose one as Home. */
@Injectable()
export class DashboardsService {
  constructor(private readonly prisma: PrismaService) {}

  private visible(ctx: MemberContext): Prisma.DashboardWhereInput { return { workspaceId: ctx.workspaceId, OR: [{ scope: 'WORKSPACE' }, { ownerId: ctx.userId }] }; }
  private canEdit(ctx: MemberContext, dashboard: { scope: string; ownerId: string | null }) { return ctx.canWrite && (dashboard.scope === 'PERSONAL' ? dashboard.ownerId === ctx.userId : ctx.isLead); }
  private shape<T extends { layout: unknown; gridVersion: number }>(row: T) { return { ...row, layout: readLayout(row.layout, row.gridVersion) }; }

  catalog(ctx?: MemberContext) {
    return { widgets: Object.entries(widgets).map(([key, widget]) => ({ key, ...widget, available: !widget.lead || Boolean(ctx?.isLead) })), presets: Object.entries(presets).map(([key, preset]) => ({ key, name: preset.name, description: preset.description, layout: preset.layout })) };
  }

  async list(identity: AuthenticatedIdentity, workspaceId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    const [rows, home] = await Promise.all([
      this.prisma.dashboard.findMany({ where: this.visible(ctx), orderBy: [{ position: 'asc' }, { createdAt: 'asc' }], take: 100 }),
      this.prisma.dashboardHome.findUnique({ where: { workspaceId_userId: { workspaceId, userId: ctx.userId } } }),
    ]);
    return { dashboards: rows.map((row) => ({ ...this.shape(row), canEdit: this.canEdit(ctx, row), isHome: home?.dashboardId === row.id })), homeId: home?.dashboardId ?? null, ...this.catalog(ctx), canCreateShared: ctx.isLead, canCreate: ctx.canWrite };
  }

  /** Project settings that were not already on the dashboard must name a project the editor can see. */
  private async assertProjects(ctx: MemberContext, layout: LayoutItem[], before: LayoutItem[] = []) {
    const known = new Set(before.map((item) => item.config.projectId));
    const fresh = [...new Set(layout.map((item) => item.config.projectId as string | undefined).filter((value): value is string => Boolean(value) && !known.has(value)))];
    if (!fresh.length) return;
    const found = await this.prisma.project.count({ where: { id: { in: fresh }, workspaceId: ctx.workspaceId, ...visibleProjectWhere(ctx.viewer) } });
    if (found !== fresh.length) throw new BadRequestException('Choose a project from this workspace that you can see.');
  }

  private async assertRoom(ctx: MemberContext, scope: string) {
    const count = await this.prisma.dashboard.count({ where: { workspaceId: ctx.workspaceId, ...(scope === 'PERSONAL' ? { ownerId: ctx.userId } : { scope }) } });
    if (count >= maxOwned) throw new ConflictException(`You can keep up to ${maxOwned} dashboards here. Delete one first.`);
  }

  private async insert(ctx: MemberContext, data: { scope: string; name: string; preset: string | null; layout: LayoutItem[] }) {
    await this.assertRoom(ctx, data.scope);
    const last = await this.prisma.dashboard.aggregate({ where: this.visible(ctx), _max: { position: true } });
    const row = await this.prisma.dashboard.create({ data: { workspaceId: ctx.workspaceId, scope: data.scope, ownerId: data.scope === 'PERSONAL' ? ctx.userId : null, name: data.name, preset: data.preset, layout: json(data.layout), gridVersion: 2, position: (last._max.position ?? 0) + 1, createdById: ctx.userId } });
    return { ...this.shape(row), canEdit: this.canEdit(ctx, row), isHome: false };
  }

  async create(identity: AuthenticatedIdentity, workspaceId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const data = body(input);
    const scope = pick(data.scope, ['PERSONAL', 'WORKSPACE'] as const, 'Scope', 'PERSONAL');
    if (scope === 'WORKSPACE' && !ctx.isLead) throw new ForbiddenException('Only owners, administrators and managers can create shared dashboards.');
    const preset = data.preset === undefined ? null : pick(data.preset, Object.keys(presets), 'Preset');
    // A template from elsewhere (the Marketplace) may carry an older shape, so it is read leniently; a layout sent by a person is checked in full.
    const layout = data.layout !== undefined ? parseLayout(data.layout) : preset ? presets[preset].layout : data.template !== undefined ? readLayout(data.template, 1) : [];
    await this.assertProjects(ctx, layout);
    return this.insert(ctx, { scope, name: text(data.name, 'Name', 80, false) ?? (preset ? presets[preset].name : 'My dashboard'), preset, layout });
  }

  private async own(ctx: MemberContext, dashboardId: string, edit = false) {
    const dashboard = await this.prisma.dashboard.findFirst({ where: { id: dashboardId, AND: [this.visible(ctx)] } });
    if (!dashboard) throw new NotFoundException('Dashboard not found.');
    if (edit && !this.canEdit(ctx, dashboard)) throw new ForbiddenException(dashboard.scope === 'WORKSPACE' ? 'Only owners, administrators and managers can change shared dashboards. Duplicate it to make your own.' : 'You cannot change this dashboard.');
    return dashboard;
  }

  /**
   * Saves a new arrangement or name. An arrangement must say which version it started from: if the dashboard changed since (another tab,
   * device or person), nothing is written and the answer is 409, so no one's work is silently overwritten.
   */
  async update(identity: AuthenticatedIdentity, workspaceId: string, dashboardId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const dashboard = await this.own(ctx, dashboardId, true);
    const data = body(input);
    const name = data.name !== undefined ? text(data.name, 'Name', 80)! : undefined;
    if (data.layout === undefined) {
      if (name === undefined) throw new BadRequestException('Nothing to change.');
      return this.shape(await this.prisma.dashboard.update({ where: { id: dashboard.id }, data: { name } }));
    }
    if (!Number.isInteger(data.version)) throw new BadRequestException('Send the version of the dashboard you changed.');
    const layout = parseLayout(data.layout);
    await this.assertProjects(ctx, layout, readLayout(dashboard.layout, dashboard.gridVersion));
    const written = await this.prisma.dashboard.updateMany({ where: { id: dashboard.id, version: data.version as number }, data: { layout: json(layout), gridVersion: 2, version: { increment: 1 }, ...(name !== undefined ? { name } : {}) } });
    if (!written.count) throw new ConflictException('This dashboard changed somewhere else. Reload it before changing it again.');
    return this.shape(await this.prisma.dashboard.findUniqueOrThrow({ where: { id: dashboard.id } }));
  }

  /** A personal copy of the layout. Widgets point at the same records; nothing in the workspace is copied. */
  async duplicate(identity: AuthenticatedIdentity, workspaceId: string, dashboardId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const dashboard = await this.own(ctx, dashboardId);
    return this.insert(ctx, { scope: 'PERSONAL', name: `${dashboard.name} (copy)`.slice(0, 80), preset: dashboard.preset, layout: readLayout(dashboard.layout, dashboard.gridVersion) });
  }

  /** Back to the template it started from; a dashboard that started empty goes back to empty. */
  async reset(identity: AuthenticatedIdentity, workspaceId: string, dashboardId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const dashboard = await this.own(ctx, dashboardId, true);
    return this.shape(await this.prisma.dashboard.update({ where: { id: dashboard.id }, data: { layout: json(presets[dashboard.preset ?? '']?.layout ?? []), gridVersion: 2, version: { increment: 1 } } }));
  }

  async remove(identity: AuthenticatedIdentity, workspaceId: string, dashboardId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const dashboard = await this.own(ctx, dashboardId, true);
    await this.prisma.dashboard.delete({ where: { id: dashboard.id } });
    return { deleted: true };
  }

  /** The order of the switcher. Only dashboards the caller may change are moved. */
  async reorder(identity: AuthenticatedIdentity, workspaceId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const ids = body(input).ids;
    if (!Array.isArray(ids) || ids.length > 100) throw new BadRequestException('Send the dashboard ids in order.');
    const wanted = ids.map((value) => id(value, 'Dashboard')!);
    const rows = await this.prisma.dashboard.findMany({ where: this.visible(ctx), select: { id: true, scope: true, ownerId: true } });
    const editable = new Set(rows.filter((row) => this.canEdit(ctx, row)).map((row) => row.id));
    await this.prisma.$transaction(wanted.flatMap((value, position) => (editable.has(value) ? [this.prisma.dashboard.update({ where: { id: value }, data: { position } })] : [])));
    return { ordered: true };
  }

  async setHome(identity: AuthenticatedIdentity, workspaceId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const dashboardId = id(body(input).dashboardId, 'Dashboard', false);
    if (!dashboardId) { await this.prisma.dashboardHome.deleteMany({ where: { workspaceId, userId: ctx.userId } }); return { homeId: null }; }
    await this.own(ctx, dashboardId);
    await this.prisma.dashboardHome.upsert({ where: { workspaceId_userId: { workspaceId, userId: ctx.userId } }, create: { workspaceId, userId: ctx.userId, dashboardId }, update: { dashboardId } });
    return { homeId: dashboardId };
  }

  /** A proposal to look at: a layout for what was asked, or widgets worth adding now. Reads counts only; changes nothing. */
  async suggest(identity: AuthenticatedIdentity, workspaceId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    const data = body(input);
    const prompt = text(data.prompt, 'What you want', 300, false);
    if (prompt) {
      const key = themeFor(prompt);
      const layout = presets[key].layout.filter((item) => !widgets[item.widget].lead || ctx.isLead);
      return { preset: key, layout: build(layout.map((item) => [item.widget, item.w >= 12 ? 'L' : item.w >= 6 ? 'M' : 'S', item.h])), additions: [] };
    }
    const dashboardId = id(data.dashboardId, 'Dashboard', false);
    const layout = dashboardId ? await this.own(ctx, dashboardId).then((row) => readLayout(row.layout, row.gridVersion)) : [];
    const now = new Date(); const week = new Date(now.getTime() + 7 * 86_400_000);
    const mine = { workspaceId, assigneeId: ctx.userId, status: { notIn: ['COMPLETED' as const, 'CANCELLED' as const] }, AND: [visibleTaskWhere(ctx.viewer)] };
    const [overdue, dueSoon, activeProjects, approvals, unread] = await Promise.all([
      this.prisma.task.count({ where: { ...mine, dueAt: { lt: now } } }),
      this.prisma.project.count({ where: { workspaceId, status: { in: ['PLANNING', 'IN_PROGRESS'] }, dueAt: { gte: now, lt: week }, ...visibleProjectWhere(ctx.viewer) } }),
      this.prisma.project.count({ where: { workspaceId, status: { in: ['PLANNING', 'IN_PROGRESS'] }, ...visibleProjectWhere(ctx.viewer) } }),
      this.prisma.actionRecord.count({ where: { workspaceId, status: { in: ['PROPOSED', 'DEFERRED'] }, proposedById: ctx.userId } }),
      this.prisma.workspaceActivity.count({ where: { workspaceId, actorId: { not: ctx.userId }, createdAt: { gte: new Date(now.getTime() - 86_400_000) }, receipts: { none: { userId: ctx.userId, readAt: { not: null } } } } }),
    ]);
    return { preset: null, layout: [], additions: recommend(layout, { overdue, dueSoon, activeProjects, approvals, unread }).map((row) => ({ ...row, ...sized(row.widget as WidgetKey, 'M') })) };
  }
}
