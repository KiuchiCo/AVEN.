import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { aiPolicyFor } from '../approvals/approvals.service.js';
import { routeTier } from '../ai/router.js';
import { LlmError } from '../ai/llm.js';
import { LLM_PROVIDER, type OptionalProvider } from '../ai/tokens.js';
import { AiBudgetService, type Meter } from '../systems/ai-budget.service.js';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { memberContext, type MemberContext } from '../auth/member-context.js';
import { ApprovalsService } from '../approvals/approvals.service.js';
import { body, text } from '../common/parse.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { FocusService } from '../focus/focus.service.js';
import { GraphService } from '../graph/graph.service.js';
import { MemoryService } from '../memory/memory.service.js';
import { ProductivityService } from '../productivity/productivity.service.js';
import { visibleProjectWhere, visibleTaskWhere } from '../productivity/project-rules.js';
import { PulseService } from '../pulse/pulse.service.js';
import { RadarService } from '../radar/radar.service.js';
import { SchedulingService } from '../scheduling/scheduling.service.js';
import { extractCommands, isRecognised, multiStepSystem, parseCommand, resolve, type Candidate } from './command-rules.js';

export type PlanStep = { id: string; kind: 'read' | 'write' | 'link'; action: string; label: string; preview: string; input?: Record<string, unknown>; result?: unknown; href?: string };
/** Extra steps other systems add (scenarios, learning), registered by their modules so the command bar reaches them without import cycles. */
export type CommandHandler = { plan: (ctx: MemberContext, entity: Candidate | null, parsed: ReturnType<typeof parseCommand>) => Promise<PlanStep[]>; execute: (identity: AuthenticatedIdentity, workspaceId: string, step: PlanStep) => Promise<{ message: string; href?: string }> };

/**
 * Universal Command. A preview reads only (what it shows comes from data the person can see); nothing changes until they run the plan, and
 * every change it makes is recorded in Approvals and can be undone like any other. Commands and their logs are kept for the person's history.
 */
@Injectable()
export class CommandService {
  static readonly handlers = new Map<string, CommandHandler>();

  constructor(private readonly prisma: PrismaService, private readonly productivity: ProductivityService, private readonly graph: GraphService, private readonly memory: MemoryService, private readonly pulse: PulseService, private readonly radar: RadarService, private readonly scheduling: SchedulingService, private readonly focus: FocusService, private readonly approvals: ApprovalsService, @Inject(LLM_PROVIDER) private readonly provider: OptionalProvider, private readonly budget: AiBudgetService) {}

  private async candidates(ctx: MemberContext): Promise<Candidate[]> {
    const ws = ctx.workspaceId;
    const [tasks, projects, documents, people, decisions, knowledge] = await Promise.all([
      this.prisma.task.findMany({ where: { workspaceId: ws, ...visibleTaskWhere(ctx.viewer) }, orderBy: { updatedAt: 'desc' }, take: 400, select: { id: true, title: true } }),
      this.prisma.project.findMany({ where: { workspaceId: ws, ...visibleProjectWhere(ctx.viewer) }, orderBy: { updatedAt: 'desc' }, take: 200, select: { id: true, name: true } }),
      this.prisma.document.findMany({ where: { workspaceId: ws }, orderBy: { updatedAt: 'desc' }, take: 300, select: { id: true, title: true, projectId: true } }),
      this.prisma.workspaceMember.findMany({ where: { workspaceId: ws }, select: { userId: true, user: { select: { displayName: true } } } }),
      this.prisma.decision.findMany({ where: { workspaceId: ws }, orderBy: { updatedAt: 'desc' }, take: 150, select: { id: true, title: true } }),
      this.prisma.knowledgeItem.findMany({ where: { workspaceId: ws, archivedAt: null }, orderBy: { updatedAt: 'desc' }, take: 150, select: { id: true, title: true, projectId: true } }),
    ]);
    return [
      ...tasks.map((row) => ({ type: 'TASK' as const, id: row.id, title: row.title })),
      ...projects.map((row) => ({ type: 'PROJECT' as const, id: row.id, title: row.name })),
      ...documents.filter((row) => !(row.projectId && ctx.hidden.has(row.projectId))).map((row) => ({ type: 'DOCUMENT' as const, id: row.id, title: row.title })),
      ...people.map((row) => ({ type: 'PERSON' as const, id: row.userId, title: row.user.displayName })),
      ...decisions.map((row) => ({ type: 'DECISION' as const, id: row.id, title: row.title })),
      ...knowledge.filter((row) => !(row.projectId && ctx.hidden.has(row.projectId))).map((row) => ({ type: 'KNOWLEDGE' as const, id: row.id, title: row.title })),
    ];
  }

