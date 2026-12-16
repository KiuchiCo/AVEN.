import { createClerkClient } from '@clerk/backend';
import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { BillingService } from '../billing/billing.service.js';
import { FilesService } from '../files/files.service.js';
import { readApiEnvironment } from '../config/api-environment.js';
import { PrismaService } from '../database/prisma.service.js';
import { reportIntegrationFailure } from '../observability/error-reporter.js';
import { metrics } from '../observability/metrics.js';
import { withTimeout } from '../observability/with-timeout.js';
import { hiddenRunIds } from '../mission/run-privacy.js';
import { hiddenIdsFor, visibleTaskWhere } from '../productivity/project-rules.js';
import type { AuthenticatedIdentity } from './auth.types.js';

/** Most rows of any one kind that go into an export; `truncated` says when a list was cut. */
const EXPORT_ROWS = 5000;

/** A person's own data: the copy they can ask for, and the deletion they can ask for. */
@Injectable()
export class AccountService {
  private readonly logger = new Logger('Account');
  constructor(private readonly prisma: PrismaService, private readonly billing: BillingService, private readonly files: FilesService) {}

  private async currentUser(identity: AuthenticatedIdentity) {
    const user = await this.prisma.user.findUnique({ where: { identityIssuer_identitySubject: { identityIssuer: identity.issuer, identitySubject: identity.subject } } });
    if (!user) throw new NotFoundException('Your AVEN account was not found.');
    return user;
  }

