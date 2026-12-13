'use client';

import Link from 'next/link';
import { useMemo, useState, useSyncExternalStore } from 'react';
import { useT } from '../../i18n';
import type { Key } from '../../i18n/en';
import { useCaptureQueue } from '../capture-sync';
import { readLocalDocument } from '../documents/[documentId]/local-documents';
import { useTaskSync } from '../task-sync';
import { PageHeader, Panel, Pill } from '../ui';
import { useWorkspaceSession } from '../workspace-shell';

const subscribe = (notify: () => void) => { window.addEventListener('online', notify); window.addEventListener('offline', notify); return () => { window.removeEventListener('online', notify); window.removeEventListener('offline', notify); }; };
const subscribeStorage = (notify: () => void) => { window.addEventListener('storage', notify); return () => window.removeEventListener('storage', notify); };
// What each part of AVEN. does without a connection. Nothing is cached for reading offline: workspace data is never stored by the service worker.
const support: { area: Key; level: 'kept' | 'online'; how: Key }[] = [
  { area: 'nav.tasks', level: 'kept', how: 'off.h.tasks' },
  { area: 'nav.documents', level: 'kept', how: 'off.h.documents' },
  { area: 'nav.intake', level: 'kept', how: 'off.h.intake' },
  { area: 'off.a.rest', level: 'online', how: 'off.h.rest' },
];

/** What is waiting on this device to be sent, and what works without a connection. */
export function OfflineStatus() {
  const t = useT();
  const { user, workspace } = useWorkspaceSession();
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
  const { queue, problems } = useTaskSync();
  const captures = useCaptureQueue();
  const [busy, setBusy] = useState(false);
  const prefix = `aven:newdoc:${user.id}:${workspace.id}:`;
  const docKeys = useSyncExternalStore(subscribeStorage, () => { try { return Object.keys(window.localStorage).filter((key) => key.startsWith(prefix)).sort().join('\n'); } catch { return ''; } }, () => '');
  const documents = useMemo(() => docKeys.split('\n').filter(Boolean).map((key) => readLocalDocument(window.localStorage, { userId: user.id, workspaceId: workspace.id }, key.slice(prefix.length))).filter((doc): doc is NonNullable<typeof doc> => Boolean(doc)).map((doc) => ({ id: doc.id, title: doc.title || t('off.untitled') })), [docKeys, prefix, t, user.id, workspace.id]);
  const waiting = queue.length + captures.queue.length + documents.length;
  return (
    <div className="dc-page mo-comms">
      <PageHeader eyebrow={t('off.eyebrow')} title={t('off.title')} description={t('off.lead')} />
      <p className="off-state" role="status"><Pill tone={online ? 'green' : 'amber'}>{online ? t('off.online') : t('off.offline')}</Pill> {waiting ? t('off.waiting', { n: waiting }) : t('off.nothing')}</p>
      <div className="dc-grid">
        <div className="dc-main">
          <Panel title={t('off.onDevice')} subtitle={t('off.onDeviceHelp')}>
            <h3 className="off-sub">{t('off.taskEdits')} ({queue.length})</h3>
            {queue.length ? <ul className="dc-links">{queue.map((change) => <li key={change.id}><Link href={`/workspace/tasks/${change.taskId}`}>{change.taskTitle}</Link><small className="dc-muted">{Object.keys(change.fields).join(', ')}</small></li>)}</ul> : <p className="dc-muted">{t('off.none')}</p>}
            {problems.length ? <p className="dc-muted">{t('off.problems', { n: problems.length })}</p> : null}
            <h3 className="off-sub">{t('off.captures')} ({captures.queue.length})</h3>
            {captures.queue.length ? <ul className="dc-links">{captures.queue.map((item) => <li key={item.key}><span>{item.content.split('\n')[0].slice(0, 120)}</span><small className="dc-muted">{new Date(item.queuedAt).toLocaleString()}</small></li>)}</ul> : <p className="dc-muted">{t('off.none')}</p>}
            <h3 className="off-sub">{t('off.newDocs')} ({documents.length})</h3>
            {documents.length ? <ul className="dc-links">{documents.map((doc) => <li key={doc.id}><Link href={`/workspace/documents/${doc.id}`}>{doc.title}</Link><small className="dc-muted">{t('off.openToSend')}</small></li>)}</ul> : <p className="dc-muted">{t('off.none')}</p>}
            {captures.queue.length && online ? <button type="button" className="rd-btn rd-btn--dark rd-btn--small" disabled={busy} onClick={() => { setBusy(true); void captures.send().finally(() => setBusy(false)); }}>{t('off.sendNow')}</button> : null}
          </Panel>
        </div>
        <aside className="dc-side">
          <div className="dc-side-block">
            <h2>{t('off.what')}</h2>
            <ul className="off-support">{support.map((row) => <li key={row.area}><strong>{t(row.area)}</strong> <Pill tone={row.level === 'kept' ? 'green' : 'neutral'}>{t(row.level === 'kept' ? 'off.kept' : 'off.onlineOnly')}</Pill><small>{t(row.how)}</small></li>)}</ul>
            <p className="dc-muted">{t('off.privacy')}</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
