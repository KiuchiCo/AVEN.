'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useT } from '../../i18n';
import type { Key } from '../../i18n/en';
import { Pill } from '../ui';
import { useWorkspaceApi } from '../use-api';

export type FreshnessState = 'SUPERSEDED' | 'OVERDUE' | 'DUE_SOON' | 'REVIEWED' | 'UNREVIEWED';
export type FreshnessView = { id: string; title: string; freshness: { state: FreshnessState; dueOn: string | null }; reviewEveryDays: number | null; reviewedAt: string | null; reviewedBy: string | null; steward: { id: string; name: string | null } | null; supersededBy: { id: string; title: string | null } | null; signals: { kind: string; text: string; objects: { type: string; id: string; title: string; href: string }[] }[] };
type Member = { userId: string; displayName: string; role: string };
const tones: Record<FreshnessState, 'red' | 'amber' | 'green' | 'neutral' | 'violet'> = { OVERDUE: 'red', DUE_SOON: 'amber', SUPERSEDED: 'violet', REVIEWED: 'green', UNREVIEWED: 'neutral' };

export function FreshnessPill({ state, dueOn }: { state: FreshnessState; dueOn: string | null }) {
  const t = useT();
  return <Pill tone={tones[state]}>{t(`kf.s.${state}` as Key, { date: dueOn ?? '' })}</Pill>;
}

/** How current one Knowledge item is, who looks after it, what replaced it, and the signals that it may need a look. */
export function FreshnessPanel({ itemId, others, initial, onChange }: { itemId: string; others: { id: string; title: string }[]; initial?: FreshnessView; onChange?: (view: FreshnessView) => void }) {
  const t = useT();
  const { call, readOnly } = useWorkspaceApi();
  const [view, setView] = useState<FreshnessView | null>(initial ?? null);
  const [members, setMembers] = useState<Member[]>([]);
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    if (!initial) call<FreshnessView>(`/knowledge/${itemId}/freshness`).then((found) => { if (live) setView(found); }, (reason: unknown) => { if (live) setError(String(reason instanceof Error ? reason.message : reason)); });
    if (!readOnly) call<Member[]>('/members').then((found) => { if (live) setMembers(found.filter((member) => member.role !== 'GUEST')); }, () => undefined);
    return () => { live = false; };
  }, [call, itemId, initial, readOnly]);
  const run = async (path: string, method: string, body: unknown) => {
    setBusy(true); setError('');
    try { const next = await call<FreshnessView>(path, { method, body }); setView(next); onChange?.(next); } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); } finally { setBusy(false); }
  };
  if (!view) return <section className="kf-panel" aria-label={t('kf.title')}><p role="status">{error || t('kn.loading')}</p></section>;
  return (
    <section className="kf-panel" aria-label={t('kf.title')}>
      <div className="kf-head"><FreshnessPill state={view.freshness.state} dueOn={view.freshness.dueOn} /><small>{view.reviewedAt ? t('kf.reviewedBy', { name: view.reviewedBy ?? '—', date: view.reviewedAt.slice(0, 10) }) : t('kf.neverReviewed')}</small></div>
      {error ? <p className="productivity-error" role="alert">{error}</p> : null}
      {view.supersededBy ? <p>{t('kf.replacedBy')} <strong>{view.supersededBy.title ?? '—'}</strong></p> : null}
      {view.signals.length ? <ul className="kf-signals">{view.signals.map((signal, index) => <li key={`${signal.kind}-${index}`}><span className="dc-type">{t(`kf.k.${signal.kind}` as Key)}</span> {signal.text} {signal.objects.map((object) => <Link key={object.id} href={object.href}>{object.title}</Link>)}</li>)}</ul> : <p className="kf-muted">{t('kf.noSignals')}</p>}
      {readOnly ? null : <div className="kf-controls">
        <label>{t('kf.steward')}<select value={view.steward?.id ?? ''} disabled={busy} onChange={(event) => void run(`/knowledge/${itemId}/stewardship`, 'PUT', { stewardId: event.target.value || null })}><option value="">{t('kf.noSteward')}</option>{members.map((member) => <option key={member.userId} value={member.userId}>{member.displayName}</option>)}</select></label>
        <label>{t('kf.cadence')}<select value={view.reviewEveryDays ?? ''} disabled={busy} onChange={(event) => void run(`/knowledge/${itemId}/stewardship`, 'PUT', { reviewEveryDays: event.target.value ? Number(event.target.value) : null })}><option value="">{t('kf.never')}</option>{[30, 60, 90, 180, 365].map((days) => <option key={days} value={days}>{t('kf.every', { n: days })}</option>)}</select></label>
        <label>{t('kf.replacedByField')}<select value={view.supersededBy?.id ?? ''} disabled={busy} onChange={(event) => void run(`/knowledge/${itemId}/supersede`, 'POST', { byId: event.target.value || null })}><option value="">{t('kf.notReplaced')}</option>{others.filter((other) => other.id !== itemId).map((other) => <option key={other.id} value={other.id}>{other.title}</option>)}</select></label>
        <button type="button" className="rd-btn rd-btn--dark rd-btn--small" disabled={busy} onClick={() => void run(`/knowledge/${itemId}/reviewed`, 'POST', {})}>{t('kf.markReviewed')}</button>
      </div>}
    </section>
  );
}
