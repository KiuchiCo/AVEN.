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
  key: string; kind: 'OVERDUE_ON_PATH' | 'BLOCKED_NO_OWNER' | 'MILESTONE_LOAD' | 'STALE_CRITICAL' | 'WORKLOAD' | 'PACE' | 'DEPENDENCY_ORDER' | 'SCOPE_GROWTH' | 'MISSING_WORK' | 'STALE_PROJECT';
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

// ---- predictive project intelligence ------------------------------------------------------------------------------

export type PredictTask = RadarTask & { createdAt?: Date; priority?: string; estimateMinutes?: number | null };
const week = 7 * 86_400_000;
const quantile = (sorted: number[], q: number) => sorted.length ? sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(q * (sorted.length - 1))))] : 0;

/**
 * Completion forecast from the project's own throughput: tasks completed in each of the last 8 weeks. The likely finish (p50) divides the
 * open tasks by the median weekly throughput; the cautious finish (p85) divides by the 25th-percentile week (the slowest non-zero week if
 * that is zero). Needs at least 3 completions in those 8 weeks, otherwise there is no forecast and the reason is given instead.
 */
export function forecastCompletion(tasks: PredictTask[], now: Date): { open: number; weekly: number[]; medianPerWeek: number; p50: string; p85: string; basis: string } | { insufficient: string } {
  const open = tasks.filter(open_).length;
  const weekly = Array.from({ length: 8 }, (_, index) => { const end = now.getTime() - (7 - index) * week; return tasks.filter((task) => task.completedAt && task.completedAt.getTime() > end - week && task.completedAt.getTime() <= end).length; });
  weekly.push(tasks.filter((task) => task.completedAt && task.completedAt.getTime() > now.getTime() - week).length);
  const history = weekly.slice(1);
  if (history.reduce((sum, value) => sum + value, 0) < 3) return { insufficient: 'Fewer than 3 tasks were completed in the last 8 weeks, so there is no pace to forecast from.' };
  if (!open) return { open: 0, weekly: history, medianPerWeek: 0, p50: day(now), p85: day(now), basis: 'Every task is finished.' };
  const sorted = [...history].sort((a, b) => a - b);
  const median = quantile(sorted, 0.5) || sorted.find((value) => value > 0)!;
  const slow = quantile(sorted, 0.25) || sorted.find((value) => value > 0)!;
  const at = (perWeek: number) => day(new Date(now.getTime() + (open / perWeek) * week));
  return { open, weekly: history, medianPerWeek: median, p50: at(median), p85: at(Math.min(slow, median)), basis: `${open} open tasks; weekly completions over the last 8 weeks were ${history.join(', ')} (median ${median}). Assumes tasks are of similar size and the pace continues.` };
}
const open_ = (task: RadarTask) => task.status !== 'COMPLETED' && task.status !== 'CANCELLED';

/** The longest chain of open tasks linked by dependencies. Each task counts its estimate in minutes when it has one, otherwise 1 unit. */
export function criticalPath(tasks: PredictTask[]): { ids: string[]; length: number; unit: 'minutes' | 'tasks' } {
  const live = new Map(tasks.filter(open_).map((task) => [task.id, task]));
  const useMinutes = [...live.values()].some((task) => task.estimateMinutes);
  const weight = (task: PredictTask) => (useMinutes ? task.estimateMinutes ?? 0 : 1);
  const memo = new Map<string, { length: number; ids: string[] }>();
  const visiting = new Set<string>();
  const longest = (id: string): { length: number; ids: string[] } => {
    if (memo.has(id)) return memo.get(id)!;
    if (visiting.has(id)) return { length: 0, ids: [] }; // a dependency loop: stop rather than recurse for ever
    visiting.add(id);
    const task = live.get(id)!;
    let best = { length: 0, ids: [] as string[] };
    for (const before of task.dependsOn) if (live.has(before)) { const chain = longest(before); if (chain.length > best.length) best = chain; }
    visiting.delete(id);
    const result = { length: best.length + weight(task), ids: [...best.ids, id] };
    memo.set(id, result); return result;
  };
  let best = { length: 0, ids: [] as string[] };
  for (const id of live.keys()) { const chain = longest(id); if (chain.ids.length > best.ids.length || (chain.ids.length === best.ids.length && chain.length > best.length)) best = chain; }
  return { ids: best.ids.length > 1 ? best.ids : [], length: best.ids.length > 1 ? best.length : 0, unit: useMinutes ? 'minutes' : 'tasks' };
}

