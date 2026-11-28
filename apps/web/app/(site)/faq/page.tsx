import Link from 'next/link';
import { faqGroups } from '../site-content';
import { pageMeta } from '../site-meta';

export const metadata = pageMeta('/faq', 'Frequently asked questions', 'Answers about AVEN., plans and billing, AVEN Intelligence, teams, security and platforms.');

const id = (title: string) => title.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');

export default function FaqPage() {
  const structured = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faqGroups.flatMap((group) => group.items.map((item) => ({ '@type': 'Question', name: item.q, acceptedAnswer: { '@type': 'Answer', text: item.a } }))) };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structured).replace(/</g, '\\u003c') }} />
      <section className="site-page-hero">
        <div className="site-wrap">
          <p className="site-eyebrow">FAQ</p>
          <h1 className="site-h1">Questions, answered.</h1>
          <p className="site-lead">Cannot find what you are looking for? Try the <Link href="/help">Help Centre</Link> or <Link href="/contact">send us a message</Link>.</p>
        </div>
      </section>
      <section className="site-section">
        <div className="site-wrap site-faq-layout">
          <nav aria-label="Topics">{faqGroups.map((group) => <a key={group.title} href={`#${id(group.title)}`}>{group.title}</a>)}</nav>
          <div className="site-faq">
            {faqGroups.map((group) => (
              <div key={group.title} className="site-faq-group" id={id(group.title)}>
                <h2>{group.title}</h2>
                {group.items.map((item) => <details key={item.q}><summary>{item.q}</summary><p>{item.a}</p></details>)}
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
