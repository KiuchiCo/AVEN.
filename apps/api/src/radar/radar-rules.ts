import { createHash } from 'node:crypto';

/**
 * Early-warning project radar. Simple, explainable rules over AVEN.'s own project data: no statistics beyond a recent completion rate, no private
 * calendar details, no performance scores. Each risk separates facts ("3 tasks are overdue") from an estimate ("the milestone may be at risk"),
 * shows the rule it came from and the objects behind it, and suggests next steps a person may take. Nothing here changes any work.
 */
export type RadarTask = { id: string; title: string; status: string; dueAt: Date | null; assigneeId: string | null; assigneeName: string | null; milestoneId: string | null; updatedAt: Date; dependsOn: string[]; completedAt: Date | null };
export type RadarMilestone = { id: string; title: string; dueAt: Date | null; completedAt: Date | null };
export type RadarProject = { id: string; name: string; dueAt: Date | null };
export type RiskObject = { type: 'TASK' | 'MILESTONE' | 'PROJECT'; id: string; title: string; href: string };
export type Risk = {
  key: string; kind: 'OVERDUE_ON_PATH' | 'BLOCKED_NO_OWNER' | 'MILESTONE_LOAD' | 'STALE_CRITICAL' | 'WORKLOAD' | 'PACE';
  title: string; facts: string[]; estimate: string | null; rule: string; evidence: string; objects: RiskObject[];
  next: { label: string; href: string }[];
};

const open = (task: RadarTask) => task.status !== 'COMPLETED' && task.status !== 'CANCELLED';
const day = (date: Date) => date.toISOString().slice(0, 10);
const days = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / 86_400_000);
const taskObject = (task: RadarTask): RiskObject => ({ type: 'TASK', id: task.id, title: task.title, href: `/workspace/tasks/${task.id}` });
const print = (parts: unknown[]) => createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 32);

export const thresholds = { staleDays: 10, milestoneWindowDays: 14, milestoneOpenTasks: 3, workloadWindowDays: 7, workloadTasks: 6, paceWindowDays: 28, minimumTasks: 3 } as const;