/** Risks beyond the early-warning six: impossible dependency order, scope growth, missing work and a project gone quiet. */
export function predictiveRisks(project: RadarProject & { status?: string }, tasks: PredictTask[], milestones: RadarMilestone[], now: Date): Risk[] {
  const risks: Risk[] = [];
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const decisionsHref = `/workspace/decisions?new=1&linkType=PROJECT&linkId=${project.id}`;
  for (const task of tasks) {
    if (!open_(task) || !task.dueAt) continue;
    const later = task.dependsOn.map((id) => byId.get(id)).filter((before): before is PredictTask => Boolean(before && open_(before) && before.dueAt && before.dueAt > task.dueAt!));
    if (!later.length) continue;
    risks.push({ key: `order:${task.id}`, kind: 'DEPENDENCY_ORDER', title: `“${task.title}” is due before work it depends on`,
      facts: [`Due ${day(task.dueAt)}.`, ...later.slice(0, 3).map((before) => `It depends on “${before.title}”, due ${day(before.dueAt!)}.`)],
      estimate: 'It cannot finish on time unless one of the dates moves.', rule: 'An open task due earlier than an open task it depends on.',
      evidence: print([task.dueAt, later.map((before) => [before.id, before.dueAt])]), objects: [taskObject(task), ...later.slice(0, 3).map(taskObject)],
      next: [{ label: 'Adjust the dates', href: `/workspace/tasks/${task.id}` }] });
  }
  const fortnight = now.getTime() - 14 * 86_400_000;
  const added = tasks.filter((task) => task.createdAt && task.createdAt.getTime() >= fortnight).length;
  const finished = tasks.filter((task) => task.completedAt && task.completedAt.getTime() >= fortnight).length;
  if (added >= 3 && added > finished * 1.5) risks.push({ key: `scope:${project.id}`, kind: 'SCOPE_GROWTH', title: 'Work is being added faster than it is finished',
    facts: [`${added} tasks were added in the last 14 days and ${finished} were completed.`], estimate: 'If this continues the end date will move.', rule: 'In the last 14 days, 3 or more tasks added and more than 1.5 times as many added as completed.',
    evidence: print([added, finished]), objects: [{ type: 'PROJECT', id: project.id, title: project.name, href: `/workspace/projects/${project.id}` }],
    next: [{ label: 'Record a scope decision', href: decisionsHref }] });
  for (const milestone of milestones) {
    if (milestone.completedAt) continue;
    const linked = tasks.filter((task) => task.milestoneId === milestone.id);
    if (linked.length && milestone.dueAt) continue;
    risks.push({ key: `missing:${milestone.id}`, kind: 'MISSING_WORK', title: linked.length ? `Milestone “${milestone.title}” has no date` : `Milestone “${milestone.title}” has no tasks`,
      facts: [linked.length ? `${linked.length} tasks belong to it but it has no due date.` : 'No task is linked to it yet.'], estimate: null, rule: 'An open milestone with no linked tasks or no due date.',
      evidence: print([linked.length, milestone.dueAt]), objects: [{ type: 'MILESTONE', id: milestone.id, title: milestone.title, href: `/workspace/projects/${project.id}/milestones` }],
      next: [{ label: 'Plan the milestone', href: `/workspace/projects/${project.id}/milestones` }] });
  }
  const lastChange = tasks.reduce((latest, task) => (task.updatedAt > latest ? task.updatedAt : latest), new Date(0));
  const quiet = days(lastChange, now);
  if (tasks.some(open_) && quiet >= 21 && project.status !== 'ON_HOLD') risks.push({ key: `quiet:${project.id}`, kind: 'STALE_PROJECT', title: `Nothing in this project has changed for ${quiet} days`,
    facts: [`The last task change was on ${day(lastChange)}, and ${tasks.filter(open_).length} tasks are still open.`], estimate: null, rule: 'An active project with open tasks and no task change in 21 days.',
    evidence: print([day(lastChange)]), objects: [{ type: 'PROJECT', id: project.id, title: project.name, href: `/workspace/projects/${project.id}` }],
    next: [{ label: 'Open the task list', href: `/workspace/projects/${project.id}/tasks` }, { label: 'Put it on hold', href: `/workspace/projects/${project.id}/settings` }] });
  return risks;
}

/** Points each kind of risk adds to the score, and the most it can add in total. The score is the capped sum (0–100). */
export const riskWeights: Record<string, { each: number; max: number }> = {
  OVERDUE_ON_PATH: { each: 20, max: 40 }, PACE: { each: 20, max: 20 }, MILESTONE_LOAD: { each: 12, max: 24 }, SCOPE_GROWTH: { each: 10, max: 10 }, STALE_PROJECT: { each: 10, max: 10 },
  BLOCKED_NO_OWNER: { each: 8, max: 16 }, DEPENDENCY_ORDER: { each: 8, max: 16 }, STALE_CRITICAL: { each: 6, max: 12 }, WORKLOAD: { each: 6, max: 12 }, MISSING_WORK: { each: 4, max: 12 },
};

