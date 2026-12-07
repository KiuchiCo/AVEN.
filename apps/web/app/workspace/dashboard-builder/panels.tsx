'use client';

import { useState, type FormEvent } from 'react';
import { useT } from '../../i18n';
import type { Key } from '../../i18n/en';
import { useAction, useLoad } from '../intelligence/hub';
import { Modal } from '../projects/project-ui';
import { PillTabs } from '../ui';
import { useWorkspaceSession } from '../workspace-shell';
import type { Def } from './board';
import { sizeFor, sizesFor, view, type LayoutItem, type Size } from './grid';
import { WidgetBody, widgetName } from './widgets';

export type Preset = { key: string; name: string; description: string; layout: LayoutItem[] };
type Addition = { widget: string; reason: string; count: number };

export const blank = (widget: string, size: { w: number; h: number }): LayoutItem => ({ id: `${widget}-${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`.slice(0, 40), widget, x: 0, y: 0, ...size, pinned: false, hidden: false, collapsed: false, config: {} });

/** Remembered on this device only: starred and recently added widget types. */
function useRemembered(name: string) {
  const { user } = useWorkspaceSession();
  const key = `aven-dash-${name}-${user.id}`;
  const [list, setList] = useState<string[]>(() => { try { const found: unknown = JSON.parse(window.localStorage.getItem(key) ?? '[]'); return Array.isArray(found) ? found.filter((value) => typeof value === 'string') : []; } catch { return []; } });
  return [list, (next: string[]) => { setList(next); try { window.localStorage.setItem(key, JSON.stringify(next)); } catch { /* private browsing: kept for this visit */ } }] as const;
}

