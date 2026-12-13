'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useT } from '../../i18n';
import type { Key } from '../../i18n/en';
import { EmptyState, PageHeader, Panel, Pill } from '../ui';
import { useWorkspaceApi } from '../use-api';

type Summary = { id: string; title: string; occurredOn: string | null; updatedAt: string; pending: number };
type CalendarEvent = { id: string; title: string; startsAt: string; project: { name: string } | null };
type PrepItem = { type: string; id: string; title: string; href: string | null; why: string };
type Prep = { event: { id: string; title: string; startsAt: string }; project: { id: string; name: string } | null; items: PrepItem[]; limited: boolean };

/** Meeting records, events to prepare from, and (with ?eventId=) the preparation view for one event. */
export function MeetingsWorkspace() {
  const t = useT();
  const router = useRouter();
  const params = useSearchParams();
  const eventId = params.get('eventId');
  const { call, readOnly } = useWorkspaceApi();
  const [records, setRecords] = useState<Summary[] | null>(null);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [prep, setPrep] = useState<Prep | null>(null);
  const [kept, setKept] = useState<Set<string>>(new Set());
  const [title, setTitle] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    call<Summary[]>('/meetings').then((found) => { if (live) setRecords(found); }, (reason: unknown) => { if (live) { setRecords([]); setError(String(reason instanceof Error ? reason.message : reason)); } });
    const now = Date.now();
    call<CalendarEvent[]>('/events').then((found) => { if (live) setEvents(found.filter((event) => Math.abs(new Date(event.startsAt).getTime() - now) < 14 * 86_400_000).slice(0, 20)); }, () => undefined);
    return () => { live = false; };
  }, [call]);
  useEffect(() => {
    if (!eventId) return;
    let live = true;
    call<Prep>(`/meetings/prep?eventId=${eventId}`).then((found) => { if (!live) return; setPrep(found); setTitle(found.event.title); setKept(new Set(found.items.map((item) => item.id))); }, (reason: unknown) => { if (live) setError(String(reason instanceof Error ? reason.message : reason)); });
    return () => { live = false; };
  }, [call, eventId]);

  async function start(withEvent: boolean) {
    setBusy(true); setError('');
    try {
      const body = withEvent && prep ? { eventId: prep.event.id, title, agenda: prep.items.filter((item) => kept.has(item.id)) } : { title: t('mt.title') };
      const created = await call<{ id: string }>('/meetings', { method: 'POST', body });
      router.push(`/workspace/meetings/${created.id}`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); setBusy(false); }
  }

  if (eventId) return (
    <div className="dc-page mo-comms">
      <Link className="dc-back" href="/workspace/meetings">← {t('mt.back')}</Link>
      {prep ? <>
        <PageHeader eyebrow={t('mt.eyebrow')} title={t('mt.prepTitle', { title: prep.event.title })} description={t('mt.prepHelp')} />
        {prep.limited ? <p className="dc-banner">{t('mt.limited')}</p> : null}
        <Panel title={t('mt.agenda')}>
          <ul className="mt-prep">
            {prep.items.map((item) => (
              <li key={`${item.type}-${item.id}`}>
                <label>
                  <input type="checkbox" checked={kept.has(item.id)} onChange={(event) => setKept((current) => { const next = new Set(current); if (event.target.checked) next.add(item.id); else next.delete(item.id); return next; })} />
                  <span className="dc-type">{t(`mt.t.${item.type}` as Key)}</span>
                  <span className="mt-prep-title">{item.href ? <Link href={item.href}>{item.title}</Link> : item.title}<small>{item.why}</small></span>
                </label>
              </li>
            ))}
          </ul>
        </Panel>
        {readOnly ? null : <div className="mt-start"><label>{t('mt.titleField')}<input value={title} maxLength={200} onChange={(event) => setTitle(event.target.value)} /></label><button type="button" className="rd-btn rd-btn--dark" disabled={busy || !title.trim()} onClick={() => void start(true)}>{t('mt.start')}</button></div>}
      </> : <p className="dc-muted" role="status">{error || t('dc.loading')}</p>}
    </div>
  );

  return (
    <div className="dc-page mo-comms">
      <PageHeader eyebrow={t('mt.eyebrow')} title={t('mt.title')} description={t('mt.lead')}>
        {readOnly ? null : <button type="button" className="rd-btn rd-btn--soft" disabled={busy} onClick={() => void start(false)}>{t('mt.blank')}</button>}
      </PageHeader>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      <div className="dc-grid">
        <Panel title={t('mt.records')}>
          {records === null ? <p className="dc-muted">{t('dc.loading')}</p> : records.length === 0 ? <EmptyState compact art="chat" title={t('mt.none')} /> : (
            <ul className="dc-list">{records.map((record) => <li key={record.id}><Link href={`/workspace/meetings/${record.id}`}><strong>{record.title}</strong><span className="dc-list-meta">{record.occurredOn?.slice(0, 10) ?? ''}{record.pending ? <Pill tone="amber">{t('mt.pending', { n: record.pending })}</Pill> : null}</span></Link></li>)}</ul>
          )}
        </Panel>
        <aside className="dc-side">
          <div className="dc-side-block">
            <h2>{t('mt.fromEvent')}</h2>
            {events.length === 0 ? <p className="dc-muted">{t('mt.noEvents')}</p> : <ul>{events.map((event) => <li key={event.id}><Link href={`/workspace/meetings?eventId=${event.id}`}>{event.title}</Link><small className="dc-muted"> · {new Date(event.startsAt).toLocaleDateString()}</small></li>)}</ul>}
          </div>
        </aside>
      </div>
    </div>
  );
}
