'use client';

import { useAuth } from './use-token';
import { groupUpdates, type Update } from './inbox-groups';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent, type RefObject } from 'react';
import Link from 'next/link';
import { useT } from '../i18n';
import type { Key } from '../i18n/en';
import { useWorkspaceSession } from './workspace-shell';
import { TaskLabelFilter, TaskLabels } from './task-labels';
import { TaskBadges } from './task-badges';
import { Icon, type IconName } from './home-icons';
import { EmptyState, PageHeader, Panel, PillTabs, Pill, ShowMore, StatCard, StatRow, firstRows, moreRows } from './ui';
import { useExperienceContent } from './experience-context';
import { ago } from './relative-time';
import { connectionError, apiFetch } from './connection-error';
import { useFlip } from './motion/use-flip';
import { CountUp } from './motion/count-up';
import { Celebration } from './motion/celebration';
import { apiMessage } from './api-error';

type TaskRecord = {
  id: string;
  title: string;
  status: string;
  priority: string;
  labels: string[];
  dueAt: string | null;
  project: { id: string; name: string } | null;
  events: { id: string; title: string; startsAt: string }[];
  parent?: { id: string; title: string } | null;
  subtasks?: { id: string; status: string }[];
  recurrence?: 'DAILY' | 'WEEKLY' | 'MONTHLY' | null;
  assignee?: { id: string } | null;
};
type ProjectRecord = { id: string; name: string; status: string };
type OverviewGroup = { key: string; title?: string | null; count: number; items: TaskRecord[] };
type TaskOverview = { stats: { open: number; today: number; week: number; high: number }; labels: { label: string; taskCount: number }[]; focus: { id: string; title: string } | null; groups: OverviewGroup[] };

/** The screen right after a status change, before the server's fresh counts arrive: the row changes, leaves a list it no longer belongs in, or moves column. */
export function moveTask(overview: TaskOverview, taskId: string, status: string, { board, openOnly, completedOnly }: { board: boolean; openOnly: boolean; completedOnly: boolean }): TaskOverview {
  let moved: TaskRecord | undefined;
  const closed = status === 'COMPLETED' || status === 'CANCELLED';
  const groups = overview.groups.map((group) => {
    const item = group.items.find((entry) => entry.id === taskId); if (!item) return group;
    moved = { ...item, status };
    const stays = board ? group.key === status : !(openOnly && closed) && !(completedOnly && status !== 'COMPLETED');
    return stays ? { ...group, items: group.items.map((entry) => (entry.id === taskId ? moved! : entry)) } : { ...group, count: group.count - 1, items: group.items.filter((entry) => entry.id !== taskId) };
  });
  if (!board || !moved) return { ...overview, groups };
  return { ...overview, groups: groups.map((group) => (group.key === status && !group.items.some((entry) => entry.id === taskId) ? { ...group, count: group.count + 1, items: [moved!, ...group.items] } : group)) };
}

const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, '');
const taskStatuses: { value: string; label: Key }[] = [
  { value: 'TODO', label: 'status.todo' },
  { value: 'IN_PROGRESS', label: 'status.inProgress' },
  { value: 'IN_REVIEW', label: 'status.inReview' },
  { value: 'COMPLETED', label: 'status.completed' },
  { value: 'CANCELLED', label: 'status.cancelled' },
];
const entityKey = (type: string): Key | null => ({ PROJECT: 'entity.project', TASK: 'entity.task', TASK_COMMENT: 'entity.comment', TASK_CHECKLIST: 'entity.checklist', MILESTONE: 'entity.milestone', DOCUMENT: 'entity.document', KNOWLEDGE: 'entity.knowledge', FILE: 'entity.file', CHANNEL: 'entity.channel', WORKFLOW: 'entity.workflow', CALENDAR: 'entity.calendar', WORKSPACE: 'entity.workspace' } as Record<string, Key>)[type] ?? null;

