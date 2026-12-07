import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { memberContext, type MemberContext } from '../auth/member-context.js';
import { body, id, int, list, onlyKeys, pick } from '../common/parse.js';
import { PrismaService } from '../database/prisma.service.js';
import { SystemEventsService } from '../systems/system-events.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { freshnessOf } from '../freshness/freshness-rules.js';
import { visibleEventWhere, visibleProjectWhere, visibleTaskWhere } from '../productivity/project-rules.js';
import { minutesIn, workingWindows, defaultPreference } from '../scheduling/scheduling-rules.js';
import { applyFeedback, buildInsights, categories, pulseScopes, type Facts, type Period, type PulseScope } from './pulse-rules.js';

/**
 * Pulse briefings. Facts are read with the reader's own permissions (team-only projects, private events and other people's approvals stay
 * out), scored in pulse-rules.ts, filtered by the reader's feedback and preferences, and kept once a day as a digest for the history.
 * TEAM and WORKSPACE scopes are for owners, administrators and managers.
 */
@Injectable()
export class PulseService {
  constructor(private readonly prisma: PrismaService, private readonly events: SystemEventsService) {}

  async preferences(identity: AuthenticatedIdentity, workspaceId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    const row = await this.prisma.pulsePreference.findUnique({ where: { workspaceId_userId: { workspaceId, userId: ctx.userId } } });
    return { frequency: row?.frequency ?? 'DAILY', categories: row?.categories ?? [], allCategories: categories, scopes: ctx.isLead ? pulseScopes : ['PERSONAL', 'PROJECT'] };
  }

  async setPreferences(identity: AuthenticatedIdentity, workspaceId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    const data = body(input); onlyKeys(data, ['frequency', 'categories']);
    const frequency = pick(data.frequency, ['DAILY', 'WEEKLY', 'OFF'] as const, 'Frequency', 'DAILY');
    const chosen = [...new Set(list(data.categories, 'Categories', categories.length, (item) => pick(item, categories, 'Category')))];
    await this.prisma.pulsePreference.upsert({ where: { workspaceId_userId: { workspaceId, userId: ctx.userId } }, create: { workspaceId, userId: ctx.userId, frequency, categories: chosen }, update: { frequency, categories: chosen } });
    return this.preferences(identity, workspaceId);
  }

