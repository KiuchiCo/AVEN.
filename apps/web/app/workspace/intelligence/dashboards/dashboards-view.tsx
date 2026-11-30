'use client';

import { useState } from 'react';
import { useT } from '../../../i18n';
import type { Key } from '../../../i18n/en';
import { EmptyState, PageHeader, Panel, Pill } from '../../ui';
import { HubNav, Status, useAction, useLoad } from '../hub';
import { DashboardGrid, type LayoutItem } from './widgets';

type Dashboard = { id: string; name: string; scope: string; preset: string | null; layout: LayoutItem[]; canEdit: boolean; isHome: boolean };
type List = { dashboards: Dashboard[]; homeId: string | null; widgets: { key: string; title: string; available: boolean }[]; presets: { key: string; name: string; description: string }[]; canCreateShared: boolean };

/** Command Dashboards: build from a preset, arrange widgets (move, resize, show, pin), duplicate, reset and choose one as Home. */
export function DashboardsView() {
  const t = useT();
  const list = useLoad<List>('/dashboards');
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<LayoutItem[] | null>(null);
  const [dragged, setDragged] = useState<string | null>(null);
  const action = useAction();
  const current = list.data?.dashboards.find((item) => item.id === openId) ?? list.data?.dashboards.find((item) => item.isHome) ?? list.data?.dashboards[0];
  const layout = draft ?? current?.layout ?? [];
  const setLayout = (change: (items: LayoutItem[]) => LayoutItem[]) => setDraft((items) => change(items ?? current?.layout ?? []));
  const reorder = (from: number, to: number) => setLayout((items) => { const next = [...items]; const [moved] = next.splice(from, 1); next.splice(Math.max(0, Math.min(next.length, to)), 0, moved); return next.map((item, index) => ({ ...item, y: index, pinned: item.pinned })); });
  const change = (id: string, patch: Partial<LayoutItem>) => setLayout((items) => items.map((item) => item.id === id ? { ...item, ...patch } : item));
  const save = () => void action.run((call) => call(`/dashboards/${current!.id}`, { method: 'PATCH', body: { layout } }), () => { setEditing(false); setDraft(null); list.reload(); });
  const create = (preset: string, scope = 'PERSONAL') => void action.run((call) => call<Dashboard>('/dashboards', { method: 'POST', body: { preset, scope } }), (made) => { setOpenId(made.id); list.reload(); });

  return <div className="dc-page">
    <HubNav />
    <PageHeader title={t('sy.dash.title')} description={t('sy.dash.lead')} />
    <Status error={action.error || list.error} loading={list.loading} />
    {list.data ? <div className="sy-toolbar">{list.data.dashboards.map((item) => <button key={item.id} type="button" className={`rd-btn rd-btn--soft rd-btn--small ${current?.id === item.id ? 'is-active' : ''}`} aria-pressed={current?.id === item.id} onClick={() => { setOpenId(item.id); setEditing(false); setDraft(null); }}>{item.name}{item.scope === 'WORKSPACE' ? ` · ${t('sy.dash.shared')}` : ''}{item.isHome ? ` · ${t('sy.dash.home')}` : ''}</button>)}</div> : null}
    {current ? <Panel title={current.name} subtitle={current.scope === 'WORKSPACE' ? t('sy.dash.sharedHelp') : undefined} actions={<>
      {current.canEdit ? <button type="button" className="rd-btn rd-btn--soft rd-btn--small" aria-pressed={editing} onClick={() => editing ? save() : setEditing(true)}>{editing ? t('sy.save') : t('sy.dash.arrange')}</button> : null}
      <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={action.busy} onClick={() => void action.run((call) => call('/dashboards/home', { method: 'PUT', body: { dashboardId: current.isHome ? null : current.id } }), list.reload)}>{current.isHome ? t('sy.dash.unsetHome') : t('sy.dash.setHome')}</button>
      <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={action.busy} onClick={() => void action.run((call) => call<Dashboard>(`/dashboards/${current.id}/duplicate`, { method: 'POST' }), (made) => { setOpenId(made.id); list.reload(); })}>{t('sy.dash.duplicate')}</button>
      {current.canEdit ? <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={action.busy} onClick={() => void action.run((call) => call(`/dashboards/${current.id}/reset`, { method: 'POST' }), list.reload)}>{t('sy.dash.reset')}</button> : null}
      {current.canEdit ? <button type="button" className="rd-btn rd-btn--soft rd-btn--small is-danger" disabled={action.busy} onClick={() => { if (window.confirm(t('sy.dash.deleteConfirm'))) void action.run((call) => call(`/dashboards/${current.id}`, { method: 'DELETE' }), () => { setOpenId(null); list.reload(); }); }}>{t('sy.delete')}</button> : null}
    </>}>
      {editing ? <>
        <p className="dc-muted">{t('sy.dash.editHelp')}</p>
        <ol className="sy-arrange">{layout.map((item, index) => <li key={item.id} draggable onDragStart={() => setDragged(item.id)} onDragOver={(event) => event.preventDefault()} onDrop={() => { const from = layout.findIndex((row) => row.id === dragged); if (from >= 0) reorder(from, index); setDragged(null); }}>
          <strong>{t(`sy.widget.${item.widget}` as Key)}</strong>
          <span className="sy-block-actions">
            <button type="button" aria-label={t('sy.dash.up', { name: t(`sy.widget.${item.widget}` as Key) })} disabled={!index} onClick={() => reorder(index, index - 1)}>↑</button>
            <button type="button" aria-label={t('sy.dash.down', { name: t(`sy.widget.${item.widget}` as Key) })} disabled={index === layout.length - 1} onClick={() => reorder(index, index + 1)}>↓</button>
            <label>{t('sy.dash.width')}<select value={item.w} onChange={(event) => change(item.id, { w: Number(event.target.value) })}>{[3, 4, 6, 8, 12].map((value) => <option key={value} value={value}>{value}/12</option>)}</select></label>
            <label>{t('sy.dash.height')}<select value={item.h} onChange={(event) => change(item.id, { h: Number(event.target.value) })}>{[1, 2, 3, 4].map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
            <label><input type="checkbox" checked={item.pinned} onChange={(event) => change(item.id, { pinned: event.target.checked })} />{t('sy.dash.pin')}</label>
            <label><input type="checkbox" checked={!item.hidden} onChange={(event) => change(item.id, { hidden: !event.target.checked })} />{t('sy.dash.show')}</label>
            <button type="button" aria-label={t('sy.dash.remove', { name: t(`sy.widget.${item.widget}` as Key) })} onClick={() => setLayout((items) => items.filter((row) => row.id !== item.id))}>×</button>
          </span>
        </li>)}</ol>
        <label className="sy-inline">{t('sy.dash.add')}<select value="" onChange={(event) => { const widget = event.target.value; if (widget) setLayout((items) => [...items, { id: `${widget}-${Date.now().toString(36)}`, widget, x: 0, y: items.length, w: 6, h: 2, pinned: false, hidden: false }]); }}><option value="">{t('sy.choose')}</option>{list.data!.widgets.filter((widget) => widget.available).map((widget) => <option key={widget.key} value={widget.key}>{t(`sy.widget.${widget.key}` as Key)}</option>)}</select></label>
      </> : <DashboardGrid layout={current.layout} />}
    </Panel> : list.data ? <EmptyState art="stack" title={t('sy.dash.none')} text={t('sy.dash.noneText')} /> : null}
    {list.data ? <Panel title={t('sy.dash.presets')} subtitle={t('sy.dash.presetsHelp')}>
      <ul className="sy-presets">{list.data.presets.map((preset) => <li key={preset.key}><strong>{t(`sy.preset.${preset.key}` as Key)}</strong><p>{preset.description}</p><div className="sy-card-actions"><button type="button" className="rd-btn rd-btn--small" disabled={action.busy} onClick={() => create(preset.key)}>{t('sy.dash.use')}</button>{list.data!.canCreateShared ? <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={action.busy} onClick={() => create(preset.key, 'WORKSPACE')}>{t('sy.dash.share')}</button> : null}</div></li>)}</ul>
      <p className="dc-muted"><Pill tone="neutral">{t('sy.dash.noteTag')}</Pill> {t('sy.dash.note')}</p>
    </Panel> : null}
  </div>;
}
