import { createHash } from 'node:crypto';

/**
 * Pulse: briefings built only from stored, permitted facts. Each insight explains itself, names its sources and dates, scores its priority
 * with the formula below, and offers one recommended next step. Nothing here changes any work.
 *
 * Priority (0–100) = the category's base + urgency, capped at 100:
 *   overdue task 70 + 2 per day overdue (up to +20) · due today 60 · due in 3 days 45 · due this period 30 · blocked by unfinished work 55
 *   project risk: the radar score's level (medium 45, high 65, critical 80) · decision review overdue 55, due this period 40
 *   meeting with no preparation 50 · follow-up waiting 35 (+2 a day, up to 55) · overload 45 · Knowledge review overdue 30
 *   failed automation 50 · approval waiting 40 (+2 a day, up to 60) · memory to review 25 · study cards due 30
 *   +10 in a personal briefing when the item is assigned to or owned by the reader.
 * Levels: 70+ high, 45+ medium, otherwise low.
 */
export const categories = ['OVERDUE', 'DEADLINE', 'BLOCKED', 'RISK', 'DECISION', 'MEETING_PREP', 'FOLLOW_UP', 'WORKLOAD', 'KNOWLEDGE', 'AUTOMATION', 'APPROVAL', 'MEMORY', 'LEARNING'] as const;
export type Category = (typeof categories)[number];
export const pulseScopes = ['PERSONAL', 'TEAM', 'PROJECT', 'WORKSPACE'] as const;
export type PulseScope = (typeof pulseScopes)[number];
export type Period = 'DAILY' | 'WEEKLY';

export type Source = { type: string; id: string; title: string; href: string | null };
export type Insight = {
  key: string; category: Category; priority: number; level: 'high' | 'medium' | 'low'; title: string; explanation: string;
  sources: Source[]; dates: { label: string; date: string }[]; projects: { id: string; name: string }[];
  action: { label: string; href: string }; evidence: string;
};

export type Facts = {
  now: Date; period: Period; scope: PulseScope; readerId: string;
  tasks: { id: string; title: string; status: string; dueAt: Date | null; assigneeId: string | null; assigneeName: string | null; project: { id: string; name: string } | null; blockers: { id: string; title: string }[] }[];
  projects: { id: string; name: string; score: number | null; level: string | null; change: number | null; ownerId: string | null }[];
  decisions: { id: string; title: string; reviewOn: Date | null; ownerId: string | null }[];
  meetings: { id: string; title: string; startsAt: Date; projectId: string | null; prepared: boolean }[];
  followUps: { id: string; title: string; kind: 'MEETING' | 'CAPTURE'; since: Date; href: string; ownerId: string | null }[];
  workload: { userId: string; name: string; dueSoon: number; estimatedMinutes: number; capacityMinutes: number | null }[];
  knowledge: { id: string; title: string; dueOn: string; stewardId: string | null }[];
  failedRuns: { id: string; workflowId: string; name: string; error: string | null; at: Date; ownerId: string }[];
  approvals: { id: string; summary: string; since: Date; source: string }[];
  memoryToReview: number;
  studyDue: number;
};

const dayMs = 86_400_000;
const day = (date: Date) => date.toISOString().slice(0, 10);
const print = (parts: unknown[]) => createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 32);
const level = (priority: number): Insight['level'] => (priority >= 70 ? 'high' : priority >= 45 ? 'medium' : 'low');
const taskSource = (task: { id: string; title: string }): Source => ({ type: 'TASK', id: task.id, title: task.title, href: `/workspace/tasks/${task.id}` });
export const overloadThreshold = 6;

