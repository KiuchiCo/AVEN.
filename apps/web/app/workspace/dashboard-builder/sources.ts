/**
 * Where each widget's rows come from: an existing AVEN address and how its answer reads as rows, figures or bars. Nothing here is
 * computed from anything but that answer. Widgets with their own controls (calendar views, notes, timer…) are in widgets.tsx.
 */
import type { Key } from '../../i18n/en';

export type Config = Record<string, unknown>;
export type Row = { key: string; text: string; href?: string; meta?: string; tone?: 'red' | 'amber' | 'green' | 'neutral'; doneTaskId?: string };
export type Figure = { label: string; value: string | number; href?: string };
export type Bar = { key: string; label: string; value: number; max: number; text: string; href?: string };
export type View = { rows?: Row[]; figures?: Figure[]; bars?: Bar[]; note?: string };
export type Context = { config: Config; userId: string; now: Date; language: string; t: (key: Key, values?: Record<string, string | number>) => string };
export type Source = { path: (config: Config) => string | null; read: (data: unknown, context: Context) => View; more: (config: Config) => string };

type Task = { id: string; title: string; status: string; priority: string; dueAt: string | null; updatedAt: string; project: { id: string; name: string } | null; assignee: { id: string } | null };
type Project = { id: string; name: string; status: string; dueAt: string | null; updatedAt: string; taskCount: number; completedCount: number };
type Analytics = { totals: { created: number; completed: number; open: number; overdue: number }; daily: { date: string; created: number; completed: number }[]; aiCredits: { date: string; credits: number }[] };

const day = (value: string | null | undefined, language: string) => (value ? new Date(value).toLocaleDateString(language, { day: 'numeric', month: 'short' }) : '');
const moment = (value: string, language: string) => new Date(value).toLocaleString(language, { weekday: 'short', hour: '2-digit', minute: '2-digit' });
const hours = (minutes: number) => (minutes >= 60 ? `${Math.round(minutes / 6) / 10} h` : `${minutes} min`);
const startOfDay = (now: Date) => new Date(now.getFullYear(), now.getMonth(), now.getDate());
/** Task and project due dates are calendar days: compare the date part, not the instant. */
const dueDate = (value: string) => new Date(`${value.slice(0, 10)}T00:00:00`);
const query = (config: Config) => (config.projectId ? `&projectId=${config.projectId as string}` : '');
const range = (config: Config) => (config.range as number | undefined) ?? 7;
const priorities = ['URGENT', 'HIGH', 'MEDIUM', 'LOW'];
const pct = (done: number, total: number) => (total ? Math.round((done / total) * 100) : 0);

function sortTasks(tasks: Task[], sort: unknown) {
  const by: Record<string, (a: Task, b: Task) => number> = {
    due: (a, b) => (a.dueAt ?? '9999').localeCompare(b.dueAt ?? '9999'),
    priority: (a, b) => priorities.indexOf(a.priority) - priorities.indexOf(b.priority),
    title: (a, b) => a.title.localeCompare(b.title),
    updated: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
  };
  return [...tasks].sort(by[(sort as string) ?? 'due'] ?? by.due);
}

/** My open tasks, narrowed by the widget's settings and by which of today / upcoming / overdue it is. */
const taskSource = (when: 'all' | 'today' | 'upcoming' | 'overdue'): Source => ({
  path: (config) => `/tasks?view=summary&open=true${query(config)}`,
  more: () => '/workspace/tasks',
  read: (data, { config, userId, now, language, t }) => {
    const today = startOfDay(now); const until = new Date(today.getTime() + range(config) * 86_400_000);
    const tasks = (data as Task[]).filter((task) => task.assignee?.id === userId)
      .filter((task) => !config.status || task.status === config.status).filter((task) => !config.priority || task.priority === config.priority)
      .filter((task) => {
        if (when === 'all') return true;
        if (!task.dueAt) return false;
        const due = dueDate(task.dueAt);
        return when === 'today' ? due.getTime() === today.getTime() : when === 'overdue' ? due < today : due > today && due <= until;
      });
    return { rows: sortTasks(tasks, config.sort).map((task) => ({ key: task.id, text: task.title, href: `/workspace/tasks/${task.id}`, meta: config.details === false ? undefined : [task.project?.name, day(task.dueAt, language)].filter(Boolean).join(' · '), tone: task.dueAt && dueDate(task.dueAt) < today ? 'red' : task.priority === 'URGENT' || task.priority === 'HIGH' ? 'amber' : 'neutral', doneTaskId: task.id })), note: tasks.length ? undefined : t(`dash.empty.${when}` as Key) };
  },
});

