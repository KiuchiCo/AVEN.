'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { useT } from '../../i18n';
import type { Key } from '../../i18n/en';
import { usePortalApi } from '../portal-frame';
import { NotFoundView } from '../../shared/not-found-view';
import { isMissing } from '../../shared/missing';

type View = { id: string; name: string; intro: string; projectName: string; workspaceName: string; milestones: { id: string; title: string; dueAt: string | null; completedAt: string | null }[]; documents: { id: string; title: string; updatedAt: string }[]; files: { id: string; name: string; sizeBytes: number }[]; requests: { id: string; title: string; status: 'RECEIVED' | 'ACCEPTED' | 'CLOSED'; createdAt: string }[] };
const day = (value: string) => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value));

/** One client space: only what was shared, and a way to send the team a request. */
export function PortalSpace({ spaceId }: { spaceId: string }) {
  const t = useT();
  const { call, raw } = usePortalApi();
  const [view, setView] = useState<View | null>(null);
  const [reading, setReading] = useState<{ title: string; text: string } | null>(null);
  const [text, setText] = useState(''); const [notice, setNotice] = useState('');
  const [missing, setMissing] = useState(false); const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    call<View>(`/portal/spaces/${spaceId}`).then((found) => { if (live) setView(found); }, (reason: unknown) => { if (live) { setError(reason instanceof Error ? reason.message : String(reason)); setMissing(isMissing(reason)); } });
    return () => { live = false; };
  }, [call, spaceId, tick]);
  async function download(file: View['files'][number]) {
    setError('');
    try { const blob = await (await raw(`/portal/spaces/${spaceId}/files/${file.id}`)).blob(); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = file.name; a.click(); URL.revokeObjectURL(url); }
    catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
  }
  async function send(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try { await call(`/portal/spaces/${spaceId}/requests`, { method: 'POST', body: { content: text, idempotencyKey: crypto.randomUUID().replace(/-/g, '') } }); setText(''); setNotice(t('po.sent')); setTick((n) => n + 1); }
    catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); } finally { setBusy(false); }
  }
  if (!view && missing) return <NotFoundView />;
  if (!view) return <section className="portal__card"><p role={error ? 'alert' : 'status'}>{error ? t('po.noAccess') : t('dc.loading')}</p><Link href="/portal">← {t('po.mine')}</Link></section>;
  return <div className="portal__space">
    <Link href="/portal">← {t('po.mine')}</Link>
    <header><p className="workspace-eyebrow">{view.workspaceName} · {view.projectName}</p><h1>{view.name}</h1>{view.intro ? <p>{view.intro}</p> : null}</header>
    {error ? <p className="invite-error" role="alert">{error}</p> : null}
    <section className="portal__card"><h2>{t('cs.milestones')}</h2>{view.milestones.length ? <ul className="portal__list">{view.milestones.map((milestone) => <li key={milestone.id}><strong>{milestone.title}</strong><small>{milestone.completedAt ? t('po.done', { date: day(milestone.completedAt) }) : milestone.dueAt ? t('po.due', { date: day(milestone.dueAt) }) : '—'}</small></li>)}</ul> : <p>{t('po.nothingShared')}</p>}</section>
    <section className="portal__card"><h2>{t('cs.documents')}</h2>{view.documents.length ? <ul className="portal__list">{view.documents.map((doc) => <li key={doc.id}><button type="button" onClick={() => void call<{ title: string; text: string }>(`/portal/spaces/${spaceId}/documents/${doc.id}`).then(setReading, (reason: unknown) => setError(String(reason instanceof Error ? reason.message : reason)))}><strong>{doc.title}</strong><small>{t('po.updated', { date: day(doc.updatedAt) })}</small></button></li>)}</ul> : <p>{t('po.nothingShared')}</p>}
      {reading ? <article className="portal__doc" aria-label={reading.title}><h3>{reading.title}</h3>{reading.text.split('\n').filter(Boolean).map((line, index) => <p key={index}>{line}</p>)}<button type="button" onClick={() => setReading(null)}>{t('po.closeDoc')}</button></article> : null}
    </section>
    <section className="portal__card"><h2>{t('cs.files')}</h2>{view.files.length ? <ul className="portal__list">{view.files.map((file) => <li key={file.id}><button type="button" onClick={() => void download(file)}><strong>{file.name}</strong><small>{Math.max(1, Math.round(file.sizeBytes / 1024))} KB</small></button></li>)}</ul> : <p>{t('po.nothingShared')}</p>}</section>
    <section className="portal__card"><h2>{t('po.requests')}</h2>
      <form onSubmit={send} className="portal__form"><label>{t('po.requestLabel')}<textarea rows={3} maxLength={10000} value={text} onChange={(event) => setText(event.target.value)} /></label><button type="submit" className="invite-primary" disabled={busy || !text.trim()}>{t('po.send')}</button>{notice ? <span role="status">{notice}</span> : null}</form>
      {view.requests.length ? <ul className="portal__list">{view.requests.map((request) => <li key={request.id}><strong>{request.title}</strong><small>{t(`po.r.${request.status}` as Key)} · {day(request.createdAt)}</small></li>)}</ul> : null}
    </section>
  </div>;
}
