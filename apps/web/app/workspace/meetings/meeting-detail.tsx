'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useT } from '../../i18n';
import type { Key } from '../../i18n/en';
import { PageHeader, Panel, Pill } from '../ui';
import { useWorkspaceApi } from '../use-api';

type Proposal = { id: string; kind: 'ACTION' | 'DECISION' | 'QUESTION' | 'RISK'; text: string; title: string; ownerId: string | null; dueAt: string | null; inferred: string[]; origin: 'PATTERN' | 'AI'; state: 'PROPOSED' | 'CONFIRMED' | 'DISMISSED'; resultType?: 'TASK' | 'DECISION'; resultId?: string };
type Meeting = { id: string; title: string; notes: string; notesKind: 'NOTES' | 'TRANSCRIPT'; agenda: { type: string; id: string; title: string; href: string | null; why: string }[]; proposals: Proposal[]; project: { id: string; name: string } | null; event: { id: string; title: string; startsAt: string } | null; duplicates?: { proposalId: string; candidates: { id: string; title: string; why: string }[] } };
type Member = { userId: string; displayName: string; role: string };
type Edit = { title: string; ownerId: string; dueAt: string };

/** One meeting: its agenda, the notes a person typed or pasted, and the proposals they review one by one. */
export function MeetingDetail({ meetingId }: { meetingId: string }) {
  const t = useT();
  const { call, readOnly } = useWorkspaceApi();
  const [meeting, setMeeting] = useState<Meeting | null>(null);
  const [notes, setNotes] = useState(''); const [kind, setKind] = useState<'NOTES' | 'TRANSCRIPT'>('NOTES');
  const [members, setMembers] = useState<Member[]>([]);
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [duplicates, setDuplicates] = useState<Meeting['duplicates'] | null>(null);
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [saved, setSaved] = useState(false);

  useEffect(() => {
    let live = true;
    call<Meeting>(`/meetings/${meetingId}`).then((found) => { if (!live) return; setMeeting(found); setNotes(found.notes); setKind(found.notesKind); }, (reason: unknown) => { if (live) setError(String(reason instanceof Error ? reason.message : reason)); });
    call<Member[]>('/members').then((found) => { if (live) setMembers(found.filter((member) => member.role !== 'GUEST')); }, () => undefined);
    return () => { live = false; };
  }, [call, meetingId]);

  const run = async (work: () => Promise<Meeting>) => {
    setBusy(true); setError('');
    try { const next = await work(); setMeeting(next); setDuplicates(next.duplicates ?? null); } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); } finally { setBusy(false); }
  };
  const edit = (proposal: Proposal): Edit => edits[proposal.id] ?? { title: proposal.title, ownerId: proposal.ownerId ?? '', dueAt: proposal.dueAt?.slice(0, 10) ?? '' };
  const setEdit = (id: string, patch: Partial<Edit>, proposal: Proposal) => setEdits((current) => ({ ...current, [id]: { ...edit(proposal), ...patch } }));
  const decide = (proposal: Proposal, action: 'confirm' | 'dismiss' | 'link', extra: Record<string, unknown> = {}) => {
    const fields = edit(proposal);
    return run(() => call<Meeting>(`/meetings/${meetingId}/proposals/${proposal.id}`, { method: 'POST', body: { action, title: fields.title, ...(proposal.kind === 'ACTION' ? { ownerId: fields.ownerId || null, dueAt: fields.dueAt ? `${fields.dueAt}T12:00:00.000Z` : null } : {}), ...extra } }));
  };

  if (!meeting) return <div className="dc-page mo-comms"><p className="dc-muted" role="status">{error || t('dc.loading')}</p><Link className="rd-btn rd-btn--soft" href="/workspace/meetings">{t('mt.back')}</Link></div>;
  const pending = meeting.proposals.filter((proposal) => proposal.state === 'PROPOSED');
  const done = meeting.proposals.filter((proposal) => proposal.state !== 'PROPOSED');
  return (
    <div className="dc-page mo-comms">
      <Link className="dc-back" href="/workspace/meetings">← {t('mt.back')}</Link>
      <PageHeader eyebrow={t('mt.eyebrow')} title={meeting.title} description={[meeting.event ? `${t('mt.event')}: ${meeting.event.title}` : '', meeting.project ? `${t('mt.project')}: ${meeting.project.name}` : ''].filter(Boolean).join(' · ') || undefined} />
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      <div className="dc-grid">
        <div className="dc-main">
          <Panel title={t('mt.notes')} subtitle={t('mt.notesHelp')}>
            <div className="mt-notes">
              <div className="mt-kind" role="radiogroup" aria-label={t('mt.notes')}>{(['NOTES', 'TRANSCRIPT'] as const).map((value) => <button key={value} type="button" role="radio" aria-checked={kind === value} disabled={readOnly} onClick={() => setKind(value)}>{t(`mt.kind.${value}` as Key)}</button>)}</div>
              <label className="dc-trap-label"><span className="visually-hidden">{t('mt.notes')}</span><textarea rows={10} value={notes} readOnly={readOnly} onChange={(event) => { setNotes(event.target.value); setSaved(false); }} /></label>
              {readOnly ? null : <div className="dc-impact-actions">
                <button type="button" className="rd-btn rd-btn--soft" disabled={busy} onClick={() => void run(async () => { const next = await call<Meeting>(`/meetings/${meetingId}`, { method: 'PATCH', body: { notes, notesKind: kind } }); setSaved(true); return next; })}>{t('mt.saveNotes')}</button>
                {saved ? <span className="dc-muted" role="status">{t('mt.saved')}</span> : null}
                <button type="button" className="rd-btn rd-btn--dark" disabled={busy || !notes.trim()} onClick={() => void run(async () => { await call(`/meetings/${meetingId}`, { method: 'PATCH', body: { notes, notesKind: kind } }); return call<Meeting>(`/meetings/${meetingId}/extract`, { method: 'POST', body: {} }); })}>{t('mt.find')}</button>
                <button type="button" className="rd-btn rd-btn--soft" disabled={busy || !notes.trim()} title={t('mt.findAiHelp')} onClick={() => void run(async () => { await call(`/meetings/${meetingId}`, { method: 'PATCH', body: { notes, notesKind: kind } }); return call<Meeting>(`/meetings/${meetingId}/extract`, { method: 'POST', body: { ai: true } }); })}>{t('mt.findAi')}</button>
              </div>}
            </div>
          </Panel>

          {pending.length ? (
            <Panel title={t('mt.review')} subtitle={t('mt.reviewHelp')} className="dc-impact">
              <ul className="dc-impacts">
                {pending.map((proposal) => {
                  const fields = edit(proposal);
                  const guessed = (field: string) => proposal.inferred.includes(field) ? <em className="mt-guessed">{t('mt.guessed')}</em> : null;
                  return (
                    <li key={proposal.id}>
                      <div className="dc-impact-head"><Pill tone={proposal.kind === 'ACTION' ? 'bronze' : proposal.kind === 'DECISION' ? 'green' : 'neutral'}>{t(`mt.k.${proposal.kind}` as Key)}</Pill><Pill tone={proposal.origin === 'AI' ? 'violet' : 'neutral'}>{t(`mt.o.${proposal.origin}` as Key)}</Pill></div>
                      <p className="mt-source">“{proposal.text}”</p>
                      {readOnly ? null : <>
                        <div className="dc-form mt-fields">
                          <label>{t('dc.f.title')} {guessed('title')}<input value={fields.title} maxLength={200} onChange={(event) => setEdit(proposal.id, { title: event.target.value }, proposal)} /></label>
                          {proposal.kind === 'ACTION' ? <div className="dc-form-row">
                            <label>{t('mt.owner')} {guessed('owner')}<select value={fields.ownerId} onChange={(event) => setEdit(proposal.id, { ownerId: event.target.value }, proposal)}><option value="">{t('mt.noOwner')}</option>{members.map((member) => <option key={member.userId} value={member.userId}>{member.displayName}</option>)}</select></label>
                            <label>{t('mt.due')} {guessed('dueAt')}<input type="date" value={fields.dueAt} onChange={(event) => setEdit(proposal.id, { dueAt: event.target.value }, proposal)} /></label>
                          </div> : null}
                        </div>
                        {duplicates?.proposalId === proposal.id ? (
                          <div className="mt-dup" role="alert">
                            <strong>{t('mt.dupTitle')}</strong>
                            <ul>{duplicates.candidates.map((candidate) => <li key={candidate.id}><Link href={`/workspace/tasks/${candidate.id}`}>{candidate.title}</Link> <small className="dc-muted">{candidate.why}</small> <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={busy} onClick={() => void decide(proposal, 'link', { taskId: candidate.id })}>{t('mt.useExisting')}</button></li>)}</ul>
                            <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={busy} onClick={() => void decide(proposal, 'confirm', { force: true })}>{t('mt.createAnyway')}</button>
                          </div>
                        ) : null}
                        <div className="dc-impact-actions">
                          <button type="button" className="rd-btn rd-btn--dark rd-btn--small" disabled={busy || !fields.title.trim()} onClick={() => void decide(proposal, 'confirm')}>{proposal.kind === 'ACTION' ? t('mt.createTask') : proposal.kind === 'DECISION' ? t('mt.createDecision') : t('mt.keep')}</button>
                          <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={busy} onClick={() => void decide(proposal, 'dismiss')}>{t('mt.dismiss')}</button>
                        </div>
                      </>}
                    </li>
                  );
                })}
              </ul>
            </Panel>
          ) : null}

          {done.length ? (
            <Panel title={t('dc.history')}>
              <ul className="dc-links">{done.map((proposal) => <li key={proposal.id}><span className="dc-rel">{t(proposal.state === 'CONFIRMED' ? 'mt.confirmed' : 'mt.dismissed')}</span><span className="dc-type">{t(`mt.k.${proposal.kind}` as Key)}</span>{proposal.resultId ? <Link href={proposal.resultType === 'DECISION' ? `/workspace/decisions/${proposal.resultId}` : `/workspace/tasks/${proposal.resultId}`}>{proposal.title}</Link> : <span>{proposal.title}</span>}</li>)}</ul>
            </Panel>
          ) : null}
        </div>
        <aside className="dc-side">
          <div className="dc-side-block">
            <h2>{t('mt.agenda')}</h2>
            {meeting.agenda.length ? <ul>{meeting.agenda.map((item) => <li key={`${item.type}-${item.id}`}><span className="dc-type">{t(`mt.t.${item.type}` as Key)}</span> {item.href ? <Link href={item.href}>{item.title}</Link> : item.title}<small className="dc-muted" style={{ display: 'block' }}>{item.why}</small></li>)}</ul> : <p className="dc-muted">—</p>}
          </div>
        </aside>
      </div>
    </div>
  );
}