const simple = <T,>(path: string, more: string, rows: (data: T, context: Context) => Row[]): Source => ({ path: () => path, more: () => more, read: (data, context) => ({ rows: rows(data as T, context) }) });
const toned = (level: string | null | undefined) => (level === 'critical' || level === 'high' ? 'red' : level === 'medium' ? 'amber' : level ? 'green' : 'neutral') as Row['tone'];
const open = (status: string) => ['PLANNING', 'IN_PROGRESS', 'ON_HOLD'].includes(status);

export const sources: Record<string, Source> = {
  tasks: taskSource('all'), todayTasks: taskSource('today'), upcomingTasks: taskSource('upcoming'), overdueTasks: taskSource('overdue'),
  taskProgress: {
    path: (config) => `/tasks?view=summary${query(config)}`, more: () => '/workspace/tasks',
    read: (data, { userId, config, t }) => {
      const tasks = (data as Task[]).filter((task) => task.status !== 'CANCELLED' && (config.projectId || task.assignee?.id === userId));
      const done = tasks.filter((task) => task.status === 'COMPLETED').length;
      return { figures: [{ label: t('dash.fig.done'), value: `${pct(done, tasks.length)}%` }], bars: [{ key: 'done', label: t('dash.fig.completed'), value: done, max: tasks.length || 1, text: `${done}/${tasks.length}` }] };
    },
  },
  focus: { path: () => '/focus/stats', more: () => '/workspace/intelligence/focus', read: (data, { t }) => { const stats = data as { totalMinutes: number; sessions: number; projects: { name: string; minutes: number }[] }; return { figures: [{ label: t('dash.fig.focused'), value: hours(stats.totalMinutes) }, { label: t('dash.fig.sessions'), value: stats.sessions }], rows: stats.projects.map((row) => ({ key: row.name, text: row.name, meta: hours(row.minutes) })) }; } },
  planner: simple<{ id: string; status: string; blocks: { id: string; title: string; startsAt: string }[] }[]>('/planner/plans', '/workspace/intelligence/planner', (plans, { language }) => (plans.find((plan) => plan.status !== 'REJECTED')?.blocks ?? []).map((block) => ({ key: block.id, text: block.title, meta: moment(block.startsAt, language) }))),

  projects: {
    path: () => '/projects', more: () => '/workspace/projects',
    read: (data, { config }) => {
      const sort = config.sort as string | undefined;
      const projects = (data as Project[]).filter((project) => open(project.status)).sort((a, b) => (sort === 'title' ? a.name.localeCompare(b.name) : sort === 'due' ? (a.dueAt ?? '9999').localeCompare(b.dueAt ?? '9999') : b.updatedAt.localeCompare(a.updatedAt)));
      return { bars: projects.map((project) => ({ key: project.id, label: project.name, value: project.completedCount, max: project.taskCount || 1, text: config.details === false ? `${pct(project.completedCount, project.taskCount)}%` : `${project.completedCount}/${project.taskCount}`, href: `/workspace/projects/${project.id}` })) };
    },
  },
  projectOverview: {
    path: (config) => (config.projectId ? `/projects/${config.projectId as string}` : null), more: (config) => (config.projectId ? `/workspace/projects/${config.projectId as string}` : '/workspace/projects'),
    read: (data, { config, language, t }) => {
      const project = data as Project & { name: string; description?: string | null; taskCount: number; completedCount: number };
      return { figures: [{ label: t('dash.fig.done'), value: `${pct(project.completedCount, project.taskCount)}%` }, { label: t('dash.fig.openTasks'), value: project.taskCount - project.completedCount }, { label: t('dash.fig.due'), value: day(project.dueAt, language) || '—' }], rows: [{ key: project.id, text: project.name, href: `/workspace/projects/${project.id}` }], note: config.details === false ? undefined : project.description ?? undefined };
    },
  },
  timeline: {
    path: (config) => (config.projectId ? `/projects/${config.projectId as string}/milestones` : '/projects'), more: () => '/workspace/projects',
    read: (data, { config, now, language, t }) => {
      const items = config.projectId
        ? (data as { id: string; title: string; dueAt: string | null; taskCount: number; completedCount: number }[]).map((row) => ({ id: row.id, name: row.title, dueAt: row.dueAt, done: row.completedCount, total: row.taskCount, href: `/workspace/projects/${config.projectId as string}` }))
        : (data as Project[]).filter((project) => open(project.status)).map((project) => ({ id: project.id, name: project.name, dueAt: project.dueAt, done: project.completedCount, total: project.taskCount, href: `/workspace/projects/${project.id}` }));
      const dated = items.filter((row) => row.dueAt).sort((a, b) => a.dueAt!.localeCompare(b.dueAt!));
      const furthest = Math.max(1, ...dated.map((row) => dueDate(row.dueAt!).getTime() - startOfDay(now).getTime()));
      return { bars: dated.map((row) => ({ key: row.id, label: row.name, value: Math.max(0, dueDate(row.dueAt!).getTime() - startOfDay(now).getTime()), max: furthest, text: `${day(row.dueAt, language)} · ${row.done}/${row.total}`, href: row.href })), note: dated.length ? undefined : t('dash.empty.timeline') };
    },
  },
  deadlines: {
    path: () => '/projects', more: () => '/workspace/projects',
    read: (data, { config, now, language }) => {
      const until = startOfDay(now).getTime() + ((config.range as number | undefined) ?? 30) * 86_400_000;
      return { rows: (data as Project[]).filter((project) => open(project.status) && project.dueAt && dueDate(project.dueAt).getTime() <= until).sort((a, b) => a.dueAt!.localeCompare(b.dueAt!)).map((project) => ({ key: project.id, text: project.name, href: `/workspace/projects/${project.id}`, meta: day(project.dueAt, language), tone: dueDate(project.dueAt!) < startOfDay(now) ? 'red' : 'amber' })) };
    },
  },
  portfolio: simple<{ id: string; name: string; score: number | null; level: string | null }[]>('/portfolio', '/workspace/projects', (rows) => rows.map((row) => ({ key: row.id, text: row.name, href: `/workspace/projects/${row.id}?radar=1`, meta: row.score === null ? '—' : String(row.score), tone: toned(row.level) }))),

  events: simple<{ events: { id: string; title: string; startsAt: string }[] }>('/intelligence/briefing', '/workspace/calendar', (data, { language }) => data.events.map((event) => ({ key: `${event.id}${event.startsAt}`, text: event.title, href: '/workspace/calendar', meta: moment(event.startsAt, language) }))),
  meetings: simple<{ id: string; title: string; occurredOn: string | null; pending: number }[]>('/meetings', '/workspace/meetings', (rows, { language, t }) => rows.map((row) => ({ key: row.id, text: row.title, href: '/workspace/meetings', meta: row.pending ? t('dash.meta.toReview', { n: row.pending }) : day(row.occurredOn, language) }))),

  documents: {
    path: () => '/documents', more: () => '/workspace/documents',
    read: (data, { config, language }) => ({ rows: (data as { id: string; title: string; updatedAt: string; project: { id: string; name: string } | null }[]).filter((row) => !config.projectId || row.project?.id === config.projectId).map((row) => ({ key: row.id, text: row.title, href: `/workspace/documents/${row.id}`, meta: config.details === false ? undefined : [row.project?.name, day(row.updatedAt, language)].filter(Boolean).join(' · ') })) }),
  },
  favourites: simple<{ id: string; title: string; href: string; kind: string }[]>('/favourites', '/workspace', (rows, { t }) => rows.map((row) => ({ key: row.id, text: row.title, href: row.href, meta: t(`dash.kind.${row.kind}` as Key) }))),

  knowledge: simple<{ items: { id: string; title: string; updatedAt: string }[] }>('/knowledge', '/workspace/knowledge', (data, { language }) => data.items.map((row) => ({ key: row.id, text: row.title, href: '/workspace/knowledge', meta: day(row.updatedAt, language) }))),
  memory: simple<{ items: { id: string; subject: string; scope: string }[] }>('/memory?status=CANDIDATE', '/workspace/intelligence/memory', (data) => data.items.map((row) => ({ key: row.id, text: row.subject, meta: row.scope.toLowerCase(), href: '/workspace/intelligence/memory' }))),
  connections: {
    path: (config) => (config.projectId ? `/graph/nodes/PROJECT/${config.projectId as string}` : null), more: (config) => (config.projectId ? `/workspace/intelligence/graph?node=PROJECT:${config.projectId as string}` : '/workspace/intelligence/graph'),
    read: (data) => ({ rows: (data as { nodes: { type: string; id: string; title: string; href: string | null }[] }).nodes.map((node) => ({ key: `${node.type}${node.id}`, text: node.title, href: node.href ?? undefined, meta: node.type.toLowerCase() })) }),
  },

  pulse: simple<{ insights: { key: string; title: string; level: string; action: { href: string } }[] }>('/pulse', '/workspace/intelligence/pulse', (data) => data.insights.map((row) => ({ key: row.key, text: row.title, href: row.action.href, tone: toned(row.level) }))),
  aiCredits: {
    path: () => '/ai/status', more: () => '/workspace/settings',
    read: (data, { language, t }) => { const status = data as { creditsUsed: number; creditsLimit: number | null; resetsAt: string }; return { figures: [{ label: t('dash.fig.creditsUsed'), value: status.creditsUsed }], bars: status.creditsLimit === null ? undefined : [{ key: 'credits', label: t('dash.fig.allowance'), value: status.creditsUsed, max: status.creditsLimit || 1, text: `${status.creditsUsed}/${status.creditsLimit}` }], note: t('dash.fig.resets', { date: day(status.resetsAt, language) }) }; },
  },
  aiConversations: simple<{ id: string; title: string; updatedAt: string }[]>('/ai/conversations', '/workspace/intelligence', (rows, { language }) => rows.map((row) => ({ key: row.id, text: row.title, href: '/workspace/intelligence', meta: day(row.updatedAt, language) }))),
  agents: simple<{ key: string; name: string; conversations: number; creditsThisMonth: number }[]>('/ai/agents', '/workspace/intelligence', (rows, { t }) => rows.map((row) => ({ key: row.key, text: row.name, href: '/workspace/intelligence', meta: t('dash.meta.credits', { n: row.creditsThisMonth }) }))),
  mission: simple<{ runs: { id: string; title: string; status: string }[] }>('/mission', '/workspace/intelligence/mission', (data) => data.runs.map((run) => ({ key: run.id, text: run.title, href: '/workspace/intelligence/mission', meta: run.status.toLowerCase().replace(/_/g, ' '), tone: run.status === 'FAILED' ? 'red' : run.status.startsWith('WAITING') ? 'amber' : 'neutral' }))),
  activeAutomations: simple<{ id: string; name: string; enabled: boolean; lastRun: { status: string } | null }[]>('/workflows', '/workspace/automations', (rows, { t }) => rows.filter((row) => row.enabled).map((row) => ({ key: row.id, text: row.name, href: '/workspace/automations', meta: row.lastRun ? row.lastRun.status.toLowerCase() : t('dash.meta.notRun'), tone: row.lastRun?.status === 'FAILED' ? 'red' : 'neutral' }))),
  automations: simple<{ id: string; title: string }[]>('/workflows/suggestions', '/workspace/automations', (rows) => rows.map((row) => ({ key: row.id, text: row.title, href: '/workspace/automations' }))),

  completion: {
    path: (config) => `/analytics?days=${range(config)}`, more: () => '/workspace/analytics',
    read: (data, { language, t }) => { const { totals, daily } = data as Analytics; const most = Math.max(1, ...daily.map((row) => row.completed)); return { figures: [{ label: t('dash.fig.completed'), value: totals.completed }, { label: t('dash.fig.created'), value: totals.created }, { label: t('dash.fig.overdue'), value: totals.overdue }], bars: daily.slice(-14).map((row) => ({ key: row.date, label: day(row.date, language), value: row.completed, max: most, text: String(row.completed), href: '/workspace/analytics' })) }; },
  },
  aiUsage: {
    path: (config) => `/analytics?days=${range(config)}`, more: () => '/workspace/analytics',
    read: (data, { language, t }) => { const { aiCredits } = data as Analytics; const most = Math.max(1, ...aiCredits.map((row) => row.credits)); return { figures: [{ label: t('dash.fig.creditsUsed'), value: aiCredits.reduce((sum, row) => sum + row.credits, 0) }], bars: aiCredits.slice(-14).map((row) => ({ key: row.date, label: day(row.date, language), value: row.credits, max: most, text: String(row.credits), href: '/workspace/analytics' })) }; },
  },
  projectStats: {
    path: () => '/projects', more: () => '/workspace/analytics',
    read: (data, { t }) => {
      const projects = data as Project[];
      const tasks = projects.reduce((sum, project) => sum + project.taskCount, 0); const done = projects.reduce((sum, project) => sum + project.completedCount, 0);
      return { figures: [{ label: t('dash.fig.projects'), value: projects.filter((project) => open(project.status)).length }, { label: t('dash.fig.done'), value: `${pct(done, tasks)}%` }], bars: (['PLANNING', 'IN_PROGRESS', 'ON_HOLD', 'COMPLETED'] as const).map((status) => { const count = projects.filter((project) => project.status === status).length; return { key: status, label: t(`dash.status.${status}` as Key), value: count, max: projects.length || 1, text: String(count), href: '/workspace/projects' }; }) };
    },
  },

  inbox: simple<{ id: string; message: string; isRead: boolean; actor: { displayName: string }; createdAt: string }[]>('/activity/inbox', '/workspace/inbox', (rows, { language }) => [...rows].sort((a, b) => Number(a.isRead) - Number(b.isRead)).map((row) => ({ key: row.id, text: `${row.actor.displayName} ${row.message}`, href: '/workspace/inbox', meta: day(row.createdAt, language), tone: row.isRead ? 'neutral' : 'amber' }))),
  messages: simple<{ id: string; name: string | null; unread: number; participants: { displayName: string }[] }[]>('/channels', '/workspace/messages', (rows, { t }) => [...rows].sort((a, b) => b.unread - a.unread).map((row) => ({ key: row.id, text: row.name ?? row.participants.map((person) => person.displayName).join(', '), href: '/workspace/messages', meta: row.unread ? t('dash.meta.unread', { n: row.unread }) : undefined, tone: row.unread ? 'amber' : 'neutral' }))),
  approvals: simple<{ id: string; summary: string; source: string }[]>('/approvals?status=pending', '/workspace/approvals', (rows) => rows.map((row) => ({ key: row.id, text: row.summary, href: '/workspace/approvals', meta: row.source.toLowerCase() }))),
  activity: simple<{ id: string; message: string; createdAt: string; actor: { displayName: string } }[]>('/activity', '/workspace/activity', (rows, { language }) => rows.map((row) => ({ key: row.id, text: `${row.actor.displayName} ${row.message}`, href: '/workspace/activity', meta: day(row.createdAt, language) }))),

  learning: simple<{ cards: { id: string; prompt: string }[] }>('/learning/due', '/workspace/intelligence/learning', (data) => data.cards.map((card) => ({ key: card.id, text: card.prompt, href: '/workspace/intelligence/learning' }))),
  learningForecast: {
    path: () => '/learning/due', more: () => '/workspace/intelligence/learning',
    read: (data, { language, t }) => { const { cards, forecast } = data as { cards: unknown[]; forecast: { day: string; due: number }[] }; const most = Math.max(1, ...forecast.map((row) => row.due)); return { figures: [{ label: t('dash.fig.dueNow'), value: cards.length }], bars: forecast.map((row) => ({ key: row.day, label: day(row.day, language), value: row.due, max: most, text: String(row.due) })) }; },
  },
  studyPacks: simple<{ id: string; title: string; due: number }[]>('/learning/packs', '/workspace/intelligence/learning', (rows, { t }) => rows.map((row) => ({ key: row.id, text: row.title, href: '/workspace/intelligence/learning', meta: t('dash.meta.due', { n: row.due }) }))),

  team: simple<{ userId: string; displayName: string; role: string }[]>('/members', '/workspace/members', (rows, { t }) => rows.map((row) => ({ key: row.userId, text: row.displayName, href: '/workspace/members', meta: t(`dash.role.${row.role}` as Key) }))),
  workload: simple<{ people: { userId: string; name: string; estimated: { openTasks: number; overdue: number } }[] }>('/workload?weeks=2', '/workspace/intelligence/workload', (data, { t }) => data.people.map((row) => ({ key: row.userId, text: row.name, href: '/workspace/intelligence/workload', meta: t('dash.meta.load', { open: row.estimated.openTasks, overdue: row.estimated.overdue }), tone: row.estimated.overdue ? 'amber' : 'neutral' }))),
  workspaceStats: {
    path: () => '/intelligence/briefing', more: () => '/workspace/analytics',
    read: (data, { t }) => { const { summary } = data as { summary: { openTasks: number; overdueTasks: number; dueThisWeek: number; activeProjects: number; eventsThisWeek: number } }; return { figures: [{ label: t('dash.fig.openTasks'), value: summary.openTasks, href: '/workspace/tasks' }, { label: t('dash.fig.overdue'), value: summary.overdueTasks, href: '/workspace/tasks' }, { label: t('dash.fig.dueWeek'), value: summary.dueThisWeek, href: '/workspace/tasks' }, { label: t('dash.fig.projects'), value: summary.activeProjects, href: '/workspace/projects' }, { label: t('dash.fig.events'), value: summary.eventsThisWeek, href: '/workspace/calendar' }] }; },
  },
  decisions: {
    path: () => '/decisions/insights', more: () => '/workspace/decisions',
    read: (data) => { const insights = data as { reviewDue: { id: string; title: string }[]; conflicts: { a: string; aTitle: string; bTitle: string }[] }; return { rows: [...insights.reviewDue.map((row) => ({ key: row.id, text: row.title, href: `/workspace/decisions/${row.id}`, tone: 'amber' as const })), ...insights.conflicts.map((row) => ({ key: row.a + row.bTitle, text: `${row.aTitle} ≈ ${row.bTitle}`, href: `/workspace/decisions/${row.a}`, tone: 'red' as const }))] }; },
  },
  governance: simple<{ alerts: { key: string; title: string; severity: string; href: string }[] }>('/governance', '/workspace/settings/governance', (data) => data.alerts.map((row) => ({ key: row.key, text: row.title, href: row.href, tone: toned(row.severity) }))),
};