export function riskScore(risks: { kind: string }[]): { score: number; level: 'low' | 'medium' | 'high' | 'critical'; factors: Record<string, number> } {
  const factors: Record<string, number> = {};
  for (const risk of risks) { const weight = riskWeights[risk.kind]; if (weight) factors[risk.kind] = Math.min(weight.max, (factors[risk.kind] ?? 0) + weight.each); }
  const score = Math.min(100, Object.values(factors).reduce((sum, value) => sum + value, 0));
  return { score, level: score < 25 ? 'low' : score < 50 ? 'medium' : score < 75 ? 'high' : 'critical', factors };
}

export type Recovery = { kind: 'RESCHEDULE' | 'REASSIGN' | 'RESCOPE'; riskKey: string; taskId: string; taskTitle: string; changes: Record<string, unknown>; summary: string; why: string };

/**
 * Reviewable recovery options for the current risks. Each changes one task through the normal approval pipeline and can be edited first:
 * reschedule a dependent to the day after its blocker is due; reassign an overloaded person's soonest task to the project member with the
 * fewest open tasks due in the next week; take the lowest-priority open task off a milestone that is at risk. Nothing is applied here.
 */
export function recoveryOptions(risks: Risk[], tasks: PredictTask[], members: { id: string; name: string; dueSoon: number }[], now: Date): Recovery[] {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const out: Recovery[] = [];
  const rank = { URGENT: 0, HIGH: 1, MEDIUM: 2, LOW: 3 } as Record<string, number>;
  for (const risk of risks) {
    if (risk.kind === ('DEPENDENCY_ORDER')) {
      const task = byId.get(risk.key.split(':')[1]);
      const latest = task ? task.dependsOn.map((id) => byId.get(id)?.dueAt).filter((value): value is Date => Boolean(value)).sort((a, b) => b.getTime() - a.getTime())[0] : null;
      if (task && latest) out.push({ kind: 'RESCHEDULE', riskKey: risk.key, taskId: task.id, taskTitle: task.title, changes: { dueAt: new Date(latest.getTime() + 86_400_000).toISOString() }, summary: `Move “${task.title}” to ${day(new Date(latest.getTime() + 86_400_000))}`, why: 'The day after the last task it depends on is due.' });
    }
    if (risk.kind === 'OVERDUE_ON_PATH') {
      const task = byId.get(risk.key.split(':')[1]);
      if (task) { const next = new Date(now.getTime() + 3 * 86_400_000); out.push({ kind: 'RESCHEDULE', riskKey: risk.key, taskId: task.id, taskTitle: task.title, changes: { dueAt: next.toISOString() }, summary: `Re-date “${task.title}” to ${day(next)}`, why: 'Gives the overdue task a realistic date (3 days out, editable) so the work waiting on it can be re-planned.' }); }
    }
    if (risk.kind === 'WORKLOAD') {
      const userId = risk.key.split(':')[1];
      const task = tasks.filter((item) => open_(item) && item.assigneeId === userId && item.dueAt).sort((a, b) => a.dueAt!.getTime() - b.dueAt!.getTime())[0];
      const target = members.filter((member) => member.id !== userId).sort((a, b) => a.dueSoon - b.dueSoon)[0];
      if (task && target) out.push({ kind: 'REASSIGN', riskKey: risk.key, taskId: task.id, taskTitle: task.title, changes: { assigneeId: target.id }, summary: `Assign “${task.title}” to ${target.name}`, why: `${target.name} has ${target.dueSoon} open task${target.dueSoon === 1 ? '' : 's'} due in the next 7 days, the fewest on this project.` });
    }
    if (risk.kind === 'MILESTONE_LOAD') {
      const milestoneId = risk.key.split(':')[1];
      const task = tasks.filter((item) => open_(item) && item.milestoneId === milestoneId).sort((a, b) => (rank[b.priority ?? 'MEDIUM'] ?? 2) - (rank[a.priority ?? 'MEDIUM'] ?? 2))[0];
      if (task) out.push({ kind: 'RESCOPE', riskKey: risk.key, taskId: task.id, taskTitle: task.title, changes: { milestoneId: null }, summary: `Take “${task.title}” off the milestone`, why: `It is the lowest-priority open task (${(task.priority ?? 'MEDIUM').toLowerCase()}) on a milestone at risk.` });
    }
  }
  return out.filter((option, index) => out.findIndex((other) => other.taskId === option.taskId) === index).slice(0, 10);
}
