'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Onboarding } from '../../../experience/onboarding';
import '../../../experience/experience.css';
import { hasChoices, track, type Profile, type Selection } from '../../../experience/shared';
import { useT } from '../../../i18n';
import type { Key } from '../../../i18n/en';
import { useExperience } from '../../experience-context';
import { Recommendations } from '../../experience-recommendations';
import { PageHeader } from '../../ui';
import { arrangeDock, workspaceNavigation } from '../../workspace-navigation';

export default function ExperienceSettingsPage() {
  const t = useT();
  const experience = useExperience();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [proposal, setProposal] = useState<{ changes: Partial<Profile> } | null>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const data = experience?.data;

  if (!experience || !data) return experience?.failed ? <p className="form-error" role="alert">{t('exp.failed')}</p> : <div className="ds-skeleton" aria-busy="true" aria-label={t('exp.title')}><i /><i /></div>;

  const { profile, registry } = data;
  const run = (work: () => Promise<unknown>) => { setBusy(true); setStatus(''); work().catch((reason: unknown) => setStatus(reason instanceof Error ? reason.message : t('exp.failed'))).finally(() => setBusy(false)); };
  const save = async (choices: Selection, complete: boolean) => { await experience.save({ ...choices, complete, mode: 'adaptive' }); track('profile_updated', choices.primaryRole); };
  const name = (kind: keyof typeof registry, keys: (string | null | undefined)[]) => keys.map((key) => (key ? registry[kind][key]?.label : null)).filter(Boolean).join(', ') || t('exp.none');

  // The order shown here is the dock's: the dock first, then More apps.
  const arranged = arrangeDock(profile?.navOrder.length ? profile.navOrder : data.config.personalised ? data.config.navOrder : null, Boolean(profile?.navOrder.length));
  const places = [...arranged.core, ...arranged.groups.flatMap((group) => group.items)].filter((href) => !['/workspace', '/workspace/search', '/workspace/settings'].includes(href));
  const placeName = (href: string) => { const item = workspaceNavigation.find((entry) => entry.href === href); return item ? t(item.key) : href; };
  const move = (at: number, by: number) => { const next = [...places]; [next[at], next[at + by]] = [next[at + by], next[at]]; run(() => experience.save({ navOrder: ['/workspace', ...next] })); };

  const describe = (changes: Partial<Profile>) => Object.entries(changes).map(([field, value]) => {
    const kind = field === 'industries' ? 'industry' : field === 'objectives' ? 'objective' : 'role';
    const label: Record<string, Key> = { primaryRole: 'exp.primary', secondaryRoles: 'exp.secondary', industries: 'exp.industries', objectives: 'exp.objectives' };
    return <li key={field}><span><strong>{t(label[field] ?? 'exp.title')}:</strong> {name(kind, Array.isArray(value) ? value as string[] : [value as string])}</span></li>;
  });

  return <>
    <PageHeader title={t('exp.title')} description={t('exp.settingsSub')} />
    <section className="xp-panel" aria-label={t('exp.preview')}>
      <h2>{t('exp.preview')}</h2>
      {profile && hasChoices(profile) ? <>
        <dl className="xp-summary">
          {([[t('exp.primary'), name('role', [profile.primaryRole])], [t('exp.secondary'), name('role', profile.secondaryRoles)], [t('exp.industries'), name('industry', profile.industries)], [t('exp.objectives'), name('objective', profile.objectives)], [t('exp.knowledge'), profile.knowledgeLevel ? t(`exp.${profile.knowledgeLevel}` as Key) : t('exp.none')], [t('exp.style'), profile.languageStyle ? t(`exp.${profile.languageStyle}` as Key) : t('exp.none')], [t('exp.featureInterests'), name('interest', profile.featureInterests)], [t('exp.recommended'), data.config.recommended.map((item) => item.label).join(', ') || t('exp.none')]]).map(([term, value]) => <div key={term}><dt>{term}</dt><dd>{value}</dd></div>)}
        </dl>
        <label className="xp-row"><input type="checkbox" checked={profile.mode === 'adaptive'} disabled={busy} onChange={(event) => run(async () => { await experience.save({ mode: event.target.checked ? 'adaptive' : 'standard' }); track('mode_changed', profile.primaryRole); })} />{t('exp.mode')}</label>
      </> : null}
      <div className="xp-row">
        <button type="button" className="xp-btn is-main" onClick={() => setEditing(true)}>{profile && hasChoices(profile) ? t('exp.edit') : t('exp.start')}</button>
        {profile ? <button type="button" className="xp-btn" disabled={busy} onClick={() => { if (window.confirm(t('exp.resetConfirm'))) run(async () => { await experience.reset(); track('profile_reset'); }); }}>{t('exp.reset')}</button> : null}
        {data.isAdmin ? <Link className="xp-link" href="/workspace/settings/experience/admin">{t('exp.aManage')}</Link> : null}
      </div>
      {status ? <p className="xp-error" role="alert">{status}</p> : null}
    </section>

    <section className="xp-panel" aria-label={t('exp.describe')}>
      <h2>{t('exp.describe')}</h2><p>{t('exp.describeHint')}</p>
      <textarea rows={3} maxLength={600} value={text} aria-label={t('exp.describe')} onChange={(event) => { setText(event.target.value); setProposal(null); }} />
      <div className="xp-row"><button type="button" className="xp-btn" disabled={busy || !text.trim()} onClick={() => run(async () => setProposal(await experience.call('/experience/propose', 'POST', { text })))}>{t('exp.suggest')}</button></div>
      {proposal ? Object.keys(proposal.changes).length ? <>
        <ul>{describe(proposal.changes)}</ul>
        <div className="xp-row">
          <button type="button" className="xp-btn is-main" disabled={busy} onClick={() => run(async () => { await experience.save(proposal.changes); setProposal(null); setText(''); })}>{t('exp.apply')}</button>
          <button type="button" className="xp-link" onClick={() => setProposal(null)}>{t('exp.discard')}</button>
        </div>
      </> : <p role="status">{t('exp.noChanges')}</p> : null}
    </section>

    <Recommendations />

    <section className="xp-panel" aria-label={t('exp.navTitle')}>
      <h2>{t('exp.navTitle')}</h2><p>{t('exp.navHint')}</p>
      <ol>{places.map((href, at) => <li key={href}>
        <span>{placeName(href)}</span>
        <button type="button" className="xp-btn" disabled={busy || at === 0} aria-label={t('exp.up', { name: placeName(href) })} onClick={() => move(at, -1)}>↑</button>
        <button type="button" className="xp-btn" disabled={busy || at === places.length - 1} aria-label={t('exp.down', { name: placeName(href) })} onClick={() => move(at, 1)}>↓</button>
      </li>)}</ol>
      {profile?.navOrder.length ? <div className="xp-row"><button type="button" className="xp-btn" disabled={busy} onClick={() => run(() => experience.save({ navOrder: [] }))}>{t('exp.navAuto')}</button></div> : null}
    </section>
    {editing ? <Onboarding registry={registry} initial={profile} onSave={save} onClose={() => setEditing(false)} /> : null}
  </>;
}
