'use client';

import { useEffect, useId, useState, type FormEvent } from 'react';
import { useT } from '../../i18n';
import type { Key } from '../../i18n/en';
import { Modal } from '../projects/project-ui';
import { useWorkspaceApi } from '../use-api';
import { relations, searchTypes, type Decision, type DecisionKind, type DecisionStatus, type Relation, type Target } from './decision-types';

type Member = { userId: string; displayName: string; role: string };
export type DecisionDraft = { kind: DecisionKind; title: string; details: string; rationale: string; status: DecisionStatus; ownerId: string; decidedBy: string; decidedOn: string; reviewOn: string };
export const emptyDraft: DecisionDraft = { kind: 'DECISION', title: '', details: '', rationale: '', status: 'ACTIVE', ownerId: '', decidedBy: '', decidedOn: '', reviewOn: '' };
export const draftOf = (decision: Decision): DecisionDraft => ({ kind: decision.kind, title: decision.title, details: decision.details, rationale: decision.rationale ?? '', status: decision.status, ownerId: decision.ownerId ?? '', decidedBy: decision.decidedBy ?? '', decidedOn: decision.decidedOn?.slice(0, 10) ?? '', reviewOn: decision.reviewOn?.slice(0, 10) ?? '' });
/** What the API accepts: empty optional fields are sent as null so they can be cleared. */
export const payloadOf = (draft: DecisionDraft, withStatus = true) => ({
  kind: draft.kind, title: draft.title.trim(), details: draft.details, rationale: draft.rationale.trim() || null, ...(withStatus ? { status: draft.status } : {}),
  ownerId: draft.ownerId || null, decidedBy: draft.decidedBy.trim() || null, decidedOn: draft.decidedOn || null, reviewOn: draft.reviewOn || null,
});

/** Create, edit or supersede a decision in a dialog. */
export function DecisionForm({ title, initial, mode, onClose, onSubmit, children }: { title: string; initial: DecisionDraft; mode: 'create' | 'edit' | 'supersede'; onClose: () => void; onSubmit: (draft: DecisionDraft) => Promise<void>; children?: React.ReactNode }) {
  const t = useT();
  const { call } = useWorkspaceApi();
  const id = useId();
  const [draft, setDraft] = useState(initial);
  const [members, setMembers] = useState<Member[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { call<Member[]>('/members').then((list) => setMembers(list.filter((member) => member.role !== 'GUEST'))).catch(() => setMembers([])); }, [call]);
  const set = <K extends keyof DecisionDraft>(key: K, value: DecisionDraft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try { await onSubmit(draft); } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); setBusy(false); }
  }
  return (
    <Modal title={title} onClose={onClose} size="lg" footer={<><button type="button" className="rd-btn rd-btn--soft" onClick={onClose}>{t('dc.cancel')}</button><button type="submit" form={id} className="rd-btn rd-btn--dark" disabled={busy || !draft.title.trim()}>{t('dc.save')}</button></>}>
      <form id={id} className="dc-form" onSubmit={submit}>
        {children}
        <div className="dc-form-row">
          {mode !== 'supersede' ? <label>{t('dc.f.kind')}<select value={draft.kind} onChange={(event) => set('kind', event.target.value as DecisionKind)}><option value="DECISION">{t('dc.kind.DECISION')}</option><option value="COMMITMENT">{t('dc.kind.COMMITMENT')}</option></select></label> : null}
          {mode === 'create' ? <label>{t('dc.f.status')}<select value={draft.status} onChange={(event) => set('status', event.target.value as DecisionStatus)}><option value="ACTIVE">{t('dc.st.ACTIVE')}</option><option value="DRAFT">{t('dc.st.DRAFT')}</option><option value="UNDER_REVIEW">{t('dc.st.UNDER_REVIEW')}</option></select></label> : null}
        </div>
        <label>{t('dc.f.title')}<input required maxLength={200} value={draft.title} onChange={(event) => set('title', event.target.value)} /></label>
        <label>{t('dc.f.details')}<textarea rows={4} maxLength={20000} value={draft.details} onChange={(event) => set('details', event.target.value)} /></label>
        <label>{t('dc.f.rationale')}<textarea rows={2} maxLength={10000} value={draft.rationale} onChange={(event) => set('rationale', event.target.value)} /></label>
        <div className="dc-form-row">
          <label>{t('dc.f.owner')}<select value={draft.ownerId} onChange={(event) => set('ownerId', event.target.value)}><option value="">{t('dc.f.noOwner')}</option>{members.map((member) => <option key={member.userId} value={member.userId}>{member.displayName}</option>)}</select></label>
          <label>{t('dc.f.decidedBy')}<input maxLength={120} value={draft.decidedBy} onChange={(event) => set('decidedBy', event.target.value)} /></label>
        </div>
        <div className="dc-form-row">
          <label>{t('dc.f.decidedOn')}<input type="date" value={draft.decidedOn} onChange={(event) => set('decidedOn', event.target.value)} /></label>
          <label>{t('dc.f.reviewOn')}<input type="date" value={draft.reviewOn} onChange={(event) => set('reviewOn', event.target.value)} /></label>
        </div>
        {error ? <p className="form-error" role="alert">{error}</p> : null}
      </form>
    </Modal>
  );
}

/** Finds canonical work through workspace search (which already respects permissions) and returns the chosen object with a relationship. */
export function WorkPicker({ onPick, exclude }: { onPick: (target: Target, relation: Relation) => void | Promise<void>; exclude?: string[] }) {
  const t = useT();
  const { call } = useWorkspaceApi();
  const [query, setQuery] = useState('');
  const [relation, setRelation] = useState<Relation>('DECIDES');
  const [results, setResults] = useState<Target[]>([]);
  useEffect(() => {
    const clean = query.trim();
    const timer = window.setTimeout(() => {
      if (clean.length < 2) { setResults([]); return; }
      call<{ results: { id: string; type: string; title: string; href: string }[] }>(`/search?q=${encodeURIComponent(clean)}`)
        .then(({ results: found }) => setResults(found.filter((item) => searchTypes[item.type] && !exclude?.includes(item.id)).map((item) => ({ id: item.id, type: searchTypes[item.type], title: item.title, href: item.href }))))
        .catch(() => setResults([]));
    }, 220);
    return () => window.clearTimeout(timer);
  }, [query, call, exclude]);
  return (
    <div className="dc-picker">
      <div className="dc-form-row">
        <label className="dc-grow">{t('dc.addLink')}<input type="search" value={query} placeholder={t('dc.findWork')} onChange={(event) => setQuery(event.target.value)} /></label>
        <label>{t('dc.relation')}<select value={relation} onChange={(event) => setRelation(event.target.value as Relation)}>{relations.map((item) => <option key={item} value={item}>{t(`dc.rel.${item}` as Key)}</option>)}</select></label>
      </div>
      {results.length ? <ul className="dc-results">{results.map((item) => <li key={item.id}><button type="button" onClick={() => { void onPick(item, relation); setQuery(''); setResults([]); }}><span className="dc-type">{t(`dc.type.${item.type}` as Key)}</span>{item.title}</button></li>)}</ul> : null}
    </div>
  );
}