export function Library({ defs, layout, dashboardId, onAdd, onShow, onClose }: { defs: Def[]; layout: LayoutItem[]; dashboardId: string; onAdd: (item: LayoutItem) => void; onShow: (id: string) => void; onClose: () => void }) {
  const t = useT();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [chosen, setChosen] = useState<string | null>(null);
  const [size, setSize] = useState<Size>('M');
  const [added, setAdded] = useState('');
  const [starred, setStarred] = useRemembered('favourites');
  const [recent, setRecent] = useRemembered('recent');
  const action = useAction();
  const [recommended, setRecommended] = useState<Addition[] | null>(null);
  const available = defs.filter((def) => def.available);
  const categories = ['all', 'recommended', ...(starred.length ? ['starred'] : []), ...(recent.length ? ['recent'] : []), ...new Set(available.map((def) => def.category))];
  const pickCategory = (next: string) => {
    setCategory(next);
    if (next === 'recommended' && !recommended) void action.run((call) => call<{ additions: Addition[] }>('/dashboards/suggest', { method: 'POST', body: { dashboardId } }), (found) => setRecommended(found.additions));
  };
  const matches = (def: Def) => `${t(`sy.widget.${def.key}` as Key)} ${t(`dash.d.${def.key}` as Key)}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase());
  const shown = available.filter(matches).filter((def) => category === 'all' || (category === 'starred' ? starred.includes(def.key) : category === 'recent' ? recent.includes(def.key) : category === 'recommended' ? recommended?.some((row) => row.widget === def.key) : def.category === category));
  const def = available.find((row) => row.key === chosen) ?? null;
  const offered = def ? sizesFor(def) : [];
  const picked = offered.includes(size) ? size : offered[0];
  const existing = def && !def.multi ? layout.find((item) => item.widget === def.key) : undefined;

  const add = () => {
    if (!def) return;
    if (existing?.hidden) onShow(existing.id); else onAdd(blank(def.key, sizeFor(picked ?? 'M', def)));
    setRecent([def.key, ...recent.filter((key) => key !== def.key)].slice(0, 8));
    setAdded(t('dash.added', { name: t(`sy.widget.${def.key}` as Key) }));
  };

  return <Modal title={t('dash.library')} size="lg" onClose={onClose} footer={<><span className="db-muted" role="status">{added}</span><button type="button" className="rd-btn" onClick={onClose}>{t('dash.done')}</button></>}>
    <label className="db-search"><span className="sr-only">{t('dash.search')}</span><input type="search" data-autofocus value={search} placeholder={t('dash.search')} onChange={(event) => setSearch(event.target.value)} /></label>
    <PillTabs label={t('dash.categories')} size="small" value={category} onChange={pickCategory} items={categories.map((key) => ({ key, label: t(`dash.cat.${key}` as Key) }))} />
    {action.error ? <p className="form-error" role="alert">{action.error}</p> : null}
    <div className="db-library">
      <ul>{shown.map((row) => { const reason = category === 'recommended' ? recommended?.find((item) => item.widget === row.key) : null; return <li key={row.key}>
        <button type="button" aria-pressed={chosen === row.key} onClick={() => setChosen(row.key)}>
          <strong>{t(`sy.widget.${row.key}` as Key)}</strong>
          <span>{reason ? t(`dash.why.${reason.reason}` as Key, { n: reason.count }) : t(`dash.d.${row.key}` as Key)}</span>
          <small>{sizesFor(row).map((value) => t(`dash.size.${value}` as Key)).join(' · ')}{!row.multi && layout.some((item) => item.widget === row.key && !item.hidden) ? ` · ${t('dash.onBoard')}` : ''}</small>
        </button>
      </li>; })}{shown.length ? null : <li className="db-muted">{category === 'recommended' && !recommended ? t('dc.loading') : category === 'recommended' ? t('dash.noneRecommended') : t('sy.noResults')}</li>}</ul>
      <div className="db-preview">
        {def ? <>
          <div className="db-preview-head"><h3>{t(`sy.widget.${def.key}` as Key)}</h3><button type="button" className="rd-btn rd-btn--soft rd-btn--small" aria-pressed={starred.includes(def.key)} onClick={() => setStarred(starred.includes(def.key) ? starred.filter((key) => key !== def.key) : [...starred, def.key])}>{starred.includes(def.key) ? '★' : '☆'} {t('dash.star')}</button></div>
          <p className="db-muted">{t(`dash.d.${def.key}` as Key)}</p>
          <PillTabs label={t('dash.size')} size="small" value={picked} onChange={setSize} items={offered.map((value) => ({ key: value, label: t(`dash.size.${value}` as Key) }))} />
          {/* The real widget with this workspace's data, at the chosen size; nothing in it can be pressed from here. */}
          <div className="db-widget db-widget--preview" data-widget={def.key} inert style={{ blockSize: sizeFor(picked, def).h * 108 - 16, inlineSize: `${Math.round((sizeFor(picked, def).w / 12) * 100)}%`, minInlineSize: 220 }}>
            <div className="db-body"><WidgetBody key={`${def.key}${picked}`} item={{ ...blank(def.key, sizeFor(picked, def)), id: `preview-${def.key}` }} canEdit={false} onConfig={() => undefined} /></div>
          </div>
          <button type="button" className="rd-btn" disabled={Boolean(existing && !existing.hidden) || layout.length >= 60} onClick={add}>{existing ? (existing.hidden ? t('dash.show') : t('dash.onBoard')) : t('dash.add')}</button>
        </> : <p className="db-muted">{t('dash.pick')}</p>}
      </div>
    </div>
  </Modal>;
}

export function Settings({ item, def, onSave, onClose }: { item: LayoutItem; def: Def; onSave: (config: Record<string, unknown>) => void; onClose: () => void }) {
  const t = useT();
  const [config, setConfig] = useState<Record<string, unknown>>(item.config);
  const projects = useLoad<{ id: string; name: string }[]>(def.settings.includes('projectId') ? '/projects' : null);
  const has = (name: string) => def.settings.includes(name);
  const set = (name: string, value: unknown) => setConfig((current) => { const next = { ...current, [name]: value }; if (value === '' || value === undefined) delete next[name]; return next; });
  const select = (name: string, label: Key, options: [string | number, string][]) => <label>{t(label)}<select value={(config[name] as string | number | undefined) ?? ''} onChange={(event) => set(name, options.find(([value]) => String(value) === event.target.value)?.[0] ?? '')}><option value="">{t('dash.any')}</option>{options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></label>;
  const check = (name: string, label: Key, fallbackOn = false) => <label className="db-check-row"><input type="checkbox" checked={(config[name] as boolean | undefined) ?? fallbackOn} onChange={(event) => set(name, event.target.checked === fallbackOn ? undefined : event.target.checked)} />{t(label)}</label>;
  const submit = (event: FormEvent) => { event.preventDefault(); onSave(config); };
  return <Modal title={t('dash.settingsFor', { name: widgetName(t, item) })} onClose={onClose}>
    <form className="db-form" onSubmit={submit}>
      <label>{t('dash.set.title')}<input maxLength={60} value={(config.title as string | undefined) ?? ''} placeholder={t(`sy.widget.${item.widget}` as Key)} onChange={(event) => set('title', event.target.value)} /></label>
      {has('projectId') ? select('projectId', 'dash.set.project', (projects.data ?? []).map((project) => [project.id, project.name])) : null}
      {has('status') ? select('status', 'dash.set.status', ['TODO', 'IN_PROGRESS', 'BLOCKED', 'IN_REVIEW'].map((value) => [value, t(`dash.taskStatus.${value}` as Key)])) : null}
      {has('priority') ? select('priority', 'dash.set.priority', ['URGENT', 'HIGH', 'MEDIUM', 'LOW'].map((value) => [value, t(`prio.${value.toLowerCase()}` as Key)])) : null}
      {has('sort') ? select('sort', 'dash.set.sort', ['due', 'priority', 'title', 'updated'].map((value) => [value, t(`dash.sort.${value}` as Key)])) : null}
      {has('range') ? select('range', 'dash.set.range', [7, 30, 90].map((value) => [value, t('dash.days', { n: value })])) : null}
      {has('limit') ? select('limit', 'dash.set.limit', [3, 5, 8, 12, 20, 30].map((value) => [value, String(value)])) : null}
      {has('details') ? check('details', 'dash.set.details', true) : null}
      {check('showTitle', 'dash.set.showTitle', true)}
      {check('showDescription', 'dash.set.showDescription')}
      {check('compact', 'dash.set.compact')}
      {check('emphasis', 'dash.set.emphasis')}
      <button type="submit" className="rd-btn">{t('sy.save')}</button>
    </form>
  </Modal>;
}

/** A small picture of a layout: each widget where it would be. */
export function LayoutMap({ layout }: { layout: LayoutItem[] }) {
  const t = useT();
  return <div className="db-map" role="list" aria-label={t('dash.preview')}>{view(layout, 12).map((item) => <span key={item.id} role="listitem" style={{ gridColumn: `${item.x + 1} / span ${item.w}`, gridRow: `${item.y + 1} / span ${item.h}` }}>{t(`sy.widget.${item.widget}` as Key)}</span>)}</div>;
}

export type NewDashboard = { name?: string; scope: 'PERSONAL' | 'WORKSPACE'; preset?: string; layout?: LayoutItem[]; listing?: string };

export function Create({ presets, canShare, busy, error, onCreate, onClose }: { presets: Preset[]; canShare: boolean; busy: boolean; error: string; onCreate: (input: NewDashboard) => void; onClose: () => void }) {
  const t = useT();
  const [name, setName] = useState('');
  const [choice, setChoice] = useState('');
  const [shared, setShared] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [proposal, setProposal] = useState<{ preset: string; layout: LayoutItem[] } | null>(null);
  const templates = useLoad<{ listings: { key: string; name: string; builtIn: boolean }[] }>('/marketplace?kind=DASHBOARD');
  const own = templates.data?.listings.filter((listing) => !listing.builtIn) ?? [];
  const action = useAction();
  const preview = choice === 'proposal' ? proposal?.layout : presets.find((preset) => preset.key === choice)?.layout;
  const ask = (event: FormEvent) => { event.preventDefault(); if (prompt.trim()) void action.run((call) => call<{ preset: string; layout: LayoutItem[] }>('/dashboards/suggest', { method: 'POST', body: { prompt } }), (found) => { setProposal(found); setChoice('proposal'); }); };
  const create = () => onCreate({
    name: name.trim() || undefined, scope: shared ? 'WORKSPACE' : 'PERSONAL',
    ...(choice === 'proposal' ? { preset: proposal!.preset, layout: proposal!.layout } : choice.startsWith('listing:') ? { listing: choice.slice(8) } : choice ? { preset: choice } : { layout: [] }),
  });
  return <Modal title={t('dash.new')} size="lg" onClose={onClose} footer={<button type="button" className="rd-btn" disabled={busy} onClick={create}>{t('dash.create')}</button>}>
    <form className="db-add" onSubmit={ask}>
      <input aria-label={t('dash.describe')} placeholder={t('dash.describeExample')} maxLength={300} value={prompt} onChange={(event) => setPrompt(event.target.value)} />
      <button type="submit" className="rd-btn rd-btn--soft rd-btn--small" disabled={!prompt.trim() || action.busy}>{t('dash.propose')}</button>
    </form>
    <p className="db-muted">{t('dash.proposeNote')}</p>
    <div className="db-form">
      <label>{t('dash.name')}<input maxLength={80} value={name} onChange={(event) => setName(event.target.value)} /></label>
      <label>{t('dash.startFrom')}<select value={choice} onChange={(event) => setChoice(event.target.value)}>
        <option value="">{t('dash.emptyTemplate')}</option>
        {proposal ? <option value="proposal">{t('dash.proposal')}</option> : null}
        {presets.map((preset) => <option key={preset.key} value={preset.key}>{t(`sy.preset.${preset.key}` as Key)}</option>)}
        {own.map((listing) => <option key={listing.key} value={`listing:${listing.key}`}>{listing.name}</option>)}
      </select></label>
      {canShare && !choice.startsWith('listing:') ? <label className="db-check-row"><input type="checkbox" checked={shared} onChange={(event) => setShared(event.target.checked)} />{t('dash.shareWithAll')}</label> : null}
    </div>
    {preview?.length ? <LayoutMap layout={preview} /> : null}
    {error || action.error ? <p className="form-error" role="alert">{error || action.error}</p> : null}
  </Modal>;
}
