'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useT } from '../../i18n';
import type { Key } from '../../i18n/en';
import { useAction, useLoad } from '../intelligence/hub';
import { Modal } from '../projects/project-ui';
import { useWorkspaceApi } from '../use-api';
import { EmptyState } from '../ui';
import { Board, type Def } from './board';
import { forgetOlderThan } from './data';
import { place, type LayoutItem } from './grid';
import { blank, Create, Library, Settings, type NewDashboard, type Preset } from './panels';
import { widgetName } from './widgets';

export type Dashboard = { id: string; name: string; scope: string; preset: string | null; layout: LayoutItem[]; version: number; canEdit: boolean; isHome: boolean };
export type DashboardList = { dashboards: Dashboard[]; homeId: string | null; widgets: Def[]; presets: Preset[]; canCreateShared: boolean; canCreate: boolean };
type Status = 'saved' | 'saving' | 'unsaved' | 'error' | 'conflict';

/**
 * Saves a dashboard's arrangement a moment after the last change, one request at a time, each naming the version it started from.
 * A refusal because the dashboard changed elsewhere stops saving: nothing is overwritten and the person chooses to reload.
 */
function useSaver(dashboard: Dashboard, onSaved: (id: string, layout: LayoutItem[], version: number) => void) {
  const { call } = useWorkspaceApi();
  const [status, setStatus] = useState<Status>('saved');
  const [problem, setProblem] = useState('');
  const box = useRef({ version: dashboard.version, pending: null as LayoutItem[] | null, busy: false, stopped: false, timer: 0 });
  const flush = useCallback(async () => {
    const state = box.current;
    window.clearTimeout(state.timer);
    if (state.busy || state.stopped || !state.pending) return;
    state.busy = true;
    while (state.pending && !state.stopped) {
      const layout: LayoutItem[] = state.pending; state.pending = null;
      setStatus('saving');
      try {
        const saved = await call<{ version: number }>(`/dashboards/${dashboard.id}`, { method: 'PATCH', body: { version: state.version, layout } });
        state.version = saved.version;
        onSaved(dashboard.id, layout, saved.version);
        setStatus(state.pending ? 'unsaved' : 'saved'); setProblem('');
      } catch (reason) {
        const message = reason instanceof Error ? reason.message : String(reason);
        state.pending ??= layout;
        setProblem(message);
        if (/changed somewhere else/i.test(message)) { state.stopped = true; setStatus('conflict'); } else { setStatus('error'); break; }
      }
    }
    state.busy = false;
  }, [call, dashboard.id, onSaved]);
  const save = useCallback((layout: LayoutItem[]) => {
    const state = box.current;
    state.pending = layout;
    if (state.stopped) return;
    setStatus('unsaved');
    window.clearTimeout(state.timer);
    state.timer = window.setTimeout(() => void flush(), 600);
  }, [flush]);
  // Leaving the page or switching dashboards sends what is waiting; closing the tab asks first.
  useEffect(() => {
    const state = box.current;
    const warn = (event: BeforeUnloadEvent) => { if (state.pending || state.busy) { event.preventDefault(); void flush(); } };
    window.addEventListener('beforeunload', warn);
    return () => { window.removeEventListener('beforeunload', warn); void flush(); };
  }, [flush]);
  return { save, retry: flush, status, problem };
}

/** Typing inside a widget is not part of Undo: an older arrangement keeps today's notes, links and lists. */
const keepContent = (older: LayoutItem[], now: LayoutItem[]) => older.map((item) => {
  const current = now.find((row) => row.id === item.id);
  if (!current) return item;
  const content = Object.fromEntries(['text', 'links', 'items'].filter((name) => name in current.config).map((name) => [name, current.config[name]]));
  return { ...item, config: { ...item.config, ...content } };
});

