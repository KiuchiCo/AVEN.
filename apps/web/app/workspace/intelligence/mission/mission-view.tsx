'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { useT } from '../../../i18n';
import type { Key } from '../../../i18n/en';
import { EmptyState, PageHeader, Panel, Pill, PillTabs } from '../../ui';
import { HubNav, Status, time, useAction, useLoad } from '../hub';

type Run = { id: string; kind: string; title: string; status: string; creditsUsed: number; creditBudget: number; stepsUsed: number; maxSteps: number; error: string | null; createdAt: string; person: string | null; mine: boolean; controls: { pause: boolean; resume: boolean; cancel: boolean } };
type Overview = { runs: Run[]; counts: Record<string, number>; workflowRuns: { id: string; status: string; error: string | null; createdAt: string; workflow: { id: string; name: string }; canCancel: boolean }[]; queue: Record<string, number>; approvalsWaiting: number; credits: { perRun: number; workspaceLeft: number | null; memberLeft: number | null; byTier?: { tier: string; model: string; credits: number; calls: number; failed: number; inputTokens: number; outputTokens: number; averageMs: number | null; estimatedCostUsd: number | null }[]; escalations?: number; byPurpose?: { purpose: string; credits: number; calls: number }[]; byPerson?: { name: string; credits: number }[] }; scope: string };
type Detail = Run & { request: string; result: string | null; steps: { id: string; index: number; role: string; kind: string; status: string; summary: string; output: string | null; credits: number }[]; proposals: { id: string; summary: string; status: string }[] };
type Team = { id: string; name: string; description: string; builtIn: boolean; canManage: boolean; creditBudget: number; maxSteps: number; roles: { label: string; kind: string }[] };
const tone = (status: string) => (status === 'COMPLETED' ? 'green' : status === 'FAILED' ? 'red' : status === 'CANCELLED' ? 'neutral' : status.startsWith('WAITING') ? 'amber' : 'blue');

