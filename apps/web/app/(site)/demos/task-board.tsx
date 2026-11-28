'use client';

import { flushSync } from 'react-dom';
import { useState } from 'react';

type Status = 'To do' | 'In progress' | 'Done';
const columns: Status[] = ['To do', 'In progress', 'Done'];
const start: { id: number; title: string; status: Status; priority: string }[] = [
  { id: 1, title: 'Prepare press kit', status: 'To do', priority: 'High' }, { id: 2, title: 'Brief the support team', status: 'To do', priority: 'Low' },
  { id: 3, title: 'Finalise launch announcement', status: 'In progress', priority: 'High' }, { id: 4, title: 'Review onboarding emails', status: 'In progress', priority: 'Medium' },
  { id: 5, title: 'Collect beta feedback', status: 'Done', priority: 'Medium' },
];

/** A small board to play with: move cards along and watch the project's progress follow. Lives only in this page; nothing is saved. */
export function TaskBoard() {
  const [tasks, setTasks] = useState(start);
  const [said, setSaid] = useState('');
  const move = (id: number, direction: 1 | -1) => {
    const task = tasks.find((item) => item.id === id)!;
    const status = columns[columns.indexOf(task.status) + direction];
    const apply = () => flushSync(() => { setTasks((list) => list.map((item) => (item.id === id ? { ...item, status } : item))); setSaid(`${task.title} moved to ${status}.`); });
    const doc = document as Document & { startViewTransition?: (callback: () => void) => unknown };
    if (doc.startViewTransition && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) doc.startViewTransition(apply); else apply();
  };
  const done = tasks.filter((task) => task.status === 'Done').length;
  return (
    <div>
      <div className="site-board">
        {columns.map((column) => (
          <section key={column} className="site-board-col" aria-label={column}>
            <h3>{column}<span>{tasks.filter((task) => task.status === column).length}</span></h3>
            {tasks.filter((task) => task.status === column).map((task) => (
              <article key={task.id} className="site-board-card" style={{ viewTransitionName: `site-card-${task.id}` }}>
                <strong>{task.title}</strong>
                <footer>
                  <span className={`site-pill${task.priority === 'High' ? '' : ' is-calm'}`}>{task.priority}</span>
                  <span>
                    {/* The visible word starts each button's name (WCAG 2.5.3); the task's name follows for screen readers. */}
                    {column !== 'To do' ? <button type="button" onClick={() => move(task.id, -1)}>←<span className="site-trap"> back to {columns[columns.indexOf(column) - 1]}: {task.title}</span></button> : null}
                    {column !== 'Done' ? <button type="button" onClick={() => move(task.id, 1)}>{column === 'In progress' ? 'Done ✓' : 'Start →'}<span className="site-trap">: {task.title}</span></button> : null}
                  </span>
                </footer>
              </article>
            ))}
          </section>
        ))}
      </div>
      <div className="site-board-meter"><span aria-hidden="true"><b style={{ width: `${(done / tasks.length) * 100}%` }} /></span>{done} of {tasks.length} done</div>
      <p className="site-trap" aria-live="polite">{said}</p>
    </div>
  );
}