  /**
   * Everything AVEN holds about this person that they wrote or that is about them, in workspaces they still belong to.
   * Other people's words are not included, and neither are tasks of a team-only project the person is outside of. Secrets (tokens, keys) are never included.
   */
  async exportData(identity: AuthenticatedIdentity) {
    const user = await this.currentUser(identity);
    // The record that a copy of someone's data was made: who and when, never what was in it.
    this.logger.log(JSON.stringify({ event: 'account-data-export', userId: user.id }));
    metrics.inc('account_exports_total');
    const memberships = await this.prisma.workspaceMember.findMany({ where: { userId: user.id }, select: { role: true, createdAt: true, workspace: { select: { id: true, name: true } } }, take: 100 });
    const workspaceIds = memberships.map((member) => member.workspace.id);
    const inMine = { workspaceId: { in: workspaceIds } };
    const take = EXPORT_ROWS + 1;
    const taskScope = { OR: memberships.map((member) => ({ workspaceId: member.workspace.id, ...visibleTaskWhere({ userId: user.id, role: member.role }) })) };
    const [tasksCreated, tasksAssigned, documents, knowledge, taskComments, documentComments, messages, conversations, favourites, files, calendarConnections, pushDevices, activityCount] = await Promise.all([
      memberships.length ? this.prisma.task.findMany({ where: { createdById: user.id, AND: [taskScope] }, take, orderBy: { createdAt: 'asc' }, select: { id: true, workspaceId: true, title: true, description: true, status: true, priority: true, dueAt: true, createdAt: true } }) : [],
      memberships.length ? this.prisma.task.findMany({ where: { assigneeId: user.id, AND: [taskScope] }, take, orderBy: { createdAt: 'asc' }, select: { id: true, workspaceId: true, title: true, status: true, dueAt: true } }) : [],
      this.prisma.document.findMany({ where: { createdById: user.id, ...inMine }, take, orderBy: { createdAt: 'asc' }, select: { id: true, workspaceId: true, title: true, content: true, createdAt: true, updatedAt: true } }),
      this.prisma.knowledgeItem.findMany({ where: { createdById: user.id, ...inMine }, take, orderBy: { createdAt: 'asc' }, select: { id: true, workspaceId: true, title: true, content: true, tags: true, createdAt: true } }),
      this.prisma.taskComment.findMany({ where: { authorId: user.id, ...inMine, task: taskScope }, take, orderBy: { createdAt: 'asc' }, select: { id: true, taskId: true, body: true, createdAt: true } }),
      this.prisma.documentComment.findMany({ where: { createdById: user.id, ...inMine }, take, orderBy: { createdAt: 'asc' }, select: { id: true, documentId: true, body: true, quote: true, createdAt: true } }),
      this.prisma.channelMessage.findMany({ where: { authorId: user.id, deletedAt: null, ...inMine }, take, orderBy: { createdAt: 'asc' }, select: { id: true, channelId: true, body: true, createdAt: true, editedAt: true } }),
      this.prisma.aiConversation.findMany({ where: { userId: user.id, ...inMine }, take: 200, orderBy: { createdAt: 'asc' }, select: { id: true, workspaceId: true, title: true, agentKey: true, createdAt: true, messages: { orderBy: { createdAt: 'asc' }, take: 500, select: { role: true, content: true, createdAt: true } } } }),
      this.prisma.favourite.findMany({ where: { userId: user.id, ...inMine }, select: { kind: true, entityId: true, createdAt: true } }),
      this.prisma.storedFile.findMany({ where: { createdById: user.id, deletedAt: null, ...inMine }, take, orderBy: { createdAt: 'asc' }, select: { id: true, workspaceId: true, name: true, mimeType: true, sizeBytes: true, createdAt: true } }),
      this.prisma.calendarConnection.findMany({ where: { connectedById: user.id, ...inMine }, select: { provider: true, accountEmail: true, status: true, createdAt: true } }),
      this.prisma.pushSubscription.count({ where: { userId: user.id } }),
      this.prisma.workspaceActivity.count({ where: { actorId: user.id, ...inMine } }),
    ]);
    const dashboards = await this.prisma.dashboard.findMany({ where: { ownerId: user.id, ...inMine }, select: { workspaceId: true, name: true, layout: true, createdAt: true } });
    const experience = await this.prisma.experienceProfile.findUnique({ where: { userId: user.id }, select: { data: true, createdAt: true, updatedAt: true } });
    // Newer systems: only what is about the person (their own memory, briefing settings, plans, focus time, commands, study progress, AI runs).
    const [personalMemory, pulse, workPreferences, schedulePlans, focusSessions, commandRuns, agentRuns, learningCards, nativeDevices] = await Promise.all([
      this.prisma.memoryItem.findMany({ where: { ownerId: user.id, scope: 'PERSONAL', ...inMine }, take, select: { workspaceId: true, kind: true, subject: true, content: true, status: true, createdAt: true } }),
      Promise.all([this.prisma.pulsePreference.findMany({ where: { userId: user.id, ...inMine }, select: { workspaceId: true, frequency: true, categories: true } }), this.prisma.pulseDigest.count({ where: { userId: user.id, ...inMine } })]),
      this.prisma.workPreference.findMany({ where: { userId: user.id, ...inMine }, select: { workspaceId: true, timeZone: true, dayStart: true, dayEnd: true, workDays: true, focusBlockMinutes: true, protectFocus: true, defaultTaskMinutes: true } }),
      this.prisma.schedulePlan.findMany({ where: { userId: user.id, ...inMine }, take: 100, select: { workspaceId: true, name: true, strategy: true, status: true, horizonStart: true, horizonEnd: true, createdAt: true } }),
      this.prisma.focusSession.findMany({ where: { userId: user.id, ...inMine }, take, select: { workspaceId: true, startedAt: true, endedAt: true, minutes: true, notes: true, outcome: true } }),
      this.prisma.commandRun.findMany({ where: { userId: user.id, ...inMine }, take, select: { workspaceId: true, text: true, intent: true, status: true, createdAt: true } }),
      this.prisma.agentRun.findMany({ where: { userId: user.id, ...inMine }, take: 200, select: { id: true, workspaceId: true, kind: true, title: true, agentKey: true, status: true, request: true, result: true, conversationIds: true, createdAt: true } }),
      this.prisma.learningCardState.count({ where: { userId: user.id, ...inMine } }),
      this.prisma.nativePushDevice.count({ where: { userId: user.id } }),
    ]);
    // Everything else the person authored: whiteboards, decisions, meetings, Intake they submitted, checklist items, study progress.
    // Calendar events and database records carry no author column, so they cannot be attributed to one person and are left out (stated in the export).
    const hiddenProjects = new Set((await Promise.all(memberships.map((member) => hiddenIdsFor(this.prisma as never, member.workspace.id, { userId: user.id, role: member.role })))).flat());
    const [whiteboards, decisions, meetingRows, captures, checklistItems, learningReviews] = await Promise.all([
      this.prisma.whiteboard.findMany({ where: { createdById: user.id, ...inMine }, take, select: { workspaceId: true, name: true, content: true, createdAt: true } }),
      this.prisma.decision.findMany({ where: { OR: [{ createdById: user.id }, { ownerId: user.id }], ...inMine }, take, select: { workspaceId: true, title: true, details: true, rationale: true, status: true, createdAt: true } }),
      this.prisma.meetingRecord.findMany({ where: { createdById: user.id, ...inMine }, take, select: { workspaceId: true, projectId: true, title: true, notes: true, createdAt: true } }),
      this.prisma.captureItem.findMany({ where: { submitterId: user.id, ...inMine }, take, select: { workspaceId: true, projectId: true, channel: true, title: true, content: true, status: true, createdAt: true } }),
      this.prisma.taskChecklistItem.findMany({ where: { createdById: user.id, ...inMine, task: taskScope }, take, select: { taskId: true, title: true, completedAt: true, createdAt: true } }),
      this.prisma.learningReview.count({ where: { userId: user.id, ...inMine } }),
    ]);
    // A run is shown only while its person can still see everything it touched (same rule as Mission Control).
    const hiddenRuns = new Set<string>();
    for (const member of memberships) {
      const mine = agentRuns.filter((run) => run.workspaceId === member.workspace.id);
      const hiddenHere = new Set(await hiddenIdsFor(this.prisma as never, member.workspace.id, { userId: user.id, role: member.role }));
      for (const id of await hiddenRunIds(this.prisma, member.workspace.id, hiddenHere, mine.map((run) => ({ id: run.id, conversationIds: run.conversationIds, texts: [run.title, run.request, run.result ?? ''] })))) hiddenRuns.add(id);
    }
    const agentRunsShown = agentRuns.filter((run) => !hiddenRuns.has(run.id)).map(({ id: _id, conversationIds: _conversations, ...run }) => run);
    const meetings = meetingRows.filter((row) => !(row.projectId && hiddenProjects.has(row.projectId))).map(({ projectId: _project, ...row }) => row);
    const capturesShown = captures.filter((row) => !(row.projectId && hiddenProjects.has(row.projectId))).map(({ projectId: _project, ...row }) => row);
    const cut = <T>(rows: T[]) => ({ items: rows.slice(0, EXPORT_ROWS), truncated: rows.length > EXPORT_ROWS });
    return {
      exportedAt: new Date().toISOString(),
      about: 'A copy of the personal information AVEN holds about you and the content you created in workspaces you still belong to. Passwords and sign-in details are held by Clerk, not AVEN.',
      profile: { id: user.id, email: user.email, displayName: user.displayName, timeZone: user.timeZone, language: user.language, dockPosition: user.dockPosition, motionLevel: user.motionLevel, createdAt: user.createdAt, emailNotifications: user.emailNotifications, notifyTeamActivity: user.notifyTeamActivity, notifyTaskUpdates: user.notifyTaskUpdates },
      workspaces: memberships.map((member) => ({ id: member.workspace.id, name: member.workspace.name, role: member.role, joinedAt: member.createdAt })),
      tasksCreated: cut(tasksCreated), tasksAssigned: cut(tasksAssigned), documents: cut(documents), knowledgeItems: cut(knowledge),
      taskComments: cut(taskComments), documentComments: cut(documentComments), messages: cut(messages), aiConversations: conversations,
      favourites, dashboards, experience, whiteboards: cut(whiteboards), decisions: cut(decisions), meetings: cut(meetings), intakeSubmitted: cut(capturesShown), checklistItems: cut(checklistItems), studyReviews: learningReviews, notIncluded: 'Calendar events and database records record no author, so they cannot be attributed to one person. Other people\'s words and secrets are never included.', personalMemory: cut(personalMemory), pulse: { preferences: pulse[0], digests: pulse[1] }, workPreferences, schedulePlans, focusSessions: cut(focusSessions), commandRuns: cut(commandRuns), agentRuns: cut(agentRunsShown), studyCards: learningCards, nativePushDevices: nativeDevices, files: cut(files), calendarConnections, pushDevices, activityEntries: activityCount,
    };
  }

