import { randomUUID } from 'node:crypto';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { memberContext, type MemberContext } from '../auth/member-context.js';
import { body, text } from '../common/parse.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { ProductivityService } from '../productivity/productivity.service.js';
import { visibleProjectWhere } from '../productivity/project-rules.js';
import type { PredictTask } from '../radar/radar-rules.js';
import { SystemEventsService } from '../systems/system-events.service.js';
import { applyChanges, diffStates, evaluate, parseChanges, type Change, type State } from './scenario-rules.js';

/**
 * The Scenario Simulator. Scenarios are saved apart from the real data; simulating reads the project as it is now and recalculates a copy.
 * Applying needs an explicit confirmation, re-checks that nothing it touches changed since the last simulation, and goes through the normal
 * task and milestone services as the person. Each task change is recorded in Approvals (task updates can be undone for 7 days).
 */
@Injectable()
export class ScenarioService {
  constructor(private readonly prisma: PrismaService, private readonly productivity: ProductivityService, private readonly events: SystemEventsService) {}

  private async project(ctx: MemberContext, projectId: string) {
    const project = await this.prisma.project.findFirst({ where: { id: projectId, workspaceId: ctx.workspaceId, ...visibleProjectWhere(ctx.viewer) }, select: { id: true, name: true, dueAt: true, status: true } });
    if (!project) throw new NotFoundException('Project not found in this workspace.');
    return project;
  }

  private async state(workspaceId: string, projectId: string): Promise<State & { stamps: Record<string, string> }> {
    const [tasks, milestones] = await Promise.all([
      this.prisma.task.findMany({ where: { workspaceId, projectId }, take: 3000, select: { id: true, title: true, status: true, priority: true, dueAt: true, assigneeId: true, milestoneId: true, updatedAt: true, completedAt: true, createdAt: true, assignee: { select: { displayName: true } }, dependsOn: { select: { id: true } }, estimate: { select: { minutes: true } } } }),
      this.prisma.projectMilestone.findMany({ where: { workspaceId, projectId }, select: { id: true, title: true, dueAt: true, completedAt: true, updatedAt: true } }),
    ]);
    return {
      tasks: tasks.map((row): PredictTask => ({ id: row.id, title: row.title, status: row.status, priority: row.priority, dueAt: row.dueAt, assigneeId: row.assigneeId, assigneeName: row.assignee?.displayName ?? null, milestoneId: row.milestoneId, updatedAt: row.updatedAt, completedAt: row.completedAt, createdAt: row.createdAt, dependsOn: row.dependsOn.map((item) => item.id), estimateMinutes: row.estimate?.minutes ?? null })),
      milestones: milestones.map(({ updatedAt: _u, ...milestone }) => milestone),
      stamps: Object.fromEntries([...tasks.map((row) => [row.id, row.updatedAt.toISOString()]), ...milestones.map((row) => [row.id, row.updatedAt.toISOString()])]),
    };
  }

  /** The project a task belongs to (for the command bar). */
  taskProject(taskId: string) { return this.prisma.task.findUnique({ where: { id: taskId }, select: { projectId: true } }); }

  async list(identity: AuthenticatedIdentity, workspaceId: string, projectId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    await this.project(ctx, projectId);
    return this.prisma.scenario.findMany({ where: { workspaceId, projectId }, orderBy: { updatedAt: 'desc' }, take: 30 });
  }

  async create(identity: AuthenticatedIdentity, workspaceId: string, projectId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    await this.project(ctx, projectId);
    const data = body(input);
    const changes = parseChanges(data.changes ?? []);
    return this.prisma.scenario.create({ data: { workspaceId, projectId, createdById: ctx.userId, name: text(data.name, 'Name', 120, false) ?? 'What if…', changes: changes as unknown as Prisma.InputJsonValue } });
  }

  private async own(ctx: MemberContext, scenarioId: string) {
    const scenario = await this.prisma.scenario.findFirst({ where: { id: scenarioId, workspaceId: ctx.workspaceId } });
    if (!scenario) throw new NotFoundException('Scenario not found.');
    await this.project(ctx, scenario.projectId);
    return scenario;
  }

