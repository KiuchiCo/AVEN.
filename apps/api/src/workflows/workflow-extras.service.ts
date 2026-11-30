import { createHash, randomBytes } from 'node:crypto';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { memberContext } from '../auth/member-context.js';
import { body, id } from '../common/parse.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { SystemEventsService } from '../systems/system-events.service.js';
import { detectPatterns } from './automation-patterns.js';
import { parseWorkflow, simulate, triggerVars, workflowTemplates, type Step, type Trigger, type Vars } from './workflow-rules.js';
import { WorkflowsService } from './workflows.service.js';

const hash = (token: string) => createHash('sha256').update(token).digest('hex');

/**
 * Adaptive automations around the workflow engine: version history and restore, dry-run tests, templates, incoming webhooks and
 * suggestions from recurring patterns. Anything that creates a workflow creates it switched off; a person turns it on.
 */
@Injectable()
export class WorkflowExtrasService {
  constructor(private readonly prisma: PrismaService, private readonly workflows: WorkflowsService, private readonly events: SystemEventsService) {}

  async versions(identity: AuthenticatedIdentity, workspaceId: string, workflowId: string) {
    await this.workflows.get(identity, workspaceId, workflowId);
    return this.prisma.workflowVersion.findMany({ where: { workflowId }, orderBy: { version: 'desc' }, take: 50 });
  }

  /** Restores an earlier version's trigger and steps as a new version (the current one is kept too). */
  async restore(identity: AuthenticatedIdentity, workspaceId: string, workflowId: string, raw: string) {
    await memberContext(this.prisma, identity, workspaceId, true);
    const version = /^\d{1,6}$/.test(raw) ? Number(raw) : NaN;
    if (!Number.isInteger(version)) throw new NotFoundException('That version does not exist.');
    await this.workflows.get(identity, workspaceId, workflowId);
    const earlier = await this.prisma.workflowVersion.findUnique({ where: { workflowId_version: { workflowId, version } } });
    if (!earlier) throw new NotFoundException('That version does not exist.');
    return this.workflows.update(identity, workspaceId, workflowId, { name: earlier.name, trigger: earlier.trigger, steps: earlier.steps, versionNote: `Restored version ${version}` });
  }

  /**
   * A test run without side effects. Uses a real task the person can see when one is given, otherwise sample values; webhook and AI steps are
   * described, never called. Works for an unsaved workflow (body.workflow) or a saved one.
   */
  async test(identity: AuthenticatedIdentity, workspaceId: string, input: unknown, workflowId?: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    const data = body(input);
    const source = workflowId ? await this.workflows.get(identity, workspaceId, workflowId) : body(data.workflow);
    const workflow = parseWorkflow({ name: source.name ?? 'Test', description: '', trigger: source.trigger, steps: source.steps });
    const taskId = id(data.taskId, 'Task', false);
    const task = taskId && !ctx.hidden.has(taskId) ? await this.prisma.task.findFirst({ where: { id: taskId, workspaceId } }) : null;
    if (taskId && !task) throw new NotFoundException('Task not found in this workspace.');
    const sample = data.trigger && typeof data.trigger === 'object' && !Array.isArray(data.trigger) ? data.trigger as Record<string, unknown> : {};
    const vars: Vars = {
      task: task ? { title: task.title, description: task.description ?? '', status: task.status, priority: task.priority, labels: task.labels, assigneeId: task.assigneeId, projectId: task.projectId, dueAt: task.dueAt?.toISOString() ?? null }
        : ['task_status_changed', 'task_created', 'manual'].includes(workflow.trigger.type) ? { title: 'Sample task', description: '', status: 'TODO', priority: 'MEDIUM', labels: [], assigneeId: null, projectId: null, dueAt: null } : null,
      trigger: triggerVars({ ...sample, type: workflow.trigger.type }), steps: {}, workflow: { name: workflow.name }, now: new Date(),
    };
    return { sample: !task, steps: simulate(workflow, vars), note: 'A test run changes nothing: no tasks, notifications, webhooks or AI calls.' };
  }

  async templates(identity: AuthenticatedIdentity, workspaceId: string) {
    await memberContext(this.prisma, identity, workspaceId);
    return workflowTemplates.map(({ key, name, description, trigger }) => ({ key, name, description, trigger: trigger.type })); }

  async installTemplate(identity: AuthenticatedIdentity, workspaceId: string, key: string, input: unknown) {
    await memberContext(this.prisma, identity, workspaceId, true);
    const template = workflowTemplates.find((item) => item.key === key);
    if (!template) throw new NotFoundException('Template not found.');
    const name = typeof (input as { name?: unknown })?.name === 'string' ? (input as { name: string }).name : template.name;
    const created = await this.workflows.create(identity, workspaceId, { name, description: template.description, trigger: template.trigger, steps: template.steps, enabled: false });
    await this.prisma.workflow.update({ where: { id: created.id }, data: { templateKey: key } });
    return created;
  }