/** Mission Control: every AI and automation run you may see, with state, log, credits and pause, resume and cancel. */
export function MissionView() {
  const t = useT();
  const [kind, setKind] = useState('');
  const data = useLoad<Overview>(`/mission${kind ? `?kind=${kind}` : ''}`);
  const teams = useLoad<Team[]>('/mission/teams');
  const [runId, setRunId] = useState<string | null>(null);
  const detail = useLoad<Detail>(runId ? `/mission/runs/${runId}` : null);
  const [request, setRequest] = useState('');
  const [teamId, setTeamId] = useState('builtin:project-review');
  const action = useAction();
  const control = (id: string, verb: 'pause' | 'resume' | 'cancel') => void action.run((call) => call(`/mission/runs/${id}/${verb}`, { method: 'POST' }), () => { data.reload(); detail.reload(); });
  const start = (event: FormEvent) => { event.preventDefault(); void action.run((call) => call<Run>(`/mission/teams/${teamId}/runs`, { method: 'POST', body: { request } }), (run) => { setRequest(''); setRunId(run.id); data.reload(); }); };

  return <div className="dc-page mo-comms sy-page sy-page--mission">
    <HubNav />
    <PageHeader title={t('sy.mission.title')} description={t('sy.mission.lead')}><button type="button" className="rd-btn rd-btn--soft" onClick={() => { data.reload(); detail.reload(); }}>{t('sy.refresh')}</button></PageHeader>
    <Status error={action.error || data.error} />
    {data.data ? <div className="sy-facts">
      {['QUEUED', 'WORKING', 'WAITING_APPROVAL', 'PAUSED', 'FAILED'].map((status) => <div key={status} className="sy-fact"><span>{t(`sy.run.${status}` as Key)}</span><strong>{data.data!.counts[status] ?? 0}</strong></div>)}
      <div className="sy-fact"><span>{t('sy.mission.approvals')}</span><strong><Link href="/workspace/approvals">{data.data.approvalsWaiting}</Link></strong></div>
      <div className="sy-fact"><span>{t('sy.mission.creditsLeft')}</span><strong>{data.data.credits.workspaceLeft ?? '∞'}</strong></div>
      <div className="sy-fact"><span>{t('sy.mission.perRun')}</span><strong>{data.data.credits.perRun}</strong></div>
    </div> : null}
    <div className="dc-grid"><div className="dc-main">
      <Panel title={t('sy.mission.runs')} subtitle={data.data?.scope === 'workspace' ? t('sy.mission.allRuns') : t('sy.mission.yourRuns')} actions={<PillTabs label={t('sy.mission.kind')} size="small" value={kind} onChange={setKind} items={[{ key: '', label: t('sy.all') }, { key: 'CHAT', label: t('sy.mission.kind.CHAT') }, { key: 'TEAM', label: t('sy.mission.kind.TEAM') }]} />}>
        {data.data?.runs.length ? <ul className="sy-runs">{data.data.runs.map((run) => <li key={run.id} className={runId === run.id ? 'is-open' : ''}>
          <button type="button" className="sy-link" onClick={() => setRunId(run.id)}>{run.title}</button>
          <span className="sy-run-meta"><Pill tone={tone(run.status)}>{t(`sy.run.${run.status}` as Key)}</Pill> {t(`sy.mission.kind.${run.kind}` as Key)} · {run.creditsUsed}/{run.creditBudget} {t('sy.credits')} · {run.stepsUsed}/{run.maxSteps} {t('sy.steps')}{run.person && !run.mine ? ` · ${run.person}` : ''} · {time(run.createdAt)}</span>
          {action.readOnly ? null : <span className="sy-block-actions">{run.controls.pause ? <button type="button" disabled={action.busy} onClick={() => control(run.id, 'pause')}>{t('sy.pause')}</button> : null}{run.controls.resume ? <button type="button" disabled={action.busy} onClick={() => control(run.id, 'resume')}>{t('sy.resume')}</button> : null}{run.controls.cancel ? <button type="button" disabled={action.busy} onClick={() => control(run.id, 'cancel')}>{t('sy.cancel')}</button> : null}</span>}
        </li>)}</ul> : <EmptyState compact art="chat" title={t('sy.mission.none')} />}
      </Panel>
      {detail.data ? <Panel title={detail.data.title} subtitle={detail.data.error ?? undefined} actions={<button type="button" className="rd-btn rd-btn--soft rd-btn--small" onClick={() => setRunId(null)}>{t('sy.close')}</button>}>
        {detail.data.request ? <p className="dc-muted">{detail.data.request}</p> : null}
        <ol className="sy-steps">{detail.data.steps.map((step) => <li key={step.id}><strong>{step.role}</strong> <Pill tone={tone(step.status === 'DONE' ? 'COMPLETED' : step.status)}>{step.kind.toLowerCase()}</Pill> <span className="dc-muted">{step.credits} {t('sy.credits')}</span><p>{step.summary}</p>{step.output ? <details><summary>{t('sy.mission.output')}</summary><p className="dc-text">{step.output}</p></details> : null}</li>)}</ol>
        {detail.data.proposals.length ? <><h3>{t('sy.mission.proposals')}</h3><ul className="dc-history">{detail.data.proposals.map((item) => <li key={item.id}><span>{item.status.toLowerCase()}</span><p>{item.summary}</p></li>)}</ul><Link className="rd-btn rd-btn--small" href="/workspace/approvals">{t('sy.mission.review')}</Link></> : null}
        {detail.data.result ? <><h3>{t('sy.mission.result')}</h3><p className="dc-text">{detail.data.result}</p></> : null}
      </Panel> : null}
      <Panel title={t('sy.mission.workflowRuns')} subtitle={Object.entries(data.data?.queue ?? {}).map(([status, n]) => `${status.toLowerCase()} ${n}`).join(' · ') || t('sy.mission.queueEmpty')}>
        {data.data?.workflowRuns.length ? <ul className="sy-runs">{data.data.workflowRuns.map((run) => <li key={run.id}><span>{run.workflow.name}</span><span className="sy-run-meta"><Pill tone={tone(run.status === 'SUCCEEDED' ? 'COMPLETED' : run.status)}>{run.status.toLowerCase()}</Pill> {time(run.createdAt)}{run.error ? ` · ${run.error}` : ''}</span>{run.canCancel && !action.readOnly ? <span className="sy-block-actions"><button type="button" disabled={action.busy} onClick={() => void action.run((call) => call(`/mission/workflow-runs/${run.id}/cancel`, { method: 'POST' }), data.reload)}>{t('sy.cancel')}</button></span> : null}</li>)}</ul> : <p className="dc-muted">{t('sy.mission.noWorkflowRuns')}</p>}
      </Panel>
    </div>
    <aside className="dc-side">
      {action.readOnly ? null : <form className="dc-form" onSubmit={start}>
        <h2>{t('sy.mission.askTeam')}</h2>
        <label>{t('sy.mission.team')}<select value={teamId} onChange={(event) => setTeamId(event.target.value)}>{(teams.data ?? []).map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}</select></label>
        <p className="dc-muted">{teams.data?.find((team) => team.id === teamId)?.description} {t('sy.mission.limits', { credits: teams.data?.find((team) => team.id === teamId)?.creditBudget ?? 0, steps: teams.data?.find((team) => team.id === teamId)?.maxSteps ?? 0 })}</p>
        <label>{t('sy.mission.request')}<textarea required rows={4} maxLength={4000} value={request} onChange={(event) => setRequest(event.target.value)} /></label>
        <button className="rd-btn" type="submit" disabled={action.busy || !request.trim()}>{t('sy.mission.start')}</button>
        <p className="dc-muted">{t('sy.mission.teamNote')}</p>
      </form>}
      {data.data?.credits.byTier ? <div className="dc-side-block"><h2>{t('ai.byModel')}</h2><ul>{data.data.credits.byTier.map((row) => <li key={row.tier}><strong>{t(`ai.tier.${row.tier}` as Key)}</strong> <span className="dc-muted">{row.model}</span><br />{t('ai.modelFigures', { credits: row.credits, calls: row.calls, failed: row.failed, tokens: row.inputTokens + row.outputTokens })}{row.averageMs === null ? '' : ` · ${t('ai.averageTime', { seconds: (row.averageMs / 1000).toFixed(1) })}`}{row.estimatedCostUsd === null ? '' : ` · ${t('ai.estimatedCost', { cost: row.estimatedCostUsd.toFixed(4) })}`}</li>)}</ul><p className="dc-muted">{t('ai.escalations', { n: data.data.credits.escalations ?? 0 })}</p></div> : null}
      {data.data?.credits.byPurpose ? <div className="dc-side-block"><h2>{t('sy.mission.creditsBy')}</h2><ul>{data.data.credits.byPurpose.map((row) => <li key={row.purpose}>{row.purpose}: {row.credits}</li>)}</ul></div> : null}
    </aside></div>
  </div>;
}
