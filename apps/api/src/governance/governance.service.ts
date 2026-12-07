import { jobLeases } from '../common/job-lease.js';
import { registerJob, markJobRun } from '../observability/job-health.js';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { memberContext, requireAdmin, type MemberContext } from '../auth/member-context.js';
import { aiPolicyFor } from '../approvals/approvals.service.js';
import { EntitlementsService } from '../billing/entitlements.service.js';
import { readPolicy } from '../billing/permission-rules.js';
import { body, int } from '../common/parse.js';
import { PrismaService } from '../database/prisma.service.js';
import { reportJobFailure } from '../observability/error-reporter.js';
import { AiBudgetService } from '../systems/ai-budget.service.js';

const dayMs = 86_400_000;
export const retentionDefaults = { systemEventsDays: 90, agentRunsDays: 180, commandRunsDays: 90, pulseDigestsDays: 90, integrationLogDays: 90 };
type Alert = { key: string; severity: 'high' | 'medium' | 'low'; title: string; detail: string; href: string };

/**
 * The Governance Centre: reviews of who can do and see what, AI and automation activity, policies, retention, export, alerts and health.
 * Owners and administrators only. Every number is read from stored records; where AVEN does not record something (document views,
 * sign-in sessions), it says so and points to where it is handled.
 */
