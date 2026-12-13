'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Component, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useT } from '../../i18n';
import type { Key } from '../../i18n/en';
import { expandCalendarEvent, localDateKey, type ExpandableEvent } from '../calendar-expand';
import { useAction } from '../intelligence/hub';
import { CountUp } from '../motion/count-up';
import { Pill } from '../ui';
import { useWorkspaceSession } from '../workspace-shell';
import { forget, useData } from './data';
import type { LayoutItem } from './grid';
import { sources, type Row, type View } from './sources';

export type BodyProps = { item: LayoutItem; canEdit: boolean; onConfig: (config: Record<string, unknown>) => void };
type Briefing = { events: { id: string; title: string; startsAt: string; taskTitle: string | null }[] };

const language = () => (typeof document !== 'undefined' && document.documentElement.lang) || 'en';
const clock = (value: string) => new Date(value).toLocaleTimeString(language(), { hour: '2-digit', minute: '2-digit' });
/** Rows that fit a widget `h` rows tall; the setting "rows to show" overrides it and the body then scrolls. */
const room = (h: number, used: number) => Math.max(1, Math.floor((108 * h - 106 - used) / 36));

/** Loading, permission and error states shared by every widget that reads data. */
function State({ error, loading, retry, children }: { error: string; loading: boolean; retry?: () => void; children: ReactNode }) {
  const t = useT();
  if (error) return /owner|administrator|manager|plan|upgrade|not allowed|permission/i.test(error)
    ? <p className="db-muted">{error}</p>
    : <p className="form-error" role="alert">{error} {retry ? <button type="button" className="sy-link" onClick={retry}>{t('dash.retry')}</button> : null}</p>;
  if (loading) return <div className="db-skeleton" role="status" aria-busy="true" aria-label={t('dc.loading')}><i /><i /><i /></div>;
  return <>{children}</>;
}

function DataBody({ item }: BodyProps) {
  const t = useT();
  const { user } = useWorkspaceSession();
  const action = useAction();
  const source = sources[item.widget];
  const path = source.path(item.config);
  const { data, error, refresh } = useData<unknown>(path);
  const [now] = useState(() => new Date());
  if (!path) return <p className="db-muted">{t('dash.needsProject')}</p>;
  let view: View = {};
  if (data) view = source.read(data, { config: item.config, userId: user.id, now, language: language(), t });
  const complete = (row: Row) => void action.run((call) => call(`/tasks/${row.doneTaskId}`, { method: 'PATCH', body: { status: 'COMPLETED' } }), () => { forget('/tasks'); forget('/projects'); forget('/intelligence'); forget('/analytics'); });
  const used = (view.figures ? 78 : 0) + (view.note ? 36 : 0);
  const limit = (item.config.limit as number | undefined) ?? room(item.h, used);
  const rows = view.rows?.slice(0, limit); const bars = view.bars?.slice(0, view.figures ? Math.max(limit, 1) : limit);
  const hidden = Math.max(0, (view.rows?.length ?? 0) - limit) + Math.max(0, (view.bars?.length ?? 0) - limit);
  const empty = data && !view.figures && !view.rows?.length && !view.bars?.length && !view.note;
  return <State error={error || action.error} loading={!data} retry={refresh}>
    {view.figures ? <dl className="db-figures">{view.figures.map((figure) => <div key={figure.label}><dt>{figure.label}</dt><dd>{(() => { const shown = typeof figure.value === 'number' ? <CountUp value={figure.value} /> : figure.value; return figure.href ? <Link href={figure.href} aria-label={`${figure.label}: ${figure.value}`}>{shown}</Link> : shown; })()}</dd></div>)}</dl> : null}
    {view.note ? <p className={view.figures || view.rows?.length || view.bars?.length ? 'db-muted db-note' : 'db-empty'}>{view.note}</p> : null}
    {empty ? <p className="db-empty">{t('dash.empty.all')}</p> : null}
    {rows?.length ? <ul className="db-rows">{rows.map((row) => <li key={row.key}>
      {row.doneTaskId && !action.readOnly ? <button type="button" className="db-check" disabled={action.busy} aria-label={t('tasks.markDone', { title: row.text })} onClick={() => complete(row)} /> : row.tone ? <Pill tone={row.tone}>{' '}</Pill> : null}
      {row.href ? <Link href={row.href}>{row.text}</Link> : <span>{row.text}</span>}
      {row.meta ? <small className={row.doneTaskId && row.tone === 'red' ? 'db-late' : undefined}>{row.meta}</small> : null}
    </li>)}</ul> : null}
    {bars?.length ? <ul className="db-bars">{bars.map((bar) => <li key={bar.key}>
      {bar.href ? <Link href={bar.href}>{bar.label}</Link> : <span>{bar.label}</span>}
      <span className="db-track" aria-hidden="true"><i style={{ inlineSize: `${Math.min(100, Math.round((bar.value / bar.max) * 100))}%` }} /></span>
      <small>{bar.text}</small>
    </li>)}</ul> : null}
    {hidden ? <Link className="db-more" href={source.more(item.config)}>{t('dash.more', { n: hidden })}</Link> : null}
  </State>;
}

