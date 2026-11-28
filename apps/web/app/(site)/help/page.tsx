import Link from 'next/link';
import { helpArticles } from './help-content';
import { HelpSearch } from './help-search';
import { pageMeta } from '../site-meta';

export const metadata = pageMeta('/help', 'Help Centre', 'Guides for getting started with AVEN., workspaces and roles, tasks, documents, calendar sync, AVEN Intelligence, billing and your data.');

export default function HelpPage() {
  return (
    <>
      <section className="site-page-hero">
        <div className="site-wrap">
          <p className="site-eyebrow">Help Centre</p>
          <h1 className="site-h1">How can we help?</h1>
          <HelpSearch articles={helpArticles} />
        </div>
      </section>
      <section className="site-section site-section-sand">
        <div className="site-wrap site-split">
          <div className="site-section-head"><h2 className="site-h2">Still stuck?</h2></div>
          <div className="site-prose">
            <p>Read the <Link href="/faq">frequently asked questions</Link>, or <Link href="/contact?topic=support">send us a message</Link> and we will reply by email.</p>
          </div>
        </div>
      </section>
    </>
  );
}
