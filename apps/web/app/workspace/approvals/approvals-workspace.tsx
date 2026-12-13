'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useFlip } from '../motion/use-flip';
import { useT } from '../../i18n';
import type { Key } from '../../i18n/en';
import { EmptyState, PageHeader, Panel, Pill } from '../ui';
import { useWorkspaceApi } from '../use-api';

type Status = 'PROPOSED' | 'DEFERRED' | 'APPLIED' | 'REJECTED' | 'FAILED' | 'UNDONE';
type Record_ = { id: string; tool: string; summary: string; initiator: string; conversationId: string | null; targetType: string | null; targetId: string | null; before: Record<string, unknown> | null; after: Record<string, unknown>; status: Status; error: string | null; createdAt: string; decidedAt: string | null; proposedBy: string | null; decidedBy: string | null; mine: boolean; canUndo: boolean };
type Policy = { allowRead: boolean; allowProposals: boolean; allowWebhookSteps: boolean; allowAiSteps: boolean; quality: 'ECONOMY' | 'BALANCED' | 'HIGHEST' | 'MANUAL'; manualTier: 'fast' | 'standard' | null; canEdit: boolean };
const qualities = ['ECONOMY', 'BALANCED', 'HIGHEST', 'MANUAL'] as const;
const switches = ['allowRead', 'allowProposals', 'allowWebhookSteps', 'allowAiSteps'] as const;
// Fields a person may adjust before approving; the server re-checks each one.
const editable: Record<string, Record<string, readonly string[] | 'text' | 'date'>> = {
  update_task: { status: ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'COMPLETED', 'CANCELLED'], priority: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'], dueAt: 'date' },
  create_task: { title: 'text', priority: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'], dueAt: 'date' },
  create_document: { title: 'text' }, create_event: { title: 'text' },
};
const shown = (value: unknown) => value === null || value === undefined || value === '' ? '—' : typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) ? value.slice(0, 10) : Array.isArray(value) ? `${value.length}` : typeof value === 'object' ? '…' : String(value);
const hrefFor = (record: Record_) => !record.targetId ? null : record.targetType === 'TASK' ? `/workspace/tasks/${record.targetId}` : record.targetType === 'DOCUMENT' ? `/workspace/documents/${record.targetId}` : record.targetType === 'EVENT' ? '/workspace/calendar' : null;

