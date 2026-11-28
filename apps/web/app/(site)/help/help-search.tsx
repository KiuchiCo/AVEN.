'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { HelpArticle } from './help-content';

/** Filters the articles as you type, across titles, summaries and article text. */
export function HelpSearch({ articles }: { articles: HelpArticle[] }) {
  const [query, setQuery] = useState('');
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const text = (article: HelpArticle) => [article.title, article.summary, ...article.sections.flatMap((section) => [section.heading, ...section.paragraphs])].join(' ').toLowerCase();
  const shown = words.length ? articles.filter((article) => words.every((word) => text(article).includes(word))) : articles;
  return (
    <>
      <div className="site-search" role="search">
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        <label className="site-trap" htmlFor="help-query">Search help articles</label>
        <input id="help-query" type="search" placeholder="Search the Help Centre" value={query} onChange={(event) => setQuery(event.target.value)} aria-controls="help-results" />
      </div>
      <p className="site-trap" aria-live="polite">{words.length ? `${shown.length} ${shown.length === 1 ? 'article' : 'articles'} found` : ''}</p>
      <div id="help-results" className="site-section">
        {shown.length ? (
          <ul className="site-help-list">{shown.map((article) => <li key={article.slug}><Link href={`/help/${article.slug}`}><strong>{article.title}</strong><span>{article.summary}</span></Link></li>)}</ul>
        ) : (
          <p className="site-help-empty">No articles match “{query}”. Try fewer words, or <Link href="/contact?topic=support">ask us directly</Link>.</p>
        )}
      </div>
    </>
  );
}