  /** Reads only: turns one typed command into plan steps for what the person can see. Nothing is stored or changed here. */
  private async buildPlan(identity: AuthenticatedIdentity, workspaceId: string, ctx: MemberContext, raw: string, all: Candidate[]) {
    const parsed = parseCommand(raw, new Date());
    const target = { create_task: ['PROJECT'], focus: ['TASK'], risks: ['PROJECT'], blockers: ['TASK'], study: ['DOCUMENT', 'KNOWLEDGE'], simulate: ['TASK'], open: undefined } as Record<string, Candidate['type'][] | undefined>;
    const inProject = parsed.extra.project ?? null;
    const resolution = parsed.intent === 'create_task' ? (inProject ? resolve(inProject, all, ['PROJECT']) : { best: null, score: 0, alternatives: [] }) : parsed.intent in target ? resolve(parsed.subject, all, target[parsed.intent]) : { best: null, score: 0, alternatives: [] };
    const entity = resolution.best;
    const steps: PlanStep[] = [];
    const step = (kind: PlanStep['kind'], action: string, label: string, preview: string, extra: Partial<PlanStep> = {}) => steps.push({ id: `s${steps.length + 1}`, kind, action, label, preview, ...extra });
    const missing = () => step('link', 'search', 'Nothing matched', `No ${target[parsed.intent]?.map((type) => type.toLowerCase()).join(' or ') ?? 'item'} you can see matches “${parsed.subject}”. Search instead.`, { href: `/workspace/search?q=${encodeURIComponent(parsed.subject)}` });
    switch (parsed.intent) {
      case 'create_task':
        if (!ctx.canWrite) throw new BadRequestException('Guests cannot create tasks.');
        step('write', 'create_task', 'Create a task', `“${parsed.subject}”${parsed.when ? `, due ${parsed.when.toISOString().slice(0, 10)}` : ''}${entity ? `, in ${entity.title}` : ''}, assigned to you`, { input: { title: parsed.subject, ...(parsed.when ? { dueAt: parsed.when.toISOString() } : {}), ...(entity ? { projectId: entity.id } : {}), assigneeId: ctx.userId } });
        break;
      case 'plan': step('write', 'plan', 'Draft a schedule', `A draft plan of your open tasks for the next ${parsed.days} working day${parsed.days === 1 ? '' : 's'}. You review it before anything goes on your calendar.`, { input: { days: parsed.days, strategy: 'BALANCED' } }); break;
      case 'focus': if (!entity) { missing(); break; } step('write', 'focus', 'Start a focus session', `50 minutes on “${entity.title}”`, { input: { taskId: entity.id, plannedMinutes: 50 } }); break;
      case 'risks': {
        if (!entity) { missing(); break; }
        const radar = await this.radar.view(identity, workspaceId, entity.id);
        step('read', 'risks', `Risks for ${entity.title}`, radar.insufficient ?? `Score ${radar.score.score} (${radar.score.level}); ${radar.risks.length} risk${radar.risks.length === 1 ? '' : 's'} showing.`, { result: radar.risks.slice(0, 5).map((risk) => ({ title: risk.title, facts: risk.facts })), href: `/workspace/projects/${entity.id}?radar=1` });
        break;
      }
      case 'blockers': {
        if (!entity) { missing(); break; }
        const near = await this.graph.neighbours(ctx, 'TASK', entity.id);
        const blockers = near.edges.filter((edge) => edge.relation === 'DEPENDS_ON' && edge.from === `TASK:${entity.id}`).map((edge) => near.nodes.find((node) => `${node.type}:${node.id}` === edge.to)).filter(Boolean);
        step('read', 'blockers', `What “${entity.title}” waits on`, blockers.length ? `${blockers.length} task${blockers.length === 1 ? '' : 's'}: ${blockers.map((node) => `“${node!.title}”`).join(', ')}` : 'It does not depend on any other task.', { result: blockers, href: `/workspace/intelligence/graph?node=TASK:${entity.id}` });
        break;
      }
      case 'remember': step('write', 'remember', 'Remember this for you', `“${parsed.subject}” (personal memory, only you see it)`, { input: { content: parsed.subject, scope: 'PERSONAL' } }); break;
      case 'brief': {
        const brief = await this.pulse.briefing(identity, workspaceId, { scope: 'PERSONAL', period: parsed.subject });
        step('read', 'brief', `Your ${parsed.subject === 'WEEKLY' ? 'weekly' : 'daily'} Pulse`, `${brief.insights.length} insight${brief.insights.length === 1 ? '' : 's'}`, { result: brief.insights.slice(0, 5).map((insight) => ({ title: insight.title, level: insight.level, href: insight.action.href })), href: '/workspace/intelligence/pulse' });
        break;
      }
      case 'ask': step('link', 'ask', 'Ask AVEN Intelligence', 'Opens the assistant with your question. It answers from your workspace and proposes any change for you to approve.', { href: `/workspace/intelligence?q=${encodeURIComponent(parsed.subject)}` }); break;
      case 'open': if (!entity) { missing(); break; } step('link', 'open', `Open ${entity.title}`, entity.type.toLowerCase(), { href: (await this.graph.load(ctx, entity.type === 'PERSON' ? 'PERSON' : entity.type, entity.id))?.href ?? '/workspace' }); break;
      case 'search': {
        const found = await this.graph.search(identity, workspaceId, parsed.subject);
        step('read', 'search', `Search for “${parsed.subject}”`, `${found.length} result${found.length === 1 ? '' : 's'}`, { result: found.slice(0, 8), href: `/workspace/search?q=${encodeURIComponent(parsed.subject)}` });
        break;
      }
      default: {
        const handler = CommandService.handlers.get(parsed.intent);
        if (!handler) { step('link', 'unavailable', 'Not available', 'That kind of command is not available here.'); break; }
        if (!entity && parsed.intent !== 'study') { missing(); break; }
        steps.push(...(await handler.plan(ctx, entity, parsed)).map((item, index) => ({ ...item, id: `s${steps.length + index + 1}` })));
      }
    }
    const context = entity && entity.type !== 'PERSON' ? await this.graph.contextText(ctx, entity.type, entity.id).then((value) => value.text.split('\n').slice(0, 8)).catch(() => []) : [];
    return { parsed, entity, resolution, steps, context };
  }

