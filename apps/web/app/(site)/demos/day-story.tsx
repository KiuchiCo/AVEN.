'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';

/** "A day in AVEN.": as each moment of the day scrolls past, the real screen beside it changes. On phones the screens sit inline instead. */
const moments = [
  { time: '08:30', title: 'Your day, at a glance', body: 'Home gathers what is due, today’s meetings and the projects that need you, with the assistant ready to brief you.', shot: '/site/workspace/home.jpg', alt: 'AVEN. Home with today’s tasks and meetings' },
  { time: '10:00', title: 'Plan the work', body: 'My Tasks groups everything by when it is due. Quick filters, priorities and projects keep a long list calm.', shot: '/site/workspace/tasks.jpg', alt: 'My Tasks grouped by due date' },
  { time: '13:00', title: 'Move the meeting', body: 'The design critique moves. Drag it to Thursday: the workspace calendar updates, and so do connected Google or Outlook calendars. Undo is one click away.', shot: '/site/workspace/calendar.jpg', alt: 'The calendar week view with the week’s events' },
  { time: '15:00', title: 'Write it down once', body: 'The launch plan lives in a document the whole team edits together, with decisions, checklists and a table of owners.', shot: '/site/workspace/documents.jpg', alt: 'The launch plan document in the AVEN. editor' },
  { time: '17:30', title: 'See where it stands', body: 'The project shows real progress from real tasks, what needs attention next, and the milestones ahead.', shot: '/site/workspace/projects.jpg', alt: 'The Autumn product launch project overview' },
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
