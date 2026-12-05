import type { Metadata } from 'next';
import { SiteFooter } from './site-footer';
import { SiteHeader } from './site-header';
import { isSignedIn } from './site-auth';
import { siteUrl } from './site-meta';
import { getExperience, visitorChoices } from '../experience/server';
import { PreviewBar } from './preview-bar';
import './site.css';
import './site-experience.css';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { template: '%s · AVEN.', default: 'AVEN. Your entire world, organised.' },
  openGraph: { type: 'website', siteName: 'AVEN.', locale: 'en_AU', images: [{ url: '/site/og.png', width: 1200, height: 630, alt: 'AVEN. Your entire world, organised.' }] },
  twitter: { card: 'summary_large_image', images: ['/site/og.png'] },
};

/** The public website: its own header, footer and styles, separate from the signed-in app under /workspace. */
export default async function SiteLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [signedIn, experience, choices] = await Promise.all([isSignedIn(), getExperience([]), visitorChoices()]);
  return (
    <div className="site">
      <a className="site-skip" href="#main">Skip to content</a>
      {experience?.previewing ? <PreviewBar /> : null}
      <SiteHeader signedIn={signedIn} priorities={experience?.config.featurePriorities} />
      <main id="main" tabIndex={-1}>{children}</main>
      <SiteFooter signedIn={signedIn} choices={choices.own} />
    </div>
  );
}
