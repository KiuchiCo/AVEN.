import { BadRequestException } from '@nestjs/common';
import { assessProject, criticalPath, predictiveRisks, riskScore, type PredictTask, type RadarMilestone } from '../radar/radar-rules.js';

/**
 * Scenario Simulator rules. A scenario is a list of changes applied to a copy of a project's tasks and milestones; nothing touches the real
 * data. The copy is then recalculated with the same radar rules (dependencies, risk score, critical path), plus workload and calendar checks,
 * and compared with the current state field by field.
 */
export type Change =
  | { type: 'move_due'; taskId: string; dueAt: string | null; cascade?: boolean }
  | { type: 'move_milestone'; milestoneId: string; dueAt: string | null }
  | { type: 'reassign'; taskId: string; assigneeId: string | null }
  | { type: 'priority'; taskId: string; priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT' }
  | { type: 'add_dependency'; taskId: string; dependsOnId: string }
  | { type: 'remove_dependency'; taskId: string; dependsOnId: string }
  | { type: 'cut_task'; taskId: string }
  | { type: 'add_task'; title: string; dueAt: string | null; assigneeId: string | null; milestoneId: string | null; estimateMinutes: number | null };
export const changeTypes = ['move_due', 'move_milestone', 'reassign', 'priority', 'add_dependency', 'remove_dependency', 'cut_task', 'add_task'] as const;

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const bad = (message: string): never => { throw new BadRequestException(message); };
const idOf = (value: unknown, label: string) => (typeof value === 'string' && uuid.test(value) ? value.toLowerCase() : bad(`${label} must be an id.`));
const dateOf = (value: unknown) => { if (value === null || value === '' || value === undefined) return null; const date = typeof value === 'string' ? new Date(value) : null; return date && Number.isFinite(date.getTime()) ? date.toISOString() : bad('Dates must be ISO 8601.'); };

export function parseChanges(value: unknown): Change[] {
  if (!Array.isArray(value) || value.length > 50) return bad('Changes must be a list of at most 50.');
  return value.map((raw): Change => {
    const c = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
    switch (c.type) {
      case 'move_due': return { type: 'move_due', taskId: idOf(c.taskId, 'Task'), dueAt: dateOf(c.dueAt), cascade: c.cascade === true };
      case 'move_milestone': return { type: 'move_milestone', milestoneId: idOf(c.milestoneId, 'Milestone'), dueAt: dateOf(c.dueAt) };
      case 'reassign': return { type: 'reassign', taskId: idOf(c.taskId, 'Task'), assigneeId: c.assigneeId === null || c.assigneeId === '' ? null : idOf(c.assigneeId, 'Assignee') };
      case 'priority': return { type: 'priority', taskId: idOf(c.taskId, 'Task'), priority: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'].includes(c.priority as string) ? c.priority as 'LOW' : bad('Priority is not valid.') };
      case 'add_dependency': case 'remove_dependency': { const taskId = idOf(c.taskId, 'Task'); const dependsOnId = idOf(c.dependsOnId, 'Dependency'); if (taskId === dependsOnId) bad('A task cannot depend on itself.'); return { type: c.type, taskId, dependsOnId }; }
      case 'cut_task': return { type: 'cut_task', taskId: idOf(c.taskId, 'Task') };
      case 'add_task': { const title = typeof c.title === 'string' ? c.title.trim() : ''; if (!title || title.length > 200) bad('A new task needs a title of up to 200 characters.'); return { type: 'add_task', title, dueAt: dateOf(c.dueAt), assigneeId: c.assigneeId ? idOf(c.assigneeId, 'Assignee') : null, milestoneId: c.milestoneId ? idOf(c.milestoneId, 'Milestone') : null, estimateMinutes: Number.isInteger(c.estimateMinutes) && (c.estimateMinutes as number) > 0 && (c.estimateMinutes as number) <= 6000 ? c.estimateMinutes as number : null }; }
      default: return bad('Choose a valid change.');
    }
  });
}

export type State = { tasks: PredictTask[]; milestones: (RadarMilestone & { projectId?: string })[] };
export type Shift = { taskId: string; from: string | null; to: string | null; cascaded: boolean };

/** Applies changes to a copy. Moving a due date with `cascade` also moves open dependents that would now be due first, by the same amount. */
export function applyChanges(state: State, changes: Change[], now: Date): { state: State; shifts: Shift[]; problems: string[] } {
  const tasks = new Map(state.tasks.map((task) => [task.id, { ...task, dependsOn: [...task.dependsOn] }]));
  const milestones = new Map(state.milestones.map((milestone) => [milestone.id, { ...milestone }]));
  const shifts: Shift[] = []; const problems: string[] = [];
  let added = 0;
  const need = (taskId: string) => { const task = tasks.get(taskId); if (!task) problems.push('A change refers to a task that is not in this project.'); return task; };
  for (const change of changes) {
    switch (change.type) {
      case 'move_due': {
        const task = need(change.taskId); if (!task) break;
        const from = task.dueAt; const to = change.dueAt ? new Date(change.dueAt) : null;
        task.dueAt = to; shifts.push({ taskId: task.id, from: from?.toISOString() ?? null, to: to?.toISOString() ?? null, cascaded: false });
        if (change.cascade && from && to) {
          const delta = to.getTime() - from.getTime();
          const queue = [task.id]; const seen = new Set(queue);
          while (queue.length) {
            const current = tasks.get(queue.shift()!)!;
            for (const dependent of tasks.values()) {
              if (seen.has(dependent.id) || !dependent.dependsOn.includes(current.id) || ['COMPLETED', 'CANCELLED'].includes(dependent.status) || !dependent.dueAt || !current.dueAt || dependent.dueAt > current.dueAt) continue;
              const before = dependent.dueAt; dependent.dueAt = new Date(before.getTime() + delta);
              shifts.push({ taskId: dependent.id, from: before.toISOString(), to: dependent.dueAt.toISOString(), cascaded: true });
              seen.add(dependent.id); queue.push(dependent.id);
            }
          }
        }
        break;
      }
      case 'move_milestone': { const milestone = milestones.get(change.milestoneId); if (!milestone) { problems.push('A change refers to a milestone that is not in this project.'); break; } milestone.dueAt = change.dueAt ? new Date(change.dueAt) : null; break; }
      case 'reassign': { const task = need(change.taskId); if (task) { task.assigneeId = change.assigneeId; task.assigneeName = null; } break; }
      case 'priority': { const task = need(change.taskId); if (task) task.priority = change.priority; break; }
      case 'add_dependency': { const task = need(change.taskId); if (task && need(change.dependsOnId) && !task.dependsOn.includes(change.dependsOnId)) task.dependsOn.push(change.dependsOnId); break; }
      case 'remove_dependency': { const task = need(change.taskId); if (task) task.dependsOn = task.dependsOn.filter((id) => id !== change.dependsOnId); break; }
      case 'cut_task': { const task = need(change.taskId); if (task) task.status = 'CANCELLED'; break; }
      case 'add_task': { added += 1; const id = `00000000-0000-4000-8000-${String(added).padStart(12, '0')}`; tasks.set(id, { id, title: change.title, status: 'TODO', priority: 'MEDIUM', dueAt: change.dueAt ? new Date(change.dueAt) : null, assigneeId: change.assigneeId, assigneeName: null, milestoneId: change.milestoneId, updatedAt: now, createdAt: now, completedAt: null, dependsOn: [], estimateMinutes: change.estimateMinutes }); break; }
    }
  }
  return { state: { tasks: [...tasks.values()], milestones: [...milestones.values()] }, shifts, problems };
}

const day = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : null);
const open = (task: PredictTask) => task.status !== 'COMPLETED' && task.status !== 'CANCELLED';

/** Everything recalculated for one state: risk score and risks, critical path, late milestones, workload and calendar checks. */
export function evaluate(project: { id: string; name: string; dueAt: Date | null; status?: string }, state: State, now: Date) {
  const early = assessProject(project, state.tasks, state.milestones, now, new Map());
  const risks = early.insufficient ? early.risks : [...early.risks, ...predictiveRisks(project, state.tasks, state.milestones, now)];
  const score = riskScore(risks);
  const fortnight = new Date(now.getTime() + 14 * 86_400_000);
  const workload = new Map<string, { due: number; minutes: number }>();
  for (const task of state.tasks) if (open(task) && task.assigneeId && task.dueAt && task.dueAt <= fortnight) { const row = workload.get(task.assigneeId) ?? { due: 0, minutes: 0 }; row.due += 1; row.minutes += task.estimateMinutes ?? 0; workload.set(task.assigneeId, row); }
  const lateMilestones = state.milestones.filter((milestone) => !milestone.completedAt && milestone.dueAt && state.tasks.some((task) => open(task) && task.milestoneId === milestone.id && task.dueAt && task.dueAt > milestone.dueAt!)).map((milestone) => milestone.id);
  const weekend = state.tasks.filter((task) => open(task) && task.dueAt && [0, 6].includes(task.dueAt.getUTCDay())).map((task) => task.id);
  const sameDay = new Map<string, number>();
  for (const task of state.tasks) if (open(task) && task.assigneeId && task.dueAt) { const key = `${task.assigneeId}|${day(task.dueAt)}`; sameDay.set(key, (sameDay.get(key) ?? 0) + 1); }
  const path = criticalPath(state.tasks);
  const lastDue = state.tasks.filter(open).reduce<Date | null>((latest, task) => (task.dueAt && (!latest || task.dueAt > latest) ? task.dueAt : latest), null);
  return {
    score: score.score, level: score.level, factors: score.factors, risks: risks.map((risk) => ({ key: risk.key, kind: risk.kind, title: risk.title })),
    criticalPath: path.ids, openTasks: state.tasks.filter(open).length, lastDue: day(lastDue), lateMilestones,
    workload: Object.fromEntries(workload), calendar: { weekendDue: weekend, crowdedDays: [...sameDay].filter(([, count]) => count >= 3).map(([key, count]) => ({ assigneeId: key.split('|')[0], day: key.split('|')[1], count })) },
  };
}

/** Field-by-field differences between current and proposed tasks and milestones. */
export function diffStates(current: State, proposed: State, shifts: Shift[]) {
  const before = new Map(current.tasks.map((task) => [task.id, task]));
  const cascaded = new Set(shifts.filter((shift) => shift.cascaded).map((shift) => shift.taskId));
  const rows: { kind: 'TASK' | 'MILESTONE'; id: string; title: string; field: string; from: string | null; to: string | null; cascaded?: boolean; added?: boolean }[] = [];
  for (const task of proposed.tasks) {
    const old = before.get(task.id);
    if (!old) { rows.push({ kind: 'TASK', id: task.id, title: task.title, field: 'new task', from: null, to: day(task.dueAt) ?? 'no date', added: true }); continue; }
    if (day(old.dueAt) !== day(task.dueAt)) rows.push({ kind: 'TASK', id: task.id, title: task.title, field: 'due', from: day(old.dueAt), to: day(task.dueAt), cascaded: cascaded.has(task.id) });
    if (old.assigneeId !== task.assigneeId) rows.push({ kind: 'TASK', id: task.id, title: task.title, field: 'assignee', from: old.assigneeId, to: task.assigneeId });
    if (old.priority !== task.priority) rows.push({ kind: 'TASK', id: task.id, title: task.title, field: 'priority', from: old.priority ?? null, to: task.priority ?? null });
    if (old.status !== task.status) rows.push({ kind: 'TASK', id: task.id, title: task.title, field: 'status', from: old.status, to: task.status });
    if (JSON.stringify([...old.dependsOn].sort()) !== JSON.stringify([...task.dependsOn].sort())) rows.push({ kind: 'TASK', id: task.id, title: task.title, field: 'depends on', from: String(old.dependsOn.length), to: String(task.dependsOn.length) });
  }
  const milestones = new Map(current.milestones.map((milestone) => [milestone.id, milestone]));
  for (const milestone of proposed.milestones) { const old = milestones.get(milestone.id); if (old && day(old.dueAt) !== day(milestone.dueAt)) rows.push({ kind: 'MILESTONE', id: milestone.id, title: milestone.title, field: 'due', from: day(old.dueAt), to: day(milestone.dueAt) }); }
  return rows;
}
