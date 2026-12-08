import Link from 'next/link';
import { features } from './site-content';
import { translate } from '../i18n/core';
import { requestLanguage } from '../i18n/request-language';
import { ExperienceButton } from '../experience/site-experience-button';
import type { Selection } from '../experience/shared';

const half = Math.ceil(features.length / 2);
const columns: { title: string; links: [string, string][] }[] = [
  { title: 'Product', links: [['Overview', '/product'], ['For teams', '/teams'], ['Pricing', '/pricing'], ['Security', '/security'], ['Integrations', '/integrations'], ['Enterprise', '/enterprise']] },
  { title: 'Features', links: features.slice(0, half).map((feature) => [feature.name, `/features/${feature.slug}`]) },
  { title: 'More features', links: features.slice(half).map((feature) => [feature.name, `/features/${feature.slug}`]) },
  { title: 'Company', links: [['About', '/about'], ['Contact', '/contact'], ['Help Centre', '/help'], ['FAQ', '/faq']] },
];

export async function SiteFooter({ signedIn, choices }: Readonly<{ signedIn: boolean; choices: Selection | null }>) {
  return (
    <footer className="site-footer">
      <div className="site-wrap site-footer-grid">
        <div className="site-footer-brand">
          <Link href="/" className="site-wordmark">AVEN.</Link>
          <p>Your entire world, organised.</p>
          <ExperienceButton signedIn={signedIn} initial={choices} label={translate(await requestLanguage(), 'exp.open')} />
        </div>
        {columns.map((column) => (
          <nav key={column.title} aria-label={column.title}>
            <h2>{column.title}</h2>
            <ul>{column.links.map(([label, href]) => <li key={href}><Link href={href}>{label}</Link></li>)}</ul>
          </nav>
        ))}
      </div>
      <div className="site-wrap site-footer-base">
        <p>© {new Date().getFullYear()} AVEN.</p>
        <nav aria-label="Legal"><Link href="/legal/privacy">Privacy</Link><Link href="/legal/terms">Terms</Link></nav>
      </div>
    </footer>
  );
}
