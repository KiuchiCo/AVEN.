'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Icon } from '../../workspace/home-icons';
import { features, featureBySlug } from '../site-content';

const radius = 41;
const position = (index: number) => {
  const angle = (index / features.length) * Math.PI * 2 - Math.PI / 2;
  const round = (value: number) => Math.round(value * 100) / 100; // the same on server and browser, so hydration matches
  return { x: round(50 + radius * Math.cos(angle)), y: round(50 + radius * Math.sin(angle)) };
};

/**
 * An explorable map of the thirteen parts of AVEN.: choose one to see what it is for and which parts it works with (from site-content.ts).
 * Every part's description is rendered in the same grid cell and only the chosen one is shown, so the section is always as tall as the
 * longest one: choosing a part never changes the page's height, and the page never jumps.
 */
export function Ecosystem({ initial = 'tasks' }: { initial?: string }) {
  const [active, setActive] = useState(initial);
  const feature = featureBySlug(active)!;
  const related = new Set(feature.related);
  const index = features.findIndex((item) => item.slug === active);

  return (
    <div className="site-eco">
      <div className="site-eco-map">
        <svg viewBox="0 0 100 100" aria-hidden="true">
          {features.map((item, i) => { const p = position(i); return <line key={`c-${item.slug}`} x1="50" y1="50" x2={p.x} y2={p.y} />; })}
          {feature.related.map((slug) => {
            const from = position(index); const to = position(features.findIndex((item) => item.slug === slug));
            return <line key={`r-${slug}`} className="is-on" x1={from.x} y1={from.y} x2={to.x} y2={to.y} />;
          })}
        </svg>
        <div className="site-eco-center" aria-hidden="true">AVEN.</div>
        <div role="group" aria-label="Parts of AVEN.">
          {features.map((item, i) => {
            const p = position(i);
            return (
              <button key={item.slug} type="button" className={`site-eco-node${related.has(item.slug) ? ' is-related' : ''}`} style={{ left: `${p.x}%`, top: `${p.y}%` }} aria-pressed={item.slug === active} onClick={() => setActive(item.slug)}>
                <i><Icon name={item.icon} size={20} /></i><span>{item.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="site-eco-panels" aria-live="polite">
        {features.map((item) => {
          const shown = item.slug === active;
          return (
            <div key={item.slug} className={`site-eco-panel${shown ? ' is-active' : ''}`} aria-hidden={!shown} inert={!shown}>
              <p className="site-kicker">{item.group}</p>
              <h3>{item.name}</h3>
              <p className="site-body">{item.intro}</p>
              <ul>{item.capabilities.slice(0, 3).map((cap) => <li key={cap.title}><strong>{cap.title}</strong><span>{cap.body}</span></li>)}</ul>
              <div>
                <p className="site-body site-eco-with">Works hand in hand with</p>
                <div className="site-eco-links">{item.related.map((slug) => <button key={slug} type="button" onClick={() => setActive(slug)}>{featureBySlug(slug)?.name} →</button>)}</div>
              </div>
              <Link className="site-arrow-link site-eco-explore" href={`/features/${item.slug}`}>Explore {item.name}</Link>
            </div>
          );
        })}
      </div>
    </div>
  );
}
