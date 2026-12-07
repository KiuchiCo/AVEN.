'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useT } from '../../i18n';
import type { Key } from '../../i18n/en';
import { Pill } from '../ui';
import { useAction, useLoad } from './hub';

type Step = { id: string; kind: 'read' | 'write' | 'link'; action: string; label: string; preview: string; result?: unknown; href?: string };
type Preview = { id: string; intent: string; entity?: { type: string; title: string; score: number } | null; alternatives?: { type: string; title: string }[]; context?: string[]; steps: Step[]; needsConfirmation: boolean; commands?: { text: string; accepted: boolean; reason?: string }[]; credits?: number };
type Log = { stepId: string; status: string; message: string; href?: string };
/** Only a created task is recorded in Approvals with an Undo; the other steps are not reversed automatically. */
const reversible = (step: Step) => step.action === 'create_task';
const verbs = /^(create|add|new|make|plan|schedule|focus|start|risks?|show|what|remember|brief|pulse|study|quiz|revise|learn|simulate|ask|explain|summari[sz]e|why|open|go to|find|search|look up)\b/i;

/** Universal Command inside Search: a typed command becomes a plan with previews; changes run only when the person presses Run. */
export function CommandBar({ query }: { query: string }) {
  const t = useT();
  const action = useAction();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [log, setLog] = useState<Log[] | null>(null);
  const [outcome, setOutcome] = useState<string | null>(null);
  const [skip, setSkip] = useState<string[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const history = useLoad<{ id: string; text: string; status: string; createdAt: string }[]>(showHistory ? '/command/history' : null);
  const forced = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('command') === '1';
  const looksLikeCommand = forced || verbs.test(query.trim());
  if (query.trim().length < 3) return null;
  const run = () => void action.run((call) => call<Preview>('/command/preview', { method: 'POST', body: { text: query.trim() } }), setPreview);
  const plan = () => void action.run((call) => call<Preview>('/command/plan', { method: 'POST', body: { text: query.trim() } }), setPreview);
  const multi = preview?.intent === 'multi';

  return <section className="sy-command" aria-label={t('sy.command.label')}>
    {!preview ? <div className="sy-toolbar"><p>{looksLikeCommand ? t('sy.command.looks') : t('sy.command.maybe')}</p><button type="button" className={looksLikeCommand ? 'rd-btn rd-btn--small' : 'rd-btn rd-btn--soft rd-btn--small'} disabled={action.busy} onClick={run}>{t('sy.command.preview')}</button><button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={action.busy || action.readOnly} onClick={plan} aria-describedby="a4-plan-hint">{action.busy ? t('a4.command.multi.planning') : t('a4.command.multi.button')}</button><button type="button" className="sy-link" onClick={() => setShowHistory((open) => !open)} aria-expanded={showHistory}>{t('sy.command.history')}</button><p id="a4-plan-hint" className="dc-muted">{t('a4.command.multi.hint')}</p></div> : <>
      <p className="sy-command-intent"><Pill tone="bronze">{multi ? t('a4.command.multi.pill') : t(`sy.command.intent.${preview.intent}` as Key)}</Pill>{preview.entity ? <> {t('sy.command.about')} <strong>{preview.entity.title}</strong> <span className="dc-muted">({Math.round(preview.entity.score * 100)}%)</span></> : null}</p>
      {multi && preview.commands ? <div><p><strong>{t('a4.command.multi.suggested')}</strong></p><ul className="dc-history">{preview.commands.map((command, index) => <li key={index}><p>{command.text} <Pill tone={command.accepted ? 'neutral' : 'amber'}>{command.accepted ? t('a4.command.multi.included') : t('a4.command.multi.refused')}</Pill>{command.reason ? <span className="dc-muted"> {command.reason}</span> : null}</p></li>)}</ul>{preview.credits ? <p className="dc-muted">{t('a4.command.multi.credits', { n: preview.credits })}</p> : null}{!preview.steps.length ? <p role="status">{t('a4.command.multi.none')}</p> : null}</div> : null}
      {preview.alternatives?.length ? <p className="dc-muted">{t('sy.command.alternatives')}: {preview.alternatives.map((item) => item.title).join(', ')}</p> : null}
      <ol className="sy-steps" aria-label={t('a4.command.steps')}>{preview.steps.map((step) => <li key={step.id}>
        <strong>{step.label}</strong> <Pill tone={step.kind === 'write' ? 'amber' : 'neutral'}>{t(`sy.command.kind.${step.kind}` as Key)}</Pill>
        <p>{step.preview}</p>
        {step.kind === 'write' ? <p className="dc-muted">{reversible(step) ? t('a4.command.undo.yes') : t('a4.command.undo.no')}</p> : null}
        {Array.isArray(step.result) ? <ul className="dc-history">{(step.result as { title: string; href?: string; level?: string }[]).slice(0, 6).map((item, index) => <li key={index}><p>{item.href ? <Link href={item.href}>{item.title}</Link> : item.title}</p></li>)}</ul> : null}
        {step.href ? <Link className="rd-btn rd-btn--soft rd-btn--small" href={step.href}>{t('sy.open')}</Link> : null}
        {step.kind === 'write' && !log ? <label className="sy-consent"><input type="checkbox" checked={!skip.includes(step.id)} onChange={(event) => setSkip((list) => event.target.checked ? list.filter((item) => item !== step.id) : [...list, step.id])} />{t('sy.command.include')}</label> : null}
      </li>)}</ol>
      {preview.context?.length ? <details className="rr-how"><summary>{t('sy.command.context')}</summary><ul>{preview.context.map((line) => <li key={line}>{line}</li>)}</ul></details> : null}
      {log ? <div role="status">{outcome ? <p className={outcome === 'EXECUTED' ? undefined : 'form-error'} role={outcome === 'EXECUTED' ? undefined : 'alert'}>{outcome === 'EXECUTED' ? t('a4.command.result.done') : outcome === 'PARTIAL' ? t('a4.command.result.partial') : t('a4.command.result.failed')}</p> : null}<ul className="dc-history">{log.map((item) => <li key={item.stepId}><span>{item.status.toLowerCase()}</span><p>{item.message} {item.href ? <Link href={item.href}>{t('sy.open')}</Link> : null}</p></li>)}</ul></div>
        : preview.needsConfirmation ? <div className="sy-card-actions"><button type="button" className="rd-btn rd-btn--small" disabled={action.busy || action.readOnly} onClick={() => void action.run((call) => call<{ log: Log[]; status: string }>(`/command/${preview.id}/execute`, { method: 'POST', body: { skip } }), (result) => { setLog(result.log); setOutcome(result.status); })}>{multi ? t('a4.command.confirm') : t('sy.command.run')}</button><button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={action.busy} onClick={() => void action.run((call) => call(`/command/${preview.id}/cancel`, { method: 'POST' }), () => setPreview(null))}>{t('sy.cancel')}</button><span className="dc-muted">{t('sy.command.confirmNote')}</span></div> : null}
    </>}
    {action.error ? <p className="form-error" role="alert">{action.error}</p> : null}
    {showHistory && history.data ? <ul className="dc-history">{history.data.slice(0, 10).map((item) => <li key={item.id}><span>{new Date(item.createdAt).toLocaleString()} · {item.status.toLowerCase()}</span><p>{item.text}</p></li>)}</ul> : null}
  </section>;
}
