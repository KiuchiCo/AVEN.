'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
// The dialog, and the phrases it needs, load only when someone opens it: public pages carry none of the app's dictionary.
const Onboarding = dynamic(() => import('./onboarding').then((module) => module.Onboarding));
import { cookieFor, track, visitorCookie, type Selection } from './shared';

/** The website's way into the dialog. A visitor's choices stay on this browser; a signed-in person's are saved to their account. */
export function ExperienceButton({ signedIn, initial, label, className = 'xp-link' }: Readonly<{ signedIn: boolean; initial: Selection | null; label: string; className?: string }>) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  async function save(choices: Selection, complete: boolean) {
    if (signedIn) {
      const response = await fetch('/api/experience', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...choices, complete, mode: 'adaptive' }) });
      if (!response.ok) throw new Error(((await response.json().catch(() => ({}))) as { message?: string }).message);
    }
    document.cookie = cookieFor(visitorCookie, choices);
    track(signedIn ? 'profile_updated' : 'visitor_profile_saved', choices.primaryRole);
    router.refresh();
  }

  return <>
    <button type="button" className={className} onClick={() => setOpen(true)}>{label}</button>
    {open ? <Onboarding initial={initial} visitor={!signedIn} onSave={save} onClose={() => setOpen(false)} /> : null}
  </>;
}

/** Counts one view of an adapted page. */
export function PageViewed({ audience, page }: Readonly<{ audience: string | null; page: string }>) {
  useEffect(() => { track(page === '/pricing' ? 'pricing_viewed' : 'page_viewed', audience, page); }, [audience, page]);
  return null;
}
