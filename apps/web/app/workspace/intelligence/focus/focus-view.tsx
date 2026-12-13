'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useT } from '../../../i18n';
import type { Key } from '../../../i18n/en';
import { PageHeader, Panel } from '../../ui';
import { Fact, HubNav, Status, day, hours, useAction, useLoad } from '../hub';

type Session = { id: string; taskId: string | null; startedAt: string; plannedMinutes: number; endedAt: string | null; minutes: number | null; notes: string; outcome: string | null; interruptions: number; task?: { id: string; title: string } | null };
type Current = { session: Session | null; context: { related: { type: string; id: string; title: string; href: string | null }[]; remembered: { id: string; content: string }[]; checklist: { id: string; title: string; completedAt: string | null }[] } | null };
type Stats = { totalMinutes: number; sessions: number; averageMinutes: number; completionRate: number | null; keptToPlan: number | null; weeks: { week: string; minutes: number }[]; projects: { name: string; minutes: number }[]; basis: string };

function useClock(since: string | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { if (!since) return; const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, [since]);
  return since ? Math.max(0, Math.floor((now - Date.parse(since)) / 1000)) : 0;
}

/** Focus sessions: a timer on one task with its related documents and notes, an outcome, history and personal analytics. */
export function FocusView() {
  const t = useT();
  const params = useSearchParams();
  const current = useLoad<Current>('/focus/current');
  const stats = useLoad<Stats>('/focus/stats');
  const history = useLoad<Session[]>('/focus/sessions');
  const tasks = useLoad<{ id: string; title: string; status: string; assigneeId: string | null }[]>('/tasks?open=true');
  const action = useAction();
  const [taskId, setTaskId] = useState(params.get('task') ?? '');
  const [planned, setPlanned] = useState(50);
  const [notesDraft, setNotes] = useState<string | null>(null);
  const session = current.data?.session ?? null;
  const elapsed = useClock(session?.startedAt ?? null);
  const notes = notesDraft ?? session?.notes ?? '';
  const refresh = () => { setNotes(null); current.reload(); stats.reload(); history.reload(); };
  const left = session ? session.plannedMinutes * 60 - elapsed : 0;
  const clock = (seconds: number) => `${seconds < 0 ? '+' : ''}${Math.floor(Math.abs(seconds) / 60)}:${String(Math.abs(seconds) % 60).padStart(2, '0')}`;

  return <div className="dc-page mo-comms sy-page sy-page--focus">
    <HubNav />
    <PageHeader title={t('sy.focus.title')} description={t('sy.focus.lead')} />
    <Status error={action.error || current.error} />
    {session ? <Panel title={session.task?.title ?? t('sy.focus.free')} subtitle={t('sy.focus.planned', { n: session.plannedMinutes })}>
      <p className="sy-timer" role="timer" aria-live="off">{clock(left)}</p>
      <p className="dc-muted">{left < 0 ? t('sy.focus.over') : t('sy.focus.remaining')}</p>
      <label className="dc-form"><span>{t('sy.focus.notes')}</span><textarea rows={4} value={notes} onChange={(event) => setNotes(event.target.value)} onBlur={() => notes !== session.notes && void action.run((call) => call(`/focus/sessions/${session.id}`, { method: 'PATCH', body: { notes } }))} /></label>
      <div className="sy-card-actions">
        <button type="button" className="rd-btn rd-btn--soft rd-btn--small" onClick={() => void action.run((call) => call(`/focus/sessions/${session.id}`, { method: 'PATCH', body: { interruptions: session.interruptions + 1 } }), current.reload)}>{t('sy.focus.interrupted', { n: session.interruptions })}</button>
        {(['DONE', 'PROGRESS', 'BLOCKED', 'STOPPED'] as const).map((outcome) => <button key={outcome} type="button" className={outcome === 'DONE' ? 'rd-btn rd-btn--small' : 'rd-btn rd-btn--soft rd-btn--small'} disabled={action.busy} onClick={() => void action.run((call) => call(`/focus/sessions/${session.id}/end`, { method: 'POST', body: { outcome, notes, completeTask: outcome === 'DONE' && Boolean(session.taskId) && window.confirm(t('sy.focus.completeTask')) } }), refresh)}>{t(`sy.focus.end.${outcome}` as Key)}</button>)}
      </div>
      {current.data?.context ? <div className="sy-columns">
        <div><h3>{t('sy.focus.related')}</h3>{current.data.context.related.length ? <ul className="dc-links">{current.data.context.related.map((item) => <li key={item.type + item.id}><span className="dc-type">{t(`sy.type.${item.type}` as Key)}</span>{item.href ? <Link href={item.href}>{item.title}</Link> : item.title}</li>)}</ul> : <p className="dc-muted">{t('sy.focus.noRelated')}</p>}</div>
        <div><h3>{t('sy.focus.checklist')}</h3>{current.data.context.checklist.length ? <ul className="dc-history">{current.data.context.checklist.map((item) => <li key={item.id}><p>{item.completedAt ? '✓ ' : '○ '}{item.title}</p></li>)}</ul> : <p className="dc-muted">{t('sy.focus.noChecklist')}</p>}
          {current.data.context.remembered.length ? <><h3>{t('sy.focus.remembered')}</h3><ul className="dc-history">{current.data.context.remembered.map((item) => <li key={item.id}><p>{item.content}</p></li>)}</ul></> : null}</div>
      </div> : null}
    </Panel> : action.readOnly ? <p className="dc-muted">{t('sy.readOnly')}</p> : <Panel title={t('sy.focus.start')} subtitle={t('sy.focus.noBlocking')}>
      <form className="dc-form" onSubmit={(event) => { event.preventDefault(); void action.run((call) => call('/focus/sessions', { method: 'POST', body: { ...(taskId ? { taskId } : {}), plannedMinutes: planned } }), refresh); }}>
        <div className="dc-form-row">
          <label>{t('sy.task')}<select value={taskId} onChange={(event) => setTaskId(event.target.value)}><option value="">{t('sy.focus.noTask')}</option>{(tasks.data ?? []).filter((task) => task.status !== 'COMPLETED').slice(0, 200).map((task) => <option key={task.id} value={task.id}>{task.title}</option>)}</select></label>
          <label>{t('sy.focus.minutes')}<select value={planned} onChange={(event) => setPlanned(Number(event.target.value))}>{[25, 50, 90, 120].map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
        </div>
        <button className="rd-btn" type="submit" disabled={action.busy}>{t('sy.focus.begin')}</button>
      </form>
    </Panel>}
    {stats.data ? <Panel title={t('sy.focus.analytics')} subtitle={stats.data.basis}>
      <div className="sy-facts">
        <Fact label={t('sy.focus.total')} value={hours(stats.data.totalMinutes)} basis="measured" />
        <Fact label={t('sy.focus.sessions')} value={stats.data.sessions} basis="measured" />
        <Fact label={t('sy.focus.average')} value={hours(stats.data.averageMinutes)} basis="measured" />
        <Fact label={t('sy.focus.doneRate')} value={stats.data.completionRate === null ? '—' : `${Math.round(stats.data.completionRate * 100)}%`} basis="measured" />
        <Fact label={t('sy.focus.kept')} value={stats.data.keptToPlan === null ? '—' : `${Math.round(stats.data.keptToPlan * 100)}%`} basis="measured" />
      </div>
      <ul className="sy-bars">{stats.data.weeks.map((week) => { const max = Math.max(1, ...stats.data!.weeks.map((item) => item.minutes)); return <li key={week.week}><span>{day(week.week)}</span><i style={{ inlineSize: `${(week.minutes / max) * 100}%` }} aria-hidden="true" /><b>{hours(week.minutes)}</b></li>; })}</ul>
      {stats.data.projects.length ? <p className="dc-muted">{stats.data.projects.slice(0, 5).map((project) => `${project.name}: ${hours(project.minutes)}`).join(' · ')}</p> : null}
    </Panel> : null}
    {history.data?.length ? <Panel title={t('sy.focus.history')}><ul className="dc-history">{history.data.slice(0, 20).map((item) => <li key={item.id}><span>{day(item.startedAt)} · {item.minutes !== null ? hours(item.minutes) : t('sy.focus.running')}{item.outcome ? ` · ${t(`sy.focus.end.${item.outcome}` as Key)}` : ''}</span><p>{item.task ? <Link href={`/workspace/tasks/${item.task.id}`}>{item.task.title}</Link> : t('sy.focus.free')}{item.notes ? ` — ${item.notes.slice(0, 160)}` : ''}</p></li>)}</ul></Panel> : null}
  </div>;
}