function useWorkspaceProductivity() {
  const { getToken } = useAuth();
  const { workspace } = useWorkspaceSession();
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState('');
  const [error, setError] = useState('');

  const request = useCallback(async (path: string, options: RequestInit = {}) => {
    const token = await getToken();
    if (!token || !apiBase) throw connectionError(token);
    const response = await apiFetch(`${apiBase}${path}`, {
      ...options,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...options.headers },
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null) as { message?: string } | null;
      throw new Error(apiMessage(body, 'AVEN could not complete that request.'));
    }
    return response.json();
  }, [getToken]);

  const reload = useCallback(async () => {
    const [taskRows, projectRows] = await Promise.all([
      request(`/workspaces/${workspace.id}/tasks?open=true&view=summary`), // the Inbox works on open tasks only; the task page loads the rest
      request(`/workspaces/${workspace.id}/projects`),
    ]) as [TaskRecord[], ProjectRecord[]];
    setTasks(taskRows);
    setProjects(projectRows);
  }, [request, workspace.id]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try { await reload(); }
      catch (reason) { if (!cancelled) setError(reason instanceof Error ? reason.message : 'Could not load your workspace.'); }
      finally { if (!cancelled) setLoading(false); }
    })();
    return () => { cancelled = true; };
  }, [reload]);

  // After changes, refresh once in the background (a repeating task's next occurrence, automations): never before the row has changed.
  const refreshTimer = useRef<number | undefined>(undefined);
  const refreshSoon = useCallback(() => { window.clearTimeout(refreshTimer.current); refreshTimer.current = window.setTimeout(() => { void reload().catch(() => undefined); }, 2000); }, [reload]);
  useEffect(() => () => window.clearTimeout(refreshTimer.current), []);
  const tasksNow = useRef(tasks); useEffect(() => { tasksNow.current = tasks; }, [tasks]);

  /** Changes the row at once, then saves; if saving fails the row goes back and the reason is shown. */
  const updateStatus = useCallback(async (taskId: string, status: string) => {
    const before = tasksNow.current.find((task) => task.id === taskId)?.status;
    setSavingId(taskId); setError('');
    setTasks((current) => current.map((task) => (task.id === taskId ? { ...task, status } : task)));
    try {
      await request(`/workspaces/${workspace.id}/tasks/${taskId}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      refreshSoon();
    } catch (reason) {
      if (before) setTasks((current) => current.map((task) => (task.id === taskId ? { ...task, status: before } : task)));
      setError(reason instanceof Error ? reason.message : 'Could not update this task.');
    } finally { setSavingId(''); }
  }, [refreshSoon, request, workspace.id]);


  return { tasks, projects, loading, savingId, error, updateStatus };
}

/** One line to add a task: type, optionally pick a due date or project, press Enter. Focus stays put so several can be added in a row. */
function QuickAddTask({ projects, onCreate, inputRef }: { projects: ProjectRecord[]; onCreate: (fields: { title: string; dueAt: string | null; projectId: string | null }) => Promise<TaskRecord>; inputRef: RefObject<HTMLInputElement | null> }) {
  const t = useT();
  const [title, setTitle] = useState(''); const [due, setDue] = useState(''); const [projectId, setProjectId] = useState('');
  const [busy, setBusy] = useState(false); const [notice, setNotice] = useState(''); const [problem, setProblem] = useState('');
  const sending = useRef(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); const clean = title.trim(); if (!clean || sending.current) return;
    sending.current = true; setBusy(true); setProblem(''); setNotice('');
    try {
      await onCreate({ title: clean, dueAt: due ? `${due}T12:00:00.000Z` : null, projectId: projectId || null });
      setTitle(''); setDue(''); setNotice(t('tasks.add.done', { title: clean })); inputRef.current?.focus();
    } catch (reason) { setProblem(reason instanceof Error ? reason.message : t('tasks.add.failed')); }
    finally { sending.current = false; setBusy(false); }
  }
  return <form className="task-quickadd" onSubmit={(event) => void submit(event)} aria-label={t('tasks.add.label')}>
    <Icon name="plus" size={18} />
    <label className="visually-hidden" htmlFor="quick-add-task">{t('tasks.add.label')}</label>
    <input ref={inputRef} id="quick-add-task" className="task-quickadd__title" value={title} maxLength={200} placeholder={t('tasks.add.placeholder')} onChange={(event) => setTitle(event.target.value)} />
    <label className="task-quickadd__field"><span className="visually-hidden">{t('tasks.add.due')}</span><input type="date" value={due} onChange={(event) => setDue(event.target.value)} aria-label={t('tasks.add.due')} /></label>
    <label className="task-quickadd__field"><span className="visually-hidden">{t('tasks.add.project')}</span><select value={projectId} onChange={(event) => setProjectId(event.target.value)} aria-label={t('tasks.add.project')}><option value="">{t('tasks.add.noProject')}</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label>
    <button type="submit" className="rd-btn rd-btn--small" disabled={!title.trim() || busy} aria-busy={busy}>{busy ? t('tasks.add.adding') : t('tasks.add.submit')}</button>
    <p className="task-quickadd__status" role="status">{problem ? '' : notice}</p>
    {problem && <p className="task-quickadd__problem" role="alert">{problem}</p>}
  </form>;
}

const labelColours = ['#d9776a', '#7fa36f', '#7c78c8', '#d9a24f', '#5f9bc4', '#b07aa6'];
const labelColour = (label: string) => { let hash = 0; for (const char of label) hash = (hash * 31 + char.charCodeAt(0)) >>> 0; return labelColours[hash % labelColours.length]; };
const priorityTone = (priority: string) => (priority === 'URGENT' || priority === 'HIGH' ? 'red' : priority === 'MEDIUM' ? 'amber' : 'green') as 'red' | 'amber' | 'green';

type TaskGroupBy = 'DUE' | 'PROJECT' | 'PRIORITY' | 'STATUS';
const TASK_VIEW_KEY = 'aven:my-tasks-view';
const readTaskView = (): 'LIST' | 'BOARD' => { try { return window.localStorage.getItem(TASK_VIEW_KEY) === 'BOARD' ? 'BOARD' : 'LIST'; } catch { return 'LIST'; } };
const subscribeStorage = (notify: () => void) => { window.addEventListener('storage', notify); return () => window.removeEventListener('storage', notify); };
const boardColumns = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'COMPLETED'] as const;

/** My Tasks as status columns. Drag a card to another column, or use its status menu (keyboard and touch). */
export function MyTaskBoard({ tasks, counts, onMore, savingId, onStatus, freshId }: { freshId?: string; tasks: TaskRecord[]; counts?: Record<string, number>; onMore?: (column: string) => void; savingId: string | null; onStatus: (id: string, status: string) => void }) {
  const t = useT();
  const [over, setOver] = useState('');
  const [limits, setLimits] = useState<Record<string, number>>({});
  const statusLabel = (value: string) => t(taskStatuses.find((status) => status.value === value)?.label ?? 'status.todo');
  const board = useRef<HTMLDivElement>(null);
  useFlip(board, tasks.map((task) => `${task.id}:${task.status}`).join());
  return <div ref={board} className="pw-board task-board">{boardColumns.map((column) => {
    const cards = tasks.filter((task) => task.status === column);
    // With `onMore` the cards are already one page from the server and `counts` holds each column's full count.
    const total = counts?.[column] ?? cards.length;
    const shown = onMore ? cards.length : limits[column] ?? firstRows;
    return <section key={column} className={`pw-column${over === column ? ' is-over' : ''}`} aria-label={t('pj.columnAria', { title: statusLabel(column), n: total })}
      onDragOver={(event) => { event.preventDefault(); setOver(column); }} onDragLeave={() => setOver((current) => (current === column ? '' : current))}
      onDrop={(event) => { event.preventDefault(); setOver(''); const id = event.dataTransfer.getData('text/plain'); const task = tasks.find((row) => row.id === id); if (task && task.status !== column) onStatus(id, column); }}>
      <h3><span>{statusLabel(column)}</span><b>{total}</b></h3>
      <div className="pw-column__cards">{total === 0 ? <p className="task-board__empty">{t('tasks.boardEmpty')}</p> : cards.slice(0, shown).map((task) => <article key={task.id} data-flip-key={task.id} className={`pw-task${task.id === freshId ? ' mo-enter' : ''}`} draggable onDragStart={(event) => event.dataTransfer.setData('text/plain', task.id)}>
        <Link href={`/workspace/tasks/${task.id}`} prefetch={false} className="pw-task__title">{task.title}</Link>
        <TaskBadges task={task} />
        {task.labels.length > 0 && <TaskLabels labels={task.labels} compact />}
        <div className="pw-task__foot">
          <Pill tone={priorityTone(task.priority)}><i className="rd-dot" />{t(`prio.${task.priority.toLowerCase()}` as Key).replace(/^./, (c) => c.toLocaleUpperCase())}</Pill>
          {task.dueAt && <time className="rd-due" dateTime={task.dueAt}><Icon name="calendar" size={14} />{new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' }).format(new Date(`${task.dueAt.slice(0, 10)}T12:00:00`))}</time>}
          <select className="pw-select-sm" value={task.status} disabled={savingId === task.id} aria-label={t('tasks.statusFor', { title: task.title })} onChange={(event) => onStatus(task.id, event.target.value)}>{taskStatuses.map((status) => <option key={status.value} value={status.value}>{t(status.label)}</option>)}</select>
        </div>
        {task.project && <Link className="rd-projectpill" prefetch={false} href={`/workspace/projects/${task.project.id}`}><Icon name="layers" size={15} />{task.project.name}</Link>}
      </article>)}
        {total > shown && <ShowMore label={t('list.showMore', { n: Math.min(total - shown, moreRows), total: total - shown })} onClick={() => (onMore ? onMore(column) : setLimits((current) => ({ ...current, [column]: shown + moreRows })))} />}</div>
    </section>;
  })}</div>;
}

export function MyTasksWorkspace() {
  const t = useT();
  const own = useExperienceContent('empty.tasks');
  const { workspace } = useWorkspaceSession();
  const { getToken } = useAuth();
  const quickAdd = useRef<HTMLInputElement>(null);
  // Completing a task from the list hides it at once, so say so and offer to bring it back.
  const [justDone, setJustDone] = useState<{ id: string; title: string } | null>(null);
  useEffect(() => { if (!justDone) return; const timer = window.setTimeout(() => setJustDone(null), 8000); return () => window.clearTimeout(timer); }, [justDone]);
  // Set only once the server has accepted a completion; `freshId` marks the task just added.
  const [celebrate, setCelebrate] = useState(false);
  const [freshId, setFreshId] = useState('');
  useEffect(() => { if (!freshId) return; const timer = window.setTimeout(() => setFreshId(''), 4000); return () => window.clearTimeout(timer); }, [freshId]);
  const groupList = useRef<HTMLDivElement>(null);
  const toggleDone = (task: TaskRecord, done: boolean) => { void updateStatus(task.id, done ? 'COMPLETED' : 'TODO'); setJustDone(done && filter === 'OPEN' ? { id: task.id, title: task.title } : null); };
  const [filter, setFilter] = useState('OPEN');
  const [tab, setTab] = useState<'ALL' | 'MINE'>('ALL');
  const [collapsedGroups, setCollapsedGroups] = useState<string[]>([]);
  const [groupBy, setGroupBy] = useState<TaskGroupBy>('DUE');
  const [projectFilter, setProjectFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [query, setQuery] = useState('');
  // The summary counts double as one-tap filters: due today, this week, high priority.
  const [quick, setQuick] = useState<'' | 'TODAY' | 'WEEK' | 'HIGH'>('');
  const storedView = useSyncExternalStore(subscribeStorage, readTaskView, () => 'LIST' as const);
  const [chosenView, setChosenView] = useState<'LIST' | 'BOARD' | null>(null);
  const view = chosenView ?? storedView;
  const setView = (next: 'LIST' | 'BOARD') => { setChosenView(next); try { window.localStorage.setItem(TASK_VIEW_KEY, next); } catch { /* the choice just isn't remembered */ } };
  const urlLabel = useSyncExternalStore(
    (notify) => { window.addEventListener('popstate', notify); return () => window.removeEventListener('popstate', notify); },
    () => new URLSearchParams(window.location.search).get('label')?.trim().toLocaleLowerCase() ?? '',
    () => '',
  );
  const [selectedLabel, setSelectedLabel] = useState<string | null>(null);
  const labelFilter = selectedLabel ?? urlLabel;
  // The search is sent a moment after typing stops, not on every key.
  const [searchFor, setSearchFor] = useState('');
  useEffect(() => { const timer = window.setTimeout(() => setSearchFor(query.trim()), 250); return () => window.clearTimeout(timer); }, [query]);
  const todayKey = localDayKey(new Date());
  const weekEnd = new Date(); weekEnd.setHours(12, 0, 0, 0); weekEnd.setDate(weekEnd.getDate() + 7);
  const weekEndKey = localDayKey(weekEnd);

  // Counts, labels, the next task and each group's first rows come from the server (GET /tasks/overview): the workspace's tasks never all reach the browser.
  const request = useCallback(async (path: string, options: RequestInit = {}) => {
    const token = await getToken();
    if (!token || !apiBase) throw connectionError(token);
    const response = await apiFetch(`${apiBase}/workspaces/${workspace.id}${path}`, { ...options, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...options.headers } });
    if (!response.ok) { const body = await response.json().catch(() => null) as { message?: string } | null; throw new Error(apiMessage(body, 'AVEN could not complete that request.')); }
    return response.json();
  }, [getToken, workspace.id]);
  const [overview, setOverview] = useState<(TaskOverview & { board: boolean }) | null>(null);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [error, setError] = useState('');
  const [savingId, setSavingId] = useState('');
  const params = (() => { // a plain string, so effects compare it by value
    const search = new URLSearchParams({ today: todayKey, weekEnd: weekEndKey, groupBy, status: filter });
    if (view === 'BOARD') search.set('board', 'true');
    if (tab === 'MINE') search.set('mine', 'true');
    if (projectFilter) search.set('projectId', projectFilter);
    if (priorityFilter) search.set('priority', priorityFilter);
    if (labelFilter) search.set('label', labelFilter);
    if (searchFor) search.set('q', searchFor);
    if (quick) search.set('quick', quick);
    return search.toString();
  })();
  const latest = useRef(0); // only the newest answer is shown when filters change quickly
  const load = useCallback(async () => {
    const ticket = ++latest.current;
    try {
      const next = await request(`/tasks/overview?${params}`) as TaskOverview;
      if (ticket === latest.current) { setOverview({ ...next, board: params.includes('board=true') }); setError(''); }
    } catch (reason) { if (ticket === latest.current) setError(reason instanceof Error ? reason.message : 'Could not load your tasks.'); }
  }, [params, request]);
  useEffect(() => { void (async () => { await load(); })(); }, [load]);
  useEffect(() => { void request('/projects').then((rows: ProjectRecord[]) => setProjects(rows)).catch(() => undefined); }, [request]);

  /** Changes the row at once, then saves and refreshes the counts; if saving fails the refresh puts it back and the reason is shown. */
  const updateStatus = useCallback(async (taskId: string, status: string) => {
    setSavingId(taskId); setError(''); setCelebrate(false);
    let failure = '';
    setOverview((current) => current && { ...moveTask(current, taskId, status, { board: current.board, openOnly: !!quick || filter === 'OPEN', completedOnly: !quick && filter === 'COMPLETED' }), board: current.board });
    try { await request(`/tasks/${taskId}`, { method: 'PATCH', body: JSON.stringify({ status }) }); setCelebrate(status === 'COMPLETED'); }
    catch (reason) { failure = reason instanceof Error ? reason.message : 'Could not update this task.'; setError(failure); }
    finally { setSavingId(''); void load().then(() => { if (failure) setError(failure); }); } // the reload puts the row back and clears errors, so say it again
  }, [filter, load, quick, request]);

  /** Creates a task from the quick-add row. A project is optional: a task can live on its own in My Tasks. */
  const createTask = useCallback(async (fields: { title: string; dueAt: string | null; projectId: string | null }) => {
    setError('');
    const created = await request('/tasks', { method: 'POST', body: JSON.stringify({ title: fields.title, ...(fields.dueAt ? { dueAt: fields.dueAt } : {}), ...(fields.projectId ? { projectId: fields.projectId } : {}) }) }) as TaskRecord;
    setFreshId(created.id);
    void load();
    return created;
  }, [load, request]);

  /** The next rows of one group, after those already shown. */
  const showMore = useCallback(async (key: string) => {
    const group = overview?.groups.find((entry) => entry.key === key); if (!group) return;
    try {
      const { items } = await request(`/tasks/overview/group?${params}&group=${encodeURIComponent(key)}&skip=${group.items.length}&limit=${moreRows}`) as { items: TaskRecord[] };
      setOverview((current) => current && { ...current, groups: current.groups.map((entry) => (entry.key === key ? { ...entry, items: [...entry.items, ...items.filter((item) => !entry.items.some((shown) => shown.id === item.id))] } : entry)) });
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load more tasks.'); }
  }, [overview, params, request]);

  const loading = overview === null || overview.board !== (view === 'BOARD');
  const stats = overview?.stats ?? { open: 0, today: 0, week: 0, high: 0 };
  const allLabels = (overview?.labels ?? []).map((row) => row.label);
  const labelCounts = (overview?.labels ?? []).map((row) => ({ label: row.label, count: row.taskCount }));
  const focusTask = overview?.focus ?? null;
  const dayOf = (task: TaskRecord) => task.dueAt?.slice(0, 10) ?? null;
  const activeFilters = (filter !== 'OPEN' ? 1 : 0) + (projectFilter ? 1 : 0) + (priorityFilter ? 1 : 0) + (labelFilter ? 1 : 0) + (groupBy !== 'DUE' ? 1 : 0);
  const clearFilters = () => { setFilter('OPEN'); setProjectFilter(''); setPriorityFilter(''); setSelectedLabel(''); setGroupBy('DUE'); setQuick(''); setQuery(''); };
  const dueTitles: Record<string, Key> = { 1: 'tasks.gr.overdue', 2: 'tasks.gr.today', 3: 'tasks.gr.week', 4: 'tasks.gr.upcoming', 5: 'tasks.gr.nodate' };
  const groupTitle = (group: OverviewGroup) => groupBy === 'DUE' ? t(dueTitles[group.key] ?? 'tasks.gr.nodate')
    : groupBy === 'PROJECT' ? (group.key === '_' ? t('tasks.gr.noproject') : group.title ?? group.items[0]?.project?.name ?? '')
      : groupBy === 'PRIORITY' ? t(`prio.${group.key.toLowerCase()}` as Key).replace(/^./, (c) => c.toLocaleUpperCase())
        : t(taskStatuses.find((status) => status.value === group.key)?.label ?? 'status.todo');
  const groups = loading || overview.board ? [] : overview.groups.map((group) => ({ ...group, title: groupTitle(group) }));
  const boardTasks = !loading && overview.board ? overview.groups.flatMap((group) => group.items) : [];
  const boardCounts = Object.fromEntries((!loading && overview.board ? overview.groups : []).map((group) => [group.key, group.count]));
  useFlip(groupList, groups.map((group) => `${group.key}${collapsedGroups.includes(group.key) ? '-' : ':'}${group.items.map((task) => task.id).join()}`).join('|'));
  const dateOf = (value: string) => new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(`${value.slice(0, 10)}T12:00:00`));

  return (
    <div className="workspace-section-page task-list-page">
      <PageHeader eyebrow={t('tasks.eyebrow')} title={t('nav.tasks')} description={t('tasks.desc')} />
      {error && <p className="productivity-error" role="alert">{error}</p>}
      <div className={view === 'BOARD' ? 'rd-grid' : 'rd-grid rd-grid--aside'}>
        <div>
          <section className="task-list-panel rd-panel" aria-labelledby="my-tasks-title">
            <h2 id="my-tasks-title" className="visually-hidden">{t('tasks.all')}</h2>
            <div className="task-summary" role="group" aria-label={t('tasks.quickFilters')}>
              {([['', stats.open, 'tasks.s.open'], ['TODAY', stats.today, 'tasks.s.today'], ['WEEK', stats.week, 'tasks.s.week'], ['HIGH', stats.high, 'tasks.s.high']] as const).map(([key, count, label]) => <button key={key || 'open'} type="button" aria-pressed={quick === key} className={`task-summary__chip${quick === key ? ' is-active' : ''}${key === 'HIGH' && count > 0 ? ' is-alert' : ''}`} onClick={() => setQuick(key)}><strong>{loading ? '—' : <CountUp value={count} />}</strong>{t(label)}</button>)}
            </div>
            <div className="rd-listbar task-toolbar">
              <PillTabs label={t('tasks.tabsAria')} value={tab} onChange={setTab} items={[{ key: 'ALL', label: t('tasks.tab.all') }, { key: 'MINE', label: t('tasks.tab.mine') }]} />
              <div className="rd-search task-toolbar__search"><Icon name="search" size={18} /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('tasks.search')} aria-label={t('tasks.search')} /></div>
              <div className="rd-listbar__tools">
                <details className="task-filters">
                  <summary className="rd-btn rd-btn--soft rd-btn--small"><Icon name="filter" size={16} />{t('tasks.filters')}{activeFilters > 0 && <span className="task-filters__count">{activeFilters}</span>}</summary>
                  <div className="task-filters__panel">
                    <label className="rd-inline">{t('tasks.f.status')}<select className="rd-select" value={filter} disabled={view === 'BOARD' || !!quick} onChange={(event) => setFilter(event.target.value)}><option value="OPEN">{t('tasks.f.open')}</option><option value="ALL">{t('tasks.f.all')}</option><option value="COMPLETED">{t('tasks.f.completed')}</option></select></label>
                    <label className="rd-inline">{t('tasks.f.project')}<select className="rd-select" value={projectFilter} onChange={(event) => setProjectFilter(event.target.value)}><option value="">{t('tasks.allProjects')}</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label>
                    <label className="rd-inline">{t('tasks.f.priority')}<select className="rd-select" value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value)}><option value="">{t('tasks.allPriorities')}</option>{['URGENT', 'HIGH', 'MEDIUM', 'LOW'].map((value) => <option key={value} value={value}>{t(`prio.${value.toLowerCase()}` as Key).replace(/^./, (c) => c.toLocaleUpperCase())}</option>)}</select></label>
                    <TaskLabelFilter labels={allLabels} value={labelFilter} onChange={setSelectedLabel} />
                    <label className="rd-inline">{t('tasks.groupBy')}<select className="rd-select" value={groupBy} disabled={view === 'BOARD'} onChange={(event) => setGroupBy(event.target.value as TaskGroupBy)}><option value="DUE">{t('tasks.g.due')}</option><option value="PROJECT">{t('tasks.g.project')}</option><option value="PRIORITY">{t('tasks.g.priority')}</option><option value="STATUS">{t('tasks.g.status')}</option></select></label>
                    {(activeFilters > 0 || quick || query) && <button type="button" className="rd-btn rd-btn--soft rd-btn--small" onClick={clearFilters}>{t('tasks.clearFilters')}</button>}
                  </div>
                </details>
                <div className="rd-viewswitch" role="group" aria-label={t('tasks.views')}>
                  <button type="button" className={view === 'LIST' ? 'is-active' : ''} aria-pressed={view === 'LIST'} aria-label={t('tasks.v.list')} title={t('tasks.v.list')} onClick={() => setView('LIST')}><Icon name="list" size={18} /></button>
                  <button type="button" className={view === 'BOARD' ? 'is-active' : ''} aria-pressed={view === 'BOARD'} aria-label={t('tasks.v.board')} title={t('tasks.v.board')} onClick={() => setView('BOARD')}><Icon name="columns" size={18} /></button>
                </div>
              </div>
            </div>
            <QuickAddTask projects={projects} onCreate={createTask} inputRef={quickAdd} />
            <p className="task-undo" role="status">{justDone && <>{t('tasks.doneNotice', { title: justDone.title })} <button type="button" onClick={() => { void updateStatus(justDone.id, 'TODO'); setJustDone(null); }}>{t('tasks.undo')}</button></>}</p>
            <span className="task-celebrate"><Celebration when={celebrate} /></span>
            {loading ? <p className="productivity-message">{t('tasks.loading')}</p> : view === 'BOARD' ? <MyTaskBoard freshId={freshId} tasks={boardTasks} counts={boardCounts} onMore={(column) => void showMore(column)} savingId={savingId} onStatus={(id, status) => void updateStatus(id, status)} /> : groups.length === 0 ? (
              (activeFilters > 0 && filter !== 'COMPLETED') || quick || query.trim() || tab === 'MINE'
                ? <EmptyState art="search" title={t('tasks.noMatch')} text={t('tasks.noMatchHint')}><button type="button" className="rd-btn rd-btn--soft" onClick={() => { clearFilters(); setTab('ALL'); }}>{t('tasks.clearFilters')}</button></EmptyState>
                : <EmptyState art="check" title={filter === 'COMPLETED' ? t('tasks.emptyDone') : own?.title ?? t('tasks.emptyClear')} text={filter === 'COMPLETED' ? t('tasks.emptyDoneHint') : own?.body ?? t('tasks.emptyClearHint')}><button type="button" className="rd-btn rd-btn--soft" onClick={() => quickAdd.current?.focus()}>{t('tasks.add.label')}</button><Link className="rd-btn rd-btn--soft" href="/workspace/projects">{t('tasks.openProjects')} <span aria-hidden="true">→</span></Link></EmptyState>
            ) : (
              <div ref={groupList} className="rd-groups">{groups.map((group) => <section key={group.key} className={`rd-group${collapsedGroups.includes(group.key) ? ' is-collapsed' : ''}`}><h3><button type="button" className="rd-group__toggle" aria-expanded={!collapsedGroups.includes(group.key)} onClick={() => setCollapsedGroups((current) => (current.includes(group.key) ? current.filter((key) => key !== group.key) : [...current, group.key]))}><Icon name="chevron" size={18} />{group.title}<span>{group.count}</span></button></h3>
                {!collapsedGroups.includes(group.key) && group.items.map((task) => <article data-flip-key={task.id} className={`rd-taskrow${task.id === freshId ? ' mo-enter' : ''}${dayOf(task) && dayOf(task)! < todayKey && task.status !== 'COMPLETED' ? ' is-overdue' : ''}${task.status === 'COMPLETED' ? ' is-done' : ''}`} key={task.id}>
                  <input type="checkbox" className="rd-check" checked={task.status === 'COMPLETED'} disabled={savingId === task.id} aria-label={t('tasks.markDone', { title: task.title })} onChange={(event) => toggleDone(task, event.target.checked)} />
                  <div className="rd-taskrow__main"><h4><Link href={`/workspace/tasks/${task.id}`} prefetch={false}>{task.title}</Link><TaskBadges task={task} /></h4><TaskLabels labels={task.labels} compact />{task.events.length > 0 && <small>{task.events.length === 1 ? t('tasks.scheduled') : t('tasks.events', { n: task.events.length })}</small>}</div>
                  {task.project ? <Link className="rd-projectpill" prefetch={false} href={`/workspace/projects/${task.project.id}`}><Icon name="layers" size={15} />{task.project.name}</Link> : <span />}
                  <Pill tone={priorityTone(task.priority)}><i className="rd-dot" />{t(`prio.${task.priority.toLowerCase()}` as Key).replace(/^./, (c) => c.toLocaleUpperCase())}</Pill>
                  <span className="rd-due">{task.dueAt ? <time dateTime={task.dueAt}><Icon name="calendar" size={16} />{dayOf(task) === todayKey ? t('tasks.gr.today') : dateOf(task.dueAt)}</time> : <span className="rd-due--none">—</span>}</span>
                  <details className="rd-menu"><summary className="rd-iconbtn" aria-label={t('tasks.rowActions', { title: task.title })}><Icon name="more" size={20} /></summary>
                    <div className="rd-menu__list"><Link href={`/workspace/tasks/${task.id}`} prefetch={false}><Icon name="arrow" size={16} />{t('tasks.openTask')}</Link>
                      <label className="rd-menu__field">{t('tasks.changeStatus')}<select value={task.status} disabled={savingId === task.id} aria-label={t('tasks.statusFor', { title: task.title })} onChange={(event) => void updateStatus(task.id, event.target.value)}>{taskStatuses.map((status) => <option key={status.value} value={status.value}>{t(status.label)}</option>)}</select></label></div></details>
                </article>)}
                {!collapsedGroups.includes(group.key) && group.items.length < group.count && <ShowMore label={t('list.showMore', { n: Math.min(group.count - group.items.length, moreRows), total: group.count - group.items.length })} onClick={() => void showMore(group.key)} />}
              </section>)}</div>
            )}
          </section>
        </div>
        {view === 'LIST' && <aside className="rd-rail" aria-label={t('tasks.quick')}>
          <Panel icon="sparkle" title={t('tasks.focus')} subtitle={t('tasks.focusHint')} id="focus" className="rd-rail__card">
            {focusTask ? <><Link className="rd-btn rd-btn--block" href={`/workspace/tasks/${focusTask.id}`}><Icon name="play" size={18} />{t('tasks.focusMode')}</Link><p className="rd-rail__note">{t('tasks.focusNext', { title: focusTask.title })}</p></> : <p className="rd-rail__note">{t('tasks.focusNone')}</p>}
          </Panel>
          <Panel icon="tag" title={t('tasks.myLabels')} id="mylabels" className="rd-rail__card" actions={<Link className="rd-iconbtn" href="/workspace/labels" aria-label={t('tasks.addLabel')}><Icon name="plus" size={20} /></Link>}>
            {labelCounts.length === 0 ? <p className="rd-rail__note">{t('tasks.noLabels')}</p> : <ul className="rd-labellist">{labelCounts.map(({ label, count }) => <li key={label}><button type="button" aria-pressed={labelFilter === label} className={labelFilter === label ? 'is-active' : ''} onClick={() => setSelectedLabel(labelFilter === label ? '' : label)}><i style={{ background: labelColour(label) }} />{label}<small>{count}</small></button></li>)}</ul>}
          </Panel>
          <Panel icon="bolt" title={t('tasks.quick')} id="quick" className="rd-rail__card">
            <div className="rd-quick"><button type="button" className="rd-btn rd-btn--soft" onClick={() => { quickAdd.current?.focus(); quickAdd.current?.scrollIntoView({ block: 'center' }); }}><Icon name="plus" size={18} />{t('tasks.q.new')}</button><Link className="rd-btn rd-btn--soft" href="/workspace/calendar"><Icon name="calendar" size={18} />{t('tasks.q.schedule')}</Link><Link className="rd-btn rd-btn--soft" href="/workspace/projects"><Icon name="arrow" size={18} />{t('tasks.q.template')}</Link></div>
          </Panel>
        </aside>}
      </div>
    </div>
  );
}

type InboxTab = 'ALL' | 'MENTIONS' | 'ASSIGNMENTS' | 'PROJECTS' | 'SYSTEM';
type InboxFilter = 'ATTENTION' | 'OVERDUE' | 'DUE_SOON' | 'HIGH_PRIORITY' | 'ALL_OPEN';

function localDayKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function InboxWorkspace() {
  const [nowMs] = useState(() => Date.now());
  const t = useT();
  const { tasks, projects, loading, savingId, error, updateStatus } = useWorkspaceProductivity();
  const { getToken } = useAuth();
  const { workspace } = useWorkspaceSession();
  const [updates, setUpdates] = useState<Update[]>([]);
  const [updatesError, setUpdatesError] = useState('');
  const [updatesBusy, setUpdatesBusy] = useState(false);
  const [filter, setFilter] = useState<InboxFilter>('ATTENTION');
  const [taskLimit, setTaskLimit] = useState(firstRows);
  const [tab, setTab] = useState<InboxTab>('ALL');
  const [labelFilter, setLabelFilter] = useState('');
  const allLabels = useMemo(() => [...new Set(tasks.flatMap((task) => task.labels))].sort(), [tasks]);
  const todayKey = localDayKey(new Date());
  const weekEnd = new Date(); weekEnd.setHours(12, 0, 0, 0); weekEnd.setDate(weekEnd.getDate() + 7);
  const weekEndKey = localDayKey(weekEnd);
  const openTasks = tasks.filter((task) => task.status !== 'COMPLETED' && task.status !== 'CANCELLED');
  const overdueTasks = openTasks.filter((task) => task.dueAt && task.dueAt.slice(0, 10) < todayKey);
  const dueSoonTasks = openTasks.filter((task) => task.dueAt && task.dueAt.slice(0, 10) >= todayKey && task.dueAt.slice(0, 10) <= weekEndKey);
  const highPriorityTasks = openTasks.filter((task) => task.priority === 'HIGH' || task.priority === 'URGENT');
  const attentionTasks = openTasks.filter((task) => overdueTasks.includes(task) || dueSoonTasks.includes(task) || highPriorityTasks.includes(task));
  const filteredTasks = (filter === 'OVERDUE' ? overdueTasks : filter === 'DUE_SOON' ? dueSoonTasks : filter === 'HIGH_PRIORITY' ? highPriorityTasks : filter === 'ALL_OPEN' ? openTasks : attentionTasks)
    .slice().sort((a, b) => {
      const dateA = a.dueAt?.slice(0, 10) ?? '9999-12-31'; const dateB = b.dueAt?.slice(0, 10) ?? '9999-12-31';
      if (dateA !== dateB) return dateA.localeCompare(dateB);
      const rank: Record<string, number> = { URGENT: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
      return (rank[a.priority] ?? 4) - (rank[b.priority] ?? 4);
    });
  const visibleFilteredTasks = labelFilter ? filteredTasks.filter((task) => task.labels.includes(labelFilter)) : filteredTasks;
  const filters: { key: InboxFilter; label: string; count: number }[] = [
    { key: 'ATTENTION', label: t('inbox.f.attention'), count: attentionTasks.length },
    { key: 'OVERDUE', label: t('inbox.f.overdue'), count: overdueTasks.length },
    { key: 'DUE_SOON', label: t('inbox.f.dueSoon'), count: dueSoonTasks.length },
    { key: 'HIGH_PRIORITY', label: t('inbox.f.highPriority'), count: highPriorityTasks.length },
    { key: 'ALL_OPEN', label: t('inbox.f.allOpen'), count: openTasks.length },
  ];

  const fetchUpdates = useCallback(async () => {
    const token = await getToken();
    if (!token || !apiBase) throw connectionError(token);
    const response = await apiFetch(`${apiBase}/workspaces/${workspace.id}/activity/inbox`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
    if (!response.ok) throw new Error('Could not load workspace updates.');
    return response.json();
  }, [getToken, workspace.id]);

  const reloadUpdates = useCallback(async () => setUpdates(await fetchUpdates()), [fetchUpdates]);

  useEffect(() => {
    let cancelled = false;
    void fetchUpdates().then((rows) => { if (!cancelled) setUpdates(rows); }).catch((reason) => { if (!cancelled) setUpdatesError(reason instanceof Error ? reason.message : 'Could not load workspace updates.'); });
    return () => { cancelled = true; };
  }, [fetchUpdates]);

  async function updateReadState(activityIds: string[], read: boolean) {
    setUpdatesBusy(true); setUpdatesError('');
    try {
      const token = await getToken();
      const responses = await Promise.all(activityIds.map((activityId) => apiFetch(`${apiBase}/workspaces/${workspace.id}/activity/${activityId}/read`, { method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ read }) })));
      if (responses.some((response) => !response.ok)) throw new Error('Could not update this notification.');
      await reloadUpdates();
    } catch (reason) { setUpdatesError(reason instanceof Error ? reason.message : 'Could not update this notification.'); }
    finally { setUpdatesBusy(false); }
  }

  async function markAllUpdatesRead() {
    setUpdatesBusy(true); setUpdatesError('');
    try {
      const token = await getToken();
      const response = await apiFetch(`${apiBase}/workspaces/${workspace.id}/activity/read-all`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) throw new Error('Could not mark updates as read.');
      await reloadUpdates();
    } catch (reason) { setUpdatesError(reason instanceof Error ? reason.message : 'Could not mark updates as read.'); }
    finally { setUpdatesBusy(false); }
  }

  async function dismissUpdate(activityIds: string[]) {
    setUpdatesBusy(true); setUpdatesError('');
    try {
      const token = await getToken();
      const responses = await Promise.all(activityIds.map((activityId) => apiFetch(`${apiBase}/workspaces/${workspace.id}/activity/${activityId}/dismiss`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } })));
      if (responses.some((response) => !response.ok)) throw new Error('Could not dismiss this notification.');
      await reloadUpdates();
    } catch (reason) { setUpdatesError(reason instanceof Error ? reason.message : 'Could not dismiss this notification.'); }
    finally { setUpdatesBusy(false); }
  }

  const unreadUpdates = updates.filter((entry) => !entry.isRead).length;
  const updateGroups = groupUpdates(updates);
  const updateLinks: Record<string, string> = { PROJECT: '/workspace/projects', TASK: '/workspace/tasks', TASK_COMMENT: '/workspace/tasks', TASK_CHECKLIST: '/workspace/tasks', MILESTONE: '/workspace/projects', DOCUMENT: '/workspace/documents', KNOWLEDGE: '/workspace/knowledge', FILE: '/workspace/files', CHANNEL: '/workspace/messages', WORKFLOW: '/workspace/automations', CALENDAR: '/workspace/calendar', WORKSPACE: '/workspace/settings' };

  const entityLabel = (type: string) => { const key = entityKey(type); return key ? t(key) : type.toLowerCase(); };
  const names = (actors: string[]) => actors.length === 2 ? t('actor.and', { a: actors[0], b: actors[1] }) : actors.length <= 1 ? actors[0] ?? '' : t(actors.length === 3 ? 'actor.othersOne' : 'actor.othersMany', { a: actors[0], b: actors[1], n: actors.length - 2 });

  function dueLabel(dueAt: string | null) {
    if (!dueAt) return t('due.none');
    const dateKey = dueAt.slice(0, 10);
    if (dateKey < todayKey) return t('due.overdue', { date: new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(`${dateKey}T12:00:00`)) });
    if (dateKey === todayKey) return t('due.today');
    return t('tasks.due', { date: new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(`${dateKey}T12:00:00`)) });
  }

  const entityIcons: Record<string, IconName> = { PROJECT: 'layers', MILESTONE: 'flag', TASK: 'tasks', TASK_COMMENT: 'chat', TASK_CHECKLIST: 'tasks', DOCUMENT: 'doc', KNOWLEDGE: 'doc', FILE: 'attach', CHANNEL: 'chat', WORKFLOW: 'bolt', CALENDAR: 'calendar', WORKSPACE: 'users' };
  const kindOf = (entry: Update): InboxTab => /mention/i.test(entry.message) ? 'MENTIONS' : /assign/i.test(entry.message) ? 'ASSIGNMENTS' : ['PROJECT', 'MILESTONE', 'TASK', 'TASK_COMMENT', 'TASK_CHECKLIST'].includes(entry.entityType) ? 'PROJECTS' : 'SYSTEM';
  const shownGroups = tab === 'ALL' ? updateGroups : updateGroups.filter((group) => group.items.some((item) => kindOf(item) === tab));
  const yesterdayKey = localDayKey(new Date(nowMs - 86_400_000));
  const dayGroups: { title: string; items: typeof shownGroups }[] = [];
  for (const group of shownGroups.slice(0, 12)) {
    const key = localDayKey(new Date(group.latest.createdAt));
    const title = key === todayKey ? t('inbox.dayToday') : key === yesterdayKey ? t('inbox.dayYesterday') : new Intl.DateTimeFormat(undefined, { dateStyle: 'long' }).format(new Date(group.latest.createdAt));
    const last = dayGroups[dayGroups.length - 1];
    if (last && last.title === title) last.items.push(group); else dayGroups.push({ title, items: [group] });
  }
  const queueSummary = filters.find((item) => item.key === filter)?.label;

  return (
    <div className="workspace-section-page inbox-page">
      <PageHeader eyebrow={t('inbox.eyebrow')} title={t('nav.inbox')} description={t('inbox.desc')} />
      {error && <p className="productivity-error" role="alert">{error}</p>}
      <StatRow label={t('inbox.summaryAria')}>
        <StatCard icon="alert" value={loading ? '—' : attentionTasks.length} label={t('inbox.f.attention')} />
        <StatCard icon="calendar" value={loading ? '—' : overdueTasks.length} label={t('inbox.f.overdue')} tone="red" />
        <StatCard icon="flag" value={loading ? '—' : dueSoonTasks.length} label={t('inbox.f.dueSoon')} tone="violet" />
        <StatCard icon="layers" value={loading ? '—' : projects.filter((project) => project.status !== 'COMPLETED' && project.status !== 'ARCHIVED').length} label={t('inbox.activeProjects')} tone="blue" />
      </StatRow>
      <section className="inbox-notifications rd-panel" aria-labelledby="inbox-updates-title">
        <div className="rd-listbar">
          <PillTabs label={t('inbox.tabsAria')} value={tab} onChange={setTab} items={[{ key: 'ALL', label: t('inbox.tab.all') }, { key: 'MENTIONS', label: t('inbox.tab.mentions') }, { key: 'ASSIGNMENTS', label: t('inbox.tab.assignments') }, { key: 'PROJECTS', label: t('inbox.tab.projects') }, { key: 'SYSTEM', label: t('inbox.tab.system') }]} />
          <div className="rd-listbar__tools">
            <h2 id="inbox-updates-title" className="visually-hidden">{t('inbox.updates')}</h2>
            <span className="inbox-unread-count" aria-label={t('inbox.updates')}>{unreadUpdates}</span>
            <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={updatesBusy || unreadUpdates === 0} onClick={() => void markAllUpdatesRead()}><Icon name="checkCircle" size={17} />{t('inbox.markAll')}</button>
            <details className="rd-menu"><summary className="rd-iconbtn" aria-label={t('inbox.moreActions')}><Icon name="more" size={20} /></summary><div className="rd-menu__list"><Link href="/workspace/activity"><Icon name="arrow" size={16} />{t('inbox.seeAllActivity').replace(/\s*→$/, '')}</Link></div></details>
          </div>
        </div>
        {updatesError && <p className="productivity-error" role="alert">{updatesError}</p>}
        {updates.length === 0 ? <EmptyState art="envelope" compact title={t('inbox.noneInTab')} text={t('inbox.noUpdates')} /> : shownGroups.length === 0 ? <EmptyState art="envelope" compact title={t('inbox.noneInTab')} /> : <div className="rd-feed">{dayGroups.map((day) => <div key={day.title}><h3 className="rd-feed__day">{day.title}</h3>{day.items.map((group) => { const entry = group.latest; const ids = group.items.map((item) => item.id); return <article className={`rd-feedrow${group.unread ? ' is-unread' : ''}`} key={group.key}>
          <span className="rd-tile rd-tile--round" aria-hidden="true"><Icon name={entityIcons[entry.entityType] ?? 'sparkle'} size={22} />{group.unread > 0 && <i className="rd-tile__dot" />}</span>
          <div className="rd-feedrow__body"><p><strong>{group.items.length > 1 ? names(group.actors) : entry.actor.displayName}</strong> {entry.message}</p><small>{entityLabel(entry.entityType)}</small>
            {group.items.length > 1 && <details className="inbox-notifications__more"><summary>{t(group.items.length === 2 ? 'inbox.earlierOne' : 'inbox.earlierMany', { n: group.items.length - 1 })}</summary><ul>{group.items.slice(1).map((item) => <li key={item.id} className={item.isRead ? '' : 'is-unread'}><strong>{item.actor.displayName}</strong> {item.message}<small>{ago(item.createdAt)}</small></li>)}</ul></details>}</div>
          <time className="rd-feedrow__time" dateTime={entry.createdAt} title={new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(entry.createdAt))}>{ago(entry.createdAt)}</time>
          {group.unread > 0 ? <i className="rd-unread" aria-label={t('inbox.unread')} /> : <span className="rd-unread-slot" aria-hidden="true" />}
          <details className="rd-menu"><summary className="rd-iconbtn" aria-label={t('inbox.moreActions')}><Icon name="more" size={20} /></summary>
            <div className="rd-menu__list">
              <Link href={['TASK', 'TASK_COMMENT', 'TASK_CHECKLIST'].includes(entry.entityType) ? `/workspace/tasks/${entry.entityId}` : updateLinks[entry.entityType] ?? '/workspace/activity'} aria-label={t('inbox.openRelated', { type: entityLabel(entry.entityType) })}><Icon name="arrow" size={16} />{t('inbox.open')}</Link>
              <button type="button" disabled={updatesBusy} onClick={() => void updateReadState(group.unread ? group.items.filter((item) => !item.isRead).map((item) => item.id) : ids, group.unread === 0 ? false : true)}><Icon name="checkCircle" size={16} />{group.unread ? (group.items.length > 1 ? t('inbox.readAll') : t('inbox.read')) : t('inbox.unread')}</button>
              <button type="button" className="is-danger" disabled={updatesBusy} onClick={() => void dismissUpdate(ids)}><Icon name="close" size={16} />{group.items.length > 1 ? t('inbox.dismissAll') : t('inbox.dismiss')}</button>
            </div></details>
        </article>; })}</div>)}</div>}
        {shownGroups.length > 12 && <Link className="inbox-updates-more" href="/workspace/activity">{t('inbox.seeAllActivity')}</Link>}
      </section>
      <Panel eyebrow={t('inbox.queue')} title={queueSummary} id="inbox-queue" className="inbox-panel" actions={<Link className="rd-btn rd-btn--soft rd-btn--small" href="/workspace/projects">{t('inbox.manage')} <span aria-hidden="true">→</span></Link>}>
        <div className="rd-filterbar"><PillTabs size="small" label={t('inbox.filterAria')} value={filter} onChange={setFilter} items={filters.map((item) => ({ key: item.key, label: item.label, count: item.count }))} /><TaskLabelFilter labels={allLabels} value={labelFilter} onChange={setLabelFilter} /></div>
        {loading ? <p className="productivity-message">{t('inbox.loading')}</p> : visibleFilteredTasks.length === 0 ? <EmptyState art="check" compact title={filter === 'ATTENTION' ? t('inbox.caughtUp') : t('inbox.emptyQueue')} text={filter === 'ATTENTION' ? t('inbox.caughtUpHint') : t('inbox.emptyQueueHint')}><Link className="rd-btn rd-btn--soft" href="/workspace/projects">{t('tasks.openProjects')} <span aria-hidden="true">→</span></Link></EmptyState> : (
          <div className="rd-groups">{visibleFilteredTasks.slice(0, taskLimit).map((task) => <article className={`rd-taskrow inbox-task${task.dueAt && task.dueAt.slice(0, 10) < todayKey ? ' is-overdue' : ''}`} key={task.id}>
            <span className="rd-tile rd-tile--round rd-tile--small" aria-hidden="true"><Icon name="tasks" size={18} /></span>
            <div className="rd-taskrow__main"><h4><Link href={`/workspace/tasks/${task.id}`} prefetch={false}>{task.title}</Link><TaskBadges task={task} /></h4><TaskLabels labels={task.labels} compact /></div>
            {task.project ? <Link className="rd-projectpill" href="/workspace/projects" prefetch={false}><Icon name="layers" size={15} />{task.project.name}</Link> : <span />}
            <Pill tone={priorityTone(task.priority)}><i className="rd-dot" />{t(`prio.${task.priority.toLowerCase()}` as Key).replace(/^./, (c) => c.toLocaleUpperCase())}</Pill>
            <span className={`rd-due${task.dueAt && task.dueAt.slice(0, 10) < todayKey ? ' rd-due--late' : ''}`}><time><Icon name="calendar" size={16} />{dueLabel(task.dueAt)}</time></span>
            <label className="rd-statuspick"><span className="visually-hidden">{t('tasks.statusFor', { title: task.title })}</span><select className="rd-select" value={task.status} disabled={savingId === task.id} onChange={(event) => void updateStatus(task.id, event.target.value)}>{taskStatuses.slice(0, 4).map((status) => <option key={status.value} value={status.value}>{t(status.label)}</option>)}</select></label>
          </article>)}
            {visibleFilteredTasks.length > taskLimit && <ShowMore label={t('list.showMore', { n: Math.min(visibleFilteredTasks.length - taskLimit, moreRows), total: visibleFilteredTasks.length - taskLimit })} onClick={() => setTaskLimit((current) => current + moreRows)} />}</div>
        )}
      </Panel>
    </div>
  );
}
