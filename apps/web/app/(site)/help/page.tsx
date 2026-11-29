import Link from 'next/link';
import { articlesIn, helpArticles, helpCategories, helpSearchDocs } from './help-content';
import { HelpSearchBox } from './help-search-box';
import { pageMeta } from '../site-meta';
import './help.css';

export const metadata = pageMeta('/help', 'Help Centre', 'Step-by-step guides to AVEN.: getting started, plans and billing, projects, documents, databases, calendar sync, AVEN Intelligence, automations, permissions, security and troubleshooting.');

const date = (iso: string) => new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso));

export default function HelpPage() {
  const featured = helpArticles.filter((article) => article.featured);
  const popular = helpArticles.filter((article) => article.popular && !article.featured).slice(0, 8);
  const recent = [...helpArticles].sort((a, b) => b.updated.localeCompare(a.updated)).slice(0, 5);
  const fixes = articlesIn('troubleshooting');
  return (
    <>
      <section className="site-page-hero hc-hero">
        <div className="site-wrap">
          <p className="site-eyebrow">Help Centre</p>
          <h1 className="site-h1">How can we help?</h1>
          <p className="site-lead">{helpArticles.length} guides to how AVEN. works, written from the product itself. Ask in your own words.</p>
          <HelpSearchBox docs={helpSearchDocs} categories={helpCategories.map(({ id, title }) => ({ id, title }))} />
        </div>
      </section>

      <section className="site-section hc-tight">
        <div className="site-wrap">
          <h2 className="site-h2">Browse by topic</h2>
          <ul className="hc-topics">{helpCategories.map((category) => (
            <li key={category.id}><Link href={`/help/topics/${category.id}`}><strong>{category.title}</strong><span>{category.blurb}</span><small>{articlesIn(category.id).length} articles</small></Link></li>
          ))}</ul>
        </div>
      </section>

      <section className="site-section site-section-sand hc-tight">
        <div className="site-wrap hc-columns">
          <div>
            <h2 className="site-h2">Start here</h2>
            <ul className="hc-links hc-links--lead">{featured.map((article) => <li key={article.slug}><Link href={`/help/${article.slug}`}><strong>{article.title}</strong><span>{article.summary}</span></Link></li>)}</ul>
          </div>
          <div>
            <h2 className="site-h2">Popular</h2>
            <ul className="hc-links">{popular.map((article) => <li key={article.slug}><Link href={`/help/${article.slug}`}>{article.title}</Link></li>)}</ul>
          </div>
        </div>
      </section>

      <section className="site-section hc-tight">
        <div className="site-wrap hc-columns">
          <div>
            <h2 className="site-h2">Fix a problem</h2>
            <ul className="hc-links">{fixes.map((article) => <li key={article.slug}><Link href={`/help/${article.slug}`}>{article.title}</Link></li>)}</ul>
          </div>
          <div>
            <h2 className="site-h2">Recently updated</h2>
            <ul className="hc-links">{recent.map((article) => <li key={article.slug}><Link href={`/help/${article.slug}`}>{article.title}</Link><small> · {date(article.updated)}</small></li>)}</ul>
            <div className="hc-contact">
              <h3 className="site-h3">Still stuck?</h3>
              <p className="site-body">Read the <Link href="/faq">frequently asked questions</Link>, or <Link href="/contact?topic=support">send us a message</Link> and we will reply by email.</p>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