function Agenda({ item }: BodyProps) {
  const t = useT();
  const { data, error, refresh } = useData<Briefing>('/intelligence/briefing');
  const [today] = useState(() => localDateKey(new Date()));
  const events = data?.events.filter((event) => localDateKey(new Date(event.startsAt)) === today) ?? [];
  return <State error={error} loading={!data} retry={refresh}>
    {events.length ? <ul className="db-rows">{events.map((event) => <li key={`${event.id}${event.startsAt}`}><time dateTime={event.startsAt}>{clock(event.startsAt)}</time><Link href="/workspace/calendar">{event.title}</Link>{item.config.details !== false && event.taskTitle && item.w >= 6 ? <small>{event.taskTitle}</small> : null}</li>)}</ul> : <p className="db-empty">{t('dash.empty.today')}</p>}
  </State>;
}

function Week({ item }: BodyProps) {
  const t = useT();
  const { data, error, refresh } = useData<Briefing>('/intelligence/briefing');
  const [days] = useState(() => Array.from({ length: 7 }, (_, index) => { const day = new Date(); day.setDate(day.getDate() + index); return day; }));
  const per = Math.max(1, Math.floor((108 * item.h - 130) / 36));
  return <State error={error} loading={!data} retry={refresh}>
    <ol className="db-week" aria-label={t('sy.widget.week')}>{days.map((day) => {
      const events = data?.events.filter((event) => localDateKey(new Date(event.startsAt)) === localDateKey(day)) ?? [];
      return <li key={day.toISOString()}><h3>{day.toLocaleDateString(language(), { weekday: 'short', day: 'numeric' })}</h3>
        {events.slice(0, per).map((event) => <Link key={`${event.id}${event.startsAt}`} href="/workspace/calendar"><time dateTime={event.startsAt}>{clock(event.startsAt)}</time> {event.title}</Link>)}
        {events.length > per ? <small>{t('dash.more', { n: events.length - per })}</small> : null}
      </li>;
    })}</ol>
  </State>;
}

function Month({ item }: BodyProps) {
  const t = useT();
  const { data, error, refresh } = useData<(ExpandableEvent)[]>('/events');
  const [shift, setShift] = useState(0);
  const [today] = useState(() => new Date());
  const first = new Date(today.getFullYear(), today.getMonth() + shift, 1);
  const start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7));
  const days = Array.from({ length: 42 }, (_, index) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + index));
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 42);
  const byDay = new Map<string, string[]>();
  for (const event of data ?? []) for (const occurrence of expandCalendarEvent(event, start, end)) { const key = localDateKey(new Date(occurrence.startsAt)); byDay.set(key, [...(byDay.get(key) ?? []), occurrence.title]); }
  const titles = item.w >= 9 && item.h >= 6;
  return <State error={error} loading={!data} retry={refresh}>
    <div className="db-month-head"><button type="button" aria-label={t('dash.month.previous')} onClick={() => setShift((value) => value - 1)}>‹</button><strong aria-live="polite">{first.toLocaleDateString(language(), { month: 'long', year: 'numeric' })}</strong><button type="button" aria-label={t('dash.month.next')} onClick={() => setShift((value) => value + 1)}>›</button></div>
    <div className="db-month">{days.slice(0, 7).map((day) => <span key={day.getDay()} className="db-month-name" aria-hidden="true">{day.toLocaleDateString(language(), { weekday: 'narrow' })}</span>)}
      {days.map((day) => { const found = byDay.get(localDateKey(day)) ?? []; return <Link key={localDateKey(day)} href="/workspace/calendar" className={[day.getMonth() !== first.getMonth() ? 'is-outside' : '', localDateKey(day) === localDateKey(today) ? 'is-today' : ''].join(' ')} aria-label={`${day.toLocaleDateString(language(), { day: 'numeric', month: 'long' })}${found.length ? `, ${t('dash.month.events', { n: found.length })}` : ''}`} title={found.join('\n') || undefined}>
        <span>{day.getDate()}</span>{titles ? found.slice(0, 2).map((title, index) => <em key={index}>{title}</em>) : found.length ? <i aria-hidden="true" /> : null}
      </Link>; })}
    </div>
  </State>;
}

