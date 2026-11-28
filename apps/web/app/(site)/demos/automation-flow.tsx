'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * A workflow drawn as AVEN. builds them: trigger, condition, steps. Run it and each step lights up in turn. Uses only triggers and steps AVEN. has.
 * One workflow fails on purpose, with the message AVEN.'s runner really records (apps/api/src/workflows/workflow-runner.service.ts): the run
 * stops at the failed step, says why, and the steps after it do not run.
 */
type Step = { kind: string; title: string; body: string; fails?: string };
const flows: Record<string, { label: string; steps: Step[] }> = {
  status: { label: 'When a task is completed', steps: [
    { kind: 'Trigger', title: 'Task status changes', body: 'to Completed' },
    { kind: 'Condition', title: 'Priority is High', body: 'Otherwise the workflow stops here' },
    { kind: 'Step', title: 'Notify the creator', body: '“{task} is done”' },
    { kind: 'Step', title: 'Create follow-up task', body: 'Write the release notes, due in 2 days' },
  ] },
  created: { label: 'When a task is created', steps: [
    { kind: 'Trigger', title: 'A task is created', body: 'in any project' },
    { kind: 'Condition', title: 'Title contains “bug”', body: 'Checks any task field' },
    { kind: 'Step', title: 'Update the task', body: 'Priority Urgent, label “triage”' },
    { kind: 'Step', title: 'Notify the assignee', body: 'So nobody misses it' },
  ] },
  schedule: { label: 'Every Monday at 9:00', steps: [
    { kind: 'Trigger', title: 'On a schedule', body: 'Weekly, Monday 9:00' },
    { kind: 'Step', title: 'Ask AVEN Intelligence', body: 'Summarise last week’s completed work (advanced automation)' },
    { kind: 'Step', title: 'Create a task', body: 'Weekly review, due today' },
    { kind: 'Step', title: 'Send a webhook', body: 'Post the summary to another service (advanced automation)' },
  ] },
  failing: { label: 'A run that fails', steps: [
    { kind: 'Trigger', title: 'On a schedule', body: 'Weekly, Friday 16:00' },
    { kind: 'Step', title: 'Ask AVEN Intelligence', body: 'Summarise this week', fails: 'This workspace has used its AI credits for the month.' },
    { kind: 'Step', title: 'Create a task', body: 'Weekly wrap-up, due Monday' },
    { kind: 'Step', title: 'Notify the creator', body: '“Your weekly summary is ready”' },
  ] },
};
type Key = keyof typeof flows;

export function AutomationFlow() {
  const [flow, setFlow] = useState<Key>('status');
  const [lit, setLit] = useState(-1);
  const timers = useRef<number[]>([]);
  const root = useRef<HTMLDivElement>(null);
  const touched = useRef(false); // once someone has chosen a workflow, the automatic first play never overrides it
  useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), []);
  const run = (key: Key) => {
    timers.current.forEach((id) => window.clearTimeout(id)); timers.current = [];
    setFlow(key); setLit(-1);
    const gap = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 520;
    const failing = flows[key].steps.findIndex((step) => step.fails);
    const reach = failing === -1 ? flows[key].steps.length - 1 : failing;
    for (let i = 0; i <= reach; i += 1) timers.current.push(window.setTimeout(() => setLit(i), 150 + i * gap));
  };
  // Plays once by itself when it first comes into view, so the section is never a static diagram.
  useEffect(() => {
    const node = root.current; if (!node) return;
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { observer.disconnect(); if (!touched.current) run('status'); } }, { threshold: 0.5 });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const steps = flows[flow].steps;
  const failedAt = steps.findIndex((step) => step.fails);
  const failed = failedAt !== -1 && lit >= failedAt;
  const finished = failed || lit === steps.length - 1;
  return (
    <div className="site-flow" ref={root}>
      <div className="site-flow-triggers" role="group" aria-label="Choose a workflow to run">
        {(Object.keys(flows) as Key[]).map((key) => <button key={key} type="button" className={key === 'failing' ? 'is-failing' : undefined} aria-pressed={key === flow} onClick={() => { touched.current = true; run(key); }}>{flows[key].label}</button>)}
      </div>
      <ol className="site-flow-track">
        {steps.map((step, i) => {
          const state = failed && i === failedAt ? 'is-failed' : failed && i > failedAt ? 'is-skipped' : i <= lit ? 'is-lit' : '';
          return (
            <li key={`${flow}-${step.title}`} className={`site-flow-step ${state}`}>
              <small>{state === 'is-failed' ? 'Failed' : state === 'is-skipped' ? 'Not run' : step.kind}</small>
              <strong>{step.title}</strong>
              <span>{step.body}</span>
              {state === 'is-failed' ? <p className="site-flow-error">{step.fails}</p> : null}
            </li>
          );
        })}
      </ol>
      <p className={`site-flow-log${failed ? ' is-failed' : ''}`} aria-live="polite">
        {failed ? `Run failed at step ${failedAt + 1}: ${steps[failedAt].fails} The steps before it stay done, the steps after it did not run, and the run’s history shows exactly this.`
          : finished ? 'Run recorded: every step succeeded. Try “A run that fails” to see what happens when one does not.'
          : lit >= 0 ? 'Running…' : 'Choose a workflow to watch it run.'}
      </p>
    </div>
  );
}
