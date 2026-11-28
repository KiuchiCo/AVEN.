'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useT } from '../../i18n';
import type { Key } from '../../i18n/en';
import { Panel, Pill } from '../ui';
import { useWorkspaceApi } from '../use-api';
import { statusTone, type DecisionSummary } from './decision-types';

/** The decisions linked to one project, with a way to record a new one already linked to it. */
export function ProjectDecisions({ projectId }: { projectId: string }) {
  const t = useT();
  const { call, readOnly } = useWorkspaceApi();
  const [items, setItems] = useState<DecisionSummary[] | null>(null);
  useEffect(() => {
    let live = true;
    call<DecisionSummary[]>(`/decisions?targetType=PROJECT&targetId=${projectId}`).then((found) => { if (live) setItems(found); }, () => { if (live) setItems([]); });
    return () => { live = false; };
  }, [call, projectId]);
  return (
    <Panel icon="target" title={t('dc.projectPanel')} actions={readOnly ? undefined : <Link className="rd-btn rd-btn--soft rd-btn--small" href={`/workspace/decisions?new=1&linkType=PROJECT&linkId=${projectId}`}>{t('dc.new')}</Link>}>
      {items === null ? <p className="pw-muted">{t('dc.loading')}</p> : items.length === 0 ? <p className="pw-muted">{t('dc.noLinks')}</p> : (
        <ul className="pw-rows">
          {items.slice(0, 6).map((item) => (
            <li key={item.id}><Link className="pw-rowlink" href={`/workspace/decisions/${item.id}`}><strong>{item.title}</strong><small><Pill tone={statusTone[item.status]}>{t(`dc.st.${item.status}` as Key)}</Pill>{item._count?.impacts ? ` ${t('dc.toReview', { n: item._count.impacts })}` : ''}</small></Link></li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
