'use client';

import { useCallback, useEffect, useState } from 'react';
import '../../../../experience/experience.css';
import { cookieFor, emptySelection, previewCookie, type Selection } from '../../../../experience/shared';
import { useT } from '../../../../i18n';
import { useExperience } from '../../../experience-context';
import { PageHeader } from '../../../ui';

type Body = { selectors: Record<string, string>; payload: Record<string, string> };
type Item = { key: string; slot: string; live: Body | null; draft: Body | null; approved: Body | null; disabled: boolean; publishedVersion: number; versions: { version: number; body: Body; createdAt: string }[] };
type Preview = { config: { recommended: { label: string }[] }; content: Record<string, Record<string, string>> };

const fields = ['kicker', 'headline', 'lead', 'title', 'intro', 'body', 'points', 'cta', 'ctaSecondary', 'href'];
const selectors = ['role', 'industry', 'objective', 'knowledge', 'language'];
const audiences: [string, Partial<Selection>][] = [
  ['Student', { primaryRole: 'student', objectives: ['studies', 'assignments'] }], ['Professional', { primaryRole: 'professional', objectives: ['organise_work', 'productivity'] }],
  ['Entrepreneur', { primaryRole: 'entrepreneur', objectives: ['grow_business', 'manage_projects'] }], ['Business owner', { primaryRole: 'business_owner', objectives: ['business_operations', 'coordinate_teams'] }],
  ['Construction professional', { primaryRole: 'construction', industries: ['construction'], objectives: ['manage_projects', 'track_deadlines'] }], ['Freelancer', { primaryRole: 'freelancer', objectives: ['manage_projects', 'track_deadlines'] }],
  ['Developer', { primaryRole: 'developer', industries: ['technology'], objectives: ['automate', 'knowledge'] }],
];

const text = (body: Body | null) => (body ? [...Object.entries(body.selectors).map(([key, value]) => `for ${key}: ${value}`), ...Object.entries(body.payload).map(([key, value]) => `${key}: ${value}`)].join('\n') : '—');

