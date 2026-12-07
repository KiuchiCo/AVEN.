'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, useSyncExternalStore } from 'react';
import { Onboarding } from '../experience/onboarding';
import { cookieFor, hasChoices, parseCookie, track, visitorCookie, type Selection } from '../experience/shared';
import { useT } from '../i18n';
import { useExperience } from './experience-context';
import { Recommendations } from './experience-recommendations';

const readVisitor = () => document.cookie.match(new RegExp(`(?:^|; )${visitorCookie}=([^;]+)`))?.[1] ?? '';
const noSubscription = () => () => undefined;

/** The one place the workspace speaks about the profile: saving website choices, the first offer, section guidance and Home suggestions. All of it can be dismissed. */
export function ExperienceNotes() {
  const t = useT();
  const pathname = usePathname();
  const experience = useExperience();
  const raw = useSyncExternalStore(noSubscription, readVisitor, () => '');
  const [declined, setDeclined] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const data = experience?.data;
  if (!experience || !data) return null;

  const run = (work: Promise<void>) => { setError(''); work.catch((reason: unknown) => setError(reason instanceof Error ? reason.message : t('exp.failed'))); };
  const visitor = parseCookie(raw);
  const dismissed = data.profile?.dismissed ?? [];
  const configured = Boolean(data.profile && hasChoices(data.profile));
  const forget = () => { document.cookie = cookieFor(visitorCookie, null); setDeclined(true); };
  const save = async (choices: Selection, complete: boolean) => { await experience.save({ ...choices, complete, mode: 'adaptive' }); track('profile_updated', choices.primaryRole); };

  const section = pathname.split('/')[2] ?? '';
  const guide = experience.english && pathname === `/workspace/${section}` && !dismissed.includes(`guide.${section}`) ? data.content[`guide.${section}`] : undefined;

  return <>
    {!configured && visitor && hasChoices(visitor) && !declined ? <aside className="xp-panel" aria-label={t('exp.title')}>
      <p>{t('exp.importAsk')}</p>
      <div className="xp-row">
        <button type="button" className="xp-btn is-main" onClick={() => run(save(visitor, false).then(forget))}>{t('exp.importYes')}</button>
        <button type="button" className="xp-link" onClick={forget}>{t('exp.importNo')}</button>
      </div>
    </aside> : pathname === '/workspace' && !configured && !dismissed.includes('onboarding') ? <aside className="xp-panel" aria-label={t('exp.title')}>
      <p>{t('exp.offer')}</p>
      <div className="xp-row">
        <button type="button" className="xp-btn" onClick={() => setOpen(true)}>{t('exp.start')}</button>
        <button type="button" className="xp-link" onClick={() => run(experience.dismiss('onboarding'))}>{t('exp.dismiss')}</button>
      </div>
    </aside> : null}
    {guide ? <aside className="xp-panel" aria-label={guide.title}>
      <h2>{guide.title}</h2><p>{guide.body}</p>
      <div className="xp-row"><button type="button" className="xp-link" onClick={() => run(experience.dismiss(`guide.${section}`))}>{t('exp.dismiss')}</button></div>
    </aside> : null}
    {pathname === '/workspace' && data.config.personalised && !dismissed.includes('home') ? <Recommendations compact /> : null}
    {pathname === '/workspace' && configured && data.profile?.mode === 'adaptive' && !data.profile.complete && !dismissed.includes('onboarding') ? <p className="xp-row"><Link className="xp-link" href="/workspace/settings/experience">{t('exp.edit')}</Link></p> : null}
    {error ? <p className="xp-error" role="alert">{error}</p> : null}
    {open ? <Onboarding registry={data.registry} initial={data.profile} onSave={save} onClose={() => setOpen(false)} /> : null}
  </>;
}
