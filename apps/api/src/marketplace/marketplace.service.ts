import { BadRequestException, ConflictException, ForbiddenException, HttpException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { memberContext, type MemberContext } from '../auth/member-context.js';
import { AiAgentsService } from '../ai/ai-agents.service.js';
import { EntitlementsService } from '../billing/entitlements.service.js';
import type { Feature } from '../billing/plans.js';
import { body, id, pick, text } from '../common/parse.js';
import { DashboardsService } from '../dashboards/dashboards.service.js';
import { presets, privateSettings, readLayout } from '../dashboards/dashboard-rules.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { builtInTeams } from '../mission/agent-team-rules.js';
import { MissionService } from '../mission/mission.service.js';
import { ProductivityService } from '../productivity/productivity.service.js';
import { workflowTemplates } from '../workflows/workflow-rules.js';
import { WorkflowsService } from '../workflows/workflows.service.js';

export const kinds = ['TEMPLATE', 'RECIPE', 'AGENT', 'TEAM', 'DASHBOARD', 'PACK'] as const;
type Kind = (typeof kinds)[number];
type Entry = { key: string; kind: Kind; name: string; summary: string; description: string; creator: string; version: number; requirements: { features?: Feature[] }; payload: Record<string, unknown>; installs: number; builtIn: boolean; status: string; visibility: string; mine: boolean };

/** AVEN's own listings, made from what already ships (workflow templates, team setups, dashboard presets, two project templates). */
function builtIns(): Entry[] {
  const base = { creator: 'AVEN', version: 1, installs: 0, builtIn: true, status: 'PUBLISHED', visibility: 'PUBLIC', mine: false, description: '' };
  const projectTemplates = [
    { key: 'aven:template:product-launch', name: 'Product launch', summary: 'Milestones and tasks from brief to launch day.', payload: { name: 'Product launch', description: 'From brief to launch day.', taskTemplates: [{ title: 'Write the launch brief', priority: 'HIGH', daysFromToday: 3 }, { title: 'Agree the launch date', priority: 'HIGH', daysFromToday: 5, dependsOnIndexes: [0] }, { title: 'Prepare announcement copy', priority: 'MEDIUM', daysFromToday: 10, dependsOnIndexes: [1] }, { title: 'Brief support', priority: 'MEDIUM', daysFromToday: 12, dependsOnIndexes: [1] }, { title: 'Launch day checklist', priority: 'URGENT', daysFromToday: 14, dependsOnIndexes: [2, 3] }], milestoneTemplates: [{ title: 'Brief approved', daysFromToday: 5 }, { title: 'Launch', daysFromToday: 14 }] } },
    { key: 'aven:template:client-onboarding', name: 'Client onboarding', summary: 'Kick-off, access, first delivery and review.', payload: { name: 'Client onboarding', description: 'A repeatable start for new clients.', taskTemplates: [{ title: 'Kick-off call', priority: 'HIGH', daysFromToday: 2 }, { title: 'Collect access and materials', priority: 'MEDIUM', daysFromToday: 4, dependsOnIndexes: [0] }, { title: 'First delivery', priority: 'HIGH', daysFromToday: 14, dependsOnIndexes: [1] }, { title: 'Review with client', priority: 'MEDIUM', daysFromToday: 16, dependsOnIndexes: [2] }], milestoneTemplates: [{ title: 'First delivery', daysFromToday: 14 }] } },
  ];
  return [
    ...projectTemplates.map((item) => ({ ...base, ...item, kind: 'TEMPLATE' as const, requirements: {} })),
    ...workflowTemplates.map((item) => ({ ...base, key: `aven:recipe:${item.key}`, kind: 'RECIPE' as const, name: item.name, summary: item.description, requirements: {}, payload: { name: item.name, description: item.description, trigger: item.trigger, steps: item.steps } })),
    ...builtInTeams.map((team) => ({ ...base, key: `aven:team:${team.key.replace('builtin:', '')}`, kind: 'TEAM' as const, name: team.name, summary: team.description, requirements: { features: ['aiAgents' as Feature] }, payload: { name: team.name, description: team.description, roles: team.roles, maxSteps: team.maxSteps, timeoutSeconds: team.timeoutSeconds, creditBudget: team.creditBudget, maxRetries: team.maxRetries } })),
    ...Object.entries(presets).map(([key, preset]) => ({ ...base, key: `aven:dashboard:${key}`, kind: 'DASHBOARD' as const, name: `${preset.name} dashboard`, summary: preset.description, requirements: {}, payload: { name: `${preset.name} dashboard`, preset: key } })),
    { ...base, key: 'aven:pack:student', kind: 'PACK', name: 'Student pack', summary: 'A study dashboard and a weekly planning reminder.', requirements: {}, payload: { items: ['aven:dashboard:student', 'aven:recipe:weekly-planning'] } },
    { ...base, key: 'aven:pack:freelancer', kind: 'PACK', name: 'Freelancer pack', summary: 'Client onboarding, a freelancer dashboard and incoming-request automation.', requirements: {}, payload: { items: ['aven:template:client-onboarding', 'aven:dashboard:freelancer', 'aven:recipe:incoming-request'] } },
  ];
}

const moderators = () => (process.env.MARKETPLACE_MODERATOR_EMAILS ?? '').split(',').map((email) => email.trim().toLocaleLowerCase()).filter(Boolean);

/**
 * The Marketplace. Browsing shows AVEN's listings, published public listings and this workspace's own. Installing checks the plan first and
 * creates things the normal way (so every limit and permission applies); recipes install switched off. Nothing here costs money.
 */
@Injectable()
export class MarketplaceService {
  constructor(private readonly prisma: PrismaService, private readonly entitlements: EntitlementsService, private readonly productivity: ProductivityService, private readonly workflows: WorkflowsService, private readonly agents: AiAgentsService, private readonly mission: MissionService, private readonly dashboards: DashboardsService) {}

  private async entries(ctx: MemberContext): Promise<Entry[]> {
    const rows = await this.prisma.marketplaceListing.findMany({ where: { OR: [{ status: 'PUBLISHED', visibility: 'PUBLIC' }, { creatorWorkspaceId: ctx.workspaceId }] }, orderBy: { updatedAt: 'desc' }, take: 300 });
    return [...builtIns(), ...rows.map((row) => ({ key: row.id, kind: row.kind as Kind, name: row.name, summary: row.summary, description: row.description, creator: row.creatorName, version: row.version, requirements: row.requirements as Entry['requirements'], payload: row.payload as Record<string, unknown>, installs: row.installs, builtIn: false, status: row.status, visibility: row.visibility, mine: row.creatorWorkspaceId === ctx.workspaceId, moderationNote: row.moderationNote }))];
  }

  private async compatibility(workspaceId: string, entry: Entry) {
    const missing: string[] = [];
    for (const feature of entry.requirements.features ?? []) if (!await this.entitlements.hasFeature(workspaceId, feature)) missing.push(feature);
    return { compatible: !missing.length, missing };
  }

  async browse(identity: AuthenticatedIdentity, workspaceId: string, query: { q?: string; kind?: string }) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    const q = query.q?.trim().toLocaleLowerCase().slice(0, 100);
    const kind = query.kind ? pick(query.kind, kinds, 'Kind') : null;
    const list = (await this.entries(ctx)).filter((entry) => (!kind || entry.kind === kind) && (!q || `${entry.name} ${entry.summary} ${entry.creator}`.toLocaleLowerCase().includes(q)));
    const installed = await this.prisma.marketplaceInstall.findMany({ where: { workspaceId }, select: { listingKey: true, version: true } });
    const versions = new Map(installed.map((row) => [row.listingKey, row.version]));
    return { listings: await Promise.all(list.map(async ({ payload: _payload, ...entry }) => ({ ...entry, ...(await this.compatibility(workspaceId, { ...entry, payload: {} })), installedVersion: versions.get(entry.key) ?? null }))), paid: false, canPublishPublic: true, moderationConfigured: moderators().length > 0 };
  }

  private async entry(ctx: MemberContext, key: string) {
    const found = (await this.entries(ctx)).find((entry) => entry.key === key);
    if (!found) throw new NotFoundException('Listing not found.');
    return found;
  }

  /** What installing would create, in plain terms, before anything is created. */
  async preview(identity: AuthenticatedIdentity, workspaceId: string, key: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    const entry = await this.entry(ctx, key);
    const payload = entry.payload as Record<string, unknown>;
    const creates = entry.kind === 'TEMPLATE' ? [`A project template with ${(payload.taskTemplates as unknown[]).length} tasks and ${(payload.milestoneTemplates as unknown[] ?? []).length} milestones`]
      : entry.kind === 'RECIPE' ? [`A workflow, switched off, started by “${String((payload.trigger as { type: string }).type).replace(/_/g, ' ')}” with ${(payload.steps as unknown[]).length} step(s)`]
      : entry.kind === 'AGENT' ? [`A custom agent with the tools ${(payload.tools as string[]).join(', ')}`]
      : entry.kind === 'TEAM' ? [`An agent team of ${(payload.roles as unknown[]).length} roles, at most ${payload.creditBudget} credits a run`]
      : entry.kind === 'DASHBOARD' ? ['A personal dashboard']
      : (payload.items as string[]).map((item) => `Everything in “${item}”`);
    const versions = entry.builtIn ? [] : await this.prisma.marketplaceVersion.findMany({ where: { listingId: entry.key }, orderBy: { version: 'desc' }, select: { version: true, changelog: true, createdAt: true } });
    return { ...entry, creates, versions, ...(await this.compatibility(workspaceId, entry)) };
  }

  async install(identity: AuthenticatedIdentity, workspaceId: string, key: string, depth = 0) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const entry = await this.entry(ctx, key);
    if (!entry.builtIn && entry.status !== 'PUBLISHED') throw new ConflictException('This listing is not published yet.');
    const check = await this.compatibility(workspaceId, entry);
    if (!check.compatible) throw new HttpException(`This needs a plan that includes ${check.missing.join(', ')}. Nothing was installed.`, 402);
    const payload = entry.payload as Record<string, unknown>;
    const created: { type: string; id: string; name: string }[] = [];
    switch (entry.kind) {
      case 'TEMPLATE': { const row = await this.productivity.createProjectTemplateFromData(identity, workspaceId, payload); created.push({ type: 'PROJECT_TEMPLATE', id: row.id, name: row.name }); break; }
      case 'RECIPE': { const row = await this.workflows.create(identity, workspaceId, { ...payload, enabled: false }); created.push({ type: 'WORKFLOW', id: row.id, name: row.name }); break; }
      case 'AGENT': { const row = await this.agents.create(identity, workspaceId, payload); created.push({ type: 'AGENT', id: row.id, name: row.name }); break; }
      case 'TEAM': { const row = await this.mission.createTeam(identity, workspaceId, payload); created.push({ type: 'AGENT_TEAM', id: row.id, name: row.name }); break; }
      case 'DASHBOARD': { const row = await this.dashboards.create(identity, workspaceId, { name: payload.name, ...(payload.preset ? { preset: payload.preset } : { template: payload.layout }) }); created.push({ type: 'DASHBOARD', id: row.id, name: row.name }); break; }
      case 'PACK': { if (depth) throw new BadRequestException('Packs cannot contain packs.'); for (const item of payload.items as string[]) created.push(...(await this.install(identity, workspaceId, item, 1)).created); break; }
    }
    await this.prisma.marketplaceInstall.create({ data: { workspaceId, listingKey: entry.key, version: entry.version, kind: entry.kind, installedById: ctx.userId, created: created as Prisma.InputJsonValue } });
    if (!entry.builtIn) await this.prisma.marketplaceListing.update({ where: { id: entry.key }, data: { installs: { increment: 1 } } });
    if (!depth) await this.prisma.workspaceActivity.create({ data: { workspaceId, actorId: ctx.userId, entityType: 'WORKSPACE', entityId: workspaceId, message: `installed “${entry.name.slice(0, 120)}” from the Marketplace` } });
    return { created };
  }

  /** Copies something this workspace made into a listing. Secrets and outside addresses are never published publicly. */
  private async payloadFrom(ctx: MemberContext, kind: Kind, sourceId: string, visibility: string): Promise<{ payload: Record<string, unknown>; requirements: Entry['requirements'] }> {
    const ws = ctx.workspaceId;
    switch (kind) {
      case 'RECIPE': {
        const row = await this.prisma.workflow.findFirst({ where: { id: sourceId, workspaceId: ws }, select: { name: true, description: true, trigger: true, steps: true } });
        if (!row) throw new NotFoundException('Workflow not found.');
        const steps = JSON.stringify(row.steps);
        if (visibility === 'PUBLIC' && (steps.includes('"type":"webhook"') || /[0-9a-f]{8}-[0-9a-f]{4}-/.test(steps))) throw new BadRequestException('Remove webhook steps and links to specific projects or people before publishing publicly.');
        return { payload: { name: row.name, description: row.description, trigger: row.trigger, steps: row.steps }, requirements: steps.includes('"type":"ai"') || steps.includes('"type":"webhook"') ? { features: ['advancedAutomation'] } : {} };
      }
      case 'AGENT': { const row = await this.prisma.aiAgent.findFirst({ where: { id: sourceId, workspaceId: ws } }); if (!row) throw new NotFoundException('Agent not found.'); return { payload: { name: row.name, description: row.description, instructions: row.instructions, tools: row.tools }, requirements: { features: ['aiAgents'] } }; }
      case 'TEAM': { const row = await this.prisma.agentTeam.findFirst({ where: { id: sourceId, workspaceId: ws } }); if (!row) throw new NotFoundException('Team not found.'); if (visibility === 'PUBLIC' && JSON.stringify(row.roles).match(/"agentKey":"[0-9a-f]{8}-/)) throw new BadRequestException('Teams that use this workspace’s own agents can only be shared inside the workspace.'); return { payload: { name: row.name, description: row.description, roles: row.roles, maxSteps: row.maxSteps, timeoutSeconds: row.timeoutSeconds, creditBudget: row.creditBudget, maxRetries: row.maxRetries }, requirements: { features: ['aiAgents'] } }; }
      case 'DASHBOARD': { const row = await this.prisma.dashboard.findFirst({ where: { id: sourceId, workspaceId: ws, OR: [{ scope: 'WORKSPACE' }, { ownerId: ctx.userId }] } }); if (!row) throw new NotFoundException('Dashboard not found.'); return { payload: { name: row.name, layout: readLayout(row.layout, row.gridVersion).map((item) => ({ ...item, config: Object.fromEntries(Object.entries(item.config).filter(([name]) => !privateSettings.includes(name))) })) }, requirements: {} }; }
      case 'TEMPLATE': { const row = await this.prisma.projectTemplate.findFirst({ where: { id: sourceId, workspaceId: ws } }); if (!row) throw new NotFoundException('Project template not found.'); return { payload: { name: row.name, description: row.description, taskTemplates: row.taskTemplates, milestoneTemplates: row.milestoneTemplates }, requirements: {} }; }
      default: throw new BadRequestException('Packs are made by AVEN for now.');
    }
  }

  async publish(identity: AuthenticatedIdentity, workspaceId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const data = body(input);
    const kind = pick(data.kind, kinds, 'Kind');
    const visibility = pick(data.visibility, ['WORKSPACE', 'PUBLIC'] as const, 'Visibility', 'WORKSPACE');
    if (visibility === 'PUBLIC' && !ctx.isAdmin) throw new ForbiddenException('Only owners and administrators can submit to the public Marketplace.');
    const { payload, requirements } = await this.payloadFrom(ctx, kind, id(data.sourceId, 'What to share')!, visibility);
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: ctx.userId }, select: { displayName: true } });
    const listing = await this.prisma.marketplaceListing.create({ data: { kind, name: text(data.name, 'Name', 120, false) ?? String(payload.name ?? 'Untitled').slice(0, 120), summary: text(data.summary, 'Summary', 300)!, description: text(data.description, 'Description', 5000, false) ?? '', creatorWorkspaceId: workspaceId, creatorUserId: ctx.userId, creatorName: user.displayName, visibility, status: visibility === 'PUBLIC' ? 'SUBMITTED' : 'PUBLISHED', requirements: requirements as Prisma.InputJsonValue, payload: payload as Prisma.InputJsonValue, versions: { create: { version: 1, payload: payload as Prisma.InputJsonValue, changelog: 'First version' } } } });
    return { ...listing, note: visibility === 'PUBLIC' ? 'Submitted for review. It appears publicly once a moderator approves it.' : 'Published to this workspace.' };
  }

  /** A new version from the same source. Public listings go back to review. */
  async newVersion(identity: AuthenticatedIdentity, workspaceId: string, listingId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const listing = await this.prisma.marketplaceListing.findFirst({ where: { id: listingId, creatorWorkspaceId: workspaceId } });
    if (!listing) throw new NotFoundException('Listing not found.');
    if (listing.visibility === 'PUBLIC' && !ctx.isAdmin) throw new ForbiddenException('Only owners and administrators can update a public listing.');
    const data = body(input);
    const { payload, requirements } = await this.payloadFrom(ctx, listing.kind as Kind, id(data.sourceId, 'What to share')!, listing.visibility);
    const version = listing.version + 1;
    await this.prisma.$transaction([
      this.prisma.marketplaceVersion.create({ data: { listingId, version, payload: payload as Prisma.InputJsonValue, changelog: text(data.changelog, 'What changed', 500, false) ?? '' } }),
      this.prisma.marketplaceListing.update({ where: { id: listingId }, data: { version, payload: payload as Prisma.InputJsonValue, requirements: requirements as Prisma.InputJsonValue, ...(listing.visibility === 'PUBLIC' ? { status: 'SUBMITTED' } : {}) } }),
    ]);
    return { version };
  }

  async withdraw(identity: AuthenticatedIdentity, workspaceId: string, listingId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const listing = await this.prisma.marketplaceListing.findFirst({ where: { id: listingId, creatorWorkspaceId: workspaceId } });
    if (!listing) throw new NotFoundException('Listing not found.');
    if (listing.creatorUserId !== ctx.userId && !ctx.isAdmin) throw new ForbiddenException('Only its creator or an administrator can withdraw it.');
    return this.prisma.marketplaceListing.update({ where: { id: listingId }, data: { status: 'WITHDRAWN' } });
  }

  private async moderator(identity: AuthenticatedIdentity) {
    const user = await this.prisma.user.findUnique({ where: { identityIssuer_identitySubject: { identityIssuer: identity.issuer, identitySubject: identity.subject } }, select: { id: true, email: true } });
    if (!user || !moderators().includes(user.email.toLocaleLowerCase())) throw new ForbiddenException('Only Marketplace moderators can review submissions.');
    return user;
  }

  async queue(identity: AuthenticatedIdentity) {
    await this.moderator(identity);
    return this.prisma.marketplaceListing.findMany({ where: { status: 'SUBMITTED' }, orderBy: { updatedAt: 'asc' }, take: 100 });
  }

  async moderate(identity: AuthenticatedIdentity, listingId: string, input: unknown) {
    const user = await this.moderator(identity);
    const data = body(input);
    const decision = pick(data.decision, ['approve', 'reject'] as const, 'Decision');
    const listing = await this.prisma.marketplaceListing.findFirst({ where: { id: listingId, status: 'SUBMITTED' } });
    if (!listing) throw new NotFoundException('No submission waiting with that id.');
    return this.prisma.marketplaceListing.update({ where: { id: listingId }, data: { status: decision === 'approve' ? 'PUBLISHED' : 'REJECTED', moderationNote: text(data.note, 'Note', 500, decision === 'reject') ?? null, moderatedById: user.id, moderatedAt: new Date() } });
  }
}