  async update(identity: AuthenticatedIdentity, workspaceId: string, scenarioId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const scenario = await this.own(ctx, scenarioId);
    if (scenario.status !== 'DRAFT') throw new ConflictException('Only a draft scenario can be changed.');
    const data = body(input);
    return this.prisma.scenario.update({ where: { id: scenario.id }, data: { ...(data.name !== undefined ? { name: text(data.name, 'Name', 120)! } : {}), ...(data.changes !== undefined ? { changes: parseChanges(data.changes) as unknown as Prisma.InputJsonValue } : {}) } });
  }

  /** Current versus proposed: both recalculated with the same rules, plus a field-by-field diff. Saves the baseline it was based on. */
  async simulate(identity: AuthenticatedIdentity, workspaceId: string, scenarioId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId);
    const scenario = await this.own(ctx, scenarioId);
    const project = await this.project(ctx, scenario.projectId);
    const now = new Date();
    const current = await this.state(workspaceId, project.id);
    const changes = scenario.changes as unknown as Change[];
    const proposed = applyChanges(current, changes, now);
    const touched = new Set<string>(changes.flatMap((change) => ['taskId' in change ? change.taskId : null, 'milestoneId' in change ? change.milestoneId : null, 'dependsOnId' in change ? change.dependsOnId : null].filter((value): value is string => Boolean(value))));
    for (const shift of proposed.shifts) touched.add(shift.taskId);
    const baseline = Object.fromEntries([...touched].filter((id) => current.stamps[id]).map((id) => [id, current.stamps[id]]));
    if (scenario.status === 'DRAFT') await this.prisma.scenario.update({ where: { id: scenario.id }, data: { baseline } });
    const names = new Map((await this.prisma.user.findMany({ where: { memberships: { some: { workspaceId } } }, select: { id: true, displayName: true } })).map((user) => [user.id, user.displayName]));
    return { scenario: { ...scenario, baseline }, current: evaluate(project, current, now), proposed: evaluate(project, proposed.state, now), diff: diffStates(current, proposed.state, proposed.shifts).map((row) => row.field === 'assignee' ? { ...row, from: row.from ? names.get(row.from) ?? row.from : null, to: row.to ? names.get(row.to) ?? row.to : null } : row), problems: proposed.problems, people: Object.fromEntries(names) };
  }

  /**
   * Applies a simulated draft. Refused if anything it touches changed since the simulation (simulate again to see the new picture). Changes
   * run in order through the normal services; if one fails, the ones before it stay applied and the result says exactly which.
   */
  async apply(identity: AuthenticatedIdentity, workspaceId: string, scenarioId: string, input: unknown) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const scenario = await this.own(ctx, scenarioId);
    if (body(input).confirm !== true) throw new ConflictException('Confirm that you want to apply these changes to the real project.');
    if (scenario.status !== 'DRAFT') throw new ConflictException('This scenario has already been applied or discarded.');
    const baseline = scenario.baseline as Record<string, string>;
    if (!Object.keys(baseline).length && (scenario.changes as unknown[]).some((change) => (change as Change).type !== 'add_task')) throw new ConflictException('Simulate the scenario before applying it.');
    const current = await this.state(workspaceId, scenario.projectId);
    const moved = Object.entries(baseline).filter(([id, stamp]) => current.stamps[id] !== stamp);
    if (moved.length) throw new ConflictException(`${moved.length} item${moved.length === 1 ? '' : 's'} changed since you simulated this scenario. Simulate it again before applying.`);
    const claimed = await this.prisma.scenario.updateMany({ where: { id: scenario.id, status: 'DRAFT' }, data: { status: 'APPLIED', appliedAt: new Date() } });
    if (!claimed.count) throw new ConflictException('This scenario has already been applied.');
    const { shifts } = applyChanges(current, scenario.changes as unknown as Change[], new Date());
    const byId = new Map(current.tasks.map((task) => [task.id, task]));
    const done: string[] = []; let failed: string | null = null;
    const record = async (tool: string, summary: string, targetId: string | null, before: Record<string, unknown> | null, after: Record<string, unknown>, reversible: boolean) => {
      await this.prisma.actionRecord.create({ data: { id: randomUUID(), workspaceId, source: 'SCENARIO', initiator: `Scenario “${scenario.name.slice(0, 80)}”`, proposedById: ctx.userId, tool, summary: summary.slice(0, 300), targetType: targetId ? 'TASK' : null, targetId, before: (before ?? undefined) as Prisma.InputJsonValue | undefined, after: after as Prisma.InputJsonValue, status: 'APPLIED', reversible, decidedById: ctx.userId, decidedAt: new Date(), appliedAt: new Date() } });
    };
    const update = async (taskId: string, changes: Record<string, unknown>, summary: string) => {
      const task = byId.get(taskId)!;
      const before = Object.fromEntries(Object.keys(changes).map((key) => [key, key === 'dueAt' ? task.dueAt?.toISOString() ?? null : (task as unknown as Record<string, unknown>)[key] ?? null]));
      await this.productivity.updateTask(identity, workspaceId, taskId, changes);
      await record('update_task', summary, taskId, before, changes, true);
    };
    try {
      for (const shift of shifts) { await update(shift.taskId, { dueAt: shift.to }, `${shift.cascaded ? 'Moved (dependent)' : 'Moved'} “${byId.get(shift.taskId)?.title}” to ${shift.to?.slice(0, 10) ?? 'no date'}`); done.push(`due:${shift.taskId}`); }
      for (const change of scenario.changes as unknown as Change[]) {
        if (change.type === 'reassign') await update(change.taskId, { assigneeId: change.assigneeId }, `Reassigned “${byId.get(change.taskId)?.title}”`);
        else if (change.type === 'priority') await update(change.taskId, { priority: change.priority }, `Set “${byId.get(change.taskId)?.title}” to ${change.priority.toLowerCase()} priority`);
        else if (change.type === 'cut_task') await update(change.taskId, { status: 'CANCELLED' }, `Cut “${byId.get(change.taskId)?.title}” from scope`);
        else if (change.type === 'move_milestone') { await this.productivity.updateProjectMilestone(identity, workspaceId, scenario.projectId, change.milestoneId, { dueAt: change.dueAt }); await record('update_milestone', `Moved a milestone to ${change.dueAt?.slice(0, 10) ?? 'no date'}`, null, null, { milestoneId: change.milestoneId, dueAt: change.dueAt }, false); }
        else if (change.type === 'add_dependency' || change.type === 'remove_dependency') {
          const ids = byId.get(change.taskId)!.dependsOn;
          const next = change.type === 'add_dependency' ? [...new Set([...ids, change.dependsOnId])] : ids.filter((id) => id !== change.dependsOnId);
          await this.productivity.setTaskDependencies(identity, workspaceId, change.taskId, { dependsOnTaskIds: next });
          byId.get(change.taskId)!.dependsOn = next;
          await record('set_dependencies', `${change.type === 'add_dependency' ? 'Added' : 'Removed'} a dependency on “${byId.get(change.taskId)?.title}”`, change.taskId, { dependsOn: ids }, { dependsOn: next }, false);
        } else if (change.type === 'add_task') {
          const task = await this.productivity.createTask(identity, workspaceId, { title: change.title, projectId: scenario.projectId, ...(change.dueAt ? { dueAt: change.dueAt } : {}), ...(change.assigneeId ? { assigneeId: change.assigneeId } : {}), ...(change.milestoneId ? { milestoneId: change.milestoneId } : {}) }) as { id: string };
          await record('create_task', `Added “${change.title}”`, task.id, null, { title: change.title }, true);
        } else continue;
        done.push(change.type);
      }
    } catch (error) { failed = error instanceof Error ? error.message : 'A change failed.'; }
    await this.events.emit({ workspaceId, type: 'scenario.applied', entityType: 'PROJECT', entityId: scenario.projectId, actorId: ctx.userId, data: { scenarioId: scenario.id, applied: done.length, failed: Boolean(failed) } });
    return { applied: done.length, failed, note: failed ? 'Some changes were applied before one failed; each applied change is listed in Approvals.' : 'Applied. Each task change can be undone from Approvals for 7 days.' };
  }

  async discard(identity: AuthenticatedIdentity, workspaceId: string, scenarioId: string) {
    const ctx = await memberContext(this.prisma, identity, workspaceId, true);
    const scenario = await this.own(ctx, scenarioId);
    if (scenario.status !== 'DRAFT') throw new ConflictException('Only a draft scenario can be discarded.');
    return this.prisma.scenario.update({ where: { id: scenario.id }, data: { status: 'DISCARDED' } });
  }
}
