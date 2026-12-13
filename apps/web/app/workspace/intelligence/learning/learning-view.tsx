'use client';

import { useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { useT } from '../../../i18n';
import type { Key } from '../../../i18n/en';
import { EmptyState, PageHeader, Panel, Pill, PillTabs } from '../../ui';
import { HubNav, Status, day, useAction, useLoad } from '../hub';

type Card = { id: string; kind: string; prompt: string; answer: string; choices: string[]; citation: { type: string; id: string; title: string; quote: string } };
type Pack = { id: string; title: string; visibility: string; mine: boolean; due: number; _count: { items: number }; updatedAt: string };
type Mastery = { overall: number | null; coverage: number; objectives: { id: string; text: string; items: number; mastery: number | null }[]; gaps: { kind: string; text: string }[]; basis: string };
type PackDetail = { id: string; title: string; summary: string; objectives: { id: string; text: string }[]; items: Card[]; mastery: Mastery; mine: boolean; sources: { type: string; id: string; title: string }[] };
type Result = { correct: boolean; grade: number; answer: string; citation: Card['citation'] };
const sourceHref = (source: { type: string; id: string }) => source.type === 'DOCUMENT' ? `/workspace/documents/${source.id}` : '/workspace/knowledge';

/** The Learning Engine: study packs from your documents and Knowledge, spaced repetition, exams, mastery and gaps from your answers. */
export function LearningView() {
  const t = useT();
  const params = useSearchParams();
  const packs = useLoad<Pack[]>('/learning/packs');
  const due = useLoad<{ cards: Card[]; forecast: { day: string; due: number }[] }>('/learning/due');
  const [packId, setPackId] = useState<string | null>(params.get('pack'));
  const pack = useLoad<PackDetail>(packId ? `/learning/packs/${packId}` : null);
  const [mode, setMode] = useState<'STUDY' | 'PACKS' | 'NEW'>('STUDY');
  const [revealed, setRevealed] = useState(false);
  const [typed, setTyped] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [exam, setExam] = useState<{ questions: { id: string; kind: string; prompt: string; choices: string[] }[]; answers: Record<string, string>; score?: number } | null>(null);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<{ type: string; id: string; title: string }[]>([]);
  const [chosen, setChosen] = useState<{ type: string; id: string; title: string }[]>([]);
  const action = useAction();
  const card = due.data?.cards[0];
  const next = () => { setRevealed(false); setTyped(''); setResult(null); due.reload(); packs.reload(); };
  const answer = (body: Record<string, unknown>) => void action.run((call) => call<Result>('/learning/answers', { method: 'POST', body: { itemId: card!.id, ...body } }), (value) => { setResult(value); setRevealed(true); });
  const search = (event: FormEvent) => { event.preventDefault(); void action.run((call) => call<{ type: string; id: string; title: string }[]>(`/graph/search?q=${encodeURIComponent(query)}`), (rows) => setFound(rows.filter((row) => row.type === 'DOCUMENT' || row.type === 'KNOWLEDGE'))); };

  return <div className="dc-page mo-comms sy-page sy-page--learning">
    <HubNav />
    <PageHeader title={t('sy.learning.title')} description={t('sy.learning.lead')}>
      {action.readOnly ? null : <button type="button" className="rd-btn rd-btn--soft" disabled={action.busy} onClick={() => void action.run((call) => call<{ proposed: unknown[]; note: string }>('/learning/schedule', { method: 'POST', body: { days: 5 } }), (value) => action.setNotice(value.note))}>{t('sy.learning.schedule')}</button>}
    </PageHeader>
    <PillTabs label={t('sy.learning.mode')} value={mode} onChange={setMode} items={[{ key: 'STUDY', label: t('sy.learning.study'), count: due.data?.cards.length }, { key: 'PACKS', label: t('sy.learning.packs'), count: packs.data?.length }, { key: 'NEW', label: t('sy.learning.new') }]} />
    <Status error={action.error || packs.error || due.error} notice={action.notice} />
    {mode === 'STUDY' ? (card ? <Panel title={card.prompt} eyebrow={t(`sy.learning.kind.${card.kind}` as Key)}>
      {card.kind === 'QUIZ' ? <div className="sy-choices" role="group" aria-label={t('sy.learning.choose')}>{card.choices.map((choice) => <button key={choice} type="button" className={`rd-btn rd-btn--soft ${result && choice === result.answer ? 'is-right' : ''}`} disabled={action.busy || Boolean(result)} onClick={() => answer({ answer: choice })}>{choice}</button>)}</div>
        : !revealed ? <form className="dc-form" onSubmit={(event) => { event.preventDefault(); if (typed.trim()) answer({ answer: typed }); else setRevealed(true); }}><label>{t('sy.learning.yourAnswer')}<input value={typed} onChange={(event) => setTyped(event.target.value)} /></label><div className="sy-card-actions"><button className="rd-btn rd-btn--small" type="submit">{typed.trim() ? t('sy.learning.check') : t('sy.learning.show')}</button></div></form>
        : <div><p className="sy-answer">{card.answer}</p>{!result ? <div className="sy-card-actions" role="group" aria-label={t('sy.learning.howWell')}>{[1, 3, 4, 5].map((grade) => <button key={grade} type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={action.busy} onClick={() => answer({ grade })}>{t(`sy.learning.grade.${grade}` as Key)}</button>)}</div> : null}</div>}
      {result ? <><p role="status"><Pill tone={result.correct ? 'green' : 'red'}>{result.correct ? t('sy.learning.right') : t('sy.learning.wrong')}</Pill> {result.answer}</p><button type="button" className="rd-btn rd-btn--small" onClick={next}>{t('sy.next')}</button></> : null}
      <p className="dc-muted sy-cite">{t('sy.source')}: <a href={sourceHref(card.citation)}>{card.citation.title}</a> — “{card.citation.quote}”</p>
    </Panel> : <EmptyState art="check" title={t('sy.learning.nothingDue')} text={t('sy.learning.nothingDueText')} />) : null}
    {mode === 'STUDY' && due.data ? <p className="dc-muted">{t('sy.learning.forecast')}: {due.data.forecast.map((item) => `${day(item.day)} ${item.due}`).join(' · ')}</p> : null}
    {mode === 'PACKS' ? <div className="dc-grid"><div className="dc-main">
      {pack.data ? <Panel title={pack.data.title} subtitle={pack.data.mastery.basis} actions={<><button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={action.busy} onClick={() => void action.run((call) => call<{ questions: { id: string; kind: string; prompt: string; choices: string[] }[] }>(`/learning/packs/${pack.data!.id}/exam`, { method: 'POST', body: { count: 10 } }), (value) => setExam({ questions: value.questions, answers: {} }))}>{t('sy.learning.exam')}</button>{pack.data.mine ? <button type="button" className="rd-btn rd-btn--soft rd-btn--small is-danger" disabled={action.busy} onClick={() => { if (window.confirm(t('sy.learning.deleteConfirm'))) void action.run((call) => call(`/learning/packs/${pack.data!.id}`, { method: 'DELETE' }), () => { setPackId(null); packs.reload(); }); }}>{t('sy.delete')}</button> : null}</>}>
        <div className="sy-facts"><div className="sy-fact"><span>{t('sy.learning.mastery')}</span><strong>{pack.data.mastery.overall === null ? '—' : `${pack.data.mastery.overall}%`}</strong></div><div className="sy-fact"><span>{t('sy.learning.coverage')}</span><strong>{pack.data.mastery.coverage}%</strong></div><div className="sy-fact"><span>{t('sy.learning.items')}</span><strong>{pack.data.items.length}</strong></div></div>
        {pack.data.summary ? <><h3>{t('sy.learning.summary')}</h3><p>{pack.data.summary}</p><p className="dc-muted">{t('sy.learning.summaryNote')}</p></> : null}
        <h3>{t('sy.learning.objectives')}</h3><ul className="dc-history">{pack.data.mastery.objectives.map((objective) => <li key={objective.id}><span>{objective.mastery === null ? t('sy.learning.notTried') : `${objective.mastery}%`} · {objective.items} {t('sy.learning.items').toLowerCase()}</span><p>{objective.text}</p></li>)}</ul>
        {pack.data.mastery.gaps.length ? <><h3>{t('sy.learning.gaps')}</h3><ul className="dc-history">{pack.data.mastery.gaps.map((gap, index) => <li key={index}><p>{gap.text}</p></li>)}</ul></> : null}
        <p className="dc-muted">{t('sy.sources')}: {pack.data.sources.map((source) => source.title).join(', ')}</p>
        {exam ? <form className="dc-form" onSubmit={(event) => { event.preventDefault(); void action.run((call) => call<{ score: number }>(`/learning/packs/${pack.data!.id}/exam/submit`, { method: 'POST', body: { answers: Object.entries(exam.answers).map(([itemId, value]) => ({ itemId, answer: value })) } }), (value) => { setExam({ ...exam, score: value.score }); pack.reload(); }); }}>
          <h3>{t('sy.learning.exam')}</h3>
          {exam.questions.map((question, index) => <fieldset key={question.id} className="sy-checks"><legend>{index + 1}. {question.prompt}</legend>{question.kind === 'QUIZ' ? question.choices.map((choice) => <label key={choice}><input type="radio" name={question.id} checked={exam.answers[question.id] === choice} onChange={() => setExam({ ...exam, answers: { ...exam.answers, [question.id]: choice } })} />{choice}</label>) : <input aria-label={question.prompt} value={exam.answers[question.id] ?? ''} onChange={(event) => setExam({ ...exam, answers: { ...exam.answers, [question.id]: event.target.value } })} />}</fieldset>)}
          {exam.score !== undefined ? <p role="status"><strong>{t('sy.learning.score', { n: exam.score })}</strong></p> : <button className="rd-btn" type="submit" disabled={action.busy}>{t('sy.learning.submit')}</button>}
        </form> : null}
      </Panel> : <EmptyState art="stack" title={t('sy.learning.pickPack')} />}
    </div><aside className="dc-side"><ul className="dc-links">{(packs.data ?? []).map((item) => <li key={item.id}><button type="button" className="sy-link" onClick={() => { setPackId(item.id); setExam(null); }}>{item.title}</button><span className="dc-rel">{item._count.items} · {t('sy.learning.dueN', { n: item.due })}</span></li>)}</ul>{packs.data?.length ? null : <p className="dc-muted">{t('sy.learning.noPacks')}</p>}</aside></div> : null}
    {mode === 'NEW' ? (action.readOnly ? <p className="dc-muted">{t('sy.readOnly')}</p> : <Panel title={t('sy.learning.new')} subtitle={t('sy.learning.newLead')}>
      <form className="sy-toolbar" onSubmit={search} role="search"><label className="sy-grow"><span className="sr-only">{t('sy.learning.findSources')}</span><input className="dc-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('sy.learning.findSources')} /></label><button className="rd-btn rd-btn--soft" type="submit">{t('sy.find')}</button></form>
      <ul className="dc-results">{found.map((row) => <li key={row.id}><button type="button" onClick={() => setChosen((list) => list.some((item) => item.id === row.id) ? list : [...list, row].slice(0, 10))}><span className="dc-type">{t(`sy.type.${row.type}` as Key)}</span>{row.title}</button></li>)}</ul>
      {chosen.length ? <><p>{t('sy.learning.chosen')}: {chosen.map((item) => item.title).join(', ')}</p><button type="button" className="rd-btn" disabled={action.busy} onClick={() => void action.run((call) => call<{ id: string; note: string }>('/learning/packs', { method: 'POST', body: { sources: chosen.map(({ type, id }) => ({ type, id })) } }), (created) => { action.setNotice(created.note); setChosen([]); setPackId(created.id); setMode('PACKS'); packs.reload(); due.reload(); })}>{t('sy.learning.make')}</button></> : null}
    </Panel>) : null}
  </div>;
}
