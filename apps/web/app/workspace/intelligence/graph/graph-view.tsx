'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState, type FormEvent } from 'react';
import { useT } from '../../../i18n';
import type { Key } from '../../../i18n/en';
import { EmptyState, PageHeader, Panel, PillTabs } from '../../ui';
import { HubNav, Status, day, useAction, useLoad } from '../hub';

type Node = { type: string; id: string; title: string; href: string | null; detail?: string };
type Edge = { from: string; to: string; relation: string; basis: string; origin: string; since?: string | null; linkId?: string };
type Hood = { node: Node; nodes: Node[]; edges: Edge[] };
type Impacted = { node: Node; depth: number; via: string[]; reason: string };
type Suggestion = { node: Node; score: number; reason: string; relation: string };
const keyOf = (node: { type: string; id: string }) => `${node.type}:${node.id}`;

/** Explore stored relationships: pick an item, see what it is linked to and why, expand, filter, and check impact, history and suggestions. */
export function GraphView() {
  const t = useT();
  const router = useRouter();
  const params = useSearchParams();
  const current = params.get('node');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState<string | null>(null);
  const [filter, setFilter] = useState('ALL');
  const [tab, setTab] = useState<'LINKS' | 'IMPACT' | 'SUGGEST' | 'HISTORY' | 'DUPES' | 'TRAIL'>('LINKS');
  const [trailTo, setTrailTo] = useState('');
  const results = useLoad<Node[]>(search ? `/graph/search?q=${encodeURIComponent(search)}` : null);
  const [type, id] = current?.split(':') ?? [];
  const hood = useLoad<Hood>(current ? `/graph/nodes/${type}/${id}` : null);
  const impact = useLoad<{ impacted: Impacted[] }>(current && tab === 'IMPACT' ? `/graph/nodes/${type}/${id}/impact` : null);
  const suggestions = useLoad<{ suggestions: Suggestion[] }>(current && tab === 'SUGGEST' ? `/graph/nodes/${type}/${id}/suggestions` : null);
  const history = useLoad<{ entries: { at: string; kind: string; text: string; other: string | null }[] }>(current && tab === 'HISTORY' ? `/graph/nodes/${type}/${id}/history` : null);
  const [dupeType, setDupeType] = useState('TASK');
  const dupes = useLoad<{ pairs: { a: Node; b: Node; score: number; reason: string }[] }>(tab === 'DUPES' ? `/graph/duplicates?type=${dupeType}` : null);
  const trail = useLoad<{ found: boolean; trail: { nodes: Node[]; edges: Edge[] } | null }>(current && tab === 'TRAIL' && trailTo ? `/graph/trail?from=${current}&to=${trailTo}` : null);
  const action = useAction();
  const open = (node: { type: string; id: string }) => router.push(`/workspace/intelligence/graph?node=${keyOf(node)}`);
  const submit = (event: FormEvent) => { event.preventDefault(); if (query.trim().length >= 2) setSearch(query.trim()); };

  const groups = useMemo(() => {
    if (!hood.data) return [];
    const byKey = new Map(hood.data.nodes.map((node) => [keyOf(node), node]));
    const me = keyOf(hood.data.node);
    const rows = hood.data.edges.map((edge) => ({ edge, other: byKey.get(edge.from === me ? edge.to : edge.from), outgoing: edge.from === me })).filter((row) => row.other && (filter === 'ALL' || row.other.type === filter));
    const map = new Map<string, typeof rows>();
    for (const row of rows) map.set(row.edge.relation, [...(map.get(row.edge.relation) ?? []), row]);
    return [...map.entries()];
  }, [hood.data, filter]);
  const types = useMemo(() => ['ALL', ...new Set(hood.data?.nodes.map((node) => node.type) ?? [])], [hood.data]);

  return <div className="dc-page mo-comms sy-page sy-page--graph">
    <HubNav />
    <PageHeader title={t('sy.graph.title')} description={t('sy.graph.lead')} />
    <form className="sy-toolbar" onSubmit={submit} role="search">
      <label className="sy-grow"><span className="sr-only">{t('sy.graph.search')}</span><input className="dc-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('sy.graph.search')} /></label>
      <button className="rd-btn" type="submit">{t('sy.find')}</button>
      <button type="button" className="rd-btn rd-btn--soft" onClick={() => setTab('DUPES')}>{t('sy.graph.dupes')}</button>
    </form>
    {results.data ? <ul className="dc-results sy-results">{results.data.length ? results.data.map((node) => <li key={keyOf(node)}><button type="button" onClick={() => { open(node); setSearch(null); }}><span className="dc-type">{t(`sy.type.${node.type}` as Key)}</span>{node.title}</button></li>) : <li className="dc-muted">{t('sy.noResults')}</li>}</ul> : null}
    <Status error={hood.error || results.error || action.error} loading={hood.loading} />
    {!current && tab !== 'DUPES' ? <EmptyState art="search" title={t('sy.graph.empty')} text={t('sy.graph.emptyText')} /> : null}
    {hood.data ? <Panel eyebrow={t(`sy.type.${hood.data.node.type}` as Key)} title={hood.data.node.title} subtitle={hood.data.node.detail} actions={hood.data.node.href ? <Link className="rd-btn rd-btn--soft rd-btn--small" href={hood.data.node.href}>{t('sy.open')}</Link> : undefined}>
      <PillTabs label={t('sy.graph.views')} size="small" value={tab} onChange={setTab} items={[{ key: 'LINKS', label: t('sy.graph.links'), count: hood.data.edges.length }, { key: 'IMPACT', label: t('sy.graph.impact') }, { key: 'SUGGEST', label: t('sy.graph.suggest') }, { key: 'HISTORY', label: t('sy.graph.history') }, { key: 'TRAIL', label: t('sy.graph.trail') }]} />
      {tab === 'LINKS' ? <>
        <label className="sy-inline">{t('sy.filter')}<select value={filter} onChange={(event) => setFilter(event.target.value)}>{types.map((value) => <option key={value} value={value}>{value === 'ALL' ? t('sy.all') : t(`sy.type.${value}` as Key)}</option>)}</select></label>
        {groups.length === 0 ? <p className="dc-muted">{t('sy.graph.none')}</p> : groups.map(([relation, rows]) => <section key={relation} className="sy-group">
          <h3>{relation.replace(/_/g, ' ').toLowerCase()}</h3>
          <ul className="dc-links">{rows.map(({ edge, other, outgoing }) => <li key={keyOf(other!) + relation}>
            <span className="dc-type">{t(`sy.type.${other!.type}` as Key)}</span>
            <button type="button" className="sy-link" onClick={() => open(other!)}>{other!.title}</button>
            <span className="dc-rel" title={t('sy.graph.basis')}>{outgoing ? '→' : '←'} {edge.basis}{edge.since ? ` · ${day(edge.since)}` : ''}</span>
            {edge.linkId && !action.readOnly ? <button type="button" className="dc-icon-btn" aria-label={t('sy.graph.unlink')} title={t('sy.graph.unlink')} disabled={action.busy} onClick={() => void action.run((call) => call(`/graph/links/${edge.linkId}`, { method: 'DELETE' }), hood.reload)}>×</button> : null}
          </li>)}</ul>
        </section>)}
        <p className="dc-muted">{t('sy.graph.explain')}</p>
      </> : null}
      {tab === 'IMPACT' ? (impact.data ? (impact.data.impacted.length ? <ul className="dc-impacts">{impact.data.impacted.map((hit) => <li key={keyOf(hit.node)}><div className="dc-impact-head"><span className="dc-type">{t(`sy.type.${hit.node.type}` as Key)}</span><button type="button" className="sy-link" onClick={() => open(hit.node)}>{hit.node.title}</button></div><p>{hit.reason}</p>{hit.via.length > 1 ? <p className="dc-muted">{t('sy.graph.via')}: {hit.via.join(' → ')}</p> : null}</li>)}</ul> : <p className="dc-muted">{t('sy.graph.noImpact')}</p>) : <Status loading />) : null}
      {tab === 'SUGGEST' ? (suggestions.data ? (suggestions.data.suggestions.length ? <ul className="dc-impacts">{suggestions.data.suggestions.map((item) => <li key={keyOf(item.node)}><div className="dc-impact-head"><span className="dc-type">{t(`sy.type.${item.node.type}` as Key)}</span><button type="button" className="sy-link" onClick={() => open(item.node)}>{item.node.title}</button><span className="dc-muted">{Math.round(item.score * 100)}%</span></div><p>{item.reason}</p>{action.readOnly ? null : <div className="dc-impact-actions"><button type="button" className="rd-btn rd-btn--small" disabled={action.busy} onClick={() => void action.run((call) => call('/graph/links', { method: 'POST', body: { from: current, to: keyOf(item.node), relation: item.relation, origin: 'SUGGESTION' } }), () => { suggestions.reload(); hood.reload(); })}>{t('sy.graph.link')}</button></div>}</li>)}</ul> : <p className="dc-muted">{t('sy.graph.noSuggest')}</p>) : <Status loading />) : null}
      {tab === 'HISTORY' ? (history.data ? <ul className="dc-history">{history.data.entries.map((entry, index) => <li key={index}><span>{new Date(entry.at).toLocaleString()}</span><p>{entry.text}</p></li>)}{history.data.entries.length ? null : <li className="dc-muted">{t('sy.graph.noHistory')}</li>}</ul> : <Status loading />) : null}
      {tab === 'TRAIL' ? <div className="dc-picker"><label>{t('sy.graph.trailTo')}<select value={trailTo} onChange={(event) => setTrailTo(event.target.value)}><option value="">{t('sy.choose')}</option>{hood.data.nodes.length ? null : null}{(results.data ?? []).map((node) => <option key={keyOf(node)} value={keyOf(node)}>{node.title}</option>)}</select></label><p className="dc-muted">{t('sy.graph.trailHelp')}</p>
        {trail.data ? (trail.data.found && trail.data.trail ? <ol className="sy-trail">{trail.data.trail.nodes.map((node, index) => <li key={keyOf(node)}><span className="dc-muted">{trail.data!.trail!.edges[index].relation.toLowerCase()}</span> <button type="button" className="sy-link" onClick={() => open(node)}>{node.title}</button></li>)}</ol> : <p className="dc-muted">{t('sy.graph.noTrail')}</p>) : trail.loading ? <Status loading /> : null}</div> : null}
    </Panel> : null}
    {tab === 'DUPES' ? <Panel title={t('sy.graph.dupes')} subtitle={t('sy.graph.dupesLead')}>
      <PillTabs label={t('sy.graph.dupes')} size="small" value={dupeType} onChange={setDupeType} items={['TASK', 'DOCUMENT', 'KNOWLEDGE', 'DECISION'].map((key) => ({ key, label: t(`sy.type.${key}` as Key) }))} />
      {dupes.data ? (dupes.data.pairs.length ? <ul className="dc-impacts">{dupes.data.pairs.map((pair) => <li key={pair.a.id + pair.b.id}><div className="dc-impact-head"><button type="button" className="sy-link" onClick={() => open(pair.a)}>{pair.a.title}</button><span aria-hidden="true">≈</span><button type="button" className="sy-link" onClick={() => open(pair.b)}>{pair.b.title}</button><span className="dc-muted">{Math.round(pair.score * 100)}%</span></div><p>{pair.reason}</p>{action.readOnly ? null : <div className="dc-impact-actions"><button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={action.busy} onClick={() => void action.run((call) => call('/graph/links', { method: 'POST', body: { from: keyOf(pair.a), to: keyOf(pair.b), relation: 'DUPLICATES' } }), () => action.setNotice(t('sy.graph.marked')))}>{t('sy.graph.markDupe')}</button></div>}</li>)}</ul> : <p className="dc-muted">{t('sy.graph.noDupes')}</p>) : <Status loading={dupes.loading} error={dupes.error} />}
      <Status notice={action.notice} />
    </Panel> : null}
  </div>;
}