function FocusTimer() {
  const t = useT();
  const action = useAction();
  const { data, error, refresh } = useData<{ session: { id: string; startedAt: string; plannedMinutes: number } | null }>('/focus/current');
  const [now, setNow] = useState(() => Date.now());
  const session = data?.session ?? null;
  useEffect(() => { if (!session) return; const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, [session]);
  const seconds = session ? Math.max(0, Math.round((now - new Date(session.startedAt).getTime()) / 1000)) : 0;
  const done = () => forget('/focus');
  return <State error={error || action.error} loading={!data} retry={refresh}>
    <p className="db-clock" role="timer">{session ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : '0:00'}</p>
    <p className="db-muted">{session ? t('dash.focus.planned', { n: session.plannedMinutes }) : t('dash.focus.idle')}</p>
    {action.readOnly ? null : <div className="db-actions">{session
      ? <button type="button" className="rd-btn rd-btn--small" disabled={action.busy} onClick={() => void action.run((call) => call(`/focus/sessions/${session.id}/end`, { method: 'POST', body: { outcome: 'PROGRESS' } }), done)}>{t('dash.focus.end')}</button>
      : [25, 50].map((minutes) => <button key={minutes} type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={action.busy} onClick={() => void action.run((call) => call('/focus/sessions', { method: 'POST', body: { plannedMinutes: minutes } }), done)}>{t('dash.focus.start', { n: minutes })}</button>)}
      <Link href="/workspace/intelligence/focus">{t('sy.open')}</Link></div>}
  </State>;
}

/** A single-line request handed to Universal Command or to the assistant. */
function Ask({ command }: { command: boolean }) {
  const t = useT();
  const router = useRouter();
  const { workspace } = useWorkspaceSession();
  const [text, setText] = useState('');
  const submit = (event: FormEvent) => { event.preventDefault(); const value = text.trim(); if (value) router.push(command ? `/workspace/search?q=${encodeURIComponent(value)}&command=1` : `/workspace/intelligence?q=${encodeURIComponent(value)}`); };
  const label = command ? t('sy.command.label') : t('ai.ask');
  return <form className="db-ask" onSubmit={submit}><label><span className="sr-only">{label}</span><input value={text} maxLength={500} onChange={(event) => setText(event.target.value)} placeholder={command ? t('sy.command.placeholder') : t('ai.askPlaceholder')} disabled={command && workspace.role === 'GUEST'} /></label><button className="rd-btn rd-btn--small" type="submit" disabled={!text.trim()}>{t('sy.command.go')}</button></form>;
}

function Note({ item, canEdit, onConfig }: BodyProps) {
  const t = useT();
  const text = (item.config.text as string | undefined) ?? '';
  return canEdit
    ? <textarea className="db-note-field" aria-label={(item.config.title as string) || t('sy.widget.note')} value={text} maxLength={4000} placeholder={t('dash.note.placeholder')} onChange={(event) => onConfig({ ...item.config, text: event.target.value })} />
    : <p className="db-note-text">{text || t('dash.empty.all')}</p>;
}

const safeHref = (value: string) => /^https?:\/\/[^\s]+$/i.test(value) || /^\/workspace(?:[/?#][^\s\\]*)?$/.test(value);

function Links({ item, canEdit, onConfig }: BodyProps) {
  const t = useT();
  const links = (item.config.links as { label: string; href: string }[] | undefined) ?? [];
  const [draft, setDraft] = useState({ label: '', href: '' });
  const [error, setError] = useState('');
  const add = (event: FormEvent) => {
    event.preventDefault();
    const href = draft.href.trim();
    if (!safeHref(href)) { setError(t('dash.links.invalid')); return; }
    onConfig({ ...item.config, links: [...links, { label: draft.label.trim() || href.slice(0, 60), href }] }); setDraft({ label: '', href: '' }); setError('');
  };
  return <>
    {links.length ? <ul className="db-rows">{links.map((link, index) => <li key={`${link.href}${index}`}>
      {link.href.startsWith('/') ? <Link href={link.href}>{link.label}</Link> : <a href={link.href} target="_blank" rel="noreferrer">{link.label}</a>}
      {canEdit ? <button type="button" className="db-x" aria-label={t('dash.removeEntry', { name: link.label })} onClick={() => onConfig({ ...item.config, links: links.filter((_, other) => other !== index) })}>×</button> : null}
    </li>)}</ul> : <p className="db-empty">{t('dash.links.none')}</p>}
    {canEdit && links.length < 20 ? <form className="db-add" onSubmit={add}>
      <input aria-label={t('dash.links.name')} placeholder={t('dash.links.name')} maxLength={60} value={draft.label} onChange={(event) => setDraft({ ...draft, label: event.target.value })} />
      <input aria-label={t('dash.links.address')} placeholder="https://" maxLength={500} value={draft.href} onChange={(event) => setDraft({ ...draft, href: event.target.value })} />
      <button type="submit" className="rd-btn rd-btn--soft rd-btn--small" disabled={!draft.href.trim()}>{t('dash.addEntry')}</button>
    </form> : null}
    {error ? <p className="form-error" role="alert">{error}</p> : null}
  </>;
}

function Checklist({ item, canEdit, onConfig }: BodyProps) {
  const t = useT();
  const items = (item.config.items as { text: string; done: boolean }[] | undefined) ?? [];
  const [draft, setDraft] = useState('');
  const put = (next: { text: string; done: boolean }[]) => onConfig({ ...item.config, items: next });
  return <>
    {items.length ? <ul className="db-rows">{items.map((entry, index) => <li key={`${entry.text}${index}`}>
      <label className={entry.done ? 'is-done' : ''}><input type="checkbox" checked={entry.done} disabled={!canEdit} onChange={(event) => put(items.map((row, other) => (other === index ? { ...row, done: event.target.checked } : row)))} /><span>{entry.text}</span></label>
      {canEdit ? <button type="button" className="db-x" aria-label={t('dash.removeEntry', { name: entry.text })} onClick={() => put(items.filter((_, other) => other !== index))}>×</button> : null}
    </li>)}</ul> : <p className="db-empty">{t('dash.list.none')}</p>}
    {canEdit && items.length < 50 ? <form className="db-add" onSubmit={(event) => { event.preventDefault(); if (draft.trim()) { put([...items, { text: draft.trim(), done: false }]); setDraft(''); } }}>
      <input aria-label={t('dash.list.new')} placeholder={t('dash.list.new')} maxLength={200} value={draft} onChange={(event) => setDraft(event.target.value)} />
      <button type="submit" className="rd-btn rd-btn--soft rd-btn--small" disabled={!draft.trim()}>{t('dash.addEntry')}</button>
    </form> : null}
  </>;
}

const own: Record<string, (props: BodyProps) => ReactNode> = {
  agenda: (props) => <Agenda {...props} />, week: (props) => <Week {...props} />, month: (props) => <Month {...props} />,
  focusTimer: () => <FocusTimer />, command: () => <Ask command />, assistant: () => <Ask command={false} />,
  note: (props) => <Note {...props} />, links: (props) => <Links {...props} />, checklist: (props) => <Checklist {...props} />,
};

/** The widget keys this app can draw. A test keeps it equal to the server's catalogue. */
export const drawable = [...Object.keys(sources), ...Object.keys(own)];
/** The address a widget reads, for its refresh button. */
export const pathOf = (item: LayoutItem) => sources[item.widget]?.path(item.config) ?? ({ agenda: '/intelligence/briefing', week: '/intelligence/briefing', month: '/events', focusTimer: '/focus/current' } as Record<string, string>)[item.widget] ?? null;
export const moreHref = (item: LayoutItem) => sources[item.widget]?.more(item.config) ?? ({ agenda: '/workspace/calendar', week: '/workspace/calendar', month: '/workspace/calendar', focusTimer: '/workspace/intelligence/focus', assistant: '/workspace/intelligence' } as Record<string, string>)[item.widget] ?? null;

/** One widget failing to draw leaves the rest of the dashboard working. */
class Boundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

export function WidgetBody(props: BodyProps) {
  const t = useT();
  const draw = own[props.item.widget];
  return <Boundary fallback={<p className="form-error" role="alert">{t('dash.broken')}</p>}>
    {draw ? draw(props) : sources[props.item.widget] ? <DataBody {...props} /> : <p className="db-empty">{t('dash.empty.all')}</p>}
  </Boundary>;
}

export const widgetName = (t: (key: Key) => string, item: { widget: string; config?: Record<string, unknown> }) => (item.config?.title as string | undefined) || t(`sy.widget.${item.widget}` as Key);
