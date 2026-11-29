import Link from 'next/link';
import { pageMeta } from '../site-meta';
import { helpArticles } from '../help/help-content';
import { plain } from '../help/help-model';
import { FaqBrowser } from './faq-browser';
import { faqGroups } from './faq-content';
import '../help/help.css';

export const metadata = pageMeta('/faq', 'Frequently asked questions', 'Direct answers about AVEN.: plans and billing, projects and tasks, documents and databases, AVEN Intelligence, automations, teams and security, integrations, platforms and troubleshooting.');

export default function FaqPage() {
  const helpTitles = Object.fromEntries(helpArticles.map((article) => [article.slug, article.title]));
  const structured = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faqGroups.flatMap((group) => group.items.map((item) => ({ '@type': 'Question', name: item.q, acceptedAnswer: { '@type': 'Answer', text: plain([item.a, ...(item.steps ?? []), item.note ?? ''].filter(Boolean).join(' ')) } }))) };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structured).replace(/</g, '\\u003c') }} />
      <section className="site-page-hero">
        <div className="site-wrap">
          <p className="site-eyebrow">FAQ</p>
          <h1 className="site-h1">Questions, answered.</h1>
          <p className="site-lead">The questions people ask most, answered directly, with a link to the full guide for each. For everything else, search the <Link href="/help">Help Centre</Link> or <Link href="/contact?topic=support">send us a message</Link>.</p>
        </div>
      </section>
      <section className="site-section hc-tight">
        <div className="site-wrap">
          <FaqBrowser groups={faqGroups} helpTitles={helpTitles} />
        </div>
      </section>
    </>
  );
}