  /**
   * Deletes the person's account from AVEN and makes it unreachable at once: their sign-in is unlinked, their memberships, devices, calendar links, AI
   * conversations and pins are removed, and the account row is stripped of everything that identifies them. What they wrote in shared workspaces stays,
   * attributed to "Deleted user", because other people's work depends on it. Workspaces they own alone are deleted with all their content.
   * A workspace that has other members, or a paid plan, must be handed over or deleted first: that is a decision for its owner, not something to do silently.
   */
  async deleteAccount(identity: AuthenticatedIdentity, input: unknown) {
    const body = input && typeof input === 'object' && !Array.isArray(input) ? input as { confirmEmail?: unknown; alsoDeleteSignIn?: unknown } : {};
    const user = await this.currentUser(identity);
    if (typeof body.confirmEmail !== 'string' || body.confirmEmail.trim().toLowerCase() !== user.email.toLowerCase()) throw new BadRequestException('Type your email address to confirm that you want to delete your account.');
    const owned = await this.prisma.workspaceMember.findMany({ where: { userId: user.id, role: 'OWNER' }, select: { workspace: { select: { id: true, name: true, personalOwnerId: true, _count: { select: { members: true } }, subscription: { select: { status: true, planKey: true } } } } } });
    const problems = owned.map((member) => member.workspace).map(deletionBlocker).filter((problem): problem is string => Boolean(problem));
    if (problems.length) throw new ConflictException(`Before your account can be deleted: ${problems.join(' ')}`);
    const others = await this.prisma.workspaceMember.findMany({ where: { userId: user.id, role: { not: 'OWNER' } }, select: { workspaceId: true } });
    const aloneIds = owned.map((member) => member.workspace.id);
    const anonymousEmail = `deleted-${user.id}@deleted.invalid`;
    const keys = await this.prisma.$transaction(async (transaction) => {
      // Stored files of the deleted workspaces are queued for removal in this same transaction, so none is left behind if storage fails.
      const queued = await this.files.queueWorkspaceObjects(transaction, aloneIds);
      if (aloneIds.length) await transaction.workspace.deleteMany({ where: { id: { in: aloneIds } } });
      // Events imported from their own calendars that only they could see go with them.
      await transaction.calendarEvent.deleteMany({ where: { privateToId: user.id } });
      await transaction.apiKey.deleteMany({ where: { createdById: user.id } });
      // Links they made would stay as unusable rows; remove them. Their name written into membership notes of the activity feed becomes "Deleted user".
      await transaction.documentShare.deleteMany({ where: { createdById: user.id } });
      if (user.displayName.trim().length >= 2) await transaction.$executeRaw`update workspace_activity set message = replace(message, ${user.displayName}, 'Deleted user') where "entityType" = 'MEMBER' and (position(${user.displayName} in message) > 0) and ("entityId" = ${user.id}::uuid or "actorId" = ${user.id}::uuid)`;
      await transaction.workspaceMember.deleteMany({ where: { userId: user.id } });
      await transaction.task.updateMany({ where: { assigneeId: user.id }, data: { assigneeId: null } });
      await transaction.pushSubscription.deleteMany({ where: { userId: user.id } });
      await transaction.favourite.deleteMany({ where: { userId: user.id } });
      // Personal dashboards can hold notes and lists the person typed.
      await transaction.dashboard.deleteMany({ where: { ownerId: user.id } });
      await transaction.experienceProfile.deleteMany({ where: { userId: user.id } });
      await transaction.channelRead.deleteMany({ where: { userId: user.id } });
      await transaction.channelMember.deleteMany({ where: { userId: user.id } });
      await transaction.calendarConnection.deleteMany({ where: { connectedById: user.id } });
      await transaction.aiConversation.deleteMany({ where: { userId: user.id } });
      await transaction.activityReceipt.deleteMany({ where: { userId: user.id } });
      await transaction.taskFollower.deleteMany({ where: { userId: user.id } });
      // Personal data of the newer systems (device tokens, personal memory, briefings, plans, focus, commands, study progress, AI runs).
      await transaction.nativePushDevice.deleteMany({ where: { userId: user.id } });
      await transaction.memoryItem.deleteMany({ where: { ownerId: user.id, scope: 'PERSONAL' } });
      for (const model of [transaction.pulsePreference, transaction.pulseFeedback, transaction.pulseDigest, transaction.workPreference, transaction.schedulePlan, transaction.focusSession, transaction.commandRun, transaction.learningCardState, transaction.learningReview, transaction.dashboardHome, transaction.channelMessageReaction, transaction.agentRun] as unknown as { deleteMany: (args: { where: { userId: string } }) => Promise<unknown> }[]) await model.deleteMany({ where: { userId: user.id } });
      await transaction.projectMember.deleteMany({ where: { userId: user.id } });
      await transaction.workspaceInvite.deleteMany({ where: { email: user.email } });
      // The person's own email also sits in Client Space invitations (theirs, or ones sent to them) and on requests they submitted: the invitations go, the requests keep their work but lose the name and address.
      await transaction.clientSpaceMember.deleteMany({ where: { OR: [{ userId: user.id }, { email: { equals: user.email, mode: 'insensitive' } }] } });
      await transaction.captureItem.updateMany({ where: { OR: [{ submitterId: user.id }, { submitterEmail: { equals: user.email, mode: 'insensitive' } }] }, data: { submitterEmail: null, submitterName: 'Deleted user' } });
      await transaction.user.update({ where: { id: user.id }, data: { email: anonymousEmail, displayName: 'Deleted user', identityIssuer: null, identitySubject: null, emailNotifications: false, notifyTeamActivity: false, notifyTaskUpdates: false, emailEnabledAt: null, timeZone: null, language: null, dockPosition: null, motionLevel: null, dashboardHiddenWidgets: [] } });
      return queued;
    }, { maxWait: 10_000, timeout: 60_000 }); // Prisma's default of 5 seconds is too short for a busy database or an account with a lot in it: the whole deletion would roll back and answer 500
    await this.files.drainStorageDeletions({ keys }).catch(() => undefined); // anything left is retried by the storage sweep
    this.logger.log(JSON.stringify({ event: 'account-deleted', userId: user.id, workspacesDeleted: aloneIds.length }));
    metrics.inc('account_deletions_total');
    for (const { workspaceId } of others) await this.billing.syncSeatsQuietly(workspaceId);
    // Only when asked: remove the sign-in account at Clerk as well, so the same login cannot start a new AVEN account by accident.
    let signInDeleted = false;
    const { clerkSecretKey } = readApiEnvironment();
    if (body.alsoDeleteSignIn === true && clerkSecretKey) {
      try { await withTimeout(createClerkClient({ secretKey: clerkSecretKey }).users.deleteUser(identity.subject), 10_000, 'The sign-in service did not answer in time.'); signInDeleted = true; } catch (error) { reportIntegrationFailure('clerk', error); signInDeleted = false; }
    }
    return { deleted: true, signInDeleted, workspacesDeleted: aloneIds.length };
  }
}

type OwnedWorkspace = { name: string; personalOwnerId: string | null; _count: { members: number }; subscription: { status: string; planKey: string } | null };

/** Why deleting the account would harm this workspace, with the step that resolves it, or null when it can simply be deleted with the account. */
export function deletionBlocker(workspace: OwnedWorkspace): string | null {
  const paid = Boolean(workspace.subscription && workspace.subscription.planKey !== 'FREE' && ['ACTIVE', 'TRIALING', 'PAST_DUE'].includes(workspace.subscription.status));
  const others = workspace._count.members > 1;
  if (!paid && !others) return null;
  const name = `“${workspace.name}”`;
  if (paid && others) return `${name} has a paid plan and other members: cancel the plan (Settings → Plan and usage → Manage billing), then make another member its owner on People, or delete it.`;
  if (paid) return `${name} has a paid plan: cancel it first (Settings → Plan and usage → Manage billing).`;
  return workspace.personalOwnerId
    ? `${name} is your personal workspace and has other members: on People, make one of them its owner (it becomes a shared workspace they keep), or remove them.`
    : `${name} has other members: on People, make one of them its owner, or delete the workspace in Settings.`;
}