  async preview(identity: AuthenticatedIdentity, workspaceId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    const raw = text(body(input).text, 'Command', 500)!;
    const { parsed, entity, resolution, steps, context } = await this.buildPlan(identity, workspaceId, ctx, raw, await this.candidates(ctx));
    const run = await this.prisma.commandRun.create({ data: { workspaceId, userId: ctx.userId, text: raw, intent: parsed.intent, entities: (entity ? [{ ...entity, score: resolution.score }] : []) as Prisma.InputJsonValue, plan: steps as unknown as Prisma.InputJsonValue } });
    return { id: run.id, intent: parsed.intent, understood: { subject: parsed.subject, when: parsed.when, whenText: parsed.whenText }, entity: entity ? { ...entity, score: resolution.score } : null, alternatives: resolution.alternatives, context, steps, needsConfirmation: steps.some((item) => item.kind === 'write') };
  }

  /**
   * "Reorganise my week" style requests. The model only proposes a list of ordinary commands. Each one must match one of the fixed
   * command patterns (anything else is refused and shown as refused), and is planned by the same code and the same permissions as a typed
   * command. The result is a single preview: nothing runs until the person confirms it through execute(), which uses the existing services.
   */
  async proposePlan(identity: AuthenticatedIdentity, workspaceId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const raw = text(body(input).text, 'Request', 500)!;
    if (!this.provider) throw new ServiceUnavailableException('AVEN Intelligence needs a model provider to plan several steps. You can still type single commands.');
    await this.budget.assertCanSpend(workspaceId, ctx.userId);
    const policy = await aiPolicyFor(this.prisma, workspaceId);
    if (!policy.allowProposals) throw new BadRequestException('This workspace’s AI policy does not allow AI to propose changes.');
    const meter: Meter = { workspaceId, userId: ctx.userId, purpose: 'command', ...routeTier({ purpose: 'command', text: raw, quality: policy.quality, manualTier: policy.manualTier }) };
    let answer = '';
    try {
      for await (const event of this.budget.metered(this.provider, { system: multiStepSystem, messages: [{ role: 'user', content: [{ type: 'text', text: raw }] }], tools: [], maxTokens: 600 }, meter)) if (event.type === 'text') answer += event.text;
    } catch (error) { if (error instanceof LlmError) throw new ServiceUnavailableException(error.message); throw error; }
    const proposed = extractCommands(answer);
    if (!proposed.length) throw new BadRequestException('The model did not suggest any steps. Try rephrasing, or type a single command.');
    const all = await this.candidates(ctx);
    const commands: { text: string; accepted: boolean; reason?: string }[] = [];
    const steps: PlanStep[] = [];
    for (const line of proposed) {
      if (!isRecognised(line)) { commands.push({ text: line, accepted: false, reason: 'Not one of the commands AVEN understands.' }); continue; }
      try {
        const built = await this.buildPlan(identity, workspaceId, ctx, line, all);
        if (built.steps.every((item) => item.action === 'search' && item.kind === 'link' && built.parsed.intent !== 'search')) { commands.push({ text: line, accepted: false, reason: 'Nothing you can see matches it.' }); continue; }
        commands.push({ text: line, accepted: true });
        for (const item of built.steps) steps.push({ ...item, id: `s${steps.length + 1}`, label: `${line}: ${item.label}`.slice(0, 200) });
      } catch (error) { commands.push({ text: line, accepted: false, reason: error instanceof Error ? error.message.slice(0, 160) : 'Refused.' }); }
    }
    const run = await this.prisma.commandRun.create({ data: { workspaceId, userId: ctx.userId, text: raw, intent: 'multi', entities: commands as unknown as Prisma.InputJsonValue, plan: steps as unknown as Prisma.InputJsonValue } });
    return { id: run.id, intent: 'multi', commands, steps, credits: meter.credits ?? 0, needsConfirmation: steps.some((item) => item.kind === 'write'), note: 'AI suggested these steps. Nothing has changed: review them, skip any you do not want, then confirm.' };
  }