function Open({ dashboard, list, editing, setEditing, onSaved, onReload }: { dashboard: Dashboard; list: DashboardList; editing: boolean; setEditing: (value: boolean) => void; onSaved: (id: string, layout: LayoutItem[], version: number) => void; onReload: () => void }) {
  const t = useT();
  const [layout, setLayout] = useState(dashboard.layout);
  const [history, setHistory] = useState<{ past: LayoutItem[][]; future: LayoutItem[][] }>({ past: [], future: [] });
  const [started, setStarted] = useState(dashboard.layout);
  const [library, setLibrary] = useState(false);
  const [settingsFor, setSettingsFor] = useState<string | null>(null);
  const saver = useSaver(dashboard, onSaved);
  const defs = useMemo(() => new Map(list.widgets.map((def) => [def.key, def])), [list.widgets]);

  const apply = (next: LayoutItem[]) => { setLayout(next); saver.save(next); };
  const change = (next: LayoutItem[], record = true) => {
    if (record) setHistory((current) => ({ past: [...current.past.slice(-49), layout], future: [] }));
    apply(next);
  };
  const undo = () => { const previous = history.past.at(-1); if (!previous) return; setHistory({ past: history.past.slice(0, -1), future: [layout, ...history.future] }); apply(keepContent(previous, layout)); };
  const redo = () => { const [next, ...rest] = history.future; if (!next) return; setHistory({ past: [...history.past, layout], future: rest }); apply(keepContent(next, layout)); };
  const edit = () => { setStarted(layout); setHistory({ past: [], future: [] }); setEditing(true); };
  const show = (id: string) => { const item = layout.find((row) => row.id === id); if (item) change(place(layout, { ...item, hidden: false })); };
  const added = (item: LayoutItem) => {
    const next = place(layout, item);
    change(next);
    window.setTimeout(() => document.querySelector(`[data-widget-id="${item.id}"]`)?.scrollIntoView({ block: 'nearest' }), 50);
  };
  const duplicate = (id: string) => { const item = layout.find((row) => row.id === id); if (item && layout.length < 60) added({ ...item, id: blank(item.widget, item).id, config: { ...item.config } }); };
  const hidden = layout.filter((item) => item.hidden);
  const configuring = layout.find((item) => item.id === settingsFor);

  return <>
    {dashboard.canEdit ? <div className="db-bar">
      {editing ? <>
        <button type="button" className="rd-btn rd-btn--small" onClick={() => setLibrary(true)}>{t('dash.addWidget')}</button>
        <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={!history.past.length} onClick={undo}>{t('dash.undo')}</button>
        <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={!history.future.length} onClick={redo}>{t('dash.redo')}</button>
        <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={!history.past.length && !history.future.length} onClick={() => { change(keepContent(started, layout)); setEditing(false); }}>{t('dash.cancel')}</button>
        <button type="button" className="rd-btn rd-btn--small" onClick={() => { setEditing(false); void saver.retry(); }}>{t('dash.done')}</button>
      </> : <button type="button" className="rd-btn rd-btn--small" onClick={edit}>{t('dash.customise')}</button>}
      <span className={`db-status db-status--${saver.status}`} role="status">{saver.status === 'saved' && !editing && !history.past.length ? '' : t(`dash.save.${saver.status}` as Key)}</span>
    </div> : <p className="db-muted">{t('dash.readOnly')}</p>}
    {saver.status === 'conflict' ? <p className="form-error" role="alert">{t('dash.conflict')} <button type="button" className="sy-link" onClick={onReload}>{t('dash.reload')}</button></p> : null}
    {saver.status === 'error' ? <p className="form-error" role="alert">{saver.problem} <button type="button" className="sy-link" onClick={() => void saver.retry()}>{t('dash.retry')}</button></p> : null}
    {editing ? <p className="db-muted db-help">{t('dash.editHelp')}</p> : null}
    {editing && hidden.length ? <div className="db-hidden" role="group" aria-label={t('dash.hidden')}><span>{t('dash.hidden')}</span>{hidden.map((item) => <button key={item.id} type="button" className="rd-btn rd-btn--soft rd-btn--small" onClick={() => show(item.id)}>{t('dash.showNamed', { name: widgetName(t, item) })}</button>)}</div> : null}
    {layout.some((item) => !item.hidden)
      ? <Board layout={layout} defs={defs} editing={editing} canEdit={dashboard.canEdit} onChange={change} onSettings={setSettingsFor} onDuplicate={duplicate} />
      : <EmptyState art="stack" title={t('dash.emptyBoard')} text={t('dash.emptyBoardText')}>{dashboard.canEdit ? <button type="button" className="rd-btn" onClick={() => { if (!editing) edit(); setLibrary(true); }}>{t('dash.addWidget')}</button> : null}</EmptyState>}
    {library ? <Library defs={list.widgets} layout={layout} dashboardId={dashboard.id} onAdd={added} onShow={show} onClose={() => setLibrary(false)} /> : null}
    {configuring ? <Settings item={configuring} def={defs.get(configuring.widget)!} onClose={() => setSettingsFor(null)} onSave={(config) => { change(layout.map((item) => (item.id === configuring.id ? { ...item, config } : item))); setSettingsFor(null); }} /> : null}
  </>;
}

