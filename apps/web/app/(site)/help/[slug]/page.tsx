import Link from 'next/link';
import { notFound } from 'next/navigation';
import { articlesIn, categoryById, helpArticles, helpBySlug } from '../help-content';
import { anchor, readingMinutes } from '../help-model';
import { Blocks } from '../rich';
import { ArticleFeedback } from '../article-feedback';
import { pageMeta, siteUrl } from '../../site-meta';
import '../help.css';

export const dynamicParams = false;
export function generateStaticParams() { return helpArticles.map((article) => ({ slug: article.slug })); }

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const article = helpBySlug((await params).slug);
  return article ? pageMeta(`/help/${article.slug}`, article.title, article.summary) : {};
}

const date = (iso: string) => new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso));

export default async function HelpArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const article = helpBySlug((await params).slug);
  if (!article) notFound();
  const category = categoryById(article.category)!;
  const siblings = articlesIn(article.category);
  const at = siblings.findIndex((item) => item.slug === article.slug);
  const previous = siblings[at - 1]; const next = siblings[at + 1];
  const related = (article.related ?? []).map(helpBySlug).filter((item): item is NonNullable<typeof item> => Boolean(item));
  const structured = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'TechArticle', headline: article.title, description: article.summary, dateModified: article.updated, url: `${siteUrl}/help/${article.slug}`, publisher: { '@type': 'Organization', name: 'AVEN.' } },
      { '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Help Centre', item: `${siteUrl}/help` },
        { '@type': 'ListItem', position: 2, name: category.title, item: `${siteUrl}/help/topics/${category.id}` },
        { '@type': 'ListItem', position: 3, name: article.title, item: `${siteUrl}/help/${article.slug}` },
      ] },
    ],
  };
  return (
    <section className="site-page-hero hc-article-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structured).replace(/</g, '\\u003c') }} />
      <div className="site-wrap">
        <nav className="site-breadcrumb" aria-label="Breadcrumb"><Link href="/help">Help Centre</Link><span aria-hidden="true">/</span><Link href={`/help/topics/${category.id}`}>{category.title}</Link><span aria-hidden="true">/</span><span aria-current="page">{article.title}</span></nav>
        <div className="hc-article">
          <article className="hc-body">
            <p className="site-kicker">{category.title}</p>
            <h1 className="site-h1">{article.title}</h1>
            <p className="site-lead">{article.summary}</p>
            <p className="hc-meta">{readingMinutes(article)} min read · Updated {date(article.updated)}</p>
            {article.sections.length >= 3 ? (
              <nav className="hc-toc" aria-label="On this page">
                <h2>On this page</h2>
                <ol>{article.sections.map((section) => <li key={section.heading}><a href={`#${anchor(section.heading)}`}>{section.heading}</a></li>)}</ol>
              </nav>
            ) : null}
            {article.sections.map((section) => (
              <section key={section.heading} id={anchor(section.heading)} className="hc-section">
                <h2><a href={`#${anchor(section.heading)}`} className="hc-anchor">{section.heading}</a></h2>
                <Blocks blocks={section.blocks} />
              </section>
            ))}
            <ArticleFeedback />
            {previous || next ? (
              <nav className="hc-pager" aria-label="More in this topic">
                {previous ? <Link href={`/help/${previous.slug}`} rel="prev"><small>Previous</small>{previous.title}</Link> : <span />}
                {next ? <Link href={`/help/${next.slug}`} rel="next"><small>Next</small>{next.title}</Link> : <span />}
              </nav>
            ) : null}
          </article>
          <aside className="hc-side" aria-label="Related">
            {related.length ? <><h2>Related articles</h2>{related.map((item) => <Link key={item.slug} href={`/help/${item.slug}`}>{item.title}</Link>)}</> : null}
            <h2>In {category.title}</h2>
            {siblings.map((item) => <Link key={item.slug} href={`/help/${item.slug}`} aria-current={item.slug === article.slug ? 'page' : undefined}>{item.title}</Link>)}
            <p className="hc-side-contact"><Link className="site-arrow-link" href="/contact?topic=support">Contact support</Link></p>
          </aside>
        </div>
      </div>
    </section>
  );
}