  async briefing(identity: AuthenticatedIdentity, workspaceId: string, query: { scope?: string; period?: string; projectId?: string }) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    const scope = pick(query.scope, pulseScopes, 'Scope', 'PERSONAL');
    const pref = await this.prisma.pulsePreference.findUnique({ where: { workspaceId_userId: { workspaceId, userId: ctx.userId } } });
    const period = pick(query.period, ['DAILY', 'WEEKLY'] as const, 'Period', pref?.frequency === 'WEEKLY' ? 'WEEKLY' : 'DAILY');
    if ((scope === 'TEAM' || scope === 'WORKSPACE') && !ctx.isLead) throw new ForbiddenException('Team and workspace briefings are for owners, administrators and managers.');
    const projectId = scope === 'PROJECT' ? id(query.projectId, 'Project')! : null;
    if (projectId) {
      const project = await this.prisma.project.findFirst({ where: { id: projectId, workspaceId, ...visibleProjectWhere(ctx.viewer) }, select: { id: true } });
      if (!project) throw new NotFoundException('Project not found in this workspace.');
    }
    const now = new Date();
    const facts = await this.facts(ctx, scope, period, projectId, now);
    const all = buildInsights(facts);
    const feedback = await this.prisma.pulseFeedback.findMany({ where: { workspaceId, userId: ctx.userId, insightKey: { in: all.map((insight) => insight.key) } } });
    const { shown, hidden } = applyFeedback(all, feedback, pref?.categories ?? [], now);
    const ratings = new Map(feedback.map((item) => [item.insightKey, item.rating]));
    const day = new Date(`${now.toISOString().slice(0, 10)}T00:00:00.000Z`);
    // New high-priority insights become events, so a workflow can react to them (the Pulse insight trigger). At most 5 per briefing.
    const earlier = await this.prisma.pulseDigest.findMany({ where: { workspaceId, userId: ctx.userId, day: { gte: new Date(day.getTime() - 86_400_000) } }, select: { insights: true } });
    const seen = new Set(earlier.flatMap((digest) => (digest.insights as { key: string }[]).map((item) => item.key)));
    for (const insight of shown.filter((item) => item.level === 'high' && !seen.has(item.key)).slice(0, 5)) await this.events.emit({ workspaceId, type: 'pulse.insight', entityType: 'PULSE', entityId: ctx.userId, actorId: ctx.userId, data: { category: insight.category, key: insight.key, priority: insight.priority } }); // no titles: a workflow runs as its creator, who may not see this person's projects
    await this.prisma.pulseDigest.upsert({ where: { workspaceId_userId_scope_scopeId_period_day: { workspaceId, userId: ctx.userId, scope, scopeId: projectId ?? '', period, day } }, create: { workspaceId, userId: ctx.userId, scope, scopeId: projectId ?? '', period, day, total: shown.length, high: shown.filter((insight) => insight.level === 'high').length, insights: shown.slice(0, 40).map((insight) => ({ key: insight.key, category: insight.category, priority: insight.priority, title: insight.title, refs: [...insight.sources.map((source) => source.id), ...insight.projects.map((project) => project.id)] })) as Prisma.InputJsonValue }, update: { total: shown.length, high: shown.filter((insight) => insight.level === 'high').length, insights: shown.slice(0, 40).map((insight) => ({ key: insight.key, category: insight.category, priority: insight.priority, title: insight.title, refs: [...insight.sources.map((source) => source.id), ...insight.projects.map((project) => project.id)] })) as Prisma.InputJsonValue } });
    const counts = Object.fromEntries(categories.map((category) => [category, shown.filter((insight) => insight.category === category).length]));
    return { scope, period, projectId, generatedAt: now.toISOString(), insights: shown.map((insight) => ({ ...insight, rating: ratings.get(insight.key) ?? null })), hiddenCount: hidden, counts, frequency: pref?.frequency ?? 'DAILY', method: 'Priority = category base + urgency (see the Pulse help). Every insight comes from stored workspace data you can see.' };
  }

  /** The last 30 days of digests for one scope: how many insights there were and how many were high priority. */
  async history(identity: AuthenticatedIdentity, workspaceId: string, query: { scope?: string; projectId?: string }) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    const scope = pick(query.scope, pulseScopes, 'Scope', 'PERSONAL');
    const rows = await this.prisma.pulseDigest.findMany({ where: { workspaceId, userId: ctx.userId, scope, scopeId: query.projectId ?? '' }, orderBy: { day: 'desc' }, take: 30, select: { day: true, period: true, total: true, high: true, insights: true } });
    // A stored digest keeps the titles it was made with; work this person can no longer see is dropped when it is read back.
    // Rows saved before ids were stored cannot be checked, so only administrators (who see every project) get them.
    const gone = (insight: { refs?: string[] }) => insight.refs ? insight.refs.some((ref) => ctx.hidden.has(ref)) : !ctx.isAdmin;
    return rows.map((row) => ({ ...row, insights: (Array.isArray(row.insights) ? (row.insights as { refs?: string[] }[]) : []).filter((insight) => !gone(insight)).map(({ refs: _refs, ...rest }) => rest) }));
  }

  async feedback(identity: AuthenticatedIdentity, workspaceId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    const data = body(input); onlyKeys(data, ['key', 'state', 'rating', 'days', 'evidence']);
    const key = typeof data.key === 'string' && /^[a-z]+:[0-9a-z-]{1,40}$/.test(data.key) ? data.key : null;
    if (!key) throw new BadRequestException('Unknown insight.');
    const state = data.state === undefined ? undefined : data.state === null ? null : pick(data.state, ['DISMISSED', 'SNOOZED', 'DONE'] as const, 'State');
    const rating = data.rating === undefined ? undefined : data.rating === null ? null : pick(data.rating, ['HELPFUL', 'NOT_HELPFUL'] as const, 'Rating');
    if (state === undefined && rating === undefined) throw new BadRequestException('Choose dismiss, snooze, done, or a rating.');
    const evidence = typeof data.evidence === 'string' && /^[0-9a-f]{32}$/.test(data.evidence) ? data.evidence : '';
    const until = state === 'SNOOZED' ? new Date(Date.now() + int(data.days, 'Days', 1, 30, 1) * 86_400_000) : null;
    const values = { ...(state !== undefined ? { state, until } : {}), ...(rating !== undefined ? { rating } : {}), ...(evidence ? { evidence } : {}) };
    await this.prisma.pulseFeedback.upsert({ where: { workspaceId_userId_insightKey: { workspaceId, userId: ctx.userId, insightKey: key } }, create: { workspaceId, userId: ctx.userId, insightKey: key, evidence, state: state ?? null, until, rating: rating ?? null }, update: values });
    return { saved: true };
  }

  /** Reads the stored facts the insights are built from, limited to the scope and to what the reader may see. */
  async facts(ctx: MemberContext, scope: PulseScope, period: Period, projectId: string | null, now: Date): Promise<Facts> {
    const ws = ctx.workspaceId;
    const horizon = new Date(now.getTime() + (period === 'DAILY' ? 1 : 7) * 86_400_000);
    const lookback = new Date(now.getTime() - (period === 'DAILY' ? 1 : 7) * 86_400_000);
    const taskScope: Prisma.TaskWhereInput = scope === 'PERSONAL' ? { assigneeId: ctx.userId } : scope === 'PROJECT' ? { projectId } : {};
    const personal = scope === 'PERSONAL';
    // Rows tied to a team-only project the reader is outside stay out of the query itself, so the `take` limits are not spent on them.
    const outside = [...ctx.hidden];
    const notHidden = (): { OR?: { projectId: null | { notIn: string[] } }[] } => (outside.length ? { OR: [{ projectId: null }, { projectId: { notIn: outside } }] } : {});
    const [tasks, projects, decisions, events, meetings, captures, preferences, members, knowledge, runs, approvals, memoryToReview, studyDue] = await Promise.all([
      this.prisma.task.findMany({ where: { workspaceId: ws, status: { notIn: ['COMPLETED', 'CANCELLED'] }, dueAt: { lte: new Date(now.getTime() + 14 * 86_400_000) }, ...taskScope, ...visibleTaskWhere(ctx.viewer) }, orderBy: { dueAt: 'asc' }, take: 300, select: { id: true, title: true, status: true, dueAt: true, assigneeId: true, assignee: { select: { displayName: true } }, project: { select: { id: true, name: true } }, dependsOn: { where: { status: { notIn: ['COMPLETED', 'CANCELLED'] }, ...visibleTaskWhere(ctx.viewer) }, select: { id: true, title: true } }, estimate: { select: { minutes: true } } } }),
      this.prisma.project.findMany({ where: { workspaceId: ws, status: { in: ['PLANNING', 'IN_PROGRESS', 'ON_HOLD'] }, ...visibleProjectWhere(ctx.viewer), ...(projectId ? { id: projectId } : personal ? { OR: [{ ownerId: ctx.userId }, { members: { some: { userId: ctx.userId } } }] } : {}) }, take: 100, select: { id: true, name: true, ownerId: true, riskSnapshots: { orderBy: { day: 'desc' }, take: 2, select: { score: true, level: true } } } }),
      this.prisma.decision.findMany({ where: { workspaceId: ws, status: { in: ['APPROVED', 'ACTIVE'] }, reviewOn: { lte: horizon }, outcome: null, ...(personal ? { ownerId: ctx.userId } : projectId ? { links: { some: { targetType: 'PROJECT', targetId: projectId } } } : {}) }, take: 50, select: { id: true, title: true, reviewOn: true, ownerId: true } }),
      this.prisma.calendarEvent.findMany({ where: { workspaceId: ws, type: 'MEETING', startsAt: { gte: now, lte: horizon }, AND: [visibleEventWhere(ctx.userId), notHidden(), ...(outside.length ? [{ OR: [{ taskId: null }, { taskId: { notIn: outside } }] }] : [])], ...(projectId ? { projectId } : personal ? { OR: [{ privateToId: ctx.userId }, { task: { assigneeId: ctx.userId } }, { projectId: { in: (await this.prisma.projectMember.findMany({ where: { userId: ctx.userId, project: { workspaceId: ws } }, select: { projectId: true } })).map((row) => row.projectId) } }] } : {}) }, take: 50, select: { id: true, title: true, startsAt: true, projectId: true } }),
      this.prisma.meetingRecord.findMany({ where: { workspaceId: ws, ...notHidden(), ...(projectId ? { projectId } : personal ? { createdById: ctx.userId } : {}) }, orderBy: { updatedAt: 'desc' }, take: 100, select: { id: true, title: true, eventId: true, proposals: true, createdById: true, updatedAt: true, projectId: true } }),
      this.prisma.captureItem.findMany({ where: { workspaceId: ws, status: 'NEW', ...notHidden(), ...(personal ? { assigneeId: ctx.userId } : projectId ? { projectId } : {}), createdAt: { lte: new Date(now.getTime() - 86_400_000) } }, take: 30, select: { id: true, title: true, createdAt: true, assigneeId: true, projectId: true } }),
      this.prisma.workPreference.findMany({ where: { workspaceId: ws } }),
      this.prisma.workspaceMember.findMany({ where: { workspaceId: ws, role: { not: 'GUEST' }, ...(personal ? { userId: ctx.userId } : {}) }, select: { userId: true, user: { select: { displayName: true } } } }),
      this.prisma.knowledgeItem.findMany({ where: { workspaceId: ws, archivedAt: null, supersededById: null, reviewEveryDays: { not: null }, ...(personal ? { OR: [{ stewardId: ctx.userId }, { createdById: ctx.userId, stewardId: null }] } : projectId ? { projectId } : {}) }, take: 200, select: { id: true, title: true, createdAt: true, reviewedAt: true, reviewEveryDays: true, supersededById: true, stewardId: true, projectId: true } }),
      this.prisma.workflowRun.findMany({ where: { workspaceId: ws, status: 'FAILED', finishedAt: { gte: lookback }, ...(personal ? { workflow: { createdById: ctx.userId } } : {}) }, orderBy: { finishedAt: 'desc' }, take: 20, select: { id: true, error: true, finishedAt: true, workflow: { select: { id: true, name: true, createdById: true } } } }),
      this.prisma.actionRecord.findMany({ where: { workspaceId: ws, proposedById: ctx.userId, status: { in: ['PROPOSED', 'DEFERRED'] } }, orderBy: { createdAt: 'asc' }, take: 20, select: { id: true, summary: true, createdAt: true, source: true } }),
      ctx.isLead && !personal ? this.prisma.memoryItem.count({ where: { workspaceId: ws, status: 'CANDIDATE', scope: { not: 'PERSONAL' } } }) : this.prisma.memoryItem.count({ where: { workspaceId: ws, status: 'CANDIDATE', scope: 'PERSONAL', ownerId: ctx.userId } }),
      personal ? this.prisma.learningCardState.count({ where: { workspaceId: ws, userId: ctx.userId, dueAt: { lte: now } } }).catch(() => 0) : Promise.resolve(0),
    ]);
    const prepared = new Set(meetings.map((meeting) => meeting.eventId).filter(Boolean));
    const prefs = new Map(preferences.map((row) => [row.userId, row]));
    const weekAhead = new Date(now.getTime() + 7 * 86_400_000);
    const visibleTasks = tasks.filter((task) => !(task.project && ctx.hidden.has(task.project.id)));
    return {
      now, period, scope, readerId: ctx.userId,
      tasks: visibleTasks.map((task) => ({ id: task.id, title: task.title, status: task.status, dueAt: task.dueAt, assigneeId: task.assigneeId, assigneeName: task.assignee?.displayName ?? null, project: task.project, blockers: task.dependsOn })),
      projects: projects.map((project) => ({ id: project.id, name: project.name, ownerId: project.ownerId, score: project.riskSnapshots[0]?.score ?? null, level: project.riskSnapshots[0]?.level ?? null, change: project.riskSnapshots[1] ? project.riskSnapshots[0].score - project.riskSnapshots[1].score : null })),
      decisions,
      meetings: events.filter((event) => !(event.projectId && ctx.hidden.has(event.projectId))).map((event) => ({ id: event.id, title: event.title, startsAt: event.startsAt, projectId: event.projectId, prepared: prepared.has(event.id) })),
      followUps: [
        ...meetings.filter((meeting) => !(meeting.projectId && ctx.hidden.has(meeting.projectId)) && Array.isArray(meeting.proposals) && (meeting.proposals as { state?: string }[]).some((item) => item.state === 'PROPOSED')).slice(0, 10).map((meeting) => ({ id: meeting.id, title: meeting.title, kind: 'MEETING' as const, since: meeting.updatedAt, href: `/workspace/meetings/${meeting.id}`, ownerId: meeting.createdById })),
        ...captures.filter((item) => !(item.projectId && ctx.hidden.has(item.projectId))).map((item) => ({ id: item.id, title: item.title, kind: 'CAPTURE' as const, since: item.createdAt, href: '/workspace/intake', ownerId: item.assigneeId })),
      ],
      workload: scope === 'PROJECT' ? [] : members.map((member) => {
        const due = visibleTasks.filter((task) => task.assigneeId === member.userId && task.dueAt && task.dueAt <= weekAhead);
        const pref = prefs.get(member.userId);
        return { userId: member.userId, name: member.user.displayName, dueSoon: due.length, estimatedMinutes: due.reduce((sum, task) => sum + (task.estimate?.minutes ?? 0), 0), capacityMinutes: pref ? minutesIn(workingWindows({ ...defaultPreference, ...pref }, now, weekAhead)) : null };
      }),
      knowledge: knowledge.filter((item) => !(item.projectId && ctx.hidden.has(item.projectId))).map((item) => ({ ...item, freshness: freshnessOf(item, now) })).filter((item) => item.freshness.state === 'OVERDUE').slice(0, 15).map((item) => ({ id: item.id, title: item.title, dueOn: item.freshness.dueOn!, stewardId: item.stewardId })),
      failedRuns: runs.map((run) => ({ id: run.id, workflowId: run.workflow.id, name: run.workflow.name, error: run.error, at: run.finishedAt!, ownerId: run.workflow.createdById })),
      approvals: approvals.map((row) => ({ id: row.id, summary: row.summary, since: row.createdAt, source: row.source })),
      memoryToReview, studyDue,
    };
  }
}
