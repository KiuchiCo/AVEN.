'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useT } from '../../i18n';
import type { Key } from '../../i18n/en';
import { useWorkspaceApi } from '../use-api';

/** The intelligence systems' own navigation: one row of links under the Intelligence page, so the dock stays as it is. */
const sections: { href: string; key: Key }[] = [
  { href: '/workspace/intelligence', key: 'sy.nav.assistant' },
  { href: '/workspace/intelligence/pulse', key: 'sy.nav.pulse' },
  { href: '/workspace/intelligence/graph', key: 'sy.nav.graph' },
  { href: '/workspace/intelligence/planner', key: 'sy.nav.planner' },
  { href: '/workspace/intelligence/workload', key: 'sy.nav.workload' },
  { href: '/workspace/intelligence/focus', key: 'sy.nav.focus' },
  { href: '/workspace/intelligence/learning', key: 'sy.nav.learning' },
  { href: '/workspace/intelligence/memory', key: 'sy.nav.memory' },
  { href: '/workspace/intelligence/mission', key: 'sy.nav.mission' },
  { href: '/workspace/intelligence/dashboards', key: 'sy.nav.dashboards' },
  { href: '/workspace/intelligence/marketplace', key: 'sy.nav.marketplace' },
];

export function HubNav() {
  const t = useT();
  const path = usePathname();
  return <nav className="sy-nav" aria-label={t('sy.nav.label')}>
    {sections.map((section) => <Link key={section.href} href={section.href} aria-current={path === section.href ? 'page' : undefined} className={path === section.href ? 'is-active' : ''}>{t(section.key)}</Link>)}
  </nav>;
}

/** Loads one API path (relative to the workspace) and reloads on demand. Errors are the server's own message. */
export function useLoad<T>(path: string | null) {
  const { call } = useWorkspaceApi();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!path) return;
    let live = true;
    call<T>(path).then((found) => { if (live) { setData(found); setError(''); } }, (reason: unknown) => { if (live) { setError(reason instanceof Error ? reason.message : String(reason)); setData(null); } });
    return () => { live = false; };
  }, [call, path, tick]);
  return { data, error, loading: Boolean(path) && data === null && !error, reload: useCallback(() => setTick((value) => value + 1), []), setData };
}

/** Runs one action at a time with a busy flag and an error message, then calls `after` (usually a reload). */
export function useAction() {
  const { call, readOnly } = useWorkspaceApi();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const run = useCallback(async <T,>(work: (api: typeof call) => Promise<T>, after?: (result: T) => void) => {
    setBusy(true); setError(''); setNotice('');
    try { const result = await work(call); after?.(result); return result; } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); return undefined; } finally { setBusy(false); }
  }, [call]);
  return { run, busy, error, notice, setNotice, setError, readOnly, call };
}

export function Status({ error, notice, loading }: { error?: string; notice?: string; loading?: boolean }) {
  const t = useT();
  return <>
    {error ? <p className="form-error" role="alert">{error}</p> : null}
    {notice ? <p className="sy-notice" role="status">{notice}</p> : null}
    {loading ? <p className="dc-muted" aria-busy="true">{t('dc.loading')}</p> : null}
  </>;
}

/** A labelled number or text, with whether it is estimated or measured. */
export function Fact({ label, value, basis }: { label: ReactNode; value: ReactNode; basis?: 'estimated' | 'measured' }) {
  const t = useT();
  return <div className="sy-fact"><span>{label}</span><strong>{value}</strong>{basis ? <em className={`sy-basis sy-basis--${basis}`}>{t(basis === 'estimated' ? 'sy.estimated' : 'sy.measured')}</em> : null}</div>;
}

export const day = (value: string | Date | null | undefined) => (value ? new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '—');
export const time = (value: string | Date) => new Date(value).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const hours = (minutes: number) => (minutes >= 60 ? `${Math.round(minutes / 6) / 10} h` : `${minutes} min`);
