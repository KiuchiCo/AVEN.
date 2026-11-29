import Link from 'next/link';
import { notFound } from 'next/navigation';
import { articlesIn, categoryById, helpCategories } from '../../help-content';
import { pageMeta } from '../../../site-meta';
import '../../help.css';

export const dynamicParams = false;
export function generateStaticParams() { return helpCategories.map((category) => ({ category: category.id })); }

export async function generateMetadata({ params }: { params: Promise<{ category: string }> }) {
  const category = categoryById((await params).category);
  return category ? pageMeta(`/help/topics/${category.id}`, `${category.title} · Help Centre`, `${category.blurb} Guides to ${category.title.toLowerCase()} in AVEN.`) : {};
}

export default async function HelpTopicPage({ params }: { params: Promise<{ category: string }> }) {
  const category = categoryById((await params).category);
  if (!category) notFound();
  const articles = articlesIn(category.id);
  return (
    <section className="site-page-hero">
      <div className="site-wrap">
        <nav className="site-breadcrumb" aria-label="Breadcrumb"><Link href="/help">Help Centre</Link><span aria-hidden="true">/</span><span aria-current="page">{category.title}</span></nav>
        <div className="hc-topic">
          <div>
            <h1 className="site-h1">{category.title}</h1>
            <p className="site-lead">{category.blurb}</p>
            <ol className="hc-links hc-links--lead">{articles.map((article) => <li key={article.slug}><Link href={`/help/${article.slug}`}><strong>{article.title}</strong><span>{article.summary}</span></Link></li>)}</ol>
          </div>
          <nav className="hc-side" aria-label="Topics">
            <h2>Topics</h2>
            {helpCategories.map((item) => <Link key={item.id} href={`/help/topics/${item.id}`} aria-current={item.id === category.id ? 'page' : undefined}>{item.title}</Link>)}
          </nav>
        </div>
      </div>
    </section>
  );
}
