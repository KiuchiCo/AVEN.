import { createHash } from 'node:crypto';
import type { Step, Trigger } from './workflow-rules.js';

/**
 * Recurring patterns in a workspace's own task history that a workflow could take over. Two documented detectors:
 *  1. The same task (title with numbers and dates removed) created by the same person 3+ times, about a week apart (6–8 days) or a day
 *     apart (each gap within 1–2 days): suggest a scheduled workflow that creates it.
 *  2. A label that 5+ tasks carry, where one title word appears in at least 80% of them and in under 20% of other tasks: suggest a
 *     workflow that adds the label when a new task's title contains the word.
 * Suggestions are only ever proposals; accepting creates the workflow switched off.
 */
export type HistoryTask = { id: string; title: string; labels: string[]; createdAt: Date; createdById: string; projectId: string | null };
export type Pattern = { kind: 'RECURRING_TASK' | 'LABEL_RULE'; title: string; reason: string; evidence: { taskIds: string[]; titles: string[] }; proposal: { name: string; description: string; trigger: Trigger; steps: Step[] }; fingerprint: string };

const normal = (title: string) => title.toLocaleLowerCase().replace(/\d{1,4}[-/.]\d{1,2}([-/.]\d{1,4})?/g, ' ').replace(/\d+/g, ' ').replace(/[^\p{L}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
const print = (parts: unknown[]) => createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 40);
const words = (title: string) => new Set(normal(title).split(' ').filter((word) => word.length >= 3));

export function detectPatterns(tasks: HistoryTask[]): Pattern[] {
  const out: Pattern[] = [];
  const groups = new Map<string, HistoryTask[]>();
  for (const task of tasks) { const key = `${task.createdById}|${normal(task.title)}`; if (normal(task.title).length >= 4) groups.set(key, [...(groups.get(key) ?? []), task]); }
  for (const [key, group] of groups) {
    if (group.length < 3) continue;
    const sorted = [...group].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    const gaps = sorted.slice(1).map((task, index) => (task.createdAt.getTime() - sorted[index].createdAt.getTime()) / 86_400_000);
    const weekly = gaps.every((gap) => gap >= 6 && gap <= 8);
    const daily = gaps.every((gap) => gap >= 0.5 && gap <= 2);
    if (!weekly && !daily) continue;
    const last = sorted[sorted.length - 1];
    const projects = new Set(sorted.map((task) => task.projectId));
    const title = last.title.replace(/\d{1,4}[-/.]\d{1,2}([-/.]\d{1,4})?/g, '{{now.date}}').slice(0, 200);
    const trigger: Trigger = weekly ? { type: 'schedule', frequency: 'WEEKLY', time: '09:00', timeZone: 'UTC', weekday: last.createdAt.getUTCDay() } : { type: 'schedule', frequency: 'DAILY', time: '09:00', timeZone: 'UTC' };
    out.push({ kind: 'RECURRING_TASK', title: `Create “${last.title.slice(0, 80)}” ${weekly ? 'every week' : 'every day'}`, reason: `It was created by hand ${sorted.length} times, ${weekly ? 'about a week' : 'about a day'} apart (${gaps.map((gap) => gap.toFixed(1)).join(', ')} days).`,
      evidence: { taskIds: sorted.map((task) => task.id), titles: sorted.map((task) => task.title) },
      proposal: { name: `Recurring: ${last.title.slice(0, 90)}`, description: 'Suggested by AVEN from your task history. Check the day and time before turning it on.', trigger, steps: [{ id: 'create', type: 'create_task', title, dueInDays: 0, ...(projects.size === 1 && last.projectId ? { project: last.projectId } : {}) }] },
      fingerprint: print(['recurring', key, weekly]) });
  }
  const labels = new Map<string, HistoryTask[]>();
  for (const task of tasks) for (const label of task.labels) labels.set(label, [...(labels.get(label) ?? []), task]);
  for (const [label, labelled] of labels) {
    if (labelled.length < 5) continue;
    const others = tasks.filter((task) => !task.labels.includes(label));
    const counts = new Map<string, number>();
    for (const task of labelled) for (const word of words(task.title)) counts.set(word, (counts.get(word) ?? 0) + 1);
    const best = [...counts].filter(([, count]) => count / labelled.length >= 0.8).sort((a, b) => b[1] - a[1])[0];
    if (!best) continue;
    const outside = others.filter((task) => words(task.title).has(best[0])).length;
    if (others.length && outside / others.length >= 0.2) continue;
    out.push({ kind: 'LABEL_RULE', title: `Label tasks about “${best[0]}” as #${label}`, reason: `${best[1]} of ${labelled.length} tasks labelled #${label} have “${best[0]}” in the title, and only ${outside} other task${outside === 1 ? '' : 's'} do.`,
      evidence: { taskIds: labelled.slice(0, 20).map((task) => task.id), titles: labelled.slice(0, 20).map((task) => task.title) },
      proposal: { name: `Label “${best[0]}” tasks #${label}`.slice(0, 120), description: 'Suggested by AVEN from your task history.', trigger: { type: 'task_created' }, steps: [{ id: 'check', type: 'branch', condition: { field: 'task.title', operator: 'contains', value: best[0] }, then: [{ id: 'label', type: 'update_task', addLabels: [label] }], else: [] }] },
      fingerprint: print(['label', label, best[0]]) });
  }
  return out.slice(0, 20);
}