/** Website and app copy: draft, compare, approve, publish, roll back and switch off. The API refuses anyone not listed as an administrator. In English only. */
export default function ExperienceAdminPage() {
  const experience = useExperience();
  const t = useT();
  const call = experience?.call;
  const [items, setItems] = useState<Item[] | null>(null);
  const [events, setEvents] = useState<{ name: string; audience: string | null; count: number }[]>([]);
  const [key, setKey] = useState('');
  const [form, setForm] = useState<{ key: string; slot: string; selectors: Record<string, string>; payload: Record<string, string> } | null>(null);
  const [audience, setAudience] = useState(0);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [custom, setCustom] = useState({ role: '', industry: '', objective: '' });
  const [entry, setEntry] = useState({ kind: 'role', key: '', label: '', features: '', widgets: '', enabled: true });
  const [status, setStatus] = useState('');

  const load = useCallback(async () => {
    if (!call) return;
    setItems(await call<Item[]>('/experience/admin/content'));
    setEvents(await call('/experience/admin/events'));
  }, [call]);
  useEffect(() => {
    if (!call) return;
    let live = true;
    Promise.all([call<Item[]>('/experience/admin/content'), call<{ name: string; audience: string | null; count: number }[]>('/experience/admin/events')])
      .then(([content, counted]) => { if (live) { setItems(content); setEvents(counted); } }, (reason: unknown) => { if (live) setStatus(reason instanceof Error ? reason.message : String(reason)); });
    return () => { live = false; };
  }, [call]);

  const run = (work: () => Promise<unknown>, done = '') => { setStatus(''); work().then(() => setStatus(done), (reason: unknown) => setStatus(reason instanceof Error ? reason.message : String(reason))); };
  const item = items?.find((row) => row.key === key);
  const choose = (next: string) => {
    const row = items?.find((candidate) => candidate.key === next);
    const body = row?.draft ?? row?.live;
    setKey(next); setPreview(null); setForm(row ? { key: row.key, slot: row.slot, selectors: { ...body?.selectors }, payload: { ...body?.payload } } : null);
  };
  const clean = (value: Record<string, string>) => Object.fromEntries(Object.entries(value).filter(([, field]) => field.trim()));
  const act = (action: string, version?: number) => run(async () => { await call!(`/experience/admin/content/${encodeURIComponent(key)}`, 'POST', { action, ...(version ? { version } : {}) }); await load(); }, t('exp.aDone'));
  const chosen = (): Selection => (audience < audiences.length ? { ...emptySelection, ...audiences[audience][1] }
    : { ...emptySelection, primaryRole: custom.role || null, industries: custom.industry ? [custom.industry] : [], objectives: custom.objective ? [custom.objective] : [] });
  const registry = experience?.data?.registry;

  return <>
    <PageHeader title={t('exp.aTitle')} description={t('exp.aSub')} />
    {status ? <p role="status" className="xp-panel">{status}</p> : null}
    {!items || !call ? null : <>
      <section className="xp-panel" aria-label={t('exp.aVariation')}>
        <label className="xp-row">{t('exp.aVariation')} <select value={key} onChange={(event) => choose(event.target.value)}><option value="">{t('exp.aChoose')}</option>{items.map((row) => <option key={row.key} value={row.key}>{row.key}{row.disabled ? ` (${t('exp.aOff')})` : row.draft ? ` (${t('exp.aDraftTag')})` : ''}</option>)}</select></label>
        <div className="xp-row">
          <button type="button" className="xp-btn" onClick={() => { setKey(''); setPreview(null); setForm({ key: '', slot: 'home.hero', selectors: { role: 'student' }, payload: {} }); }}>{t('exp.aNew')}</button>
        </div>
        {form ? <>
          {!item ? <div className="xp-row"><label>{t('exp.aKey')} <input type="text" value={form.key} onChange={(event) => setForm({ ...form, key: event.target.value })} /></label><label>{t('exp.aSlot')} <input type="text" value={form.slot} onChange={(event) => setForm({ ...form, slot: event.target.value })} /></label></div> : <p>{t('exp.aSlot')}: {form.slot}</p>}
          <div className="xp-row">{selectors.map((name) => <label key={name}>{name} <input type="text" value={form.selectors[name] ?? ''} onChange={(event) => setForm({ ...form, selectors: { ...form.selectors, [name]: event.target.value } })} /></label>)}</div>
          {fields.map((name) => <label key={name} className="xp-select">{name}<textarea rows={name === 'points' || name === 'lead' || name === 'body' ? 3 : 1} cols={60} maxLength={600} value={form.payload[name] ?? ''} onChange={(event) => setForm({ ...form, payload: { ...form.payload, [name]: event.target.value } })} /></label>)}
          <div className="xp-row">
            <button type="button" className="xp-btn is-main" onClick={() => run(async () => { await call('/experience/admin/content', 'PUT', { ...form, selectors: clean(form.selectors), payload: clean(form.payload) }); await load(); setKey(form.key); }, t('exp.aSaved'))}>{t('exp.aSave')}</button>
            {item?.draft ? <button type="button" className="xp-btn" onClick={() => act('approve')}>{t('exp.aApprove')}</button> : null}
            {item?.approved ? <button type="button" className="xp-btn" onClick={() => act('publish')}>{t('exp.aPublish')}</button> : null}
            {item ? <button type="button" className="xp-btn" onClick={() => act(item.disabled ? 'enable' : 'disable')}>{item.disabled ? t('exp.aOn') : t('exp.aSwitchOff')}</button> : null}
          </div>
        </> : null}
        {item ? <>
          <div className="xp-row" style={{ alignItems: 'start' }}>
            {([[t('exp.aLive'), item.live], [t('exp.aDraft'), item.draft]] as const).map(([name, body]) => <div key={name} style={{ flex: 1, minWidth: 220 }}><h3>{name}</h3><p style={{ whiteSpace: 'pre-wrap' }}>{text(body)}</p></div>)}
          </div>
          {item.versions.length ? <><h3>{t('exp.aVersions')}</h3><ul>{item.versions.map((row) => <li key={row.version}><span style={{ whiteSpace: 'pre-wrap' }}>v{row.version}, {new Date(row.createdAt).toLocaleString()}{'\n'}{text(row.body)}</span>{row.version !== item.publishedVersion ? <button type="button" className="xp-btn" onClick={() => act('rollback', row.version)}>{t('exp.aRestore')}</button> : <small>{t('exp.aLive')}</small>}</li>)}</ul></> : null}
        </> : null}
      </section>

      <section className="xp-panel" aria-label={t('exp.aPreview')}>
        <h2>{t('exp.aPreview')}</h2>
        <label className="xp-row">{t('exp.aAudience')} <select value={audience} onChange={(event) => { setAudience(Number(event.target.value)); setPreview(null); }}>{audiences.map(([name], at) => <option key={name} value={at}>{name}</option>)}<option value={audiences.length}>{t('exp.aCustom')}</option></select></label>
        {audience === audiences.length ? <div className="xp-row">{(['role', 'industry', 'objective'] as const).map((kind) => <label key={kind}>{kind} <select value={custom[kind]} onChange={(event) => setCustom({ ...custom, [kind]: event.target.value })}><option value="">—</option>{Object.entries(registry?.[kind] ?? {}).map(([value, option]) => <option key={value} value={value}>{option.label}</option>)}</select></label>)}</div> : null}
        <div className="xp-row">
          <button type="button" className="xp-btn" disabled={!form?.slot} onClick={() => run(async () => setPreview(await call<Preview>('/experience/admin/preview', 'POST', { profile: chosen(), slots: [form!.slot], ...(item?.draft ? { draftKey: item.key } : {}) })))}>{t('exp.aShow')}{item?.draft ? ` (${t('exp.aDraftTag')})` : ''}</button>
          {['/', '/features/projects', '/pricing'].map((path) => <button key={path} type="button" className="xp-link" onClick={() => { document.cookie = cookieFor(previewCookie, chosen()); window.open(path, '_blank', 'noopener'); }}>{t('exp.aOpen', { path })}</button>)}
        </div>
        {preview ? <p style={{ whiteSpace: 'pre-wrap' }}>{Object.values(preview.content).map((body) => Object.entries(body).map(([name, value]) => `${name}: ${value}`).join('\n')).join('\n\n') || t('exp.aOwn')}{'\n\n'}{t('exp.aFirst')}: {preview.config.recommended.map((row) => row.label).join(', ') || '—'}</p> : null}
      </section>

      <section className="xp-panel" aria-label={t('exp.aRegistry')}>
        <h2>{t('exp.aRegistry')}</h2>
        <div className="xp-row">
          <label>{t('exp.aKind')} <select value={entry.kind} onChange={(event) => setEntry({ ...entry, kind: event.target.value, key: '' })}>{['role', 'industry', 'objective', 'interest'].map((kind) => <option key={kind}>{kind}</option>)}</select></label>
          <label>{t('exp.aExisting')} <select value="" onChange={(event) => { const found = registry?.[entry.kind as keyof typeof registry]?.[event.target.value]; if (found) setEntry({ ...entry, key: event.target.value, label: found.label, features: found.features.join(' '), widgets: ((found as { widgets?: string[] }).widgets ?? []).join(' '), enabled: true }); }}><option value="">{t('exp.aChoose')}</option>{Object.entries(registry?.[entry.kind as keyof typeof registry] ?? {}).map(([value, option]) => <option key={value} value={value}>{option.label}</option>)}</select></label>
        </div>
        {([['key', t('exp.aKey')], ['label', t('exp.aName')], ['features', t('exp.aFeatures')], ['widgets', t('exp.aWidgets')]] as const).map(([name, label]) => <label key={name} className="xp-select">{label}<input type="text" size={60} value={entry[name]} onChange={(event) => setEntry({ ...entry, [name]: event.target.value })} /></label>)}
        <label className="xp-row"><input type="checkbox" checked={entry.enabled} onChange={(event) => setEntry({ ...entry, enabled: event.target.checked })} />{t('exp.aOffered')}</label>
        <div className="xp-row"><button type="button" className="xp-btn" onClick={() => run(async () => {
          const old = registry?.[entry.kind as keyof typeof registry]?.[entry.key];
          await call('/experience/admin/registry', 'PUT', { ...entry, features: entry.features.split(/\s+/).filter(Boolean), widgets: entry.widgets.split(/\s+/).filter(Boolean), core: old?.core ?? false, sub: old?.sub ?? [] });
          window.location.reload();
        })}>{t('exp.aSaveEntry')}</button></div>
      </section>

      <section className="xp-panel" aria-label={t('exp.aEvents')}>
        <h2>{t('exp.aEvents')}</h2>
        <ul>{events.map((row) => <li key={`${row.name}-${row.audience}`}><span>{row.name} · {row.audience ?? '—'}</span><strong>{row.count}</strong></li>)}</ul>
      </section>
    </>}
  </>;
}
