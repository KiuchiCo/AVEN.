import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { memberContext, type MemberContext } from '../auth/member-context.js';
import { body, id, pick, text } from '../common/parse.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { ordered, parseLayout, presets, widgets } from './dashboard-rules.js';

/** Personal and workspace Command Dashboards: create from presets, arrange, duplicate, reset, and choose one as Home. */
@Injectable()
export class DashboardsService {
  constructor(private readonly prisma: PrismaService) {}

  private visible(ctx: MemberContext): Prisma.DashboardWhereInput { return { workspaceId: ctx.workspaceId, OR: [{ scope: 'WORKSPACE' }, { ownerId: ctx.userId }] }; }
  private canEdit(ctx: MemberContext, dashboard: { scope: string; ownerId: string | null }) { return dashboard.scope === 'PERSONAL' ? dashboard.ownerId === ctx.userId : ctx.isLead; }

  catalog(ctx?: MemberContext) {
    return { widgets: Object.entries(widgets).map(([key, widget]) => ({ key, ...widget, available: !widget.lead || Boolean(ctx?.isLead) })), presets: Object.entries(presets).map(([key, preset]) => ({ key, name: preset.name, description: preset.description, widgets: preset.layout.map((item) => item.widget) })) };
  }

  async list(identity: AuthenticatedIdentity, workspaceId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    const [rows, home] = await Promise.all([
      this.prisma.dashboard.findMany({ where: this.visible(ctx), orderBy: [{ scope: 'asc' }, { updatedAt: 'desc' }], take: 50 }),
      this.prisma.dashboardHome.findUnique({ where: { workspaceId_userId: { workspaceId, userId: ctx.userId } } }),
    ]);
    return { dashboards: rows.map((row) => ({ ...row, layout: ordered(row.layout as never), canEdit: this.canEdit(ctx, row), isHome: home?.dashboardId === row.id })), homeId: home?.dashboardId ?? null, ...this.catalog(ctx), canCreateShared: ctx.isLead };
  }

  async create(identity: AuthenticatedIdentity, workspaceId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const data = body(input);
    const scope = pick(data.scope, ['PERSONAL', 'WORKSPACE'] as const, 'Scope', 'PERSONAL');
    if (scope === 'WORKSPACE' && !ctx.isLead) throw new ForbiddenException('Only owners, administrators and managers can create shared dashboards.');
    const preset = data.preset === undefined ? null : pick(data.preset, Object.keys(presets), 'Preset');
    const layout = data.layout !== undefined ? parseLayout(data.layout) : preset ? presets[preset].layout : presets.personal.layout;
    return this.prisma.dashboard.create({ data: { workspaceId, scope, ownerId: scope === 'PERSONAL' ? ctx.userId : null, name: text(data.name, 'Name', 80, false) ?? (preset ? presets[preset].name : 'My dashboard'), preset, layout: layout as unknown as Prisma.InputJsonValue, createdById: ctx.userId } });
  }

  private async own(ctx: MemberContext, dashboardId: string, edit = false) {
    const dashboard = await this.prisma.dashboard.findFirst({ where: { id: dashboardId, AND: [this.visible(ctx)] } });
    if (!dashboard) throw new NotFoundException('Dashboard not found.');
    if (edit && !this.canEdit(ctx, dashboard)) throw new ForbiddenException(dashboard.scope === 'WORKSPACE' ? 'Only owners, administrators and managers can change shared dashboards. Duplicate it to make your own.' : 'You cannot change this dashboard.');
    return dashboard;
  }

  /** Saves a new arrangement (drag, resize, show/hide, pin) or name. The layout is validated in full. */
  async update(identity: AuthenticatedIdentity, workspaceId: string, dashboardId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const dashboard = await this.own(ctx, dashboardId, true);
    const data = body(input);
    return this.prisma.dashboard.update({ where: { id: dashboard.id }, data: { ...(data.name !== undefined ? { name: text(data.name, 'Name', 80)! } : {}), ...(data.layout !== undefined ? { layout: parseLayout(data.layout) as unknown as Prisma.InputJsonValue } : {}) } });
  }

  async duplicate(identity: AuthenticatedIdentity, workspaceId: string, dashboardId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const dashboard = await this.own(ctx, dashboardId);
    return this.prisma.dashboard.create({ data: { workspaceId, scope: 'PERSONAL', ownerId: ctx.userId, name: `${dashboard.name} (copy)`.slice(0, 80), preset: dashboard.preset, layout: dashboard.layout as Prisma.InputJsonValue, createdById: ctx.userId } });
  }

  /** Back to the preset it started from (or the Personal preset). */
  async reset(identity: AuthenticatedIdentity, workspaceId: string, dashboardId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const dashboard = await this.own(ctx, dashboardId, true);
    return this.prisma.dashboard.update({ where: { id: dashboard.id }, data: { layout: (presets[dashboard.preset ?? 'personal'] ?? presets.personal).layout as unknown as Prisma.InputJsonValue } });
  }

  async remove(identity: AuthenticatedIdentity, workspaceId: string, dashboardId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const dashboard = await this.own(ctx, dashboardId, true);
    await this.prisma.dashboard.delete({ where: { id: dashboard.id } });
    return { deleted: true };
  }

  async setHome(identity: AuthenticatedIdentity, workspaceId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const dashboardId = id(body(input).dashboardId, 'Dashboard', false);
    if (!dashboardId) { await this.prisma.dashboardHome.deleteMany({ where: { workspaceId, userId: ctx.userId } }); return { homeId: null }; }
    await this.own(ctx, dashboardId);
    await this.prisma.dashboardHome.upsert({ where: { workspaceId_userId: { workspaceId, userId: ctx.userId } }, create: { workspaceId, userId: ctx.userId, dashboardId }, update: { dashboardId } });
    return { homeId: dashboardId };
  }
}
