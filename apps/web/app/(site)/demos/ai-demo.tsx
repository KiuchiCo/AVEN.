'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * A scripted conversation that shows how AVEN Intelligence behaves: it answers from the workspace with sources, and it proposes changes
 * that only happen after a person confirms. The answers are written for this page; no AI is called and nothing is saved.
 */
type Turn = { you: string; answer: string; points?: string[]; source?: string; proposal?: string };
const script: Turn[] = [
  { you: 'What is due this week?', answer: 'Four things need you this week, across three projects:', points: ['Finish the literature review, today (high)', 'Send menu drafts to Harbour Café, tomorrow', 'Statistics problem set 4, Wednesday', 'Write survey results, Thursday (high)'], source: 'From My Tasks' },
  { you: 'Summarise the report plan', answer: 'The group is surveying 40 students instead of interviewing 10. Leo writes the method, Priya the discussion, and you the literature review and results. Two of three checks before hand-in are open: referencing and the final read-through.', source: 'From the document “Report plan”' },
  { you: 'Plan my week', answer: 'Friday morning is free. I can block study time for the statistics problem set there.', proposal: 'Create event “Statistics study time”, Friday 9:00–11:00' },
];

export function AiDemo() {
  const [log, setLog] = useState<{ turn: Turn; confirmed?: boolean }[]>([{ turn: script[0] }]); // opens mid-conversation so the panel is never empty
  const [typing, setTyping] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const ask = (turn: Turn) => {
    setLog((items) => [...items.slice(-1), { turn }]); // the last exchange stays for context
    setTyping(true);
    const quick = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    timer.current = window.setTimeout(() => setTyping(false), quick ? 0 : 900);
  };
  const last = log[log.length - 1];
  return (
    <div className="site-ai">
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}><strong style={{ fontFamily: 'var(--s-display)', fontWeight: 500, fontSize: '1.3rem' }}>AVEN Intelligence</strong><span className="site-demo-note">Demo answers, nothing saved</span></header>
      <div className="site-ai-log" aria-live="polite">
        {log.length === 0 ? <p className="site-body">Choose a question below. The answers come from the demo workspace on this page.</p> : null}
        {log.map((item, i) => {
          const answering = i === log.length - 1 && typing;
          return (
            <div key={`${item.turn.you}-${i}`} style={{ display: 'grid', gap: 10 }}>
              <p className="site-ai-msg is-you">{item.turn.you}</p>
              {answering ? <p className="site-ai-msg is-aven site-ai-typing" aria-label="Thinking"><i /><i /><i /></p> : (
                <div className="site-ai-msg is-aven">
                  <p>{item.turn.answer}</p>
                  {item.turn.points ? <ul>{item.turn.points.map((point) => <li key={point}>{point}</li>)}</ul> : null}
                  {item.turn.proposal ? (item.confirmed ? <p className="site-done" style={{ marginTop: 10 }}>✓ Added to Friday’s calendar.</p> : (
                    <div className="site-propose" style={{ marginTop: 10, border: '1px dashed var(--s-taupe)', borderRadius: 10, padding: '10px 12px', display: 'grid', gap: 8 }}>
                      <small style={{ color: 'var(--s-muted)' }}>Proposed change: nothing happens until you confirm</small><strong>{item.turn.proposal}</strong>
                      <span style={{ display: 'flex', gap: 8 }}><button type="button" className="site-mini-btn" onClick={() => setLog((items) => items.map((entry, j) => (j === i ? { ...entry, confirmed: true } : entry)))}>Confirm</button><button type="button" className="site-mini-btn is-quiet" onClick={() => setLog((items) => items.filter((_, j) => j !== i))}>Not now</button></span>
                    </div>
                  )) : null}
                  {item.turn.source ? <span className="site-ai-source">{item.turn.source}</span> : null}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="site-ai-prompts" role="group" aria-label="Questions to ask">
        {script.map((turn) => <button key={turn.you} type="button" disabled={typing} aria-pressed={last?.turn === turn} onClick={() => ask(turn)}>{turn.you}</button>)}
      </div>
    </div>
  );
}
