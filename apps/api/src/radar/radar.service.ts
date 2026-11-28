import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { requireWorkspaceMember } from '../auth/workspace-access.js';
import { PrismaService } from '../database/prisma.service.js';
import { hiddenLinksFor } from '../productivity/project-rules.js';
import { assessProject, unsupportedSignals, type RadarTask } from './radar-rules.js';

/** Calculates a project's risks on the server, scoped to the workspace and to projects the reader may see. Feedback hides a risk until its evidence changes. */
@Injectable()
export class RadarService {
  constructor(private readonly prisma: PrismaService) {}

  async assess(identity: AuthenticatedIdentity, workspaceId: string, projectId: string) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId);
    const hidden = await hiddenLinksFor(this.prisma, workspaceId, userId);
    const project = await this.prisma.project.findFirst({ where: { id: projectId, workspaceId }, select: { id: true, name: true, dueAt: true } });
    if (!project || hidden.has(project.id)) throw new NotFoundException('Project not found in this workspace.');
    const now = new Date();
    const [rows, milestones, feedback] = await Promise.all([
      this.prisma.task.findMany({ where: { workspaceId, projectId }, take: 5000, select: { id: true, title: true, status: true, dueAt: true, assigneeId: true, milestoneId: true, updatedAt: true, completedAt: true, assignee: { select: { displayName: true } }, dependsOn: { select: { id: true } } } }),
      this.prisma.projectMilestone.findMany({ where: { workspaceId, projectId }, select: { id: true, title: true, dueAt: true, completedAt: true } }),
      this.prisma.projectRiskFeedback.findMany({ where: { workspaceId, projectId } }),
    ]);
    const tasks: RadarTask[] = rows.map((row) => ({ id: row.id, title: row.title, status: row.status, dueAt: row.dueAt, assigneeId: row.assigneeId, assigneeName: row.assignee?.displayName ?? null, milestoneId: row.milestoneId, updatedAt: row.updatedAt, completedAt: row.completedAt, dependsOn: row.dependsOn.map((item) => item.id) }));
    // Workload counts across the workspace for the people on this project (counts only, from tasks the reader may see).
    const weekAhead = new Date(now.getTime() + 7 * 86_400_000);
    const assignees = [...new Set(tasks.map((task) => task.assigneeId).filter((id): id is string => Boolean(id)))];
    const due = assignees.length ? await this.prisma.task.findMany({ where: { workspaceId, assigneeId: { in: assignees }, status: { notIn: ['COMPLETED', 'CANCELLED'] }, dueAt: { lte: weekAhead } }, select: { id: true, assigneeId: true, projectId: true }, take: 5000 }) : [];
    const counts = new Map<string, number>();
    for (const task of due) if (!hidden.has(task.id) && !(task.projectId && hidden.has(task.projectId))) counts.set(task.assigneeId!, (counts.get(task.assigneeId!) ?? 0) + 1);
    const { risks, insufficient } = assessProject(project, tasks, milestones, now, counts);
    const responses = new Map(feedback.map((item) => [item.riskKey, item]));
    const shown = risks.filter((risk) => {
      const response = responses.get(risk.key);
      if (!response) return true;
      if (response.state === 'SNOOZED') return !response.until || response.until <= now;
      return response.evidence !== risk.evidence; // dismissed or understood: back only if the facts behind it changed
    });
    return { project: { id: project.id, name: project.name }, calculatedAt: now.toISOString(), risks: shown, hiddenCount: risks.length - shown.length, insufficient, unsupported: unsupportedSignals };
  }

  async respond(identity: AuthenticatedIdentity, workspaceId: string, projectId: string, input: unknown) {
    const userId = await requireWorkspaceMember(this.prisma, identity, workspaceId, true);
    const body = input && typeof input === 'object' && !Array.isArray(input) ? input as Record<string, unknown> : {};
    const state = body.state; const riskKey = body.riskKey;
    if (state !== 'DISMISSED' && state !== 'SNOOZED' && state !== 'UNDERSTOOD') throw new BadRequestException('Choose dismiss, snooze or understood.');
    if (typeof riskKey !== 'string' || !/^[a-z-]+:[0-9a-f-]{36}$/.test(riskKey)) throw new BadRequestException('Unknown risk.');
    const current = (await this.assess(identity, workspaceId, projectId)).risks.find((risk) => risk.key === riskKey);
    if (!current) throw new NotFoundException('That risk is not showing for this project any more.');
    const until = state === 'SNOOZED' ? new Date(Date.now() + (typeof body.days === 'number' && body.days >= 1 && body.days <= 30 ? body.days : 7) * 86_400_000) : null;
    await this.prisma.projectRiskFeedback.upsert({ where: { projectId_riskKey: { projectId, riskKey } }, create: { workspaceId, projectId, riskKey, state, evidence: current.evidence, until, userId }, update: { state, evidence: current.evidence, until, userId } });
    await this.prisma.workspaceActivity.create({ data: { workspaceId, actorId: userId, entityType: 'PROJECT', entityId: projectId, message: `${state === 'DISMISSED' ? 'dismissed' : state === 'SNOOZED' ? 'snoozed' : 'marked as understood'} the radar warning “${current.title.slice(0, 140)}”` } });
    return this.assess(identity, workspaceId, projectId);
  }
}
