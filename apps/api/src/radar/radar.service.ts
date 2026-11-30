import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { requireWorkspaceMember } from '../auth/workspace-access.js';
import { PrismaService } from '../database/prisma.service.js';
import { hiddenLinksFor } from '../productivity/project-rules.js';
import { assessProject, criticalPath, forecastCompletion, predictiveRisks, recoveryOptions, riskScore, riskWeights, unsupportedSignals, type PredictTask } from './radar-rules.js';
import { ApprovalsService } from '../approvals/approvals.service.js';
import { visibleProjectWhere, viewerOf } from '../productivity/project-rules.js';

/** Calculates a project's risks on the server, scoped to the workspace and to projects the reader may see. Feedback hides a risk until its evidence changes. */
@Injectable()
export class RadarService {
  constructor(private readonly prisma: PrismaService, private readonly approvals: ApprovalsService) {}

  async assess(identity: AuthenticatedIdentity, workspaceId: string, projectId: string) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId);
    const hidden = await hiddenLinksFor(this.prisma, workspaceId, userId);
    const project = await this.prisma.project.findFirst({ where: { id: projectId, workspaceId }, select: { id: true, name: true, dueAt: true, status: true } });
    if (!project || hidden.has(project.id)) throw new NotFoundException('Project not found in this workspace.');
    const now = new Date();
    const [rows, milestones, feedback] = await Promise.all([
      this.prisma.task.findMany({ where: { workspaceId, projectId }, take: 5000, select: { id: true, title: true, status: true, priority: true, createdAt: true, dueAt: true, assigneeId: true, milestoneId: true, updatedAt: true, completedAt: true, assignee: { select: { displayName: true } }, dependsOn: { select: { id: true } }, estimate: { select: { minutes: true } } } }),
      this.prisma.projectMilestone.findMany({ where: { workspaceId, projectId }, select: { id: true, title: true, dueAt: true, completedAt: true } }),
      this.prisma.projectRiskFeedback.findMany({ where: { workspaceId, projectId } }),
    ]);
    const tasks: PredictTask[] = rows.map((row) => ({ id: row.id, title: row.title, status: row.status, priority: row.priority, createdAt: row.createdAt, estimateMinutes: row.estimate?.minutes ?? null, dueAt: row.dueAt, assigneeId: row.assigneeId, assigneeName: row.assignee?.displayName ?? null, milestoneId: row.milestoneId, updatedAt: row.updatedAt, completedAt: row.completedAt, dependsOn: row.dependsOn.map((item) => item.id) }));
    // Workload counts across the workspace for the people on this project (counts only, from tasks the reader may see).
    const weekAhead = new Date(now.getTime() + 7 * 86_400_000);
    const assignees = [...new Set(tasks.map((task) => task.assigneeId).filter((id): id is string => Boolean(id)))];
    const due = assignees.length ? await this.prisma.task.findMany({ where: { workspaceId, assigneeId: { in: assignees }, status: { notIn: ['COMPLETED', 'CANCELLED'] }, dueAt: { lte: weekAhead } }, select: { id: true, assigneeId: true, projectId: true }, take: 5000 }) : [];
    const counts = new Map<string, number>();
    for (const task of due) if (!hidden.has(task.id) && !(task.projectId && hidden.has(task.projectId))) counts.set(task.assigneeId!, (counts.get(task.assigneeId!) ?? 0) + 1);
    const early = assessProject(project, tasks, milestones, now, counts);
    const insufficient = early.insufficient;
    const risks = insufficient ? early.risks : [...early.risks, ...predictiveRisks(project, tasks, milestones, now)];
    const scored = riskScore(risks);
    const forecast = insufficient ? { insufficient } : forecastCompletion(tasks, now);
    const path = criticalPath(tasks);
    const titles = new Map(tasks.map((task) => [task.id, task.title]));
    // One score per project per day, so the trend shows how risk moved. Recorded from the full set, before anyone's dismissals.
    const today = new Date(`${now.toISOString().slice(0, 10)}T00:00:00.000Z`);
    if (!insufficient) await this.prisma.projectRiskSnapshot.upsert({ where: { projectId_day: { projectId, day: today } }, create: { workspaceId, projectId, day: today, score: scored.score, level: scored.level, factors: scored.factors, forecast: 'p50' in forecast ? { p50: forecast.p50, p85: forecast.p85, open: forecast.open, medianPerWeek: forecast.medianPerWeek } : undefined }, update: { score: scored.score, level: scored.level, factors: scored.factors, forecast: 'p50' in forecast ? { p50: forecast.p50, p85: forecast.p85, open: forecast.open, medianPerWeek: forecast.medianPerWeek } : undefined } });
    const trend = await this.prisma.projectRiskSnapshot.findMany({ where: { projectId }, orderBy: { day: 'desc' }, take: 30, select: { day: true, score: true, level: true } });
    const responses = new Map(feedback.map((item) => [item.riskKey, item]));
    const shown = risks.filter((risk) => {
      const response = responses.get(risk.key);
      if (!response) return true;
      if (response.state === 'SNOOZED') return !response.until || response.until <= now;
      return response.evidence !== risk.evidence; // dismissed or understood: back only if the facts behind it changed
    });
    return {
      project: { id: project.id, name: project.name }, calculatedAt: now.toISOString(), risks: shown, hiddenCount: risks.length - shown.length, insufficient, unsupported: unsupportedSignals,
      score: { ...scored, method: 'Each kind of risk adds fixed points up to a cap (see weights); the score is the sum, at most 100. Low under 25, medium under 50, high under 75.', weights: riskWeights },
      forecast, criticalPath: { ...path, tasks: path.ids.map((id) => ({ id, title: titles.get(id) ?? '' })) }, trend: trend.reverse().map((row) => ({ day: row.day.toISOString().slice(0, 10), score: row.score, level: row.level })),
      _tasks: tasks, _members: assignees,
    };
  }

  async respond(identity: AuthenticatedIdentity, workspaceId: string, projectId: string, input: unknown) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId, true);
    const body = input && typeof input === 'object' && !Array.isArray(input) ? input as Record<string, unknown> : {};
    const state = body.state; const riskKey = body.riskKey;
    if (state !== 'DISMISSED' && state !== 'SNOOZED' && state !== 'UNDERSTOOD') throw new BadRequestException('Choose dismiss, snooze or understood.');
    if (typeof riskKey !== 'string' || !/^[a-z-]+:[0-9a-f-]{36}$/.test(riskKey)) throw new BadRequestException('Unknown risk.');
    const current = (await this.assess(identity, workspaceId, projectId)).risks.find((risk) => risk.key === riskKey);
    if (!current) throw new NotFoundException('That risk is not showing for this project any more.');
    if (!current) throw new NotFoundException('That risk is not showing for this project any more.');
    const until = state === 'SNOOZED' ? new Date(Date.now() + (typeof body.days === 'number' && body.days >= 1 && body.days <= 30 ? body.days : 7) * 86_400_000) : null;
    await this.prisma.projectRiskFeedback.upsert({ where: { projectId_riskKey: { projectId, riskKey } }, create: { workspaceId, projectId, riskKey, state, evidence: current.evidence, until, userId }, update: { state, evidence: current.evidence, until, userId } });
    await this.prisma.workspaceActivity.create({ data: { workspaceId, actorId: userId, entityType: 'PROJECT', entityId: projectId, message: `${state === 'DISMISSED' ? 'dismissed' : state === 'SNOOZED' ? 'snoozed' : 'marked as understood'} the radar warning “${current.title.slice(0, 140)}”` } });
    return this.view(identity, workspaceId, projectId);
  }

  /** The radar as the page sees it (without the working data the recovery step needs). */
  async view(identity: AuthenticatedIdentity, workspaceId: string, projectId: string) {
    const { _tasks, _members, ...radar } = await this.assess(identity, workspaceId, projectId);
    return radar;
  }

  /**
   * Turns the risks now showing into recovery proposals (reschedule, reassign, rescope) for the asking person to review in Approvals.
   * Nothing changes until they approve each one, and each approved change can be undone for 7 days.
   */
  async recover(identity: AuthenticatedIdentity, workspaceId: string, projectId: string) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId, true);
    const radar = await this.assess(identity, workspaceId, projectId);
    const project = await this.prisma.project.findFirstOrThrow({ where: { id: projectId }, select: { ownerId: true, createdById: true, members: { select: { userId: true } } } });
    const memberIds = [...new Set([project.ownerId, project.createdById, ...project.members.map((member) => member.userId), ...radar._members].filter((value): value is string => Boolean(value)))];
    const weekAhead = new Date(Date.now() + 7 * 86_400_000);
    const [people, due] = await Promise.all([
      this.prisma.user.findMany({ where: { id: { in: memberIds }, memberships: { some: { workspaceId, role: { not: 'GUEST' } } } }, select: { id: true, displayName: true } }),
      this.prisma.task.groupBy({ by: ['assigneeId'], where: { workspaceId, assigneeId: { in: memberIds }, status: { notIn: ['COMPLETED', 'CANCELLED'] }, dueAt: { lte: weekAhead } }, _count: true }),
    ]);
    const load = new Map(due.map((row) => [row.assigneeId, row._count]));
    const options = recoveryOptions(radar.risks, radar._tasks, people.map((person) => ({ id: person.id, name: person.displayName, dueSoon: load.get(person.id) ?? 0 })), new Date());
    const open = await this.prisma.actionRecord.findMany({ where: { workspaceId, source: 'RADAR', proposedById: userId, status: { in: ['PROPOSED', 'DEFERRED'] } }, select: { targetId: true } });
    const pending = new Set(open.map((row) => row.targetId));
    const proposed = [];
    for (const option of options) {
      if (pending.has(option.taskId)) continue; // one open proposal per task
      const id = await this.approvals.propose({ workspaceId, source: 'RADAR', initiator: 'Project radar', proposedById: userId, tool: 'update_task', summary: `${option.summary} (${option.kind.toLowerCase()})`, toolInput: { taskId: option.taskId, ...option.changes } });
      proposed.push({ id, ...option });
    }
    return { proposed, skipped: options.length - proposed.length, note: proposed.length ? 'Review each one in Approvals. Nothing has changed yet.' : 'No new recovery options for the current risks.' };
  }

  /** Every project the reader can see with its latest score, for Pulse, the dashboard and the portfolio view. Reads stored snapshots only. */
  async portfolio(identity: AuthenticatedIdentity, workspaceId: string) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId);
    const viewer = await viewerOf(this.prisma, workspaceId, userId);
    const projects = await this.prisma.project.findMany({ where: { workspaceId, status: { in: ['PLANNING', 'IN_PROGRESS', 'ON_HOLD'] }, ...visibleProjectWhere(viewer) }, take: 200, select: { id: true, name: true, status: true, dueAt: true, riskSnapshots: { orderBy: { day: 'desc' }, take: 8, select: { day: true, score: true, level: true, forecast: true } } } });
    return projects.map((project) => {
      const [latest, ...older] = project.riskSnapshots;
      return { id: project.id, name: project.name, status: project.status, dueAt: project.dueAt, score: latest?.score ?? null, level: latest?.level ?? null, assessedOn: latest?.day.toISOString().slice(0, 10) ?? null, forecast: latest?.forecast ?? null, change: latest && older[0] ? latest.score - older[0].score : null };
    }).sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  }
}
