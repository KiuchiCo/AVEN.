'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { useT } from '../../i18n';
import type { Key } from '../../i18n/en';
import { EmptyState, PageHeader, Pill, PillTabs } from '../ui';
import { DecisionInsights } from './decision-record';
import { useWorkspaceApi } from '../use-api';
import { DecisionForm, emptyDraft, payloadOf } from './decision-form';
import { statuses, statusTone, type Decision, type DecisionStatus, type DecisionSummary } from './decision-types';

/** All decisions and commitments in the workspace, with search and status filters. `?new=1&linkType=PROJECT&linkId=…` opens the form pre-linked. */
export function DecisionsWorkspace() {
  const t = useT();
  const router = useRouter();
  const params = useSearchParams();
  const { call, readOnly } = useWorkspaceApi();
  const [items, setItems] = useState<DecisionSummary[] | null>(null);
  const [status, setStatus] = useState<'ALL' | DecisionStatus>('ALL');
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(params.get('new') === '1' && !readOnly);
  const linkType = params.get('linkType'); const linkId = params.get('linkId');

  const load = useCallback(async () => {
    const search = new URLSearchParams();
    if (status !== 'ALL') search.set('status', status);
    if (query.trim()) search.set('q', query.trim());
    try { setItems(await call<DecisionSummary[]>(`/decisions?${search}`)); setError(''); } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); setItems([]); }
  }, [call, status, query]);
  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 200); return () => window.clearTimeout(timer); }, [load]);

  return (
    <div className="dc-page mo-comms">
      <PageHeader eyebrow={t('dc.eyebrow')} title={t('dc.title')} description={t('dc.lead')}>
        {readOnly ? null : <button type="button" className="rd-btn rd-btn--dark" onClick={() => setCreating(true)}>{t('dc.new')}</button>}
      </PageHeader>
      <DecisionInsights />
      <div className="dc-toolbar">
        <PillTabs label={t('dc.f.status')} value={status} onChange={setStatus} items={[{ key: 'ALL', label: t('dc.all') }, ...statuses.map((key) => ({ key, label: t(`dc.st.${key}` as Key) }))]} />
        <input type="search" className="dc-search" value={query} placeholder={t('dc.search')} aria-label={t('dc.search')} onChange={(event) => setQuery(event.target.value)} />
      </div>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {items === null ? <p className="dc-muted" role="status">{t('dc.loading')}</p> : items.length === 0 ? (
        query || status !== 'ALL' ? <p className="dc-muted">{t('dc.noMatch')}</p> : <EmptyState art="check" title={t('dc.emptyTitle')} text={t('dc.emptyText')}>{readOnly ? null : <button type="button" className="rd-btn rd-btn--dark" onClick={() => setCreating(true)}>{t('dc.new')}</button>}</EmptyState>
      ) : (
        <ul className="dc-list">
          {items.map((item) => (
            <li key={item.id}>
              <Link href={`/workspace/decisions/${item.id}`}>
                <span className="dc-list-meta"><Pill tone={statusTone[item.status]}>{t(`dc.st.${item.status}` as Key)}</Pill><span>{t(`dc.kind.${item.kind}` as Key)}</span>{item.owner ? <span>{item.owner.displayName}</span> : null}</span>
                <strong>{item.title}</strong>
                {item.details ? <span className="dc-list-details">{item.details.slice(0, 180)}</span> : null}
                <span className="dc-list-counts">{t('dc.links', { n: item._count?.links ?? 0 })}{item._count?.impacts ? <b>{t('dc.toReview', { n: item._count.impacts })}</b> : null}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {creating ? (
        <DecisionForm title={t('dc.new')} mode="create" initial={emptyDraft} onClose={() => setCreating(false)}
          onSubmit={async (draft) => {
            const links = linkType && linkId ? [{ targetType: linkType, targetId: linkId, relation: 'DECIDES' }] : [];
            const created = await call<Decision>('/decisions', { method: 'POST', body: { ...payloadOf(draft), links, ...(linkType && linkId && linkType !== 'DECISION' ? { sourceType: linkType, sourceId: linkId } : {}) } });
            router.push(`/workspace/decisions/${created.id}`);
          }} />
      ) : null}
    </div>
  );
}
