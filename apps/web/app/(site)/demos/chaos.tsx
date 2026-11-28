'use client';

import { useEffect, useRef, useState } from 'react';

/** Separate apps, scattered across the field, fall into one ordered column when the section scrolls into view: the problem, then the answer. */
const apps = [
  { name: 'Tasks', where: 'in a to-do app', c: '#9a83ad' }, { name: 'Notes', where: 'in a notes app', c: '#bc9a69' },
  { name: 'Files', where: 'in a cloud drive', c: '#6594b7' }, { name: 'Meetings', where: 'in a calendar', c: '#759778' },
  { name: 'Decisions', where: 'in a chat thread', c: '#bd8c55' }, { name: 'Questions', where: 'in an AI chat that knows none of it', c: '#c2643e' },
  { name: 'AVEN.', where: 'all of it, connected', c: '#a48766' },
];
const scatter = [['4%', '8%', '-7deg'], ['48%', '2%', '5deg'], ['20%', '38%', '4deg'], ['58%', '30%', '-6deg'], ['2%', '68%', '6deg'], ['36%', '74%', '-4deg'], ['62%', '58%', '3deg']];

export function Chaos() {
  const field = useRef<HTMLDivElement>(null);
  const [organised, setOrganised] = useState(false);
  useEffect(() => {
    const node = field.current;
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { setOrganised(true); observer.disconnect(); } }, { threshold: 0.6 });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return (
    <div className="site-chaos-wrap">
      <div ref={field} className={`site-chaos-field${organised ? ' is-organised' : ''}`} aria-hidden="true">
        {apps.map((app, k) => (
          <span key={app.name} className="site-chip" style={{ ['--x0' as string]: scatter[k][0], ['--y0' as string]: scatter[k][1], ['--r0' as string]: scatter[k][2], ['--x1' as string]: '0%', ['--y1' as string]: `${k * 13.5}%`, ['--k' as string]: k, ['--c' as string]: app.c }}>
            {app.name} <small>{app.where}</small>
          </span>
        ))}
      </div>
      <button type="button" className="site-button-quiet site-chaos-toggle" aria-pressed={organised} onClick={() => setOrganised(!organised)}>{organised ? 'Scatter it again' : 'Organise it'}</button>
    </div>
  );
}
