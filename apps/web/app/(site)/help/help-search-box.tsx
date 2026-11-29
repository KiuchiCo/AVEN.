'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { highlight, search } from './help-search';
import type { HelpSearchDoc } from './help-content';

const suggestions = ['How do I invite someone?', 'How do I cancel?', 'Why is my AI not working?', 'How do I connect Google Calendar?', 'Where did my document go?', 'How do I change my role?'];

export function Marked({ text, query }: { text: string; query: string }) {
  return <>{highlight(text, query).map((part, i) => (part.hit ? <mark key={i}>{part.text}</mark> : <span key={i}>{part.text}</span>))}</>;
}

/** The Help Centre search: natural questions, ranked results with the sentence that matched, and a way forward when nothing does. */
export function HelpSearchBox({ docs, categories }: { docs: HelpSearchDoc[]; categories: { id: string; title: string }[] }) {
  const [query, setQuery] = useState('');
  const hits = useMemo(() => search(docs, query, 10), [docs, query]);
  const byId = useMemo(() => new Map(docs.map((doc) => [doc.id, doc])), [docs]);
  const typed = query.trim().length > 1;
  return (
    <div className="hc-search">
      <div className="site-search" role="search">
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        <label className="site-trap" htmlFor="help-query">Search the Help Centre</label>
        <input id="help-query" type="search" autoComplete="off" placeholder="Ask a question, like “how do I invite someone?”" value={query} onChange={(event) => setQuery(event.target.value)} aria-controls={typed ? 'help-results' : undefined} />
      </div>
      {!typed ? (
        <div className="hc-suggest" aria-label="Try asking">
          <span>Try:</span>
          {suggestions.map((text) => <button key={text} type="button" onClick={() => setQuery(text)}>{text}</button>)}
        </div>
      ) : null}
      <p className="site-trap" aria-live="polite">{typed ? `${hits.length} ${hits.length === 1 ? 'article' : 'articles'} found` : ''}</p>
      {typed ? (
        <div id="help-results" className="hc-results">
          {hits.length ? (
            <ol>{hits.map((hit) => { const doc = byId.get(hit.id)!; return (
              <li key={hit.id}><Link href={doc.href}>
                <small>{doc.category}</small>
                <strong><Marked text={doc.title} query={query} /></strong>
                <span><Marked text={hit.snippet} query={query} /></span>
              </Link></li>
            ); })}</ol>
          ) : (
            <div className="hc-empty">
              <p>No articles match “{query.trim()}”. Try fewer or different words, or browse a topic:</p>
              <ul>{categories.map((category) => <li key={category.id}><Link href={`/help/topics/${category.id}`}>{category.title}</Link></li>)}</ul>
              <p>Still stuck? <Link href="/contact?topic=support">Send us a message</Link>.</p>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