  /** Runs the plan's change steps in order, as the person, and logs each result. Skipped steps are recorded as skipped. */
  async execute(identity: AuthenticatedIdentity, workspaceId: string, runId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const run = await this.prisma.commandRun.findFirst({ where: { id: runId, workspaceId, userId: ctx.userId } });
    if (!run) throw new NotFoundException('Command not found.');
    if (run.status !== 'PREVIEWED') throw new ConflictException('This command has already been run or cancelled.');
    if (Date.now() - run.createdAt.getTime() > 30 * 60_000) throw new ConflictException('This preview is more than 30 minutes old. Type the command again for a fresh plan.');
    const skip = new Set(Array.isArray((input as { skip?: unknown })?.skip) ? ((input as { skip: unknown[] }).skip).map(String) : []);
    const claimed = await this.prisma.commandRun.updateMany({ where: { id: run.id, status: 'PREVIEWED' }, data: { status: 'RUNNING' } });
    if (!claimed.count) throw new ConflictException('This command has already been run.');
    const log: { stepId: string; status: 'DONE' | 'SKIPPED' | 'FAILED'; message: string; href?: string }[] = [];
    for (const step of run.plan as unknown as PlanStep[]) {
      if (step.kind !== 'write') continue;
      if (skip.has(step.id)) { log.push({ stepId: step.id, status: 'SKIPPED', message: 'Skipped.' }); continue; }
      try { log.push({ stepId: step.id, status: 'DONE', ...(await this.run(identity, ctx, step)) }); }
      catch (error) { log.push({ stepId: step.id, status: 'FAILED', message: error instanceof Error ? error.message.slice(0, 300) : 'Failed.' }); break; }
    }
    const status = log.every((item) => item.status !== 'FAILED') ? 'EXECUTED' : log.some((item) => item.status === 'DONE') ? 'PARTIAL' : 'FAILED';
    await this.prisma.commandRun.update({ where: { id: run.id }, data: { status, log: log as unknown as Prisma.InputJsonValue, executedAt: new Date() } });
    return { status, log };
  }

