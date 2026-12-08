'use client';

import Link from 'next/link';
import { useT } from '../i18n';

/** The shared "this page does not exist" content, for a screen inside the app that learns after loading that its record is missing (or not for this person to see). */
export function NotFoundView() {
  const t = useT();
  return (
    <section className="workspace-section-empty" role="alert">
      <h1>{t('a5.nf.heading')}</h1>
      <p>{t('a5.nf.body')}</p>
      <p><Link className="rd-btn" href="/">{t('a5.nf.home')}</Link></p>
    </section>
  );
}
