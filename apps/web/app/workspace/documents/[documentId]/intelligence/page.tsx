'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useT } from '../../../../i18n';
import type { Key } from '../../../../i18n/en';
import { PageHeader, Panel, Pill, PillTabs } from '../../../ui';
import { Status, useAction, useLoad } from '../../../intelligence/hub';

type Issue = { kind: string; severity: 'info' | 'warning'; message: string; citation: { blockId: string; quote: string } | null };
type Extracted = { kind: 'TASK' | 'DECISION' | 'COMMITMENT' | 'DATE'; text: string; date: string | null; citation: { blockId: string; quote: string } };
type Suggestion = { id: string; kind: string; original: string; replacement: string; reason: string; origin: 'RULE' | 'AI' };
type Overview = { document: { id: string; title: string }; analysis: { outline: { blockId: string; level: number; text: string }[]; words: number; issues: Issue[]; scores: Record<string, number>; method: string }; extracted: Extracted[]; suggestions: Suggestion[]; aiAvailable: boolean };
type Diff = { from: string; to: string; lines: { type: 'same' | 'added' | 'removed'; text: string }[]; added: number; removed: number };

/** Document Intelligence: structure and quality checks, extraction with citations, suggestions applied one by one, version comparison, conversion into work. */
export default function DocumentIntelligencePage() {
  const t = useT();
  const { documentId } = useParams<{ documentId: string }>();
  const params = useSearchParams();
  const data = useLoad<Overview>(`/documents/${documentId}/intelligence`);
  const versions = useLoad<{ id: string; label: string | null; createdAt: string }[]>(`/documents/${documentId}/versions`);
  const [from, setFrom] = useState(params.get('from') ?? '');
  const diff = useLoad<Diff>(from ? `/documents/${documentId}/intelligence/diff?from=${from}` : null);
  const [tab, setTab] = useState<'CHECKS' | 'EXTRACT' | 'SUGGEST' | 'COMPARE'>(params.get('from') ? 'COMPARE' : 'CHECKS');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [knowledge, setKnowledge] = useState(false);
  const action = useAction();
  const toggle = (key: string) => setPicked((set) => { const next = new Set(set); if (next.has(key)) next.delete(key); else next.add(key); return next; });
  const convert = () => { const items = data.data!.extracted.filter((item, index) => picked.has(`${index}`)); void action.run((call) => call<{ created: { type: string; title: string }[] }>(`/documents/${documentId}/intelligence/convert`, { method: 'POST', body: { tasks: items.filter((item) => item.kind === 'TASK').map((item) => item.text), decisions: items.filter((item) => item.kind === 'DECISION').map((item) => item.text), commitments: items.filter((item) => item.kind === 'COMMITMENT').map((item) => item.text), knowledge } }), (result) => { action.setNotice(t('sy.doc.converted', { n: result.created.length })); setPicked(new Set()); }); };

  return <div className="dc-page">
    <Link className="dc-back" href={`/workspace/documents/${documentId}`}>← {data.data?.document.title ?? t('sy.doc.back')}</Link>
    <PageHeader title={t('sy.doc.title')} description={t('sy.doc.lead')} />
    <Status error={data.error || action.error} notice={action.notice} loading={data.loading} />
    {data.data ? <>
      <div className="sy-facts">{Object.entries(data.data.analysis.scores).map(([key, value]) => <div key={key} className="sy-fact"><span>{t(`sy.doc.score.${key}` as Key)}</span><strong>{value}</strong></div>)}<div className="sy-fact"><span>{t('sy.doc.words')}</span><strong>{data.data.analysis.words}</strong></div></div>
      <PillTabs label={t('sy.doc.views')} value={tab} onChange={setTab} items={[{ key: 'CHECKS', label: t('sy.doc.checks'), count: data.data.analysis.issues.length }, { key: 'EXTRACT', label: t('sy.doc.extract'), count: data.data.extracted.length }, { key: 'SUGGEST', label: t('sy.doc.suggest'), count: data.data.suggestions.length }, { key: 'COMPARE', label: t('sy.doc.compare') }]} />
      {tab === 'CHECKS' ? <div className="dc-grid"><div className="dc-main"><Panel title={t('sy.doc.checks')} subtitle={data.data.analysis.method}>
        {data.data.analysis.issues.length ? <ul className="dc-impacts">{data.data.analysis.issues.map((issue, index) => <li key={index}><div className="dc-impact-head"><Pill tone={issue.severity === 'warning' ? 'amber' : 'neutral'}>{t(`sy.doc.kind.${issue.kind}` as Key)}</Pill><span>{issue.message}</span></div>{issue.citation ? <p className="sy-cite">“{issue.citation.quote}”</p> : null}</li>)}</ul> : <p className="dc-muted">{t('sy.doc.noIssues')}</p>}
      </Panel></div><aside className="dc-side"><h2>{t('sy.doc.outline')}</h2>{data.data.analysis.outline.length ? <ul className="sy-outline">{data.data.analysis.outline.map((heading) => <li key={heading.blockId} className={`sy-outline-${heading.level}`}>{heading.text}</li>)}</ul> : <p className="dc-muted">{t('sy.doc.noOutline')}</p>}</aside></div> : null}
      {tab === 'EXTRACT' ? <Panel title={t('sy.doc.extract')} subtitle={t('sy.doc.extractHelp')}>
        {data.data.extracted.length ? <ul className="dc-impacts">{data.data.extracted.map((item, index) => <li key={index}><div className="dc-impact-head">{item.kind !== 'DATE' && !action.readOnly ? <input type="checkbox" aria-label={t('sy.doc.pick', { text: item.text })} checked={picked.has(`${index}`)} onChange={() => toggle(`${index}`)} /> : null}<Pill tone={item.kind === 'TASK' ? 'blue' : item.kind === 'DECISION' ? 'violet' : item.kind === 'COMMITMENT' ? 'bronze' : 'neutral'}>{t(`sy.doc.ex.${item.kind}` as Key)}</Pill><span>{item.text}</span>{item.date ? <span className="dc-muted">{item.date}</span> : null}</div><p className="sy-cite">“{item.citation.quote}”</p></li>)}</ul> : <p className="dc-muted">{t('sy.doc.nothingFound')}</p>}
        {action.readOnly ? null : <div className="sy-card-actions"><label className="sy-consent"><input type="checkbox" checked={knowledge} onChange={(event) => setKnowledge(event.target.checked)} />{t('sy.doc.toKnowledge')}</label><button type="button" className="rd-btn rd-btn--small" disabled={action.busy || (!picked.size && !knowledge)} onClick={convert}>{t('sy.doc.convert')}</button><span className="dc-muted">{t('sy.doc.convertHelp')}</span></div>}
      </Panel> : null}
      {tab === 'SUGGEST' ? <Panel title={t('sy.doc.suggest')} subtitle={t('sy.doc.suggestHelp')} actions={action.readOnly ? undefined : <><button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={action.busy} onClick={() => void action.run((call) => call<{ added: number }>(`/documents/${documentId}/intelligence/suggestions`, { method: 'POST', body: {} }), (result) => { action.setNotice(t('sy.doc.added', { n: result.added })); data.reload(); })}>{t('sy.doc.check')}</button><button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={action.busy || !data.data.aiAvailable} title={data.data.aiAvailable ? undefined : t('sy.doc.noAi')} onClick={() => void action.run((call) => call<{ added: number; creditsUsed: number }>(`/documents/${documentId}/intelligence/suggestions`, { method: 'POST', body: { ai: true } }), (result) => { action.setNotice(t('sy.doc.addedAi', { n: result.added, c: result.creditsUsed })); data.reload(); })}>{t('sy.doc.askAi')}</button></>}>
        {!data.data.aiAvailable ? <p className="dc-muted">{t('sy.doc.noAi')}</p> : null}
        {data.data.suggestions.length ? <ul className="dc-impacts">{data.data.suggestions.map((item) => <li key={item.id}><div className="dc-impact-head"><Pill tone={item.origin === 'AI' ? 'violet' : 'neutral'}>{item.origin === 'AI' ? t('sy.doc.ai') : t('sy.doc.rule')}</Pill><span>{item.reason}</span></div><p className="sy-del">{item.original}</p><p className="sy-ins">{item.replacement}</p>{action.readOnly ? null : <div className="dc-impact-actions"><button type="button" className="rd-btn rd-btn--small" disabled={action.busy} onClick={() => void action.run((call) => call(`/documents/${documentId}/intelligence/suggestions/${item.id}`, { method: 'POST', body: { decision: 'apply' } }), data.reload)}>{t('sy.doc.apply')}</button><button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={action.busy} onClick={() => void action.run((call) => call(`/documents/${documentId}/intelligence/suggestions/${item.id}`, { method: 'POST', body: { decision: 'reject' } }), data.reload)}>{t('sy.reject')}</button></div>}</li>)}</ul> : <p className="dc-muted">{t('sy.doc.noSuggestions')}</p>}
      </Panel> : null}
      {tab === 'COMPARE' ? <Panel title={t('sy.doc.compare')} subtitle={t('sy.doc.compareHelp')}>
        <label className="sy-inline">{t('sy.doc.version')}<select value={from} onChange={(event) => setFrom(event.target.value)}><option value="">{t('sy.choose')}</option>{(versions.data ?? []).map((version) => <option key={version.id} value={version.id}>{version.label ?? new Date(version.createdAt).toLocaleString()}</option>)}</select></label>
        {diff.data ? <><p className="dc-muted">{t('sy.doc.diffSummary', { a: diff.data.added, r: diff.data.removed })}</p><pre className="sy-diff">{diff.data.lines.map((line, index) => <span key={index} className={`sy-diff-${line.type}`}>{line.type === 'added' ? '+ ' : line.type === 'removed' ? '− ' : '  '}{line.text}{'\n'}</span>)}</pre><p className="dc-muted">{t('sy.doc.restoreHint')}</p></> : <Status loading={diff.loading} error={diff.error} />}
      </Panel> : null}
    </> : null}
  </div>;
}