  private async run(identity: AuthenticatedIdentity, ctx: MemberContext, step: PlanStep): Promise<{ message: string; href?: string }> {
    const workspaceId = ctx.workspaceId;
    switch (step.action) {
      case 'create_task': {
        const result = await this.approvals.execute(identity, workspaceId, 'create_task', null, step.input!);
        await this.prisma.actionRecord.create({ data: { id: randomUUID(), workspaceId, source: 'COMMAND', initiator: 'Universal Command', proposedById: ctx.userId, tool: 'create_task', summary: `Create task “${String(step.input!.title).slice(0, 200)}”`, targetType: 'TASK', targetId: result.id, after: step.input as Prisma.InputJsonValue, status: 'APPLIED', reversible: true, decidedById: ctx.userId, decidedAt: new Date(), appliedAt: new Date() } });
        return { message: `Created “${result.title}”. You can undo it in Approvals for 7 days.`, href: result.href };
      }
      case 'plan': { const plan = await this.scheduling.create(identity, workspaceId, step.input); return { message: `Drafted “${plan.name}”. Review it before accepting.`, href: `/workspace/intelligence/planner?plan=${plan.id}` }; }
      case 'focus': { await this.focus.start(identity, workspaceId, step.input); return { message: 'Focus session started.', href: '/workspace/intelligence/focus' }; }
      case 'remember': { const memory = await this.memory.create(identity, workspaceId, step.input); return { message: memory.status === 'ACTIVE' ? 'Remembered.' : 'Saved for review.', href: '/workspace/intelligence/memory' }; }
      default: {
        // Steps from other systems are named x:<intent>:<what>, so the right system runs them.
        const handler = step.action.startsWith('x:') ? CommandService.handlers.get(step.action.split(':')[1]) : undefined;
        if (!handler) throw new BadRequestException('That step cannot run.');
        return handler.execute(identity, workspaceId, step);
      }
    }
  }

  async cancel(identity: AuthenticatedIdentity, workspaceId: string, runId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    const result = await this.prisma.commandRun.updateMany({ where: { id: runId, workspaceId, userId: ctx.userId, status: 'PREVIEWED' }, data: { status: 'CANCELLED' } });
    if (!result.count) throw new ConflictException('Only a previewed command can be cancelled.');
    return { cancelled: true };
  }

  async history(identity: AuthenticatedIdentity, workspaceId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    return this.prisma.commandRun.findMany({ where: { workspaceId, userId: ctx.userId }, orderBy: { createdAt: 'desc' }, take: 40 });
  }
}