  /** Creates (or replaces) the secret address of a webhook-triggered workflow. The secret is shown once; only its hash is stored. */
  async createWebhookToken(identity: AuthenticatedIdentity, workspaceId: string, workflowId: string) {
    await memberContext(this.prisma, identity, workspaceId, true);
    const workflow = await this.workflows.get(identity, workspaceId, workflowId);
    if (!workflow.canManage) throw new ForbiddenException('Only the workflow’s creator or an administrator can change its webhook.');
    if ((workflow.trigger as unknown as Trigger).type !== 'webhook') throw new ConflictException('Only a workflow started by an incoming webhook has a webhook address.');
    const token = randomBytes(24).toString('base64url');
    await this.prisma.workflow.update({ where: { id: workflowId }, data: { webhookTokenHash: hash(token) } });
    return { path: `/api/v1/hooks/workflows/${token}`, note: 'Copy it now: AVEN keeps only a fingerprint of it. Anyone with the address can start this workflow; regenerate it to revoke the old one.' };
  }

  /**
   * Receives an incoming webhook. The body is data, never instructions: up to 20 top-level text, number or true/false fields become
   * {{trigger.field}} values (each up to 500 characters). Nothing in it is executed. Unknown or switched-off addresses get the same 404.
   */
  async receiveWebhook(token: string, input: unknown) {
    if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) throw new NotFoundException('Not found.');
    const workflow = await this.prisma.workflow.findUnique({ where: { webhookTokenHash: hash(token) }, select: { id: true, workspaceId: true, enabled: true, trigger: true } });
    if (!workflow || !workflow.enabled || (workflow.trigger as unknown as Trigger).type !== 'webhook') throw new NotFoundException('Not found.');
    const raw = input && typeof input === 'object' && !Array.isArray(input) ? input as Record<string, unknown> : {};
    const payload: Record<string, string | number | boolean> = {};
    for (const [key, value] of Object.entries(raw).slice(0, 20)) if (/^[a-zA-Z][a-zA-Z0-9]{0,31}$/.test(key) && ['string', 'number', 'boolean'].includes(typeof value)) payload[key] = typeof value === 'string' ? value.slice(0, 500) : value as number | boolean;
    await this.events.emit({ workspaceId: workflow.workspaceId, type: 'webhook.received', entityType: 'AUTOMATION', entityId: workflow.id, data: { payload } });
    return { accepted: true };
  }

  // ---- suggestions from recurring patterns --------------------------------------------------------------------------

  async suggestions(identity: AuthenticatedIdentity, workspaceId: string) {
    await memberContext(this.prisma, identity, workspaceId);
    return this.prisma.automationSuggestion.findMany({ where: { workspaceId, status: 'OPEN' }, orderBy: { createdAt: 'desc' }, take: 30 });
  }

  /** Looks at the last 60 days for repeated manual work and stores each new pattern as a suggestion. Creates no workflow. */
  async detect(identity: AuthenticatedIdentity, workspaceId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const since = new Date(Date.now() - 60 * 86_400_000);
    const tasks = await this.prisma.task.findMany({ where: { workspaceId, createdAt: { gte: since }, sourceType: null }, orderBy: { createdAt: 'asc' }, take: 3000, select: { id: true, title: true, labels: true, createdAt: true, createdById: true, projectId: true } });
    const visible = tasks.filter((task) => !ctx.hidden.has(task.id));
    const found = detectPatterns(visible);
    let created = 0;
    for (const pattern of found) {
      const result = await this.prisma.automationSuggestion.createMany({ data: [{ workspaceId, kind: pattern.kind, title: pattern.title, reason: pattern.reason, evidence: pattern.evidence as unknown as Prisma.InputJsonValue, proposal: pattern.proposal as unknown as Prisma.InputJsonValue, fingerprint: pattern.fingerprint }], skipDuplicates: true });
      created += result.count;
    }
    return { found: found.length, created };
  }

  async decideSuggestion(identity: AuthenticatedIdentity, workspaceId: string, suggestionId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const suggestion = await this.prisma.automationSuggestion.findFirst({ where: { id: suggestionId, workspaceId } });
    if (!suggestion) throw new NotFoundException('Suggestion not found.');
    if (suggestion.status !== 'OPEN') throw new ConflictException('This suggestion has already been decided.');
    const decision = body(input).decision;
    if (decision !== 'accept' && decision !== 'dismiss') throw new BadRequestException('Choose accept or dismiss.');
    if (decision === 'dismiss') return this.prisma.automationSuggestion.update({ where: { id: suggestion.id }, data: { status: 'DISMISSED', decidedById: ctx.userId } });
    const proposal = suggestion.proposal as { name: string; description: string; trigger: Trigger; steps: Step[] };
    const workflow = await this.workflows.create(identity, workspaceId, { ...proposal, enabled: false });
    return this.prisma.automationSuggestion.update({ where: { id: suggestion.id }, data: { status: 'ACCEPTED', decidedById: ctx.userId, workflowId: workflow.id } });
  }
}
