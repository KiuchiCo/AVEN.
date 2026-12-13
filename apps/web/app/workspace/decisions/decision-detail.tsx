'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useT } from '../../i18n';
import type { Key } from '../../i18n/en';
import { ago } from '../relative-time';
import { PageHeader, Panel, Pill } from '../ui';
import { useWorkspaceApi } from '../use-api';
import { DecisionForm, draftOf, payloadOf, WorkPicker, emptyDraft } from './decision-form';
import { lifecycle, statusTone, type Decision } from './decision-types';
import { DecisionRecord } from './decision-record';

const fieldLabels: Record<string, Key> = { title: 'dc.f.title', details: 'dc.f.details', rationale: 'dc.f.rationale', status: 'dc.f.status', kind: 'dc.f.kind', ownerId: 'dc.f.owner', decidedBy: 'dc.f.decidedBy', decidedOn: 'dc.f.decidedOn', reviewOn: 'dc.f.reviewOn' };

/** One decision: what it says, what it is linked to, what may need review after a change, and its full history. */
export function DecisionDetail({ decisionId }: { decisionId: string }) {
  const t = useT();
  const router = useRouter();
  const { call, readOnly } = useWorkspaceApi();
  const [decision, setDecision] = useState<Decision | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [superseding, setSuperseding] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    call<Decision>(`/decisions/${decisionId}`).then((found) => { if (live) setDecision(found); }, (reason: unknown) => { if (live) setError(reason instanceof Error ? reason.message : String(reason)); });
    return () => { live = false; };
  }, [call, decisionId]);
  const act = async (path: string, method: string, body?: unknown) => {
    setBusy(true); setError('');
    try { setDecision(await call<Decision>(path, { method, body })); } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); } finally { setBusy(false); }
  };

  if (!decision) return <div className="dc-page mo-comms">{error ? <p className="form-error" role="alert">{error}</p> : <p className="dc-muted" role="status">{t('dc.loading')}</p>}<Link className="rd-btn rd-btn--soft" href="/workspace/decisions">{t('dc.back')}</Link></div>;
  const editable = !readOnly && decision.status !== 'SUPERSEDED';
  return (
    <div className="dc-page mo-comms">
      <Link className="dc-back" href="/workspace/decisions">← {t('dc.back')}</Link>
      <PageHeader eyebrow={<><Pill tone={statusTone[decision.status]}>{t(`dc.st.${decision.status}` as Key)}</Pill> {t(`dc.kind.${decision.kind}` as Key)}</>} title={decision.title} description={decision.details || undefined}>
        {editable ? <>
          <button type="button" className="rd-btn rd-btn--soft" onClick={() => setEditing(true)}>{t('dc.edit')}</button>
          {lifecycle[decision.status].map((next) => <button key={next} type="button" className="rd-btn rd-btn--soft" disabled={busy} onClick={() => void act(`/decisions/${decision.id}`, 'PATCH', { status: next })}>{t(`sy.dc.move.${next}` as Key)}</button>)}
          <button type="button" className="rd-btn rd-btn--dark" onClick={() => setSuperseding(true)}>{t('dc.supersede')}</button>
        </> : null}
      </PageHeader>
      {readOnly ? <p className="dc-muted">{t('dc.readOnly')}</p> : null}
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {decision.supersededBy ? <p className="dc-banner">{t('dc.replacedBy')}: <Link href={`/workspace/decisions/${decision.supersededBy.id}`}>{decision.supersededBy.title}</Link></p> : null}

      <div className="dc-grid">
        <div className="dc-main">
          <DecisionRecord decision={decision} editable={editable} busy={busy} onSave={(body) => void act(`/decisions/${decision.id}`, 'PATCH', body)} />
          {decision.impacts.length ? (
            <Panel title={t('dc.impact')} subtitle={t('dc.impactHelp')} className="dc-impact">
              <ul className="dc-impacts">
                {decision.impacts.map((impact) => (
                  <li key={impact.id}>
                    <div className="dc-impact-head"><Pill tone={impact.basis === 'LINK' ? 'bronze' : 'violet'}>{t(`dc.basis.${impact.basis}` as Key)}</Pill>{impact.state === 'DEFERRED' ? <Pill>{t('dc.deferred')}</Pill> : null}<Link href={impact.target.href}><span className="dc-type">{t(`dc.type.${impact.target.type}` as Key)}</span>{impact.target.title}</Link></div>
                    <p>{impact.reason}</p>
                    {readOnly ? null : <div className="dc-impact-actions">
                      <button type="button" className="rd-btn rd-btn--dark rd-btn--small" disabled={busy} onClick={() => void act(`/decisions/${decision.id}/impacts/${impact.id}`, 'POST', { state: 'ACCEPTED' })}>{t('dc.accept')}</button>
                      <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={busy} onClick={() => void act(`/decisions/${decision.id}/impacts/${impact.id}`, 'POST', { state: 'DISMISSED' })}>{t('dc.dismiss')}</button>
                      {impact.state === 'OPEN' ? <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={busy} onClick={() => void act(`/decisions/${decision.id}/impacts/${impact.id}`, 'POST', { state: 'DEFERRED' })}>{t('dc.defer')}</button> : null}
                    </div>}
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}

          <Panel title={t('dc.linked')} subtitle={t('dc.linkedHelp')}>
            {decision.links.length ? (
              <ul className="dc-links">
                {decision.links.map((link) => (
                  <li key={link.id}>
                    <span className="dc-rel">{t(`dc.rel.${link.relation}` as Key)}</span>
                    <Link href={link.target.href}><span className="dc-type">{t(`dc.type.${link.target.type}` as Key)}</span>{link.target.title}</Link>
                    {editable ? <button type="button" className="dc-icon-btn" aria-label={`${t('dc.remove')}: ${link.target.title}`} disabled={busy} onClick={() => void act(`/decisions/${decision.id}/links/${link.id}`, 'DELETE')}>×</button> : null}
                  </li>
                ))}
              </ul>
            ) : <p className="dc-muted">{t('dc.noLinks')}</p>}
            {editable ? <WorkPicker exclude={[decision.id, ...decision.links.map((link) => link.target.id)]} onPick={(target, relation) => act(`/decisions/${decision.id}/links`, 'POST', { targetType: target.type, targetId: target.id, relation })} /> : null}
          </Panel>

          {decision.rationale ? <Panel title={t('dc.f.rationale')}><p className="dc-text">{decision.rationale}</p></Panel> : null}
        </div>

        <aside className="dc-side">
          <dl className="dc-facts">
            <div><dt>{t('dc.f.owner')}</dt><dd>{decision.owner?.displayName ?? '—'}</dd></div>
            <div><dt>{t('dc.f.decidedBy')}</dt><dd>{decision.decidedBy ?? '—'}</dd></div>
            <div><dt>{t('dc.f.decidedOn')}</dt><dd>{decision.decidedOn?.slice(0, 10) ?? '—'}</dd></div>
            <div><dt>{t('dc.f.reviewOn')}</dt><dd>{decision.reviewOn?.slice(0, 10) ?? '—'}</dd></div>
            {decision.source ? <div><dt>{t('dc.source')}</dt><dd><Link href={decision.source.href}>{decision.source.title}</Link></dd></div> : decision.sourceLabel ? <div><dt>{t('dc.source')}</dt><dd>{decision.sourceLabel}</dd></div> : null}
            {decision.supersedes.length ? <div><dt>{t('dc.replaces')}</dt><dd>{decision.supersedes.map((old) => <Link key={old.id} href={`/workspace/decisions/${old.id}`}>{old.title}</Link>)}</dd></div> : null}
          </dl>
          {decision.inbound.length ? <div className="dc-side-block"><h2>{t('dc.dependents')}</h2><ul>{decision.inbound.map((item) => <li key={item.decision.id}><span className="dc-rel">{t(`dc.rel.${item.relation}` as Key)}</span><Link href={`/workspace/decisions/${item.decision.id}`}>{item.decision.title}</Link></li>)}</ul></div> : null}
          <div className="dc-side-block">
            <h2>{t('dc.history')}</h2>
            <ol className="dc-history">
              {decision.revisions.map((revision) => (
                <li key={revision.id}>
                  <span>{revision.actor.displayName} · <time dateTime={revision.createdAt}>{ago(revision.createdAt)}</time></span>
                  {Object.entries(revision.changes).map(([field, change]) => <p key={field}>{field === 'created' ? `${t('dc.created')}: ${change.to}` : `${fieldLabels[field] ? t(fieldLabels[field]) : field}: ${change.from} → ${change.to}`}</p>)}
                </li>
              ))}
            </ol>
          </div>
        </aside>
      </div>

      {editing ? <DecisionForm title={t('dc.edit')} mode="edit" initial={draftOf(decision)} onClose={() => setEditing(false)} onSubmit={async (draft) => { setDecision(await call<Decision>(`/decisions/${decision.id}`, { method: 'PATCH', body: payloadOf(draft, false) })); setEditing(false); }} /> : null}
      {superseding ? (
        <DecisionForm title={t('dc.supersedeTitle')} mode="supersede" initial={{ ...emptyDraft, kind: decision.kind, ownerId: decision.ownerId ?? '' }} onClose={() => setSuperseding(false)}
          onSubmit={async (draft) => { const next = await call<Decision>(`/decisions/${decision.id}/supersede`, { method: 'POST', body: payloadOf(draft, false) }); setSuperseding(false); router.push(`/workspace/decisions/${next.id}`); }}>
          <p className="dc-muted">{t('dc.supersedeHelp')}</p>
        </DecisionForm>
      ) : null}
    </div>
  );
}
