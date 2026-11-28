import Link from 'next/link';
import { notFound } from 'next/navigation';
import { helpArticles, helpBySlug } from '../help-content';
import { pageMeta } from '../../site-meta';

export const dynamicParams = false;
export function generateStaticParams() { return helpArticles.map((article) => ({ slug: article.slug })); }

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const article = helpBySlug((await params).slug);
  return article ? pageMeta(`/help/${article.slug}`, article.title, article.summary) : {};
}

export default async function HelpArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const article = helpBySlug((await params).slug);
  if (!article) notFound();
  return (
    <section className="site-page-hero">
      <div className="site-wrap">
        <nav className="site-breadcrumb" aria-label="Breadcrumb"><Link href="/help">Help Centre</Link><span aria-hidden="true">/</span><span aria-current="page">{article.title}</span></nav>
        <div className="site-article">
          <article className="site-prose">
            <h1 className="site-h1">{article.title}</h1>
            <p className="site-lead">{article.summary}</p>
            {article.sections.map((section) => (
              <section key={section.heading}><h2>{section.heading}</h2>{section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}</section>
            ))}
            <p className="site-actions"><Link className="site-arrow-link" href="/contact?topic=support">Still need help? Contact us</Link></p>
          </article>
          <aside aria-label="Other articles">
            <h2>Articles</h2>
            {helpArticles.map((item) => <Link key={item.slug} href={`/help/${item.slug}`} aria-current={item.slug === article.slug ? 'page' : undefined}>{item.title}</Link>)}
          </aside>
        </div>
      </div>
    </section>
  );
}