/** Every dashboard a person can open here, with switching, creating, renaming, ordering, templates and the choice of Home. */
export function DashboardWorkspace({ startEditing = false, onHomeChanged }: { startEditing?: boolean; onHomeChanged?: () => void }) {
  const t = useT();
  const loaded = useLoad<DashboardList>('/dashboards');
  const action = useAction();
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState(startEditing);
  const [round, setRound] = useState(0);
  const [creating, setCreating] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const list = loaded.data;
  const { setData, reload } = loaded;
  const current = list?.dashboards.find((item) => item.id === openId) ?? list?.dashboards.find((item) => item.isHome) ?? list?.dashboards[0];

  // Widgets older than five minutes reload while the page is on screen.
  useEffect(() => { const timer = window.setInterval(() => { if (document.visibilityState === 'visible') forgetOlderThan(300_000); }, 60_000); return () => window.clearInterval(timer); }, []);

  const saved = useCallback((id: string, layout: LayoutItem[], version: number) => setData((data) => data && { ...data, dashboards: data.dashboards.map((row) => (row.id === id ? { ...row, layout, version } : row)) }), [setData]);
  // Fetch first, then rebuild the open dashboard, so it never restarts from what was on screen before.
  const startOver = () => void action.run((call) => call<DashboardList>('/dashboards'), (fresh) => { setData(fresh); setRound((value) => value + 1); });
  const open = (id: string) => { setOpenId(id); setEditing(false); setNotice(''); };
  const create = (input: NewDashboard) => void action.run(async (call) => {
    if (!input.listing) return call<{ id: string }>('/dashboards', { method: 'POST', body: input });
    const installed = await call<{ created: { id: string }[] }>(`/marketplace/listings/${encodeURIComponent(input.listing)}/install`, { method: 'POST' });
    return installed.created[0];
  }, (made) => { setCreating(false); setOpenId(made.id); reload(); setEditing(true); });
  const home = (id: string | null) => void action.run((call) => call('/dashboards/home', { method: 'PUT', body: { dashboardId: id } }), () => { reload(); onHomeChanged?.(); });
  const order = (from: number, by: number) => {
    const ids = list!.dashboards.map((row) => row.id);
    const [moved] = ids.splice(from, 1); ids.splice(from + by, 0, moved);
    void action.run((call) => call('/dashboards/order', { method: 'PUT', body: { ids } }), reload);
  };
  const rename = (event: FormEvent) => { event.preventDefault(); void action.run((call) => call(`/dashboards/${current!.id}`, { method: 'PATCH', body: { name: renaming } }), () => { setRenaming(null); reload(); }); };
  const index = current ? list!.dashboards.findIndex((row) => row.id === current.id) : -1;
  const menu = (label: Key, run: () => void, disabled = false, danger = false) => <button type="button" className={danger ? 'is-danger' : undefined} disabled={disabled || action.busy} onClick={(event) => { (event.currentTarget.closest('details') as HTMLDetailsElement).open = false; run(); }}>{t(label)}</button>;

  if (loaded.loading) return <div className="ds-skeleton" aria-busy="true" aria-label={t('home.loading')}><i /><i /><i /></div>;
  if (!list) return <p className="form-error" role="alert">{loaded.error} <button type="button" className="sy-link" onClick={reload}>{t('dash.retry')}</button></p>;

  return <div className="db">
    <header className="db-head">
      <div><h1>{current?.name ?? t('dash.title')}</h1><p className="db-muted">{current?.scope === 'WORKSPACE' ? t('sy.dash.sharedHelp') : t('dash.sub')}</p></div>
      <div className="db-head-actions">
        {list.canCreate ? <button type="button" className="rd-btn rd-btn--soft rd-btn--small" onClick={() => setCreating(true)}>{t('dash.new')}</button> : null}
        {current && list.canCreate ? <details className="db-menu db-menu--wide"><summary className="rd-btn rd-btn--soft rd-btn--small" aria-label={t('dash.options', { name: current.name })}>⋯</summary><div>
          {menu(current.isHome ? 'sy.dash.unsetHome' : 'sy.dash.setHome', () => home(current.isHome ? null : current.id))}
          {menu('dash.rename', () => setRenaming(current.name), !current.canEdit)}
          {menu('dash.duplicate', () => void action.run((call) => call<Dashboard>(`/dashboards/${current.id}/duplicate`, { method: 'POST' }), (made) => { open(made.id); reload(); }))}
          {menu('dash.saveTemplate', () => void action.run((call) => call('/marketplace/listings', { method: 'POST', body: { kind: 'DASHBOARD', sourceId: current.id, name: current.name, summary: t('dash.templateSummary'), visibility: 'WORKSPACE' } }), () => setNotice(t('dash.templateSaved'))))}
          {menu('dash.moveEarlier', () => order(index, -1), index <= 0 || !current.canEdit)}
          {menu('dash.moveLater', () => order(index, 1), index >= list.dashboards.length - 1 || !current.canEdit)}
          {menu('dash.reset', () => { if (window.confirm(t('dash.resetConfirm'))) void action.run((call) => call(`/dashboards/${current.id}/reset`, { method: 'POST' }), () => { setEditing(false); startOver(); }); }, !current.canEdit)}
          {menu('sy.delete', () => { if (window.confirm(t('dash.deleteConfirm', { name: current.name }))) void action.run((call) => call(`/dashboards/${current.id}`, { method: 'DELETE' }), () => { open(''); reload(); onHomeChanged?.(); }); }, !current.canEdit, true)}
        </div></details> : null}
      </div>
    </header>
    {list.dashboards.length > 1 ? <nav className="db-tabs" aria-label={t('dash.switch')}>{list.dashboards.map((item) => <button key={item.id} type="button" aria-current={item.id === current?.id ? 'true' : undefined} onClick={() => open(item.id)}>{item.name}{item.scope === 'WORKSPACE' ? <small>{t('sy.dash.shared')}</small> : null}{item.isHome ? <small>{t('sy.dash.home')}</small> : null}</button>)}</nav> : null}
    {action.error ? <p className="form-error" role="alert">{action.error}</p> : null}
    {notice ? <p className="sy-notice" role="status">{notice}</p> : null}
    {current
      ? <Open key={`${current.id}:${round}`} dashboard={current} list={list} editing={editing && current.canEdit} setEditing={setEditing} onSaved={saved} onReload={startOver} />
      : <EmptyState art="stack" title={t('sy.dash.none')} text={t('dash.noneText')}>{list.canCreate ? <button type="button" className="rd-btn" onClick={() => setCreating(true)}>{t('dash.new')}</button> : null}</EmptyState>}
    {creating ? <Create presets={list.presets} canShare={list.canCreateShared} busy={action.busy} error={action.error} onCreate={create} onClose={() => setCreating(false)} /> : null}
    {renaming !== null ? <Modal title={t('dash.rename')} size="sm" onClose={() => setRenaming(null)}><form className="db-form" onSubmit={rename}><label>{t('dash.name')}<input required maxLength={80} value={renaming} onChange={(event) => setRenaming(event.target.value)} /></label><button type="submit" className="rd-btn" disabled={action.busy}>{t('sy.save')}</button></form></Modal> : null}
  </div>;
}