export function buildInsights(facts: Facts): Insight[] {
  const { now, period, scope, readerId } = facts;
  const horizon = period === 'DAILY' ? 1 : 7;
  const end = new Date(now.getTime() + horizon * dayMs);
  const mine = (ownerId: string | null) => scope === 'PERSONAL' && ownerId === readerId ? 10 : 0;
  const out: Insight[] = [];
  const add = (insight: Omit<Insight, 'level' | 'priority'> & { priority: number }) => { const priority = Math.min(100, Math.round(insight.priority)); out.push({ ...insight, priority, level: level(priority) }); };
  const open = facts.tasks.filter((task) => task.status !== 'COMPLETED' && task.status !== 'CANCELLED');

  for (const task of open) {
    if (!task.dueAt) continue;
    const late = Math.floor((now.getTime() - task.dueAt.getTime()) / dayMs);
    const projects = task.project ? [task.project] : [];
    if (task.dueAt < now) add({ key: `overdue:${task.id}`, category: 'OVERDUE', priority: 70 + Math.min(20, Math.max(0, late) * 2) + mine(task.assigneeId), title: `“${task.title}” is overdue`, explanation: `It was due ${day(task.dueAt)}${late > 0 ? `, ${late} day${late === 1 ? '' : 's'} ago` : ''}, and is still ${task.status.toLowerCase().replace('_', ' ')}${task.assigneeName ? `. Assigned to ${task.assigneeName}` : '. Nobody is assigned'}.`, sources: [taskSource(task)], dates: [{ label: 'Due', date: day(task.dueAt) }], projects, action: { label: 'Re-plan the task', href: `/workspace/tasks/${task.id}` }, evidence: print([task.dueAt, task.status]) });
    else if (task.dueAt <= end) {
      const inDays = (task.dueAt.getTime() - now.getTime()) / dayMs;
      add({ key: `due:${task.id}`, category: 'DEADLINE', priority: (inDays < 1 ? 60 : inDays <= 3 ? 45 : 30) + mine(task.assigneeId), title: `“${task.title}” is due ${inDays < 1 ? 'today' : `on ${day(task.dueAt)}`}`, explanation: `Status: ${task.status.toLowerCase().replace('_', ' ')}${task.assigneeName ? `; assigned to ${task.assigneeName}` : '; nobody is assigned yet'}.`, sources: [taskSource(task)], dates: [{ label: 'Due', date: day(task.dueAt) }], projects, action: { label: inDays < 1 ? 'Start a focus session' : 'Plan time for it', href: inDays < 1 ? `/workspace/intelligence/focus?task=${task.id}` : '/workspace/intelligence/planner' }, evidence: print([task.dueAt, task.status]) });
    }
    if (task.blockers.length && task.dueAt && task.dueAt <= new Date(now.getTime() + 14 * dayMs)) add({ key: `blocked:${task.id}`, category: 'BLOCKED', priority: 55 + mine(task.assigneeId), title: `“${task.title}” is waiting on unfinished work`, explanation: `It depends on ${task.blockers.slice(0, 3).map((item) => `“${item.title}”`).join(', ')}, which ${task.blockers.length === 1 ? 'is' : 'are'} not finished, and it is due ${day(task.dueAt)}.`, sources: [taskSource(task), ...task.blockers.slice(0, 3).map(taskSource)], dates: [{ label: 'Due', date: day(task.dueAt) }], projects, action: { label: 'See what blocks it', href: `/workspace/intelligence/graph?node=TASK:${task.id}` }, evidence: print([task.blockers.map((item) => item.id).sort()]) });
  }
  for (const project of facts.projects) {
    if (project.score === null || !project.level || project.level === 'low') continue;
    add({ key: `risk:${project.id}`, category: 'RISK', priority: ({ medium: 45, high: 65, critical: 80 } as Record<string, number>)[project.level] + mine(project.ownerId), title: `“${project.name}” is at ${project.level} risk (score ${project.score})`, explanation: `From the project radar's latest assessment${project.change ? `; the score ${project.change > 0 ? 'rose' : 'fell'} by ${Math.abs(project.change)} since the previous one` : ''}. Open the radar for the risks behind it and recovery options.`, sources: [{ type: 'PROJECT', id: project.id, title: project.name, href: `/workspace/projects/${project.id}` }], dates: [], projects: [{ id: project.id, name: project.name }], action: { label: 'Open the project radar', href: `/workspace/projects/${project.id}?radar=1` }, evidence: print([project.score]) });
  }
  for (const decision of facts.decisions) {
    if (!decision.reviewOn || decision.reviewOn > end) continue;
    const overdue = decision.reviewOn < now;
    add({ key: `decision:${decision.id}`, category: 'DECISION', priority: (overdue ? 55 : 40) + mine(decision.ownerId), title: `Review the decision “${decision.title}”`, explanation: `Its review date ${overdue ? 'was' : 'is'} ${day(decision.reviewOn)}. Record how it turned out, or change it.`, sources: [{ type: 'DECISION', id: decision.id, title: decision.title, href: `/workspace/decisions/${decision.id}` }], dates: [{ label: 'Review', date: day(decision.reviewOn) }], projects: [], action: { label: 'Review the decision', href: `/workspace/decisions/${decision.id}` }, evidence: print([decision.reviewOn]) });
  }
  for (const meeting of facts.meetings) {
    if (meeting.prepared || meeting.startsAt < now || meeting.startsAt > end) continue;
    add({ key: `prep:${meeting.id}`, category: 'MEETING_PREP', priority: 50, title: `Prepare for “${meeting.title}”`, explanation: `It starts ${meeting.startsAt.toISOString().slice(0, 16).replace('T', ' ')} UTC and has no meeting notes or agenda in AVEN yet.`, sources: [{ type: 'EVENT', id: meeting.id, title: meeting.title, href: '/workspace/calendar' }], dates: [{ label: 'Starts', date: meeting.startsAt.toISOString() }], projects: [], action: { label: 'Prepare the meeting', href: `/workspace/meetings?event=${meeting.id}` }, evidence: print([meeting.startsAt]) });
  }
  for (const item of facts.followUps) {
    const waiting = Math.floor((now.getTime() - item.since.getTime()) / dayMs);
    add({ key: `follow:${item.id}`, category: 'FOLLOW_UP', priority: Math.min(55, 35 + waiting * 2) + mine(item.ownerId), title: item.kind === 'MEETING' ? `Outcomes of “${item.title}” are waiting for review` : `“${item.title}” is waiting in Intake`, explanation: item.kind === 'MEETING' ? `Proposed actions or decisions from this meeting have not been confirmed or dismissed (${waiting} day${waiting === 1 ? '' : 's'}).` : `A request assigned for triage has not been routed (${waiting} day${waiting === 1 ? '' : 's'}).`, sources: [{ type: item.kind, id: item.id, title: item.title, href: item.href }], dates: [{ label: 'Since', date: day(item.since) }], projects: [], action: { label: 'Review it', href: item.href }, evidence: print([item.since]) });
  }
  for (const person of facts.workload) {
    const over = person.capacityMinutes !== null ? person.estimatedMinutes > person.capacityMinutes : person.dueSoon >= overloadThreshold;
    if (!over || (scope === 'PERSONAL' && person.userId !== readerId)) continue;
    add({ key: `load:${person.userId}`, category: 'WORKLOAD', priority: 45 + (person.userId === readerId && scope === 'PERSONAL' ? 10 : 0), title: scope === 'PERSONAL' ? 'Your next week looks overloaded' : `${person.name} looks overloaded next week`, explanation: person.capacityMinutes !== null ? `Estimated work due in 7 days: ${Math.round(person.estimatedMinutes / 60)} h, against ${Math.round(person.capacityMinutes / 60)} h of working time (from estimates people entered and working hours).` : `${person.dueSoon} open tasks are due in the next 7 days (threshold ${overloadThreshold}; no estimates or working hours to compare with).`, sources: [{ type: 'PERSON', id: person.userId, title: person.name, href: '/workspace/intelligence/workload' }], dates: [], projects: [], action: { label: 'Open workload', href: '/workspace/intelligence/workload' }, evidence: print([person.dueSoon, person.estimatedMinutes]) });
  }
  for (const item of facts.knowledge) add({ key: `knowledge:${item.id}`, category: 'KNOWLEDGE', priority: 30 + mine(item.stewardId), title: `“${item.title}” is due for review`, explanation: `Its review date was ${item.dueOn}. Answers that rely on it say it may be out of date until someone checks it.`, sources: [{ type: 'KNOWLEDGE', id: item.id, title: item.title, href: '/workspace/knowledge/review' }], dates: [{ label: 'Review due', date: item.dueOn }], projects: [], action: { label: 'Review Knowledge', href: '/workspace/knowledge/review' }, evidence: print([item.dueOn]) });
  for (const run of facts.failedRuns) add({ key: `run:${run.id}`, category: 'AUTOMATION', priority: 50 + mine(run.ownerId), title: `The workflow “${run.name}” failed`, explanation: `It stopped on ${day(run.at)}${run.error ? `: ${run.error.slice(0, 160)}` : ''}.`, sources: [{ type: 'AUTOMATION', id: run.workflowId, title: run.name, href: '/workspace/automations' }], dates: [{ label: 'Failed', date: day(run.at) }], projects: [], action: { label: 'See the run', href: `/workspace/intelligence/mission?workflow=${run.workflowId}` }, evidence: print([run.id]) });
  for (const approval of facts.approvals) {
    const waiting = Math.floor((now.getTime() - approval.since.getTime()) / dayMs);
    add({ key: `approval:${approval.id}`, category: 'APPROVAL', priority: Math.min(60, 40 + waiting * 2), title: `A proposed change is waiting for you`, explanation: `${approval.summary} (from ${approval.source.toLowerCase()}, ${waiting} day${waiting === 1 ? '' : 's'} ago). Nothing changes until you approve it.`, sources: [], dates: [{ label: 'Proposed', date: day(approval.since) }], projects: [], action: { label: 'Review approvals', href: '/workspace/approvals' }, evidence: print([approval.id]) });
  }
  if (facts.memoryToReview) add({ key: 'memory:review', category: 'MEMORY', priority: 25, title: `${facts.memoryToReview} memor${facts.memoryToReview === 1 ? 'y waits' : 'ies wait'} for review`, explanation: 'Candidates AVEN found or members suggested. Nothing is used until it is approved.', sources: [], dates: [], projects: [], action: { label: 'Review memory', href: '/workspace/intelligence/memory' }, evidence: print([facts.memoryToReview]) });
  if (facts.studyDue) add({ key: 'learning:due', category: 'LEARNING', priority: 30, title: `${facts.studyDue} study card${facts.studyDue === 1 ? ' is' : 's are'} due`, explanation: 'Spaced repetition: reviewing them now keeps what you learned.', sources: [], dates: [], projects: [], action: { label: 'Study now', href: '/workspace/intelligence/learning' }, evidence: print([facts.studyDue]) });
  return out.sort((a, b) => b.priority - a.priority || a.key.localeCompare(b.key));
}

/** Hides insights a person dismissed or finished (until their evidence changes) or snoozed (until the snooze ends), and limits to chosen categories. */
export function applyFeedback(insights: Insight[], feedback: { insightKey: string; state: string | null; evidence: string; until: Date | null }[], chosen: string[], now: Date) {
  const byKey = new Map(feedback.map((item) => [item.insightKey, item]));
  let hidden = 0;
  const shown = insights.filter((insight) => {
    if (chosen.length && !chosen.includes(insight.category)) return false;
    const response = byKey.get(insight.key);
    if (!response?.state) return true;
    const visible = response.state === 'SNOOZED' ? Boolean(response.until && response.until <= now) : response.evidence !== insight.evidence;
    if (!visible) hidden += 1;
    return visible;
  });
  return { shown, hidden };
}
