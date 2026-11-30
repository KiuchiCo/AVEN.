'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useT } from '../../i18n';
import type { Key } from '../../i18n/en';
import { Panel, Pill } from '../ui';
import { useLoad } from '../intelligence/hub';
import type { Decision } from './decision-types';

const outcomes = ['AS_EXPECTED', 'BETTER', 'WORSE', 'MIXED', 'TOO_EARLY'];

/** The decision record: options considered (one chosen), risks with likelihood and mitigation, and the outcome once known. */
export function DecisionRecord({ decision, editable, busy, onSave }: { decision: Decision; editable: boolean; busy: boolean; onSave: (body: Record<string, unknown>) => void }) {
  const t = useT();
  const [option, setOption] = useState('');
  const [risk, setRisk] = useState({ text: '', likelihood: 'MEDIUM', mitigation: '' });
  const [outcome, setOutcome] = useState({ text: decision.outcome ?? '', status: decision.outcomeStatus ?? 'AS_EXPECTED' });
  const options = decision.options ?? []; const risks = decision.risks ?? [];
  return <Panel title={t('sy.dc.record')} subtitle={t('sy.dc.recordHelp')}>
    <h3>{t('sy.dc.options')}</h3>
    {options.length ? <ul className="dc-links">{options.map((item, index) => <li key={index}><span>{item.title}</span>{item.chosen ? <Pill tone="green">{t('sy.dc.chosen')}</Pill> : editable ? <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={busy} onClick={() => onSave({ options: options.map((other, i) => ({ ...other, chosen: i === index })) })}>{t('sy.dc.choose')}</button> : null}{editable ? <button type="button" className="dc-icon-btn" aria-label={t('sy.dc.removeOption')} disabled={busy} onClick={() => onSave({ options: options.filter((_, i) => i !== index) })}>×</button> : null}</li>)}</ul> : <p className="dc-muted">{t('sy.dc.noOptions')}</p>}
    {editable ? <form className="sy-toolbar" onSubmit={(event) => { event.preventDefault(); if (option.trim()) { onSave({ options: [...options, { title: option.trim(), pros: '', cons: '', chosen: false }] }); setOption(''); } }}><label className="sy-grow"><span className="sr-only">{t('sy.dc.addOption')}</span><input value={option} maxLength={200} onChange={(event) => setOption(event.target.value)} placeholder={t('sy.dc.addOption')} /></label><button type="submit" className="rd-btn rd-btn--soft rd-btn--small" disabled={busy}>{t('sy.add')}</button></form> : null}
    <h3>{t('sy.dc.risks')}</h3>
    {risks.length ? <ul className="dc-history">{risks.map((item, index) => <li key={index}><span>{t(`sy.dc.likely.${item.likelihood}` as Key)}</span><p>{item.text}{item.mitigation ? ` — ${item.mitigation}` : ''}</p>{editable ? <button type="button" className="dc-icon-btn" aria-label={t('sy.dc.removeRisk')} disabled={busy} onClick={() => onSave({ risks: risks.filter((_, i) => i !== index) })}>×</button> : null}</li>)}</ul> : <p className="dc-muted">{t('sy.dc.noRisks')}</p>}
    {editable ? <form className="dc-form-row" onSubmit={(event) => { event.preventDefault(); if (risk.text.trim()) { onSave({ risks: [...risks, risk] }); setRisk({ text: '', likelihood: 'MEDIUM', mitigation: '' }); } }}>
      <label>{t('sy.dc.risk')}<input value={risk.text} maxLength={500} onChange={(event) => setRisk({ ...risk, text: event.target.value })} /></label>
      <label>{t('sy.dc.likelihood')}<select value={risk.likelihood} onChange={(event) => setRisk({ ...risk, likelihood: event.target.value })}>{['LOW', 'MEDIUM', 'HIGH'].map((value) => <option key={value} value={value}>{t(`sy.dc.likely.${value}` as Key)}</option>)}</select></label>
      <label>{t('sy.dc.mitigation')}<input value={risk.mitigation} maxLength={500} onChange={(event) => setRisk({ ...risk, mitigation: event.target.value })} /></label>
      <button type="submit" className="rd-btn rd-btn--soft rd-btn--small" disabled={busy}>{t('sy.add')}</button>
    </form> : null}
    <h3>{t('sy.dc.outcome')}</h3>
    {decision.outcomeAt ? <p><Pill tone={decision.outcomeStatus === 'WORSE' ? 'red' : decision.outcomeStatus === 'BETTER' || decision.outcomeStatus === 'AS_EXPECTED' ? 'green' : 'amber'}>{t(`sy.dc.out.${decision.outcomeStatus ?? 'TOO_EARLY'}` as Key)}</Pill> {decision.outcome}</p> : <p className="dc-muted">{decision.reviewOn ? t('sy.dc.reviewOn', { date: decision.reviewOn.slice(0, 10) }) : t('sy.dc.noOutcome')}</p>}
    {editable ? <form className="dc-form" onSubmit={(event) => { event.preventDefault(); onSave({ outcome: outcome.text || null, outcomeStatus: outcome.status }); }}>
      <label>{t('sy.dc.whatHappened')}<textarea rows={3} value={outcome.text} maxLength={10000} onChange={(event) => setOutcome({ ...outcome, text: event.target.value })} /></label>
      <label>{t('sy.dc.compared')}<select value={outcome.status} onChange={(event) => setOutcome({ ...outcome, status: event.target.value })}>{outcomes.map((value) => <option key={value} value={value}>{t(`sy.dc.out.${value}` as Key)}</option>)}</select></label>
      <button type="submit" className="rd-btn rd-btn--soft rd-btn--small" disabled={busy}>{t('sy.dc.recordOutcome')}</button>
    </form> : null}
    <Link className="rd-btn rd-btn--soft rd-btn--small" href={`/workspace/intelligence/graph?node=DECISION:${decision.id}`}>{t('sy.dc.graph')}</Link>
  </Panel>;
}

/** Possible conflicts between live decisions and decisions past their review date without an outcome. Hints only. */
export function DecisionInsights() {
  const t = useT();
  const data = useLoad<{ conflicts: { a: string; b: string; reason: string; aTitle: string; bTitle: string }[]; reviewDue: { id: string; title: string }[] }>('/decisions/insights');
  if (!data.data || (!data.data.conflicts.length && !data.data.reviewDue.length)) return null;
  return <Panel title={t('sy.dc.attention')}>
    {data.data.conflicts.length ? <><h3>{t('sy.dc.conflicts')}</h3><ul className="dc-impacts">{data.data.conflicts.map((pair) => <li key={pair.a + pair.b}><div className="dc-impact-head"><Link href={`/workspace/decisions/${pair.a}`}>{pair.aTitle}</Link><span aria-hidden="true">≈</span><Link href={`/workspace/decisions/${pair.b}`}>{pair.bTitle}</Link></div><p>{pair.reason}</p></li>)}</ul></> : null}
    {data.data.reviewDue.length ? <><h3>{t('sy.dc.reviewDue')}</h3><ul className="dc-links">{data.data.reviewDue.map((item) => <li key={item.id}><Link href={`/workspace/decisions/${item.id}`}>{item.title}</Link></li>)}</ul></> : null}
  </Panel>;
}
