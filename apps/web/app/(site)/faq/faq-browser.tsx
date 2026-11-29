'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { plain } from '../help/help-model';
import { search } from '../help/help-search';
import { Marked } from '../help/help-search-box';
import { Rich } from '../help/rich';
import type { FaqGroup } from './faq-content';

/** The FAQ: topics, a search that filters and highlights, and answers that open in place. Native details elements, so every answer works with a keyboard and a screen reader. */
export function FaqBrowser({ groups, helpTitles }: { groups: FaqGroup[]; helpTitles: Record<string, string> }) {
  const [query, setQuery] = useState('');
  const docs = useMemo(() => groups.flatMap((group) => group.items.map((item, i) => ({ id: `${group.id}:${i}`, title: item.q, keywords: [group.title], summary: plain(item.a), headings: [], body: plain([item.a, ...(item.steps ?? []), item.note ?? ''].join(' ')) }))), [groups]);
  const typed = query.trim().length > 1;
  const shown = useMemo(() => (typed ? new Set(search(docs, query, 100).map((hit) => hit.id)) : null), [docs, query, typed]);
  const visible = groups.map((group) => ({ ...group, items: group.items.map((item, i) => ({ item, id: `${group.id}:${i}` })).filter(({ id }) => !shown || shown.has(id)) })).filter((group) => group.items.length);
  const count = visible.reduce((sum, group) => sum + group.items.length, 0);
  return (
    <div className="site-faq-layout hc-faq">
      <nav aria-label="Topics" className="hc-faq-nav">
        {groups.map((group) => <a key={group.id} href={`#${group.id}`}>{group.title}</a>)}
        <Link className="hc-faq-help" href="/help">Browse the Help Centre →</Link>
      </nav>
      <div>
        <div className="site-search" role="search">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <label className="site-trap" htmlFor="faq-query">Search the questions</label>
          <input id="faq-query" type="search" autoComplete="off" placeholder="Search the questions" value={query} onChange={(event) => setQuery(event.target.value)} />
        </div>
        <p className="hc-faq-count" aria-live="polite">{typed ? (count ? `${count} ${count === 1 ? 'question matches' : 'questions match'} “${query.trim()}”.` : '') : ''}</p>
        {typed && !count ? (
          <div className="hc-empty"><p>No questions match “{query.trim()}”. Try the <Link href="/help">Help Centre search</Link>, which covers every guide, or <Link href="/contact?topic=support">ask us directly</Link>.</p></div>
        ) : null}
        <div className="site-faq">
          {visible.map((group) => (
            <div key={group.id} className="site-faq-group" id={group.id}>
              <h2>{group.title}</h2>
              {group.items.map(({ item, id }) => (
                <details key={id} open={typed ? true : undefined}>
                  <summary>{typed ? <span><Marked text={item.q} query={query} /></span> : item.q}</summary>
                  <div className="hc-answer">
                    <p><Rich text={item.a} /></p>
                    {item.steps ? <ol className="hc-steps">{item.steps.map((step, j) => <li key={j}><Rich text={step} /></li>)}</ol> : null}
                    {item.note ? <p className="hc-answer-note"><Rich text={item.note} /></p> : null}
                    {item.help?.length ? <p className="hc-answer-more">Read more: {item.help.map((slug, j) => <span key={slug}>{j ? ' · ' : ''}<Link href={`/help/${slug}`}>{helpTitles[slug] ?? slug}</Link></span>)}</p> : null}
                  </div>
                </details>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