export function assessProject(project: RadarProject, tasks: RadarTask[], milestones: RadarMilestone[], now: Date, workspaceDueSoon: Map<string, number>): { risks: Risk[]; insufficient: string | null } {
  if (tasks.length < thresholds.minimumTasks) return { risks: [], insufficient: `Only ${tasks.length} task${tasks.length === 1 ? '' : 's'} in this project, too few to judge its schedule.` };
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const dependents = new Map<string, RadarTask[]>();
  for (const task of tasks) for (const id of task.dependsOn) dependents.set(id, [...(dependents.get(id) ?? []), task]);
  const risks: Risk[] = [];
  const decisionsHref = `/workspace/decisions?new=1&linkType=PROJECT&linkId=${project.id}`;

  // 1. Overdue work that other open work is waiting on.
  for (const task of tasks) {
    const waiting = (dependents.get(task.id) ?? []).filter(open);
    if (!open(task) || !task.dueAt || task.dueAt >= now || !waiting.length) continue;
    risks.push({ key: `overdue-path:${task.id}`, kind: 'OVERDUE_ON_PATH', title: `“${task.title}” is overdue and holding up other work`,
      facts: [`Due ${day(task.dueAt)}, ${days(task.dueAt, now)} days ago, and still ${task.status.toLowerCase().replace('_', ' ')}.`, `${waiting.length} open task${waiting.length === 1 ? ' depends' : 's depend'} on it: ${waiting.slice(0, 3).map((item) => `“${item.title}”`).join(', ')}${waiting.length > 3 ? '…' : ''}.`],
      estimate: 'Work that depends on it is likely to slip unless it moves.', rule: 'An open task past its due date that other open tasks depend on.',
      evidence: print([task.dueAt, task.status, waiting.map((item) => item.id).sort()]), objects: [taskObject(task), ...waiting.slice(0, 5).map(taskObject)],
      next: [{ label: 'Open the delayed task', href: `/workspace/tasks/${task.id}` }, { label: 'Record a scope or date change', href: decisionsHref }] });
  }

  // 2. Waiting on unfinished work, with nobody looking after it.
  for (const task of tasks) {
    const blockers = task.dependsOn.map((id) => byId.get(id)).filter((item): item is RadarTask => Boolean(item) && open(item!));
    if (!open(task) || task.assigneeId || !blockers.length) continue;
    risks.push({ key: `blocked-unowned:${task.id}`, kind: 'BLOCKED_NO_OWNER', title: `“${task.title}” is blocked and has no owner`,
      facts: [`It waits on ${blockers.length} unfinished task${blockers.length === 1 ? '' : 's'}: ${blockers.slice(0, 3).map((item) => `“${item.title}”`).join(', ')}.`, 'Nobody is assigned to it.'],
      estimate: null, rule: 'An open task that depends on unfinished work and has no assignee.',
      evidence: print([blockers.map((item) => item.id).sort(), task.assigneeId]), objects: [taskObject(task), ...blockers.slice(0, 3).map(taskObject)],
      next: [{ label: 'Assign an owner', href: `/workspace/tasks/${task.id}` }] });
  }

  // 3. A milestone close at hand with a lot of linked work still open.
  for (const milestone of milestones) {
    if (milestone.completedAt || !milestone.dueAt) continue;
    const left = days(now, milestone.dueAt);
    if (left < 0 || left > thresholds.milestoneWindowDays) continue;
    const linked = tasks.filter((task) => task.milestoneId === milestone.id);
    const remaining = linked.filter(open);
    const late = remaining.filter((task) => task.dueAt && task.dueAt > milestone.dueAt!);
    if (remaining.length < thresholds.milestoneOpenTasks && !late.length) continue;
    risks.push({ key: `milestone:${milestone.id}`, kind: 'MILESTONE_LOAD', title: `Milestone “${milestone.title}” is ${left} day${left === 1 ? '' : 's'} away with work still open`,
      facts: [`${remaining.length} of ${linked.length} linked tasks are still open.`, ...(late.length ? [`${late.length} open task${late.length === 1 ? ' is' : 's are'} due after the milestone itself.`] : [])],
      estimate: 'The milestone may be at risk.', rule: `A milestone due within ${thresholds.milestoneWindowDays} days with ${thresholds.milestoneOpenTasks} or more open linked tasks, or with linked tasks due after it.`,
      evidence: print([milestone.dueAt, remaining.map((task) => task.id).sort(), late.map((task) => task.id).sort()]),
      objects: [{ type: 'MILESTONE', id: milestone.id, title: milestone.title, href: `/workspace/projects/${project.id}/milestones` }, ...remaining.slice(0, 5).map(taskObject)],
      next: [{ label: 'Review the milestone', href: `/workspace/projects/${project.id}/milestones` }, { label: 'Record a scope or date change', href: decisionsHref }] });
  }

  // 4. In progress, nothing has changed for a while, and something depends on it or it is due soon.
  for (const task of tasks) {
    if (task.status !== 'IN_PROGRESS') continue;
    const quiet = days(task.updatedAt, now);
    const waiting = (dependents.get(task.id) ?? []).filter(open);
    const dueSoon = task.dueAt && days(now, task.dueAt) <= 14;
    if (quiet < thresholds.staleDays || (!waiting.length && !dueSoon)) continue;
    risks.push({ key: `stale:${task.id}`, kind: 'STALE_CRITICAL', title: `“${task.title}” has not changed in ${quiet} days`,
      facts: [`In progress, last updated ${day(task.updatedAt)}.`, ...(waiting.length ? [`${waiting.length} open task${waiting.length === 1 ? ' depends' : 's depend'} on it.`] : []), ...(dueSoon && task.dueAt ? [`Due ${day(task.dueAt)}.`] : [])],
      estimate: null, rule: `An in-progress task with no change for ${thresholds.staleDays}+ days that other work depends on or that is due within 14 days.`,
      evidence: print([task.updatedAt, waiting.length]), objects: [taskObject(task)],
      next: [{ label: 'Ask the owner for an update', href: `/workspace/tasks/${task.id}` }] });
  }

  // 5. Someone on this project has many open tasks due in the next week across the workspace (counts only, already visible in workload views).
  const people = new Map<string, string>();
  for (const task of tasks) if (open(task) && task.assigneeId && task.assigneeName && task.dueAt && days(now, task.dueAt) <= thresholds.workloadWindowDays) people.set(task.assigneeId, task.assigneeName);
  for (const [userId, name] of people) {
    const count = workspaceDueSoon.get(userId) ?? 0;
    if (count < thresholds.workloadTasks) continue;
    const here = tasks.filter((task) => open(task) && task.assigneeId === userId && task.dueAt && days(now, task.dueAt) <= thresholds.workloadWindowDays);
    risks.push({ key: `workload:${userId}`, kind: 'WORKLOAD', title: `${name} has ${count} open tasks due in the next ${thresholds.workloadWindowDays} days`,
      facts: [`${count} open tasks assigned to ${name} are due within ${thresholds.workloadWindowDays} days across the workspace, ${here.length} of them in this project.`],
      estimate: 'Some of this project’s work may not be finished on time.', rule: `A person with ${thresholds.workloadTasks}+ open tasks due within ${thresholds.workloadWindowDays} days (task counts only).`,
      evidence: print([count, here.map((task) => task.id).sort()]), objects: here.slice(0, 5).map(taskObject),
      next: here[0] ? [{ label: 'Adjust an owner or date', href: `/workspace/tasks/${here[0].id}` }] : [] });
  }

  // 6. The recent pace of completion against the project's target date.
  if (project.dueAt && project.dueAt > now) {
    const remaining = tasks.filter(open).length;
    const since = new Date(now.getTime() - thresholds.paceWindowDays * 86_400_000);
    const done = tasks.filter((task) => task.completedAt && task.completedAt >= since).length;
    const weeksLeft = days(now, project.dueAt) / 7;
    const oldest = tasks.reduce((min, task) => (task.updatedAt < min ? task.updatedAt : min), now);
    if (remaining && days(oldest, now) >= thresholds.paceWindowDays) {
      const perWeek = done / (thresholds.paceWindowDays / 7);
      const weeksNeeded = perWeek ? remaining / perWeek : Infinity;
      if (weeksNeeded > weeksLeft) {
        risks.push({ key: `pace:${project.id}`, kind: 'PACE', title: 'The recent pace would miss the project’s target date',
          facts: [`${remaining} task${remaining === 1 ? ' is' : 's are'} open.`, `${done} task${done === 1 ? ' was' : 's were'} completed in the last ${thresholds.paceWindowDays} days (${perWeek.toFixed(1)} a week).`, `The target date is ${day(project.dueAt)}, ${weeksLeft.toFixed(1)} weeks away.`],
          estimate: perWeek ? `At that pace the open tasks would take about ${weeksNeeded.toFixed(1)} weeks. This assumes the pace stays the same and every task is similar in size.` : 'Nothing was completed recently, so there is no pace to project from.',
          rule: `Open tasks divided by the completion rate over the last ${thresholds.paceWindowDays} days, compared with the weeks left. Only shown when the project has at least ${thresholds.paceWindowDays} days of history.`,
          evidence: print([remaining, done, day(project.dueAt)]), objects: [{ type: 'PROJECT', id: project.id, title: project.name, href: `/workspace/projects/${project.id}` }],
          next: [{ label: 'Record a scope or date change', href: decisionsHref }, { label: 'Open the task list', href: `/workspace/projects/${project.id}/tasks` }] });
      }
    }
  }
  return { risks, insufficient: null };
}

/** Signals the brief mentions that AVEN.'s data cannot support yet, said plainly instead of guessed. */
export const unsupportedSignals = [
  'Repeated target-date changes: AVEN. does not keep a structured history of date changes yet.',
  'Calendar conflicts: AVEN. events have no attendee list, and private calendars are never read for this.',
];
