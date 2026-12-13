'use client';

import { useState, type FormEvent } from 'react';
import { useT } from '../../../i18n';
import type { Key } from '../../../i18n/en';
import { EmptyState, PageHeader, Pill, PillTabs } from '../../ui';
import { HubNav, Status, day, useAction, useLoad } from '../hub';

type Listing = { key: string; kind: string; name: string; summary: string; creator: string; version: number; installs: number; builtIn: boolean; status: string; visibility: string; mine: boolean; compatible: boolean; missing: string[]; installedVersion: number | null; moderationNote?: string | null };
type Preview = Listing & { creates: string[]; versions: { version: number; changelog: string; createdAt: string }[] };
const kinds = ['', 'TEMPLATE', 'RECIPE', 'TEAM', 'DASHBOARD', 'AGENT', 'PACK'];

/** The Marketplace: browse, search, preview, install (switched off where it acts on its own), publish and version. Everything is free. */
export function MarketplaceView() {
  const t = useT();
  const [kind, setKind] = useState('');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const list = useLoad<{ listings: Listing[]; moderationConfigured: boolean }>(`/marketplace?${kind ? `kind=${kind}&` : ''}${search ? `q=${encodeURIComponent(search)}` : ''}`);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const preview = useLoad<Preview>(openKey ? `/marketplace/listings/${encodeURIComponent(openKey)}` : null);
  const action = useAction();
  const [publish, setPublish] = useState({ kind: 'RECIPE', sourceId: '', summary: '', visibility: 'WORKSPACE' });
  const sources = useLoad<{ id: string; name?: string; title?: string }[]>(publish.kind === 'RECIPE' ? '/workflows' : publish.kind === 'TEMPLATE' ? '/projects/project-templates' : null);
  const submit = (event: FormEvent) => { event.preventDefault(); void action.run((call) => call<{ note: string }>('/marketplace/listings', { method: 'POST', body: publish }), (result) => { action.setNotice(result.note); list.reload(); }); };

  return <div className="dc-page mo-comms sy-page sy-page--marketplace">
    <HubNav />
    <PageHeader title={t('sy.market.title')} description={t('sy.market.lead')} />
    <form className="sy-toolbar" role="search" onSubmit={(event) => { event.preventDefault(); setSearch(q.trim()); }}>
      <PillTabs label={t('sy.market.kind')} size="small" value={kind} onChange={setKind} items={kinds.map((key) => ({ key, label: key ? t(`sy.market.kind.${key}` as Key) : t('sy.all') }))} />
      <label className="sy-grow"><span className="sr-only">{t('sy.search')}</span><input className="dc-search" value={q} onChange={(event) => setQ(event.target.value)} placeholder={t('sy.search')} /></label>
      <button className="rd-btn rd-btn--soft" type="submit">{t('sy.find')}</button>
    </form>
    <Status error={action.error || list.error} notice={action.notice} loading={list.loading} />
    <div className="dc-grid"><div className="dc-main">
      {list.data && !list.data.listings.length ? <EmptyState art="search" title={t('sy.noResults')} /> : null}
      <ul className="sy-presets">{(list.data?.listings ?? []).map((item) => <li key={item.key} className={openKey === item.key ? 'is-open' : ''}>
        <div className="sy-card-head"><span className="dc-type">{t(`sy.market.kind.${item.kind}` as Key)}</span>{item.builtIn ? <Pill tone="bronze">AVEN</Pill> : <span className="dc-muted">{item.creator}</span>}{item.status !== 'PUBLISHED' ? <Pill tone="amber">{t(`sy.market.status.${item.status}` as Key)}</Pill> : null}{item.installedVersion ? <Pill tone="green">{t('sy.market.installed')}</Pill> : null}{!item.compatible ? <Pill tone="neutral">{t('sy.market.needsPlan')}</Pill> : null}</div>
        <strong>{item.name}</strong><p>{item.summary}</p>
        {item.moderationNote ? <p className="dc-muted">{item.moderationNote}</p> : null}
        <div className="sy-card-actions"><button type="button" className="rd-btn rd-btn--soft rd-btn--small" onClick={() => setOpenKey(item.key)}>{t('sy.market.preview')}</button>
          {action.readOnly ? null : <button type="button" className="rd-btn rd-btn--small" disabled={action.busy || !item.compatible || (!item.builtIn && item.status !== 'PUBLISHED')} onClick={() => void action.run((call) => call<{ created: { type: string; name: string }[] }>(`/marketplace/listings/${encodeURIComponent(item.key)}/install`, { method: 'POST' }), (result) => { action.setNotice(t('sy.market.done', { list: result.created.map((row) => row.name).join(', ') })); list.reload(); })}>{item.installedVersion ? t('sy.market.again') : t('sy.market.install')}</button>}
        </div>
      </li>)}</ul>
    </div><aside className="dc-side">
      {preview.data ? <div className="dc-side-block"><h2>{preview.data.name}</h2><p>{preview.data.summary}</p><h3>{t('sy.market.creates')}</h3><ul>{preview.data.creates.map((line) => <li key={line}>{line}</li>)}</ul>
        {!preview.data.compatible ? <p className="form-error">{t('sy.market.missing', { list: preview.data.missing.join(', ') })}</p> : null}
        <p className="dc-muted">{t('sy.market.version', { n: preview.data.version })} · {t('sy.market.installs', { n: preview.data.installs })} · {t('sy.market.free')}</p>
        {preview.data.versions.length ? <ul className="dc-history">{preview.data.versions.map((version) => <li key={version.version}><span>v{version.version} · {day(version.createdAt)}</span><p>{version.changelog}</p></li>)}</ul> : null}</div> : <p className="dc-muted">{t('sy.market.pick')}</p>}
      {action.readOnly ? null : <form className="dc-form" onSubmit={submit}>
        <h2>{t('sy.market.publish')}</h2>
        <label>{t('sy.market.kindLabel')}<select value={publish.kind} onChange={(event) => setPublish({ ...publish, kind: event.target.value, sourceId: '' })}><option value="RECIPE">{t('sy.market.kind.RECIPE')}</option><option value="TEMPLATE">{t('sy.market.kind.TEMPLATE')}</option></select></label>
        <label>{t('sy.market.source')}<select required value={publish.sourceId} onChange={(event) => setPublish({ ...publish, sourceId: event.target.value })}><option value="">{t('sy.choose')}</option>{(sources.data ?? []).map((row) => <option key={row.id} value={row.id}>{row.name ?? row.title}</option>)}</select></label>
        <label>{t('sy.market.summary')}<input required maxLength={300} value={publish.summary} onChange={(event) => setPublish({ ...publish, summary: event.target.value })} /></label>
        <label>{t('sy.market.where')}<select value={publish.visibility} onChange={(event) => setPublish({ ...publish, visibility: event.target.value })}><option value="WORKSPACE">{t('sy.market.workspaceOnly')}</option><option value="PUBLIC">{t('sy.market.public')}</option></select></label>
        <p className="dc-muted">{publish.visibility === 'PUBLIC' ? (list.data?.moderationConfigured ? t('sy.market.publicHelp') : t('sy.market.noModerators')) : t('sy.market.workspaceHelp')}</p>
        <button className="rd-btn" type="submit" disabled={action.busy}>{t('sy.market.publishButton')}</button>
      </form>}
    </aside></div>
  </div>;
}
