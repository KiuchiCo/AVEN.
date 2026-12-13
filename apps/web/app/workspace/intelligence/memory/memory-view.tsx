'use client';

import { useState, type FormEvent, useRef } from 'react';
import { useFlip } from '../../motion/use-flip';
import { useT } from '../../../i18n';
import type { Key } from '../../../i18n/en';
import { EmptyState, PageHeader, Panel, Pill, PillTabs } from '../../ui';
import { HubNav, Status, day, useAction, useLoad } from '../hub';

type Memory = { id: string; scope: string; kind: string; subject: string; content: string; status: string; sensitive: boolean; sourceType: string; sourceLabel: string | null; reason: string | null; version: number; expiresAt: string | null; expired: boolean; conflicts: { id: string; content: string }[]; canDecide: boolean; mine: boolean; projectName: string | null; updatedAt: string };
type List = { items: Memory[]; counts: { candidates: number; active: number; conflicts: number }; allowMemory: boolean; canReview: boolean };
type Detail = Memory & { versions: { version: number; content: string; status: string; note: string | null; createdAt: string }[] };

/** What AVEN remembers: see, add, review, correct, revert, expire and delete. Sensitive things are only kept with consent. */
export function MemoryView() {
  const t = useT();
  const [status, setStatus] = useState('ACTIVE');
  const [scope, setScope] = useState('');
  const [q, setQ] = useState('');
  const list = useLoad<List>(`/memory?status=${status}${scope ? `&scope=${scope}` : ''}${q ? `&q=${encodeURIComponent(q)}` : ''}`);
  const [openId, setOpenId] = useState<string | null>(null);
  const detail = useLoad<Detail>(openId ? `/memory/${openId}` : null);
  const action = useAction();
  const cards = useRef<HTMLUListElement>(null);
  useFlip(cards, (list.data?.items ?? []).map((memory) => memory.id).join());
  const [draft, setDraft] = useState({ scope: 'PERSONAL', kind: 'FACT', subject: '', content: '', consent: false });
  const [editing, setEditing] = useState('');

  const add = (event: FormEvent) => {
    event.preventDefault();
    void action.run((call) => call('/memory', { method: 'POST', body: { scope: draft.scope, kind: draft.kind, content: draft.content, ...(draft.subject ? { subject: draft.subject } : {}), ...(draft.consent ? { consent: true } : {}) } }), () => { setDraft({ ...draft, subject: '', content: '', consent: false }); list.reload(); });
  };
  const review = (id: string, decision: string) => void action.run((call) => call(`/memory/${id}/review`, { method: 'POST', body: { decision } }), () => { list.reload(); detail.reload(); });

  return <div className="dc-page mo-comms sy-page sy-page--memory">
    <HubNav />
    <PageHeader title={t('sy.memory.title')} description={t('sy.memory.lead')}>
      {action.readOnly ? null : <button type="button" className="rd-btn rd-btn--soft" disabled={action.busy} onClick={() => void action.run((call) => call<{ created: number; skippedSensitive: number }>('/memory/scan', { method: 'POST' }), (result) => { action.setNotice(t('sy.memory.scanned', { n: result.created, s: result.skippedSensitive })); list.reload(); })}>{t('sy.memory.scan')}</button>}
    </PageHeader>
    {list.data && !list.data.allowMemory ? <p className="dc-banner">{t('sy.memory.off')}</p> : null}
    <div className="sy-toolbar">
      <PillTabs label={t('sy.status')} value={status} onChange={setStatus} items={[{ key: 'ACTIVE', label: t('sy.memory.active'), count: list.data?.counts.active }, { key: 'CANDIDATE', label: t('sy.memory.review'), count: list.data?.counts.candidates }, { key: 'ARCHIVED', label: t('sy.memory.archived') }, { key: 'REJECTED', label: t('sy.memory.rejected') }]} />
      <label className="sy-inline">{t('sy.scope')}<select value={scope} onChange={(event) => setScope(event.target.value)}><option value="">{t('sy.all')}</option>{['PERSONAL', 'WORKSPACE', 'PROJECT', 'AGENT'].map((value) => <option key={value} value={value}>{t(`sy.memory.scope.${value}` as Key)}</option>)}</select></label>
      <label className="sy-grow"><span className="sr-only">{t('sy.search')}</span><input className="dc-search" value={q} onChange={(event) => setQ(event.target.value)} placeholder={t('sy.search')} /></label>
    </div>
    <Status error={list.error || action.error} notice={action.notice} loading={list.loading} />
    {list.data?.counts.conflicts ? <p className="dc-banner">{t('sy.memory.conflicts', { n: list.data.counts.conflicts })}</p> : null}
    <div className="dc-grid">
      <div className="dc-main">
        {list.data && !list.data.items.length ? <EmptyState art="stack" title={t('sy.memory.empty')} text={t('sy.memory.emptyText')} /> : null}
        <ul ref={cards} className="sy-cards">{(list.data?.items ?? []).map((memory) => <li key={memory.id} data-flip-key={memory.id} className="sy-card">
          <div className="sy-card-head"><span className="dc-type">{t(`sy.memory.scope.${memory.scope}` as Key)}</span><span className="dc-type">{t(`sy.memory.kind.${memory.kind}` as Key)}</span>{memory.sensitive ? <Pill tone="amber">{t('sy.memory.sensitive')}</Pill> : null}{memory.expired ? <Pill tone="neutral">{t('sy.memory.expired')}</Pill> : null}{memory.conflicts.length ? <Pill tone="red">{t('sy.memory.conflict')}</Pill> : null}{memory.projectName ? <span className="dc-muted">{memory.projectName}</span> : null}</div>
          <h3>{memory.subject}</h3><p>{memory.content}</p>
          <p className="dc-muted">{t('sy.source')}: {memory.sourceLabel ?? memory.sourceType}{memory.reason ? ` — ${memory.reason}` : ''} · v{memory.version} · {day(memory.updatedAt)}</p>
          {memory.conflicts.map((other) => <p key={other.id} className="sy-conflict">{t('sy.memory.conflictWith')}: “{other.content}”</p>)}
          <div className="sy-card-actions">
            <button type="button" className="rd-btn rd-btn--soft rd-btn--small" onClick={() => setOpenId(memory.id)}>{t('sy.details')}</button>
            {memory.canDecide && memory.status === 'CANDIDATE' ? <><button type="button" className="rd-btn rd-btn--small" disabled={action.busy} onClick={() => review(memory.id, 'approve')}>{t('sy.approve')}</button><button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={action.busy} onClick={() => review(memory.id, 'reject')}>{t('sy.reject')}</button></> : null}
            {memory.canDecide && memory.status === 'ACTIVE' ? <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={action.busy} onClick={() => review(memory.id, 'archive')}>{t('sy.memory.expire')}</button> : null}
            {memory.canDecide && ['ARCHIVED', 'REJECTED'].includes(memory.status) ? <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={action.busy} onClick={() => review(memory.id, 'restore')}>{t('sy.restore')}</button> : null}
          </div>
        </li>)}</ul>
      </div>
      <aside className="dc-side">
        {action.readOnly ? <p className="dc-muted">{t('sy.readOnly')}</p> : <form className="dc-form" onSubmit={add}>
          <h2>{t('sy.memory.add')}</h2>
          <label>{t('sy.scope')}<select value={draft.scope} onChange={(event) => setDraft({ ...draft, scope: event.target.value })}><option value="PERSONAL">{t('sy.memory.scope.PERSONAL')}</option><option value="WORKSPACE">{t('sy.memory.scope.WORKSPACE')}</option></select></label>
          <label>{t('sy.memory.kindLabel')}<select value={draft.kind} onChange={(event) => setDraft({ ...draft, kind: event.target.value })}>{['FACT', 'PREFERENCE', 'PROCESS', 'GLOSSARY', 'CONTEXT'].map((value) => <option key={value} value={value}>{t(`sy.memory.kind.${value}` as Key)}</option>)}</select></label>
          <label>{t('sy.memory.subject')}<input value={draft.subject} maxLength={120} onChange={(event) => setDraft({ ...draft, subject: event.target.value })} /></label>
          <label>{t('sy.memory.content')}<textarea required value={draft.content} maxLength={2000} rows={4} onChange={(event) => setDraft({ ...draft, content: event.target.value })} /></label>
          <label className="sy-consent"><input type="checkbox" checked={draft.consent} onChange={(event) => setDraft({ ...draft, consent: event.target.checked })} />{t('sy.memory.consent')}</label>
          <p className="dc-muted">{draft.scope === 'PERSONAL' ? t('sy.memory.personalHelp') : t('sy.memory.sharedHelp')}</p>
          <button className="rd-btn" type="submit" disabled={action.busy}>{t('sy.save')}</button>
        </form>}
      </aside>
    </div>
    {detail.data ? <Panel title={detail.data.subject} subtitle={t('sy.memory.history')} actions={<button type="button" className="rd-btn rd-btn--soft rd-btn--small" onClick={() => setOpenId(null)}>{t('sy.close')}</button>}>
      {detail.data.canDecide ? <form className="dc-form" onSubmit={(event) => { event.preventDefault(); void action.run((call) => call(`/memory/${detail.data!.id}`, { method: 'PATCH', body: { content: editing || detail.data!.content, note: 'Corrected', ...(detail.data!.sensitive ? { consent: true } : {}) } }), () => { setEditing(''); detail.reload(); list.reload(); }); }}>
        <label>{t('sy.memory.correct')}<textarea rows={3} value={editing || detail.data.content} onChange={(event) => setEditing(event.target.value)} /></label>
        <div className="sy-card-actions"><button className="rd-btn rd-btn--small" type="submit" disabled={action.busy}>{t('sy.save')}</button><button type="button" className="rd-btn rd-btn--soft rd-btn--small is-danger" disabled={action.busy} onClick={() => { if (window.confirm(t('sy.memory.deleteConfirm'))) void action.run((call) => call(`/memory/${detail.data!.id}`, { method: 'DELETE' }), () => { setOpenId(null); list.reload(); }); }}>{t('sy.delete')}</button></div>
      </form> : null}
      <ul className="dc-history">{detail.data.versions.map((version) => <li key={version.version}><span>v{version.version} · {new Date(version.createdAt).toLocaleString()} · {version.note ?? version.status}</span><p>{version.content}</p>{detail.data!.canDecide && version.version !== detail.data!.version ? <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={action.busy} onClick={() => void action.run((call) => call(`/memory/${detail.data!.id}/versions/${version.version}/revert`, { method: 'POST' }), () => { detail.reload(); list.reload(); })}>{t('sy.memory.revert')}</button> : null}</li>)}</ul>
    </Panel> : null}
  </div>;
}