@Injectable()
export class GovernanceService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Retention');
  private timer?: NodeJS.Timeout;

  constructor(private readonly prisma: PrismaService, private readonly entitlements: EntitlementsService, private readonly budget: AiBudgetService) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => { void jobLeases.run('retention', 6 * 3600_000, () => this.sweep()).catch((error) => reportJobFailure('retention', error)).finally(() => markJobRun('retention')); }, 6 * 3600_000);
    this.timer.unref(); registerJob('retention', 6 * 3600_000);
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  private async admin(identity: AuthenticatedIdentity, workspaceId: string, write = false) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, write);
    requireAdmin(ctx, 'open the Governance Centre');
    return ctx;
  }

  async overview(identity: AuthenticatedIdentity, workspaceId: string) {
    const ctx = await this.admin(identity, workspaceId);
    const now = new Date(); const quarter = new Date(now.getTime() - 90 * dayMs); const month = new Date(now.getTime() - 30 * dayMs);
    const [workspace, members, lastActive, invites, teamOnly, spaces, shares, actions, runs, workflows, connections, retention, sensitive, policy, entitlements, usage, credits, agentRuns] = await Promise.all([
      this.prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { name: true, permissionPolicy: true, personalOwnerId: true, createdAt: true } }),
      this.prisma.workspaceMember.findMany({ where: { workspaceId }, select: { userId: true, role: true, createdAt: true, user: { select: { displayName: true, email: true } } } }),
      this.prisma.workspaceActivity.groupBy({ by: ['actorId'], where: { workspaceId }, _max: { createdAt: true } }),
      this.prisma.workspaceInvite.findMany({ where: { workspaceId, status: 'PENDING' }, select: { id: true, email: true, role: true, createdAt: true, expiresAt: true } }),
      this.prisma.project.count({ where: { workspaceId, visibility: 'TEAM' } }),
      this.prisma.clientSpace.findMany({ where: { workspaceId, revokedAt: null }, select: { id: true, name: true, projectId: true, people: { where: { revokedAt: null }, select: { email: true, acceptedAt: true, expiresAt: true } } } }),
      this.prisma.documentShare.findMany({ where: { workspaceId, revokedAt: null }, select: { id: true, createdAt: true, expiresAt: true, document: { select: { id: true, title: true } } } }),
      this.prisma.actionRecord.groupBy({ by: ['source', 'status'], where: { workspaceId, createdAt: { gte: month } }, _count: true }),
      this.prisma.workflowRun.groupBy({ by: ['status'], where: { workspaceId, createdAt: { gte: month } }, _count: true }),
      this.prisma.workflow.findMany({ where: { workspaceId, enabled: true }, select: { id: true, name: true, trigger: true, steps: true, webhookTokenHash: true } }),
      this.prisma.calendarConnection.findMany({ where: { workspaceId }, select: { id: true, provider: true, accountEmail: true, status: true, shareEvents: true, pushEnabled: true, lastError: true } }),
      this.prisma.workspaceRetention.findUnique({ where: { workspaceId } }),
      this.prisma.memoryItem.count({ where: { workspaceId, sensitive: true, scope: { not: 'PERSONAL' } } }),
      aiPolicyFor(this.prisma, workspaceId), this.entitlements.forWorkspace(workspaceId), this.entitlements.usage(workspaceId), this.budget.summary(workspaceId),
      this.prisma.agentRun.groupBy({ by: ['kind', 'status'], where: { workspaceId, createdAt: { gte: month } }, _count: true, _sum: { creditsUsed: true } }),
    ]);
    const last = new Map(lastActive.map((row) => [row.actorId, row._max.createdAt]));
    const people = members.map((member) => ({ userId: member.userId, name: member.user.displayName, email: member.user.email, role: member.role, joined: member.createdAt, lastActive: last.get(member.userId) ?? null, inactive: !last.get(member.userId) || last.get(member.userId)! < quarter }));
    const admins = people.filter((person) => person.role === 'OWNER' || person.role === 'ADMINISTRATOR');
    const webhookWorkflows = workflows.filter((workflow) => (workflow.trigger as { type?: string }).type === 'webhook' && workflow.webhookTokenHash);
    const outbound = workflows.filter((workflow) => JSON.stringify(workflow.steps).includes('"type":"webhook"'));
    const alerts: Alert[] = [];
    const add = (alert: Alert) => alerts.push(alert);
    if (admins.length < 2 && !workspace.personalOwnerId) add({ key: 'single-admin', severity: 'medium', title: 'Only one person can administer this workspace', detail: 'If they lose access, nobody can manage members or billing. Consider making a second administrator.', href: '/workspace/members' });
    for (const share of shares.filter((item) => !item.expiresAt && item.createdAt < quarter)) add({ key: `share:${share.id}`, severity: 'medium', title: `A public link to “${share.document.title}” has been open for over 90 days`, detail: 'Anyone with the link can read the document. Revoke it if it is no longer needed.', href: `/workspace/documents/${share.document.id}` });
    for (const connection of connections.filter((item) => item.status === 'NEEDS_ATTENTION')) add({ key: `calendar:${connection.id}`, severity: 'low', title: `The ${connection.provider === 'GOOGLE' ? 'Google' : 'Outlook'} calendar ${connection.accountEmail} needs reconnecting`, detail: connection.lastError ?? 'Syncing has stopped.', href: '/workspace/settings/connections' });
    for (const workflow of webhookWorkflows) add({ key: `hook:${workflow.id}`, severity: 'low', title: `“${workflow.name}” accepts calls from outside`, detail: 'Anyone with its webhook address can start it. Regenerate the address if it may have leaked.', href: '/workspace/automations' });
    if (outbound.length && policy.allowWebhookSteps) add({ key: 'outbound', severity: 'low', title: `${outbound.length} active workflow${outbound.length === 1 ? ' sends' : 's send'} data to other systems`, detail: 'Webhook steps send task details to the addresses they name.', href: '/workspace/automations' });
    for (const invite of invites.filter((item) => item.createdAt < new Date(now.getTime() - 14 * dayMs))) add({ key: `invite:${invite.id}`, severity: 'low', title: `An invitation to ${invite.email} has waited over 14 days`, detail: `Role: ${invite.role.toLowerCase()}. Revoke it if it is no longer wanted.`, href: '/workspace/members' });
    for (const person of people.filter((item) => item.role === 'GUEST' && item.inactive)) add({ key: `guest:${person.userId}`, severity: 'low', title: `Guest ${person.name} has not been active for 90 days`, detail: 'Remove guests who no longer need access.', href: '/workspace/members' });
    if (sensitive) add({ key: 'sensitive-memory', severity: 'low', title: `${sensitive} shared memor${sensitive === 1 ? 'y holds' : 'ies hold'} information marked sensitive`, detail: 'They were stored with consent. Review whether they are still needed.', href: '/workspace/intelligence/memory' });
    const failedRuns = runs.find((row) => row.status === 'FAILED')?._count ?? 0;
    if (failedRuns >= 5) add({ key: 'failed-runs', severity: 'medium', title: `${failedRuns} workflow runs failed in the last 30 days`, detail: 'Open Mission Control to see why.', href: '/workspace/intelligence/mission' });
    const auditAvailable = entitlements.features.has('auditLog');
    const documentHistory = auditAvailable ? await this.prisma.workspaceActivity.findMany({ where: { workspaceId, entityType: 'DOCUMENT' }, orderBy: { createdAt: 'desc' }, take: 30, select: { id: true, entityId: true, message: true, createdAt: true, actor: { select: { displayName: true } } } }) : null;
    return {
      workspace: { name: workspace.name, createdAt: workspace.createdAt, personal: Boolean(workspace.personalOwnerId) },
      permissions: { byRole: Object.fromEntries(['OWNER', 'ADMINISTRATOR', 'MANAGER', 'MEMBER', 'GUEST'].map((role) => [role, people.filter((person) => person.role === role).length])), people, pendingInvites: invites, teamOnlyProjects: teamOnly, policy: readPolicy(workspace.permissionPolicy), rolePermissionsAvailable: entitlements.features.has('rolePermissions') },
      access: { inactive: people.filter((person) => person.inactive), clientSpaces: spaces.map((space) => ({ ...space, outsiders: space.people.length })), publicLinks: shares.map((share) => ({ id: share.id, document: share.document, createdAt: share.createdAt, expiresAt: share.expiresAt })) },
      activity: { actions: actions.map((row) => ({ source: row.source, status: row.status, count: row._count })), workflowRuns: Object.fromEntries(runs.map((row) => [row.status, row._count])), agentRuns: agentRuns.map((row) => ({ kind: row.kind, status: row.status, count: row._count, credits: row._sum.creditsUsed ?? 0 })), credits, enabledWorkflows: workflows.length, webhookWorkflows: webhookWorkflows.length, outboundWorkflows: outbound.length },
      documentHistory: { available: auditAvailable, entries: documentHistory, note: 'AVEN records who created, edited, shared and exported documents, not who opened them.' },
      policies: { ai: policy, retention: { ...retentionDefaults, ...(retention ?? {}) }, retentionCovers: ['System events', 'AI and agent runs', 'Command history', 'Pulse digests', 'Integration logs'] },
      integrations: connections,
      alerts: alerts.sort((a, b) => ['high', 'medium', 'low'].indexOf(a.severity) - ['high', 'medium', 'low'].indexOf(b.severity)),
      health: { plan: entitlements.plan.name, usage, limits: entitlements.limits },
      sessions: { managedBy: 'Clerk', note: 'Sign-in sessions and devices are managed in your account security settings; each person signs out their own devices there.', href: '/workspace/settings/security' },
      exports: [{ key: 'workspace', label: 'Workspace data (JSON)', href: `/workspaces/${workspaceId}/governance/export` }, { key: 'audit', label: 'Audit log (CSV)', href: `/workspaces/${workspaceId}/audit/export`, available: auditAvailable }, { key: 'personal', label: 'Your own data', href: '/session/export' }],
      generatedAt: now.toISOString(), role: ctx.role,
    };
  }

  async setRetention(identity: AuthenticatedIdentity, workspaceId: string, input: unknown) {
    const ctx = await this.admin(identity, workspaceId, true);
    const data = body(input);
    const values: Partial<typeof retentionDefaults> = {};
    for (const key of Object.keys(retentionDefaults) as (keyof typeof retentionDefaults)[]) if (key in data) values[key] = int(data[key], key, 7, 3650);
    await this.prisma.workspaceRetention.upsert({ where: { workspaceId }, create: { workspaceId, ...retentionDefaults, ...values, updatedById: ctx.userId }, update: { ...values, updatedById: ctx.userId } });
    await this.prisma.workspaceActivity.create({ data: { workspaceId, actorId: ctx.userId, entityType: 'WORKSPACE', entityId: workspaceId, message: `changed how long AVEN keeps intelligence records (${Object.entries(values).map(([key, value]) => `${key} ${value}`).join(', ')})` } });
    return { ...retentionDefaults, ...(await this.prisma.workspaceRetention.findUnique({ where: { workspaceId } })) };
  }

  /** Deletes intelligence records older than each workspace's retention (the defaults where none is set). Never touches workspace content. */
  async sweep(now = new Date()) {
    const settings = await this.prisma.workspaceRetention.findMany();
    const byWorkspace = new Map(settings.map((row) => [row.workspaceId, row]));
    const before = (days: number) => new Date(now.getTime() - days * dayMs);
    let removed = 0;
    for (const [workspaceId, row] of byWorkspace) {
      removed += (await this.prisma.systemEvent.deleteMany({ where: { workspaceId, createdAt: { lt: before(row.systemEventsDays) } } })).count;
      removed += (await this.prisma.agentRun.deleteMany({ where: { workspaceId, createdAt: { lt: before(row.agentRunsDays) }, status: { in: ['COMPLETED', 'FAILED', 'CANCELLED'] } } })).count;
      removed += (await this.prisma.commandRun.deleteMany({ where: { workspaceId, createdAt: { lt: before(row.commandRunsDays) } } })).count;
      removed += (await this.prisma.pulseDigest.deleteMany({ where: { workspaceId, day: { lt: before(row.pulseDigestsDays) } } })).count;
      removed += (await this.prisma.integrationLog.deleteMany({ where: { workspaceId, createdAt: { lt: before(row.integrationLogDays) } } })).count;
    }
    const others = { workspaceId: { notIn: [...byWorkspace.keys()] } };
    removed += (await this.prisma.systemEvent.deleteMany({ where: { ...others, createdAt: { lt: before(retentionDefaults.systemEventsDays) } } })).count;
    removed += (await this.prisma.agentRun.deleteMany({ where: { ...others, createdAt: { lt: before(retentionDefaults.agentRunsDays) }, status: { in: ['COMPLETED', 'FAILED', 'CANCELLED'] } } })).count;
    removed += (await this.prisma.commandRun.deleteMany({ where: { ...others, createdAt: { lt: before(retentionDefaults.commandRunsDays) } } })).count;
    removed += (await this.prisma.pulseDigest.deleteMany({ where: { ...others, day: { lt: before(retentionDefaults.pulseDigestsDays) } } })).count;
    removed += (await this.prisma.integrationLog.deleteMany({ where: { ...others, createdAt: { lt: before(retentionDefaults.integrationLogDays) } } })).count;
    if (removed) this.logger.log(`Removed ${removed} expired intelligence records.`);
    return removed;
  }

  /**
   * The workspace's own data as JSON, for owners and administrators: projects, tasks, milestones, documents, decisions, Knowledge,
   * databases and records, meetings, shared memory and workflows (without webhook secrets). Personal memory and private calendar events stay out.
   */
  async exportData(identity: AuthenticatedIdentity, workspaceId: string) {
    const ctx = await this.admin(identity, workspaceId);
    const cap = { take: 5000 } as const;
    const [projects, tasks, milestones, documents, decisions, knowledge, databases, records, meetings, memory, workflows] = await Promise.all([
      this.prisma.project.findMany({ where: { workspaceId }, ...cap }), this.prisma.task.findMany({ where: { workspaceId }, ...cap }), this.prisma.projectMilestone.findMany({ where: { workspaceId }, ...cap }),
      this.prisma.document.findMany({ where: { workspaceId }, ...cap, select: { id: true, title: true, content: true, projectId: true, createdAt: true, updatedAt: true } }),
      this.prisma.decision.findMany({ where: { workspaceId }, ...cap, include: { links: true } }), this.prisma.knowledgeItem.findMany({ where: { workspaceId }, ...cap }),
      this.prisma.workspaceDatabase.findMany({ where: { workspaceId }, ...cap }), this.prisma.databaseRecord.findMany({ where: { workspaceId }, ...cap }), this.prisma.meetingRecord.findMany({ where: { workspaceId }, ...cap }),
      this.prisma.memoryItem.findMany({ where: { workspaceId, scope: { not: 'PERSONAL' } }, ...cap, select: { id: true, scope: true, kind: true, subject: true, content: true, status: true, projectId: true, createdAt: true } }),
      this.prisma.workflow.findMany({ where: { workspaceId }, ...cap, select: { id: true, name: true, description: true, enabled: true, trigger: true, steps: true, version: true } }),
    ]);
    // The rest of what the workspace holds that is not personal. Left out on purpose: direct and group messages and private calendar events (they belong to the people in them), AI conversations, file contents, billing and search indexes.
    const [taskComments, checklistItems, events, whiteboards, files, databaseViews, taskViews, dashboards, captures, projectTemplates, documentComments, documentFolders, aiAgents] = await Promise.all([
      this.prisma.taskComment.findMany({ where: { workspaceId }, ...cap, select: { id: true, taskId: true, authorId: true, body: true, createdAt: true } }),
      this.prisma.taskChecklistItem.findMany({ where: { workspaceId }, ...cap, select: { id: true, taskId: true, title: true, position: true, completedAt: true } }),
      this.prisma.calendarEvent.findMany({ where: { workspaceId, privateToId: null }, ...cap }),
      this.prisma.whiteboard.findMany({ where: { workspaceId }, ...cap, select: { id: true, name: true, content: true, createdAt: true, updatedAt: true } }),
      this.prisma.storedFile.findMany({ where: { workspaceId, deletedAt: null }, ...cap, select: { id: true, name: true, mimeType: true, sizeBytes: true, folderId: true, version: true, createdAt: true } }),
      this.prisma.databaseView.findMany({ where: { database: { workspaceId } }, ...cap }),
      this.prisma.workspaceTaskView.findMany({ where: { workspaceId }, ...cap, select: { id: true, name: true, filters: true } }),
      this.prisma.dashboard.findMany({ where: { workspaceId, ownerId: null }, ...cap, select: { id: true, name: true, scope: true, layout: true } }),
      this.prisma.captureItem.findMany({ where: { workspaceId }, ...cap, select: { id: true, channel: true, title: true, content: true, projectId: true, status: true, createdAt: true } }),
      this.prisma.projectTemplate.findMany({ where: { workspaceId }, ...cap, select: { id: true, name: true, description: true, taskTemplates: true, milestoneTemplates: true } }),
      this.prisma.documentComment.findMany({ where: { workspaceId }, ...cap, select: { id: true, documentId: true, createdById: true, body: true, createdAt: true } }),
      this.prisma.documentFolder.findMany({ where: { workspaceId }, ...cap, select: { id: true, name: true, parentId: true } }),
      this.prisma.aiAgent.findMany({ where: { workspaceId }, ...cap, select: { id: true, name: true, description: true, instructions: true, tools: true } }),
    ]);
    await this.prisma.workspaceActivity.create({ data: { workspaceId, actorId: ctx.userId, entityType: 'WORKSPACE', entityId: workspaceId, message: 'exported the workspace’s data' } });
    return { exportedAt: new Date().toISOString(), format: 'aven-workspace-export-v1', limitPerType: 5000, projects, tasks, milestones, documents, decisions, knowledge, databases, records, meetings, memory, workflows, taskComments, checklistItems, events, whiteboards, files, databaseViews, taskViews, dashboards, captures, projectTemplates, documentComments, documentFolders, aiAgents,
      notIncluded: ['direct and group messages and private calendar events (they belong to the people in them)', 'channel messages', 'AI conversations', 'file contents (download files from Files)', 'billing records', 'search indexes'], restore: 'There is no one-click import of this file yet: it is a complete readable copy. Task and database CSV import, document and file upload can bring parts of it back.' };
  }
}

export type { MemberContext };
