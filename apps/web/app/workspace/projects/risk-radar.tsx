'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useT } from '../../i18n';
import type { Key } from '../../i18n/en';
import { ago } from '../relative-time';
import { Panel, Pill } from '../ui';
import { useWorkspaceApi } from '../use-api';
import { ScenarioPanel } from './scenario-panel';

type Risk = { key: string; kind: string; title: string; facts: string[]; estimate: string | null; rule: string; objects: { type: string; id: string; title: string; href: string }[]; next: { label: string; href: string }[] };
type Radar = { calculatedAt: string; risks: Risk[]; hiddenCount: number; insufficient: string | null; unsupported: string[]; score?: { score: number; level: string; factors: Record<string, number>; method: string }; forecast?: { p50: string; p85: string; open: number; basis: string } | { insufficient: string }; criticalPath?: { tasks: { id: string; title: string }[]; length: number; unit: string }; trend?: { day: string; score: number }[] };

/** A project's early warnings: facts kept apart from estimates, the rule behind each, and feedback that hides a warning until its facts change. */
export function RiskRadar({ projectId }: { projectId: string }) {
  const t = useT();
  const { call, readOnly } = useWorkspaceApi();
  const [radar, setRadar] = useState<Radar | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    call<Radar>(`/projects/${projectId}/radar`).then((found) => { if (live) setRadar(found); }, (reason: unknown) => { if (live) setError(String(reason instanceof Error ? reason.message : reason)); });
    return () => { live = false; };
  }, [call, projectId]);
  const respond = async (riskKey: string, state: 'DISMISSED' | 'SNOOZED' | 'UNDERSTOOD') => {
    setBusy(true); setError('');
    try { setRadar(await call<Radar>(`/projects/${projectId}/radar/feedback`, { method: 'POST', body: { riskKey, state } })); } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); } finally { setBusy(false); }
  };
  const [recovery, setRecovery] = useState('');
  const recover = async () => {
    setBusy(true); setError(''); setRecovery('');
    try { const result = await call<{ proposed: unknown[]; note: string }>(`/projects/${projectId}/radar/recovery`, { method: 'POST' }); setRecovery(result.note); } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); } finally { setBusy(false); }
  };
  return (<>
    <Panel icon="alert" title={t('rr.title')} subtitle={t('rr.lead')} className="rr-panel" actions={radar ? <span className="dc-muted rr-fresh">{t('rr.calculated', { when: ago(radar.calculatedAt) })}</span> : undefined}>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {!radar ? <p className="pw-muted">{t('dc.loading')}</p> : (
        <>
          {radar.score && !radar.insufficient ? <div className="sy-radar-top">
            <div className="sy-facts">
              <div className="sy-fact"><span>{t('sy.radar.score')}</span><strong>{radar.score.score}</strong><em className={`sy-level sy-level--${radar.score.level}`}>{t(`sy.radar.level.${radar.score.level}` as Key)}</em></div>
              {radar.forecast && 'p50' in radar.forecast ? <><div className="sy-fact"><span>{t('sy.radar.likely')}</span><strong>{radar.forecast.p50}</strong><em className="sy-basis sy-basis--estimated">{t('sy.estimated')}</em></div><div className="sy-fact"><span>{t('sy.radar.cautious')}</span><strong>{radar.forecast.p85}</strong><em className="sy-basis sy-basis--estimated">{t('sy.estimated')}</em></div></> : null}
            </div>
            {radar.trend && radar.trend.length > 1 ? <ol className="sy-trend" aria-label={t('sy.radar.trend')}>{radar.trend.map((point) => <li key={point.day} title={`${point.day}: ${point.score}`}><i style={{ blockSize: `${Math.max(4, point.score)}%` }} /><span className="sr-only">{point.day}: {point.score}</span></li>)}</ol> : null}
            <details className="rr-how"><summary>{t('sy.radar.how')}</summary><p>{radar.score.method}</p><ul>{Object.entries(radar.score.factors).map(([kind, points]) => <li key={kind}>{kind.toLowerCase().replace(/_/g, ' ')}: +{points}</li>)}</ul>{radar.forecast ? <p>{'basis' in radar.forecast ? radar.forecast.basis : radar.forecast.insufficient}</p> : null}</details>
            {radar.criticalPath?.tasks.length ? <p className="rr-objects"><span className="rr-label">{t('sy.radar.critical')}:</span> {radar.criticalPath.tasks.map((task, i) => <span key={task.id}>{i ? ' → ' : ''}<Link href={`/workspace/tasks/${task.id}`}>{task.title}</Link></span>)}</p> : null}
            {readOnly || !radar.risks.length ? null : <div className="rr-foot"><button type="button" className="rd-btn rd-btn--small" disabled={busy} onClick={() => void recover()}>{t('sy.radar.recover')}</button>{recovery ? <span role="status">{recovery} <Link href="/workspace/approvals">{t('sy.radar.toApprovals')}</Link></span> : <span className="dc-muted">{t('sy.radar.recoverHelp')}</span>}</div>}
          </div> : null}
          {radar.insufficient ? <p className="pw-muted">{radar.insufficient}</p> : radar.risks.length === 0 ? <p className="pw-muted">{t('rr.clear')}</p> : (
            <ul className="rr-list">
              {radar.risks.map((risk) => (
                <li key={risk.key} className="rr-card">
                  <h3>{risk.title}</h3>
                  <div className="rr-cols">
                    <div><p className="rr-label">{t('rr.facts')}</p><ul className="rr-facts">{risk.facts.map((fact) => <li key={fact}>{fact}</li>)}</ul></div>
                    {risk.estimate ? <div><p className="rr-label"><Pill tone="amber">{t('rr.estimate')}</Pill></p><p className="rr-estimate">{risk.estimate}</p></div> : null}
                  </div>
                  <details className="rr-how"><summary>{t('rr.how')}</summary><p>{risk.rule}</p></details>
                  {risk.objects.length ? <p className="rr-objects"><span className="rr-label">{t('rr.objects')}:</span> {risk.objects.map((item, i) => <span key={item.id}>{i ? ', ' : ''}<Link href={item.href}>{item.title}</Link></span>)}</p> : null}
                  <div className="rr-foot">
                    <span className="rr-next">{risk.next.map((step) => <Link key={step.href + step.label} className="rd-btn rd-btn--soft rd-btn--small" href={step.href}>{step.label}</Link>)}</span>
                    {readOnly ? null : <span className="rr-feedback" title={t('rr.feedbackHelp')}>
                      <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={busy} onClick={() => void respond(risk.key, 'UNDERSTOOD')}>{t('rr.understood')}</button>
                      <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={busy} onClick={() => void respond(risk.key, 'SNOOZED')}>{t('rr.snooze')}</button>
                      <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={busy} onClick={() => void respond(risk.key, 'DISMISSED')}>{t('rr.dismiss')}</button>
                    </span>}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {radar.hiddenCount ? <p className="dc-muted">{t('rr.hidden', { n: radar.hiddenCount })}</p> : null}
          <details className="rr-how"><summary>{t('rr.limits')}</summary><ul>{radar.unsupported.map((line) => <li key={line}>{line}</li>)}</ul></details>
        </>
      )}
    </Panel>
    <ScenarioPanel projectId={projectId} />
  </>);
}
