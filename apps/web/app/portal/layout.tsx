import { headers } from 'next/headers';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { pickLanguage } from '../i18n/core';
import { PortalFrame } from './portal-frame';
import { WithClerk } from '../clerk-provider';
import '../workspace/motion.css';
import '../workspace/motion-comms.css';

export const metadata = { robots: { index: false, follow: false }, referrer: 'no-referrer' as const };

/** Client spaces live outside the workspace: their own frame, no workspace navigation, nothing from the workspace beyond what is shared. */
export default async function PortalLayout({ children }: { children: ReactNode }) {
  const language = pickLanguage((await headers()).get('accept-language'));
  return <WithClerk><PortalFrame language={language} brand={<Link className="auth-brand__wordmark" href="/portal">AVEN<span>.</span></Link>}>{children}</PortalFrame></WithClerk>;
}
