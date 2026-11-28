'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useT } from '../../../i18n';
import { EmptyState, PageHeader } from '../../ui';
import { useWorkspaceApi } from '../../use-api';
import { FreshnessPanel, type FreshnessView } from '../freshness-panel';

/** Knowledge that needs a look: overdue or due for review, replaced, or with something it relies on changed. */
export function KnowledgeReview() {
  const t = useT();
  const { call } = useWorkspaceApi();
  const [items, setItems] = useState<FreshnessView[] | null>(null);
  const [all, setAll] = useState<{ id: string; title: string }[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    call<FreshnessView[]>('/knowledge-review').then((found) => { if (live) setItems(found); }, (reason: unknown) => { if (live) { setItems([]); setError(String(reason instanceof Error ? reason.message : reason)); } });
    call<{ items: { id: string; title: string }[] }>('/knowledge').then((found) => { if (live) setAll(found.items); }, () => undefined);
    return () => { live = false; };
  }, [call]);
  return (
    <div className="dc-page">
      <Link className="dc-back" href="/workspace/knowledge">← {t('nav.knowledge')}</Link>
      <PageHeader eyebrow={t('nav.knowledge')} title={t('kf.reviewTitle')} description={t('kf.reviewLead')} />
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {items === null ? <p className="dc-muted">{t('kn.loading')}</p> : items.length === 0 ? <EmptyState art="check" title={t('kf.allCurrent')} text={t('kf.allCurrentHint')} /> : (
        <ul className="kf-review">{items.map((item) => <li key={item.id}><h2>{item.title}</h2><FreshnessPanel itemId={item.id} initial={item} others={all} /></li>)}</ul>
      )}
    </div>
  );
}
