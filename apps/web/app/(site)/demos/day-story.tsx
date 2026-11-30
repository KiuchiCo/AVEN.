'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';

/**
 * "A day in AVEN.": one example person's day, as a run of problem, action and outcome. As each moment scrolls past, the real screen beside it
 * changes; on phones the screens sit inline instead. The screenshots come from the same example workspace (e2e/tests/site-shots.spec.ts).
 */
const moments = [
  { time: '08:30', title: 'Three subjects, one list', body: 'Three subjects and a café client used to mean three apps. Home shows what is due today and this week across all of them, so Mayu knows where to start.', shot: '/site/workspace/home.jpg', alt: 'AVEN. Home with today’s tasks, classes and projects' },
  { time: '10:00', title: 'Meeting notes become tasks', body: 'Mayu pastes the group meeting’s notes into AVEN. It spots the jobs, like “Leo to draft the method by Friday”, and suggests each one as a task. She checks them, accepts, and each lands in that person’s list.', shot: '/site/workspace/tasks.jpg', alt: 'My Tasks grouped by due date' },
  { time: '13:00', title: 'The client call moves', body: 'The café asks to move Wednesday’s call. Mayu drags it to Thursday; the AVEN. calendar updates, and so does a connected Google or Outlook calendar. Undo is one click away.', shot: '/site/workspace/calendar.jpg', alt: 'The calendar week view with classes, a group meeting and a client call' },
  { time: '15:00', title: 'Write the report together', body: 'The group writes its plan in one shared document: who writes which section, what they decided and what is left. Nobody has to ask which version is the latest.', shot: '/site/workspace/documents.jpg', alt: 'The group report plan in the AVEN. editor' },
  { time: '17:30', title: 'Check before you submit', body: 'The project shows how much of the report is done, what is still open and the hand-in date, so the group sees in a minute whether it is on track.', shot: '/site/workspace/projects.jpg', alt: 'The Marketing group report project with progress and milestones' },
];

export function DayStory() {
  const [active, setActive] = useState(0);
  const steps = useRef<(HTMLElement | null)[]>([]);
  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) if (entry.isIntersecting) setActive(Number((entry.target as HTMLElement).dataset.step));
    }, { rootMargin: '-45% 0px -45% 0px' });
    for (const node of steps.current) if (node) observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return (
    <div className="site-story">
      <ol className="site-story-steps">
        {moments.map((moment, i) => (
          <li key={moment.time} ref={(node) => { steps.current[i] = node; }} data-step={i} className={`site-story-step${i === active ? ' is-active' : ''}`}>
            <time>{moment.time}</time>
            <h3>{moment.title}</h3>
            <p className="site-body">{moment.body}</p>
            <div className="site-story-mobile-shot"><Image src={moment.shot} alt={moment.alt} width={1440} height={900} sizes="100vw" /></div>
          </li>
        ))}
      </ol>
      <div className="site-story-visual" aria-hidden="true">
        <div>
          <div className="site-story-screens">
            {moments.map((moment, i) => <figure key={moment.time} className={i === active ? 'is-active' : undefined}><Image src={moment.shot} alt="" width={1440} height={900} sizes="(min-width: 900px) 58vw, 1px" /></figure>)}
          </div>
          <div className="site-story-progress">{moments.map((moment, i) => <span key={moment.time} className={i === active ? 'is-active' : i < active ? 'is-done' : undefined} />)}</div>
        </div>
      </div>
    </div>
  );
}
