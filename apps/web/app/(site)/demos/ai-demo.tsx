'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * A scripted conversation that shows how AVEN Intelligence behaves: it answers from the workspace with sources, and it proposes changes
 * that only happen after a person confirms. The answers are written for this page; no AI is called and nothing is saved.
 */
type Turn = { you: string; answer: string; points?: string[]; source?: string; proposal?: string };
const script: Turn[] = [
  { you: 'What is due this week?', answer: 'Four things in Autumn product launch need you this week:', points: ['Finalise launch announcement, today (high)', 'Review onboarding emails, tomorrow', 'Prepare press kit, Thursday (high)', 'Record product walkthrough, Saturday'], source: 'From My Tasks and the Autumn product launch project' },
  { you: 'Summarise the launch plan', answer: 'Customers hear first, the press a week later. The public launch moved to the 17th so the press briefing can happen in person. Two of three pre-launch checks are open: press kit and support briefing.', source: 'From the document “Autumn launch plan”' },
  { you: 'Plan my week', answer: 'Thursday is light. I can block focus time for the press kit there.', proposal: 'Create event “Press kit focus time”, Thursday 9:00–11:00' },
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
                  {item.turn.proposal ? (item.confirmed ? <p className="site-done" style={{ marginTop: 10 }}>✓ Added to Thursday’s calendar.</p> : (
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
