import { Injectable } from '@nestjs/common';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { memberContext } from '../auth/member-context.js';
import { readApiEnvironment } from '../config/api-environment.js';
import { PrismaService } from '../database/prisma.service.js';

/**
 * The Integration Hub registry. Status is never claimed, it is read: AVAILABLE means the API is configured for it and people can connect;
 * NEEDS_CONFIGURATION means the code path exists but the server lacks its OAuth app; NOT_BUILT means AVEN has the place for it (scopes,
 * mapping, triggers) but no connector yet. Only connections that exist in the database are shown as connected.
 */
export type Provider = { key: string; name: string; category: string; status: 'AVAILABLE' | 'NEEDS_CONFIGURATION' | 'NOT_BUILT'; scopes: string[]; maps: string[]; triggers: string[]; needs?: string; connectHref?: string };

export function registry(env = readApiEnvironment()): Provider[] {
  const calendar = (key: 'google' | 'microsoft', name: string, needs: string): Provider => ({ key: key === 'google' ? 'GOOGLE_CALENDAR' : 'OUTLOOK_CALENDAR', name, category: 'Calendar', status: env.calendar[key] && env.calendar.tokenKey ? 'AVAILABLE' : 'NEEDS_CONFIGURATION', scopes: key === 'google' ? ['calendar.events', 'calendar.readonly'] : ['Calendars.ReadWrite', 'offline_access'], maps: ['Events ↔ AVEN calendar events', 'Private events stay private'], triggers: ['Sync failed'], needs, connectHref: '/workspace/settings/connections' });
  const planned = (key: string, name: string, category: string, scopes: string[], maps: string[], triggers: string[]): Provider => ({ key, name, category, status: 'NOT_BUILT', scopes, maps, triggers });
  return [
    calendar('google', 'Google Calendar', 'GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and TOKEN_ENCRYPTION_KEY'),
    calendar('microsoft', 'Outlook Calendar', 'MICROSOFT_CLIENT_ID, MICROSOFT_CLIENT_SECRET and TOKEN_ENCRYPTION_KEY'),
    { key: 'WEBHOOK_IN', name: 'Incoming webhooks', category: 'Developer', status: 'AVAILABLE', scopes: [], maps: ['Top-level text and number fields → {{trigger.field}} values'], triggers: ['Webhook received'], connectHref: '/workspace/automations' },
    planned('SLACK', 'Slack', 'Messaging', ['channels:read', 'chat:write'], ['Channel messages → AVEN messages', 'Notifications → Slack'], ['Message posted']),
    planned('TEAMS', 'Microsoft Teams', 'Messaging', ['ChannelMessage.Read.All', 'ChatMessage.Send'], ['Channel messages', 'Notifications'], ['Message posted']),
    planned('GOOGLE_DRIVE', 'Google Drive', 'Files', ['drive.readonly'], ['Files → AVEN files (links)'], ['File changed']),
    planned('DROPBOX', 'Dropbox', 'Files', ['files.metadata.read'], ['Files → AVEN files (links)'], ['File changed']),
    planned('GITHUB', 'GitHub', 'Development', ['repo:status', 'read:org'], ['Issues ↔ tasks', 'Pull requests → task activity'], ['Issue opened', 'Pull request merged']),
    planned('GITLAB', 'GitLab', 'Development', ['read_api'], ['Issues ↔ tasks', 'Merge requests → task activity'], ['Issue opened', 'Merge request merged']),
    planned('FIGMA', 'Figma', 'Design', ['file_read'], ['Files → document links'], ['File commented']),
    planned('ZOOM', 'Zoom', 'Meetings', ['meeting:read'], ['Meetings → calendar events and meeting records'], ['Meeting ended']),
    planned('LINEAR', 'Linear', 'Project tracking', ['read', 'write'], ['Issues ↔ tasks', 'Projects ↔ projects'], ['Issue changed']),
    planned('TRELLO', 'Trello', 'Project tracking', ['read', 'write'], ['Cards ↔ tasks', 'Boards ↔ projects'], ['Card moved']),
    planned('JIRA', 'Jira', 'Project tracking', ['read:jira-work', 'write:jira-work'], ['Issues ↔ tasks', 'Epics ↔ milestones'], ['Issue transitioned']),
    planned('SALESFORCE', 'Salesforce', 'CRM', ['api', 'refresh_token'], ['Accounts and opportunities → database records'], ['Opportunity stage changed']),
    planned('HUBSPOT', 'HubSpot', 'CRM', ['crm.objects.contacts.read', 'crm.objects.deals.read'], ['Contacts and deals → database records'], ['Deal stage changed']),
  ];
}

@Injectable()
export class IntegrationsService {
  constructor(private readonly prisma: PrismaService) {}

  async hub(identity: AuthenticatedIdentity, workspaceId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    const [connections, webhooks, logs] = await Promise.all([
      this.prisma.calendarConnection.findMany({ where: { workspaceId, ...(ctx.isAdmin ? {} : { connectedById: ctx.userId }) }, select: { id: true, provider: true, accountEmail: true, status: true, scopes: true, shareEvents: true, pushEnabled: true, lastSyncedAt: true, lastError: true, failureCount: true, nextAttemptAt: true, createdAt: true, connectedBy: { select: { displayName: true } }, _count: { select: { importedEvents: true, links: true } } } }),
      this.prisma.workflow.findMany({ where: { workspaceId, webhookTokenHash: { not: null } }, select: { id: true, name: true, enabled: true } }),
      this.prisma.integrationLog.findMany({ where: { workspaceId, ...(ctx.isAdmin ? {} : { connectionId: { in: (await this.prisma.calendarConnection.findMany({ where: { workspaceId, connectedById: ctx.userId }, select: { id: true } })).map((row) => row.id) } }) }, orderBy: { createdAt: 'desc' }, take: 60 }),
    ]);
    const conflicts = await this.prisma.integrationLog.groupBy({ by: ['connectionId'], where: { workspaceId, connectionId: { in: connections.map((row) => row.id) }, createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) } }, _count: true });
    const health = (row: (typeof connections)[number]) => row.status === 'NEEDS_ATTENTION' ? 'NEEDS_RECONNECT' : row.failureCount ? 'RETRYING' : !row.lastSyncedAt ? 'WAITING_FIRST_SYNC' : Date.now() - row.lastSyncedAt.getTime() > 6 * 3600_000 ? 'STALE' : 'HEALTHY';
    return {
      providers: registry(),
      connections: connections.map((row) => ({ ...row, providerKey: row.provider === 'GOOGLE' ? 'GOOGLE_CALENDAR' : 'OUTLOOK_CALENDAR', health: health(row), mapping: { shareEvents: row.shareEvents, pushEnabled: row.pushEnabled }, reconnectHref: '/workspace/settings/connections', logCount30d: conflicts.find((item) => item.connectionId === row.id)?._count ?? 0 })),
      webhooks,
      logs,
      scope: ctx.isAdmin ? 'workspace' : 'you',
      conflictRule: 'Changes the calendar provider refuses as conflicting are not forced: each one is counted in that sync’s log entry.',
    };
  }
}