/** Every change AVEN Intelligence proposed: review the exact before and after, approve (with edits), reject or defer, and undo what was applied. */
export function ApprovalsWorkspace() {
  const t = useT();
  const { call, readOnly } = useWorkspaceApi();
  const [pending, setPending] = useState<Record_[] | null>(null);
  const [done, setDone] = useState<Record_[]>([]);
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [edits, setEdits] = useState<Record<string, Record<string, unknown>>>({});
  const list = useRef<HTMLUListElement>(null);
  useFlip(list, (pending ?? []).map((record) => record.id).join());
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [tick, setTick] = useState(0);

  useEffect(() => {
    let live = true;
    call<Record_[]>('/approvals?status=pending').then((found) => { if (live) setPending(found); }, (reason: unknown) => { if (live) { setPending([]); setError(String(reason instanceof Error ? reason.message : reason)); } });
    call<Record_[]>('/approvals').then((found) => { if (live) setDone(found); }, () => undefined);
    call<Policy>('/ai-policy').then((found) => { if (live) setPolicy(found); }, () => undefined);
    return () => { live = false; };
  }, [call, tick]);

  const act = async (work: () => Promise<unknown>) => {
    setBusy(true); setError('');
    try { await work(); setTick((value) => value + 1); } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); } finally { setBusy(false); }
  };
  const decide = (record: Record_, decision: 'confirm' | 'decline') => act(() => {
    const changed = edits[record.id];
    const body = { decision, ...(decision === 'confirm' && changed && Object.keys(changed).length ? { input: changed } : {}) };
    // Proposals from Pulse, the radar, scheduling, learning and other systems have no conversation: they are decided here directly.
    return call(record.conversationId ? `/ai/conversations/${record.conversationId}/actions/${record.id}` : `/approvals/${record.id}/decide`, { method: 'POST', body });
  });
  const value = (record: Record_, key: string) => (key in (edits[record.id] ?? {}) ? edits[record.id][key] : record.after[key]);
  const setValue = (record: Record_, key: string, next: unknown) => setEdits((current) => ({ ...current, [record.id]: { ...current[record.id], [key]: next } }));

  return (
    <div className="dc-page mo-comms">
      <PageHeader eyebrow={t('ap.eyebrow')} title={t('ap.title')} description={t('ap.lead')} />
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      <div className="dc-grid">
        <div className="dc-main">
          <Panel title={t('ap.pending')} subtitle={t('ap.pendingHelp')}>
            {pending === null ? <p className="dc-muted">{t('dc.loading')}</p> : pending.length === 0 ? <EmptyState compact art="check" title={t('ap.none')} text={t('a5.ap.noneText')}><Link className="rd-btn rd-btn--soft rd-btn--small" href="/workspace/intelligence">{t('a5.ap.noneLink')}</Link></EmptyState> : (
              <ul ref={list} className="dc-impacts">
                {pending.map((record) => {
                  const fields = editable[record.tool] ?? {};
                  const keys = Object.keys(record.after).filter((key) => key in fields);
                  return (
                    <li key={record.id} data-flip-key={record.id}>
                      <div className="dc-impact-head"><Pill tone="violet">{record.initiator}</Pill>{record.status === 'DEFERRED' ? <Pill tone="amber">{t('ap.s.DEFERRED')}</Pill> : null}<span className="dc-muted">{t('ap.by', { name: record.proposedBy ?? '—' })} · {new Date(record.createdAt).toLocaleString()}</span></div>
                      <p><strong>{record.summary}</strong>{hrefFor(record) ? <> · <Link href={hrefFor(record)!}>{t('ap.open')}</Link></> : null}</p>
                      <table className="ap-diff">
                        <thead><tr><th scope="col">{t('ap.field')}</th>{record.before ? <th scope="col">{t('ap.before')}</th> : null}<th scope="col">{t('ap.after')}</th></tr></thead>
                        <tbody>{Object.keys(record.after).map((key) => {
                          const kind = fields[key];
                          const canEdit = record.mine && !readOnly && keys.includes(key);
                          const current = value(record, key);
                          return (
                            <tr key={key}>
                              <th scope="row">{key}</th>
                              {record.before ? <td>{shown(record.before[key])}</td> : null}
                              <td>{!canEdit ? shown(current) : Array.isArray(kind) ? (
                                <select aria-label={key} value={String(current ?? '')} onChange={(event) => setValue(record, key, event.target.value)}>{kind.map((option) => <option key={option} value={option}>{option.toLowerCase().replace('_', ' ')}</option>)}</select>
                              ) : kind === 'date' ? (
                                <input aria-label={key} type="date" value={typeof current === 'string' ? current.slice(0, 10) : ''} onChange={(event) => setValue(record, key, event.target.value ? `${event.target.value}T12:00:00.000Z` : null)} />
                              ) : <input aria-label={key} value={String(current ?? '')} maxLength={200} onChange={(event) => setValue(record, key, event.target.value)} />}</td>
                            </tr>
                          );
                        })}</tbody>
                      </table>
                      {record.mine && !readOnly ? (
                        <div className="dc-impact-actions">
                          <button type="button" className="rd-btn rd-btn--dark rd-btn--small" disabled={busy || !record.conversationId} onClick={() => void decide(record, 'confirm')}>{edits[record.id] ? t('ap.approveEdited') : t('ap.approve')}</button>
                          <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={busy || !record.conversationId} onClick={() => void decide(record, 'decline')}>{t('ap.reject')}</button>
                          {record.status === 'PROPOSED' ? <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={busy} onClick={() => void act(() => call(`/approvals/${record.id}/defer`, { method: 'POST', body: {} }))}>{t('ap.defer')}</button> : null}
                        </div>
                      ) : <p className="dc-muted">{t('ap.notYours')}</p>}
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
          <Panel title={t('dc.history')} subtitle={t('ap.historyHelp')}>
            {done.length === 0 ? <p className="dc-muted">{t('ap.noHistory')}</p> : (
              <ul className="dc-links">{done.map((record) => (
                <li key={record.id}>
                  <Pill tone={record.status === 'APPLIED' ? 'green' : record.status === 'FAILED' ? 'red' : 'neutral'}>{t(`ap.s.${record.status}` as Key)}</Pill>
                  {hrefFor(record) && record.status === 'APPLIED' ? <Link href={hrefFor(record)!}>{record.summary}</Link> : <span>{record.summary}</span>}
                  <small className="dc-muted">{record.decidedBy ? t('ap.decidedBy', { name: record.decidedBy }) : ''}{record.error ? ` · ${record.error}` : ''}</small>
                  {record.canUndo && !readOnly ? <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={busy} onClick={() => void act(() => call(`/approvals/${record.id}/undo`, { method: 'POST', body: {} }))}>{t('ap.undo')}</button> : null}
                </li>
              ))}</ul>
            )}
          </Panel>
        </div>
        <aside className="dc-side">
          <div className="dc-side-block">
            <h2>{t('ap.policy')}</h2>
            {policy ? <>
              {switches.map((key) => (
                <label key={key} className="workspace-settings-toggle">
                  <input type="checkbox" checked={policy[key]} disabled={!policy.canEdit || busy} onChange={(event) => { const checked = event.target.checked; const previous = policy; setPolicy({ ...policy, [key]: checked }); void act(async () => { try { setPolicy(await call<Policy>('/ai-policy', { method: 'PUT', body: { [key]: checked } })); } catch (reason) { setPolicy(previous); throw reason; } }); }} />
                  <span><strong>{t(`ap.p.${key}` as Key)}</strong><small>{t(`ap.p.${key}Hint` as Key)}</small></span>
                </label>
              ))}
              <label className="dc-form">{t('ai.quality')}
                <select value={policy.quality} disabled={!policy.canEdit || busy} onChange={(event) => { const quality = event.target.value as Policy['quality']; void act(async () => { setPolicy(await call<Policy>('/ai-policy', { method: 'PUT', body: { quality } })); }); }}>
                  {qualities.map((quality) => <option key={quality} value={quality}>{t(`ai.quality.${quality}` as Key)}</option>)}
                </select>
              </label>
              {policy.quality === 'MANUAL' ? <label className="dc-form">{t('ai.manualModel')}
                <select value={policy.manualTier ?? 'standard'} disabled={!policy.canEdit || busy} onChange={(event) => { const manualTier = event.target.value; void act(async () => { setPolicy(await call<Policy>('/ai-policy', { method: 'PUT', body: { manualTier } })); }); }}>
                  <option value="fast">{t('ai.tier.fast')}</option><option value="standard">{t('ai.tier.standard')}</option>
                </select>
              </label> : null}
              <p className="dc-muted">{t(`ai.quality.${policy.quality}Hint` as Key)}</p>
              {policy.canEdit ? null : <p className="dc-muted">{t('ap.policyAdmins')}</p>}
              <h3 className="ap-fixed-title">{t('ap.always')}</h3>
              <ul className="ap-fixed"><li>{t('ap.fixed1')}</li><li>{t('ap.fixed2')}</li><li>{t('ap.fixed3')}</li><li>{t('ap.fixed4')}</li></ul>
            </> : <p className="dc-muted">{t('dc.loading')}</p>}
          </div>
        </aside>
      </div>
    </div>
  );
}
