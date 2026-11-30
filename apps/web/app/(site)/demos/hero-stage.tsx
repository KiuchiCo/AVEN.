'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';

/**
 * The hero: a real screenshot of AVEN. Home, with real-looking pieces of the app layered in front of it at three depths. The pieces work:
 * confirm the assistant's suggestion and the task, its project progress and the calendar all change together, which is the story of AVEN.
 * Nothing is saved: it is a demo, and says so.
 */
export function HeroStage() {
  const stage = useRef<HTMLDivElement>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [done, setDone] = useState(false);
  const total = confirmed ? 7 : 6;
  const completed = 2 + (done ? 1 : 0);
  const percent = Math.round((completed / total) * 100);

  // Pointer parallax on devices with a fine pointer only; nothing moves for people who prefer less motion.
  useEffect(() => {
    const node = stage.current;
    if (!node || !window.matchMedia('(pointer: fine) and (prefers-reduced-motion: no-preference)').matches) return;
    let frame = 0;
    const move = (event: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = node.getBoundingClientRect();
        node.style.setProperty('--px', (((event.clientX - box.left) / box.width) * 2 - 1).toFixed(3));
        node.style.setProperty('--py', (((event.clientY - box.top) / box.height) * 2 - 1).toFixed(3));
      });
    };
    const leave = () => { node.style.setProperty('--px', '0'); node.style.setProperty('--py', '0'); };
    const hero = node.closest('section') ?? node;
    hero.addEventListener('pointermove', move as EventListener); hero.addEventListener('pointerleave', leave);
    return () => { cancelAnimationFrame(frame); hero.removeEventListener('pointermove', move as EventListener); hero.removeEventListener('pointerleave', leave); };
  }, []);

  return (
    <div className="site-stage" ref={stage} role="group" aria-label="Interactive preview of AVEN. Nothing here is saved.">
      <div className="site-stage-frame"><Image src="/site/workspace/home.jpg" alt="The AVEN. home screen: today’s tasks, classes and the assistant" width={1440} height={900} priority sizes="(min-width: 1080px) 56vw, 100vw" /></div>

      <svg className="site-stage-links" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <path d="M 52 24 C 48 28, 47 32, 44 36" vectorEffect="non-scaling-stroke" />
        <path d="M 40 52 C 46 62, 50 72, 54 78" vectorEffect="non-scaling-stroke" />
      </svg>

      <div className="site-layer site-l-ai">
        <div className="site-float site-aicard">
          <header><b aria-hidden="true" />AVEN Intelligence</header>
          {confirmed ? (
            <p className="site-done" role="status">✓ Added “Write survey results” to Tasks and Thursday’s calendar.</p>
          ) : (
            <>
              <p>Your group report is due in 9 days, and the survey results section has no task yet.</p>
              <div className="site-propose"><small>Proposed change</small><strong>Create task “Write survey results”, due Thursday</strong></div>
              <footer><button type="button" className="site-mini-btn" onClick={() => setConfirmed(true)}>Confirm</button><span className="site-demo-note">Asks before it acts</span></footer>
            </>
          )}
        </div>
      </div>

      <div className="site-layer site-l-task">
        <div className="site-float site-taskcard">
          <header><span>Marketing group report</span><span className="site-pill">High</span></header>
          <button type="button" className="site-check" aria-pressed={done} onClick={() => setDone(!done)}><i aria-hidden="true" /><span>Finish the literature review</span></button>
          {confirmed ? <button type="button" className="site-check" aria-pressed={false} disabled><i aria-hidden="true" /><span>Write survey results</span></button> : null}
        </div>
      </div>

      <div className="site-layer site-l-cal">
        <div className="site-float site-calcard">
          <small>This week</small>
          <div className="site-event"><strong>Group meeting</strong><span>Mon · 4:00 PM</span></div>
          {confirmed ? <div className="site-event is-new"><strong>Write survey results</strong><span>Thu · due</span></div> : <div className="site-event"><strong>Statistics tutorial</strong><span>Tue · 11:00 AM</span></div>}
        </div>
      </div>

      <div className="site-layer site-l-progress">
        <div className="site-float site-progress" aria-live="polite">
          <div className="site-ring" style={{ ['--p' as string]: percent }}><b>{percent}%</b></div>
          <div><strong>Report progress</strong><small>{completed} of {total} tasks done</small></div>
        </div>
      </div>
    </div>
  );
}
