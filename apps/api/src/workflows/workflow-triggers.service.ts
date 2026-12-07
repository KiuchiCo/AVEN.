import { reportJobFailure } from '../observability/error-reporter.js';
import { Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { SystemEventsService, type SystemEventInput } from '../systems/system-events.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { eventMatches, eventTriggers, type Trigger } from './workflow-rules.js';
import { hiddenLinksFor } from '../productivity/project-rules.js';
import { workflowContext } from './workflow-context.js';

export const MAX_RUNS_PER_HOUR = 60;

export type TaskEvent = { type: 'task_created' } | { type: 'task_status_changed'; fromStatus: string; toStatus: string };

/** Queues runs when something happens in the app. Uses only the database, so any part of the app can call it. */
@Injectable()
export class WorkflowTriggersService implements OnModuleInit {
  private readonly logger = new Logger('Workflows');

  constructor(private readonly prisma: PrismaService, @Optional() private readonly events?: SystemEventsService) {}

  /** Project, calendar, database, approval, webhook, Pulse and integration triggers all start from recorded system events. */
  onModuleInit() { this.events?.on((event) => this.enqueueForEvent(event)); }

  /** Never throws. Runs caused by a workflow's own changes do not start more runs (no loops), and each workflow is capped per hour. */
  async enqueueForEvent(event: SystemEventInput) {
    if (workflowContext.getStore() || !eventTriggers[event.type]) return;
    try {
      const workflows = await this.prisma.workflow.findMany({ where: { workspaceId: event.workspaceId, enabled: true, ...(event.type === 'webhook.received' ? { id: event.entityId } : {}) }, select: { id: true, trigger: true, createdById: true } });
      const hourAgo = new Date(Date.now() - 3_600_000);
      // Events carry titles and names. A workflow runs as its owner, so one whose owner cannot see the project, task or private event behind an event is not started by it.
      const subject = event.entityType === 'EVENT' ? await this.prisma.calendarEvent.findUnique({ where: { id: event.entityId }, select: { privateToId: true, projectId: true, taskId: true } }) : null;
      const behind = event.entityType === 'PROJECT' ? [event.entityId] : subject ? [subject.projectId, subject.taskId].filter((id): id is string => Boolean(id)) : [];
      const hiddenFor = new Map<string, ReadonlySet<string>>();
      for (const workflow of workflows) {
        if (subject?.privateToId && subject.privateToId !== workflow.createdById) continue;
        if (behind.length) {
          if (!hiddenFor.has(workflow.createdById)) hiddenFor.set(workflow.createdById, await hiddenLinksFor(this.prisma, event.workspaceId, workflow.createdById).catch(() => new Set(behind)));
          if (behind.some((id) => hiddenFor.get(workflow.createdById)!.has(id))) continue;
        }
        if (!eventMatches(workflow.trigger as unknown as Trigger, event.type, event.data ?? {})) continue;
        if (await this.prisma.workflowRun.count({ where: { workflowId: workflow.id, createdAt: { gte: hourAgo } } }) >= MAX_RUNS_PER_HOUR) continue;
        await this.prisma.workflowRun.create({ data: { workflowId: workflow.id, workspaceId: event.workspaceId, trigger: { type: eventTriggers[event.type], entityType: event.entityType, entityId: event.entityId, ...(event.data ?? {}) } as Prisma.InputJsonValue } });
      }
    } catch (error) {
      reportJobFailure('workflow-trigger', error);
      this.logger.warn(`Could not queue workflows for ${event.type}: ${error instanceof Error ? error.message : 'unknown error'}`);
    }
  }

  /** Never throws: a problem with workflows must not break the task change that caused it. */
  async enqueueForTask(workspaceId: string, taskId: string, event: TaskEvent) {
    if (workflowContext.getStore()) return;
    try {
      const workflows = await this.prisma.workflow.findMany({ where: { workspaceId, enabled: true }, select: { id: true, trigger: true } });
      const matching = workflows.filter((workflow) => {
        const trigger = workflow.trigger as unknown as Trigger;
        if (trigger.type !== event.type) return false;
        if (trigger.type === 'task_status_changed' && event.type === 'task_status_changed') return trigger.toStatus === event.toStatus && (!trigger.fromStatus || trigger.fromStatus === event.fromStatus);
        return true;
      });
      const hourAgo = new Date(Date.now() - 3_600_000);
      for (const workflow of matching) {
        // A runaway trigger (for example a bulk import) is capped rather than flooding the queue.
        if (await this.prisma.workflowRun.count({ where: { workflowId: workflow.id, createdAt: { gte: hourAgo } } }) >= MAX_RUNS_PER_HOUR) continue;
        await this.prisma.workflowRun.create({ data: { workflowId: workflow.id, workspaceId, trigger: { ...event, taskId } } });
      }
    } catch (error) {
      reportJobFailure('workflow-trigger', error);
      this.logger.warn(`Could not queue workflows: ${error instanceof Error ? error.message : 'unknown error'}`);
    }
  }
}
