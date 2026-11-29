'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';

/**
 * Hands-on demos for the connected-work capabilities, in the same style as feature-demos.tsx. Each one behaves the way that part of AVEN.
 * really does (the rules mirror apps/api), with made-up content. Nothing is sent anywhere or saved; every demo says so on screen.
 */
const Note = ({ children = 'Demo, nothing is saved' }: { children?: string }) => <p className="site-demo-note">{children}</p>;

/* Decisions & Commitments: a decision, the work it shapes, its history, and a change-impact review. */
const decisionLinks = [
  { id: 'p', kind: 'Project', title: 'Autumn launch', relation: 'decides' },
  { id: 't1', kind: 'Task', title: 'Book the venue', relation: 'implemented by' },
  { id: 't2', kind: 'Task', title: 'Send press invitations', relation: 'depends on' },
  { id: 'd', kind: 'Document', title: 'Launch plan', relation: 'evidence for' },
] as const;
export function DecisionDemo() {
  const [version, setVersion] = useState<1 | 2>(1);
  const [focus, setFocus] = useState<string>('p');
  const [review, setReview] = useState<Record<string, 'accepted' | 'dismissed' | 'later' | undefined>>({});
  const [history, setHistory] = useState(false);
  const date = version === 1 ? '17 October' : '24 October';
  const focused = decisionLinks.find((link) => link.id === focus)!;
  const open = decisionLinks.filter((link) => !review[link.id]).length;
  return (
    <div className="site-demo">
      <div className="site-demo-controls">
        {version === 1 ? <button type="button" className="site-mini-btn" onClick={() => { setVersion(2); setReview({}); }}>Move the launch a week</button> : <button type="button" className="site-mini-btn is-quiet" onClick={() => { setVersion(1); setReview({}); }}>Start again</button>}
        <button type="button" className="site-mini-btn is-quiet" aria-expanded={history} onClick={() => setHistory(!history)}>{history ? 'Hide history' : 'Show history'}</button>
      </div>
      <article className="site-cap-card">
        <div className="site-cap-head"><span className="site-pill">Active</span><span className="site-cap-meta">Owner: Priya · Review on 1 November</span></div>
        <h3 className="site-cap-title">Launch on {date}</h3>
        <p className="site-cap-text"><strong>Why:</strong> {version === 1 ? 'The venue is free that week and the press calendar is quiet.' : 'The venue moved our booking; the following week keeps the press slot.'}</p>
        {version === 2 ? <p className="site-cap-text site-cap-muted">Revision 2 · changed the date from 17 to 24 October</p> : null}
      </article>
      <div className="site-cap-links" role="group" aria-label="Linked work">
        {decisionLinks.map((link) => <button key={link.id} type="button" aria-pressed={focus === link.id} onClick={() => setFocus(link.id)}><small>{link.kind}</small>{link.title}</button>)}
      </div>
      <p className="site-demo-status" aria-live="polite">This decision <strong>{focused.relation}</strong> {focused.kind.toLowerCase()} “{focused.title}”.</p>
      {version === 2 ? (
        <div className="site-cap-panel" aria-live="polite">
          <p className="site-cap-label">Change-impact review · {open ? `${open} to look at` : 'all reviewed'}</p>
          <ul className="site-cap-rows">{decisionLinks.map((link) => (
            <li key={link.id}><span><small>{link.kind}</small> {link.title}</span>{review[link.id] ? <em>{review[link.id]}</em> : <span className="site-cap-actions">
              <button type="button" className="site-mini-btn" onClick={() => setReview((state) => ({ ...state, [link.id]: 'accepted' }))} aria-label={`Accept: ${link.title}`}>Accept</button>
              <button type="button" className="site-mini-btn is-quiet" onClick={() => setReview((state) => ({ ...state, [link.id]: 'dismissed' }))} aria-label={`Dismiss: ${link.title}`}>Dismiss</button>
            </span>}</li>
          ))}</ul>
        </div>
      ) : null}
      {history ? <ol className="site-cap-history"><li>Revision 1 · Launch on 17 October · decided by the launch team</li>{version === 2 ? <li>Revision 2 · date changed to 24 October · linked work raised for review</li> : null}</ol> : null}
      <Note />
    </div>
  );
}

/* Meetings to Action: prepare, take notes, review proposals, and see what was created. */
const agenda = [
  { title: 'Book the venue', why: 'Overdue, and two tasks depend on it' },
  { title: 'Concepts presented', why: 'Milestone due in 6 days' },
  { title: 'Launch on 24 October', why: 'Decision linked to this project' },
];
const proposals = [
  { id: 'a1', kind: 'Action', text: 'Sam will confirm the venue by Friday', title: 'Confirm the venue', owner: 'Sam', due: 'Friday' },
  { id: 'a2', kind: 'Action', text: 'Lee to draft the press release', title: 'Draft the press release', owner: 'Lee', due: '' },
  { id: 'd1', kind: 'Decision', text: 'We agreed to keep the launch on the 24th', title: 'Keep the launch on the 24th', owner: '', due: '' },
  { id: 'q1', kind: 'Question', text: 'Do we need a second photographer?', title: 'Do we need a second photographer?', owner: '', due: '' },
] as const;
export function MeetingDemo() {
  const [step, setStep] = useState<'prepare' | 'notes' | 'review'>('prepare');
  const [kept, setKept] = useState<Set<string>>(new Set(agenda.map((item) => item.title)));
  const [state, setState] = useState<Record<string, 'created' | 'dismissed' | undefined>>({});
  const steps = [['prepare', '1 Prepare'], ['notes', '2 Notes'], ['review', '3 Review']] as const;
  const created = proposals.filter((item) => state[item.id] === 'created');
  return (
    <div className="site-demo">
      <div className="site-seg" role="radiogroup" aria-label="Meeting step">{steps.map(([key, label]) => <button key={key} type="button" role="radio" aria-checked={step === key} onClick={() => setStep(key)}>{label}</button>)}</div>
      {step === 'prepare' ? <>
        <p className="site-cap-label">Launch review · Tuesday 10:00 · Autumn launch</p>
        <ul className="site-cap-rows">{agenda.map((item) => (
          <li key={item.title}><label className="site-cap-check"><input type="checkbox" checked={kept.has(item.title)} onChange={() => setKept((set) => { const next = new Set(set); if (next.has(item.title)) next.delete(item.title); else next.add(item.title); return next; })} /><span>{item.title}<small>{item.why}</small></span></label></li>
        ))}</ul>
        <div className="site-demo-controls"><button type="button" className="site-mini-btn" onClick={() => setStep('notes')}>Start the meeting with {kept.size} item{kept.size === 1 ? '' : 's'}</button></div>
      </> : step === 'notes' ? <>
        <div className="site-cap-notes" aria-label="Meeting notes" role="note">{proposals.map((item) => <p key={item.id}>{item.text}.</p>)}</div>
        <p className="site-demo-status">Typed or pasted notes. AVEN. never records or joins a call.</p>
        <div className="site-demo-controls"><button type="button" className="site-mini-btn" onClick={() => setStep('review')}>Find actions and decisions</button></div>
      </> : <>
        <ul className="site-cap-rows">{proposals.map((item) => (
          <li key={item.id}>
            <span><small>{item.kind}</small> {item.title}{item.owner ? <small> · {item.owner}{item.due ? `, ${item.due}` : ''} (guessed)</small> : null}</span>
            {state[item.id] ? <em>{state[item.id] === 'created' ? (item.kind === 'Decision' ? 'decision created' : item.kind === 'Question' ? 'kept' : 'task created') : 'dismissed'}</em> : <span className="site-cap-actions">
              <button type="button" className="site-mini-btn" aria-label={`${item.kind === 'Action' ? 'Create task' : item.kind === 'Decision' ? 'Create decision' : 'Keep'}: ${item.title}`} onClick={() => setState((s) => ({ ...s, [item.id]: 'created' }))}>{item.kind === 'Action' ? 'Create task' : item.kind === 'Decision' ? 'Create decision' : 'Keep'}</button>
              <button type="button" className="site-mini-btn is-quiet" aria-label={`Dismiss: ${item.title}`} onClick={() => setState((s) => ({ ...s, [item.id]: 'dismissed' }))}>Dismiss</button>
            </span>}
          </li>
        ))}</ul>
        <p className="site-demo-status" aria-live="polite">{created.length ? `${created.length} created, each linked to this meeting and to Autumn launch.` : 'Each proposal waits for you. Nothing is created yet.'}</p>
      </>}
      <Note />
    </div>
  );
}

/* Project Radar: choose a warning to see its facts, estimate, rule and next steps; change the evidence and watch it update. */
export function RadarDemo() {
  const [venueDone, setVenueDone] = useState(false);
  const [snoozed, setSnoozed] = useState<Set<string>>(new Set());
  const risks = [
    { key: 'overdue', resolved: venueDone, title: '“Book the venue” is overdue and holding up other work', facts: ['Due 3 days ago, still in progress.', '2 open tasks depend on it: “Send press invitations”, “Print the programme”.'], estimate: 'Work that depends on it is likely to slip unless it moves.', rule: 'An open task past its due date that other open tasks depend on.', next: 'Open the delayed task' },
    { key: 'milestone', resolved: false, title: 'Milestone “Concepts presented” is 6 days away with work still open', facts: [`${venueDone ? 3 : 4} of 5 linked tasks are still open.`], estimate: 'The milestone may be at risk.', rule: 'A milestone due within 14 days with 3 or more open linked tasks.', next: 'Review the milestone' },
    { key: 'blocked', resolved: false, title: '“Print the programme” is blocked and has no owner', facts: [venueDone ? 'It waits on 1 unfinished task.' : 'It waits on 2 unfinished tasks.', 'Nobody is assigned to it.'], estimate: null, rule: 'An open task that depends on unfinished work and has no assignee.', next: 'Assign an owner' },
  ];
  const [chosen, setChosen] = useState('overdue');
  const risk = risks.find((item) => item.key === chosen)!;
  const live = risks.filter((item) => !item.resolved && !snoozed.has(item.key)).length;
  // Resolved and snoozed warnings stay in the list, marked, so the demo keeps its size and nothing jumps under the pointer.
  const state = (item: (typeof risks)[number]) => (item.resolved ? 'Resolved: the facts changed' : snoozed.has(item.key) ? 'Snoozed until its facts change' : null);
  return (
    <div className="site-demo">
      <div className="site-demo-controls">
        <span className="site-cap-label">Autumn launch · {live} warning{live === 1 ? '' : 's'}</span>
        <button type="button" className="site-mini-btn" onClick={() => { setVenueDone(!venueDone); setSnoozed(new Set()); }}>{venueDone ? 'Reopen “Book the venue”' : 'Complete “Book the venue”'}</button>
      </div>
      <div className="site-cap-links site-cap-links--stack" role="group" aria-label="Warnings">{risks.map((item) => <button key={item.key} type="button" aria-pressed={chosen === item.key} onClick={() => setChosen(item.key)}>{state(item) ? <small>{state(item)}</small> : null}{item.title}</button>)}</div>
      <div className="site-cap-panel" aria-live="polite">
        {state(risk) ? <p className="site-cap-text">{risk.resolved ? 'No longer raised: “Book the venue” is done, so nothing is waiting on overdue work.' : 'Snoozed. It comes back on its own if the facts behind it change.'}</p> : <>
          <p className="site-cap-label">Facts</p>
          <ul className="site-cap-list">{risk.facts.map((fact) => <li key={fact}>{fact}</li>)}</ul>
          {risk.estimate ? <p className="site-cap-text"><span className="site-cap-label">Estimate</span> <em>{risk.estimate}</em></p> : null}
          <p className="site-cap-text site-cap-muted">Rule: {risk.rule}</p>
        </>}
        <div className="site-demo-controls">
          {state(risk) ? null : <span className="site-pill is-calm">Next: {risk.next}</span>}
          {risk.resolved ? null : <button type="button" className="site-mini-btn is-quiet" onClick={() => setSnoozed((set) => { const next = new Set(set); if (next.has(risk.key)) next.delete(risk.key); else next.add(risk.key); return next; })}>{snoozed.has(risk.key) ? 'Unsnooze' : 'Snooze'}</button>}
        </div>
      </div>
      <p className="site-demo-status">Warnings come from the project’s own tasks and milestones. Nothing is changed for you.</p>
      <Note />
    </div>
  );
}

/* Universal Capture: type a request and see it classified with reasons; triage an inbox item, with a possible duplicate. */
const people = ['Priya', 'Sam', 'Lee'];
const projects = ['Autumn launch', 'Website refresh'];
function classify(text: string, from: string | null = null) {
  const lower = text.toLowerCase(); const reasons: string[] = []; let signals = 0;
  let type = 'Task';
  if (/\b(decide|decision|approve|sign[- ]?off)\b/.test(lower)) { type = 'Decision'; reasons.push('Asks for a decision or approval.'); signals += 1; }
  else if (/\?\s*$/.test(text.trim())) { type = 'Question'; reasons.push('Ends with a question.'); signals += 1; }
  else reasons.push('Reads as a piece of work to do.');
  // A request from a client space already belongs to that space's project, as in AVEN. ("Submitted for this project").
  if (from) { reasons.push(`Submitted from the client space for “${from}”.`); signals += 1; }
  const project = from ?? projects.find((name) => lower.includes(name.toLowerCase())) ?? null;
  if (project && !from) { reasons.push(`Mentions the project “${project}”.`); signals += 1; }
  const owner = people.find((name) => lower.includes(`@${name.toLowerCase()}`)) ?? null;
  if (owner) { reasons.push(`Mentions @${owner}.`); signals += 1; }
  let priority = 'Medium';
  if (/\b(urgent|asap|blocker|today)\b/.test(lower)) { priority = 'Urgent'; reasons.push('Uses urgent wording.'); signals += 1; }
  const found = /\b(monday|tuesday|wednesday|thursday|friday|tomorrow)\b/.exec(lower)?.[1];
  const day = found ? found[0].toUpperCase() + found.slice(1) : null;
  if (day) { reasons.push(`Mentions a date: ${day}.`); signals += 1; }
  return { type, project, owner, priority, day, reasons, confidence: signals >= 3 ? 'high' : signals >= 1 ? 'medium' : 'low' };
}
const inbox = [
  { id: 'c1', text: 'Urgent: update the launch FAQ for Autumn launch @Sam by Friday', source: 'Quick capture', duplicate: 'Update the launch FAQ' },
  { id: 'c2', text: 'Could @Lee show us a darker colour option for the homepage by Thursday?', source: 'Client space · Acme', project: 'Website refresh', duplicate: null },
  { id: 'c3', text: '@Priya please approve the new venue supplier for Autumn launch by Tuesday', source: 'Quick capture', duplicate: 'Choose the venue supplier' },
];
export function CaptureDemo() {
  const [items, setItems] = useState<{ id: string; text: string; source: string; project?: string; duplicate: string | null; status: string }[]>(inbox.map((item) => ({ ...item, status: 'New' })));
  const [chosen, setChosen] = useState('c1');
  const [draft, setDraft] = useState('');
  const item = items.find((entry) => entry.id === chosen)!;
  const suggestion = classify(item.text, item.project ?? null);
  const route = (status: string) => setItems((list) => list.map((entry) => (entry.id === chosen ? { ...entry, status } : entry)));
  const add = (event: FormEvent) => {
    event.preventDefault(); if (!draft.trim()) return;
    const id = `c${Date.now()}`;
    setItems((list) => [{ id, text: draft.trim(), source: 'Quick capture', duplicate: null, status: 'New' }, ...list]); setChosen(id); setDraft('');
  };
  return (
    <div className="site-demo">
      <form className="site-cap-capture" onSubmit={add}>
        <label htmlFor="capture-text">Capture a request</label>
        <div><input id="capture-text" value={draft} maxLength={160} placeholder="Try: Urgent @Priya review Website refresh tomorrow" onChange={(event) => setDraft(event.target.value)} /><button type="submit" className="site-mini-btn" disabled={!draft.trim()}>Capture</button></div>
      </form>
      <div className="site-cap-split">
        <div className="site-cap-links site-cap-links--stack" role="group" aria-label="Intake">{items.map((entry) => <button key={entry.id} type="button" aria-pressed={entry.id === chosen} onClick={() => setChosen(entry.id)}><small>{entry.source} · {entry.status}</small>{entry.text}</button>)}</div>
        <div className="site-cap-panel" aria-live="polite">
          <p className="site-cap-label">Suggestion · {suggestion.confidence} confidence</p>
          <dl className="site-cap-kv"><dt>Type</dt><dd>{suggestion.type}</dd><dt>Project</dt><dd>{suggestion.project ?? '—'}</dd><dt>Owner</dt><dd>{suggestion.owner ?? '—'}</dd><dt>Priority</dt><dd>{suggestion.priority}</dd><dt>Due</dt><dd>{suggestion.day ?? '—'}</dd></dl>
          <ul className="site-cap-list">{suggestion.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
          {item.duplicate ? <p className="site-cap-text"><span className="site-pill">Possible duplicate</span> “{item.duplicate}” already exists</p> : null}
          {item.status === 'New' ? <div className="site-demo-controls">
            <button type="button" className="site-mini-btn" onClick={() => route(suggestion.type === 'Decision' ? 'Routed to a decision' : 'Routed to a task')}>Route as {suggestion.type === 'Decision' ? 'decision' : 'task'}</button>
            {item.duplicate ? <button type="button" className="site-mini-btn is-quiet" onClick={() => route('Linked to existing task')}>Link to existing</button> : null}
            <button type="button" className="site-mini-btn is-quiet" onClick={() => route('Dismissed')}>Dismiss</button>
          </div> : <div className="site-demo-controls"><span className="site-pill is-calm">{item.status}</span><button type="button" className="site-mini-btn is-quiet" onClick={() => route('New')}>Reopen</button></div>}
        </div>
      </div>
      <Note />
    </div>
  );
}

/* AI Actions & Approvals: one proposal with before and after; edit, approve, reject, or try it after someone else edited the task; undo. */
export function ApprovalDemo() {
  const [priority, setPriority] = useState('High');
  const [status, setStatus] = useState<'waiting' | 'applied' | 'rejected' | 'later' | 'refused' | 'undone'>('waiting');
  const [changedSince, setChangedSince] = useState(false);
  const approve = () => setStatus(changedSince ? 'refused' : 'applied');
  const message = { waiting: 'Waiting for your review. Nothing has changed yet.', applied: `Applied by you. Priority is now ${priority}. You can undo for 7 days unless someone edits it.`, rejected: 'Rejected. The task was not touched.', later: 'Put aside for later. It stays in your queue.', refused: 'Refused: the task changed after this was proposed, so applying it could overwrite a teammate’s edit. Ask again for a fresh proposal.', undone: 'Undone. The task is back exactly as it was.' }[status];
  return (
    <div className="site-demo">
      <div className="site-cap-head"><span className="site-pill">AVEN Intelligence</span><span className="site-cap-meta">Proposed to you · from a chat about the launch</span></div>
      <h3 className="site-cap-title">Update “Prepare press kit”</h3>
      <table className="site-cap-table">
        <thead><tr><th scope="col">Field</th><th scope="col">Now</th><th scope="col">Proposed</th></tr></thead>
        <tbody>
          <tr><th scope="row">Priority</th><td>{changedSince ? 'Urgent' : 'Medium'}</td><td>{status === 'waiting' ? <select aria-label="Proposed priority" value={priority} onChange={(event) => setPriority(event.target.value)}><option>Low</option><option>Medium</option><option>High</option><option>Urgent</option></select> : priority}</td></tr>
          <tr><th scope="row">Due date</th><td>—</td><td>12 March</td></tr>
        </tbody>
      </table>
      <div className="site-demo-controls">
        {status === 'waiting' ? <>
          <button type="button" className="site-mini-btn" onClick={approve}>{priority === 'High' ? 'Approve' : 'Approve with my edit'}</button>
          <button type="button" className="site-mini-btn is-quiet" onClick={() => setStatus('rejected')}>Reject</button>
          <button type="button" className="site-mini-btn is-quiet" onClick={() => setStatus('later')}>Later</button>
        </> : status === 'applied' ? <button type="button" className="site-mini-btn is-quiet" onClick={() => setStatus('undone')}>Undo</button>
          : <button type="button" className="site-mini-btn is-quiet" onClick={() => { setStatus('waiting'); setPriority('High'); }}>Start again</button>}
      </div>
      <p className="site-demo-status" aria-live="polite">{message}</p>
      <label className="site-cap-check"><input type="checkbox" checked={changedSince} disabled={status !== 'waiting'} onChange={(event) => setChangedSince(event.target.checked)} /><span>A teammate edits the task before you approve</span></label>
      <Note />
    </div>
  );
}

/* Work Offline: go offline, make changes, reconnect, and settle a clash. */
export function OfflineDemo() {
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState<string[]>([]);
  const [clash, setClash] = useState(false);
  const [phase, setPhase] = useState<'idle' | 'syncing' | 'conflict' | 'synced'>('idle');
  const reconnect = () => {
    setOnline(true); setPhase('syncing');
    window.setTimeout(() => setPhase(clash && pending.includes('Task: status → In review') ? 'conflict' : 'synced'), 900);
  };
  const add = (change: string) => { setPending((list) => (list.includes(change) ? list : [...list, change])); setPhase('idle'); };
  const settle = (which: string) => { setPhase('synced'); setPending([]); setClash(false); return which; };
  const label = !online ? 'Offline' : phase === 'syncing' ? 'Syncing…' : phase === 'conflict' ? 'Needs a choice' : 'Online';
  return (
    <div className="site-demo">
      <div className="site-demo-controls">
        {online ? <button type="button" className="site-mini-btn" disabled={phase === 'syncing'} onClick={() => { setOnline(false); setPhase('idle'); }}>Go offline</button> : <button type="button" className="site-mini-btn" onClick={reconnect}>Reconnect</button>}
        <label className="site-cap-check"><input type="checkbox" checked={clash} disabled={online} onChange={(event) => setClash(event.target.checked)} /><span>A teammate edits the same task meanwhile</span></label>
      </div>
      <div className="site-cap-head"><span className={`site-pill${online && phase !== 'conflict' ? ' is-calm' : ''}`}>{label}</span><span className="site-cap-meta">{pending.length ? `${pending.length} waiting on this device` : 'Nothing waiting'}</span></div>
      {!online ? <p className="site-cap-banner">You’re offline. Task edits, document drafts and captures are kept on this device and sent when you reconnect.</p> : null}
      <div className="site-demo-controls">
        <button type="button" className="site-mini-btn is-quiet" disabled={online} onClick={() => add('Task: status → In review')}>Edit a task</button>
        <button type="button" className="site-mini-btn is-quiet" disabled={online} onClick={() => add('Document: two new paragraphs')}>Write in a document</button>
        <button type="button" className="site-mini-btn is-quiet" disabled={online} onClick={() => add('Capture: “Order more chairs”')}>Capture a request</button>
      </div>
      {pending.length && phase !== 'synced' ? <ul className="site-cap-rows">{pending.map((change) => <li key={change}><span>{change}</span><em>{phase === 'syncing' ? 'sending' : 'waiting'}</em></li>)}</ul> : null}
      {phase === 'conflict' ? (
        <div className="site-cap-panel" role="alert">
          <p className="site-cap-text">A teammate changed this task’s status while you were offline. Which should stay?</p>
          <div className="site-demo-controls"><button type="button" className="site-mini-btn" onClick={() => settle('mine')}>Keep mine (In review)</button><button type="button" className="site-mini-btn is-quiet" onClick={() => settle('theirs')}>Keep theirs (Completed)</button></div>
        </div>
      ) : null}
      <p className="site-demo-status" aria-live="polite">{phase === 'synced' ? 'Everything arrived. Each change was sent once.' : phase === 'conflict' ? 'The other changes arrived. This one waits for your choice.' : phase === 'syncing' ? 'Sending what was waiting…' : online ? 'Go offline to try it. Projects, calendar, messages and AI need a connection.' : 'Make a change, then reconnect.'}</p>
      <Note />
    </div>
  );
}

/* Knowledge Confidence: an item's owner, schedule and status, its signals, a possible conflict, and a review. */
export function KnowledgeConfidenceDemo() {
  const [reviewed, setReviewed] = useState(false);
  const [replaced, setReplaced] = useState(false);
  const [compare, setCompare] = useState(false);
  const status = replaced ? 'Replaced' : reviewed ? 'Current' : 'Review overdue';
  return (
    <div className="site-demo">
      <div className="site-demo-controls">
        <button type="button" className="site-mini-btn is-quiet" aria-expanded={compare} onClick={() => setCompare(!compare)}>{compare ? 'Hide comparison' : 'Compare figures'}</button>
        <button type="button" className="site-mini-btn" disabled={reviewed || replaced} onClick={() => setReviewed(true)}>Still current</button>
        <button type="button" className="site-mini-btn is-quiet" onClick={() => setReplaced(!replaced)}>{replaced ? 'Undo replace' : 'Mark as replaced'}</button>
      </div>
      <article className="site-cap-card">
        <div className="site-cap-head"><span className={`site-pill${status === 'Current' ? ' is-calm' : ''}`}>{status}</span><span className="site-cap-meta">Steward: Priya · reviewed every 90 days</span></div>
        <h3 className="site-cap-title">Refund policy for customers</h3>
        <p className="site-cap-text">Refunds within 14 days of purchase. Source: Customer handbook.</p>
        <p className="site-cap-text site-cap-muted">{reviewed ? 'Confirmed current by you today.' : 'Last confirmed 4 months ago.'}{replaced ? ' Replaced by “Refund policy 2027”.' : ''}</p>
      </article>
      <div className="site-cap-panel" aria-live="polite">
        <p className="site-cap-label">Why it needs a look</p>
        <ul className="site-cap-list">
          {!reviewed ? <li>The linked document “Customer handbook” changed after this was last reviewed.</li> : null}
          <li>Possible conflict: “Refund policy (EU)” covers a similar topic with different figures.</li>
        </ul>
        {compare ? <div className="site-cap-compare"><div><small>This item</small><strong>14 days</strong></div><div><small>Refund policy (EU)</small><strong>30 days</strong></div></div> : null}
        <p className="site-demo-status">A conflict is a hint to compare, not a verdict. A person decides which is right.</p>
      </div>
      <Note />
    </div>
  );
}

/* Client & Partner Spaces: what the team shares, what the client sees, a request, and removing access. */
const projectItems = [
  { id: 'm1', kind: 'Milestone', title: 'Concepts presented · 1 Feb' },
  { id: 'm2', kind: 'Milestone', title: 'Internal margin review' },
  { id: 'd1', kind: 'Document', title: 'Creative brief' },
  { id: 'd2', kind: 'Document', title: 'Pricing notes' },
  { id: 'f1', kind: 'File', title: 'logo-options.pdf' },
];
export function ClientSpaceDemo() {
  const [view, setView] = useState<'team' | 'client'>('team');
  const [shared, setShared] = useState<Set<string>>(new Set(['m1', 'd1', 'f1']));
  const [access, setAccess] = useState(true);
  const [requests, setRequests] = useState<string[]>([]);
  const [trail, setTrail] = useState<string[]>(['Jo at Acme joined the space']);
  const visible = projectItems.filter((item) => shared.has(item.id));
  return (
    <div className="site-demo">
      <div className="site-seg" role="radiogroup" aria-label="View as">{(['team', 'client'] as const).map((key) => <button key={key} type="button" role="radio" aria-checked={view === key} onClick={() => setView(key)}>{key === 'team' ? 'Your team' : 'Jo at Acme'}</button>)}</div>
      {view === 'team' ? <>
        <p className="site-cap-label">Brand refresh · Acme space</p>
        <ul className="site-cap-rows">{projectItems.map((item) => (
          <li key={item.id}><label className="site-cap-check"><input type="checkbox" checked={shared.has(item.id)} onChange={() => { setShared((set) => { const next = new Set(set); if (next.has(item.id)) next.delete(item.id); else next.add(item.id); return next; }); setTrail((list) => [`You changed what the space shares`, ...list].slice(0, 4)); }} /><span><small>{item.kind}</small> {item.title}</span></label><em>{shared.has(item.id) ? 'shared' : 'internal'}</em></li>
        ))}</ul>
        {requests.length ? <p className="site-cap-text"><span className="site-pill">Intake</span> {requests[0]}</p> : null}
        <ol className="site-cap-history" aria-label="Access history">{trail.map((entry, i) => <li key={entry + i}>{entry}</li>)}</ol>
        <div className="site-demo-controls"><button type="button" className="site-mini-btn is-quiet" onClick={() => { setAccess(!access); setTrail((list) => [access ? 'You removed Jo’s access' : 'You invited Jo again', ...list].slice(0, 4)); }}>{access ? 'Remove Jo’s access' : 'Invite Jo again'}</button></div>
      </> : access ? <>
        <p className="site-cap-label">Acme · Brand refresh</p>
        <ul className="site-cap-rows">{visible.length ? visible.map((item) => <li key={item.id}><span><small>{item.kind}</small> {item.title}</span><button type="button" className="site-mini-btn is-quiet" onClick={() => setTrail((list) => [`Jo opened “${item.title}”`, ...list].slice(0, 4))}>Open</button></li>) : <li><span>Nothing shared yet.</span></li>}</ul>
        <div className="site-demo-controls"><button type="button" className="site-mini-btn" onClick={() => { setRequests((list) => ['Jo: Could we see a darker colour option?', ...list]); setTrail((list) => ['Jo sent a request', ...list].slice(0, 4)); }}>Send a request</button></div>
        <p className="site-demo-status" aria-live="polite">{requests.length ? 'Received. It is in the team’s Intake.' : 'Jo sees only the shared items. The rest of the workspace does not exist for them.'}</p>
      </> : <p className="site-cap-banner" role="status">This space is not available to you. Access ended the moment it was removed.</p>}
      <Note />
    </div>
  );
}

/* Homepage: one request, followed from Intake through a meeting and a decision to the project radar. */
const trailSteps = [
  { key: 'capture', label: 'Captured', title: '“Can we launch a week later?”', body: 'A client asks from their client space. It lands in Intake, suggested as a decision about Autumn launch, with its reasons.', href: '/features/capture', link: 'Universal Capture' },
  { key: 'meeting', label: 'Discussed', title: 'Launch review, Tuesday', body: 'The meeting’s agenda brings in the request, the overdue venue booking and the milestone. Notes become proposals you review.', href: '/features/meetings', link: 'Meetings to Action' },
  { key: 'decision', label: 'Decided', title: 'Launch on 24 October', body: 'Recorded with its owner and reason, linked to the project and its tasks. The tasks it touches are listed for review.', href: '/features/decisions', link: 'Decisions & Commitments' },
  { key: 'radar', label: 'Watched', title: 'Milestone 6 days away, 4 tasks open', body: 'Project Radar keeps an eye on the new plan and says why when something may slip, with the facts behind it.', href: '/features/project-radar', link: 'Project Radar' },
];
export function WorkTrail() {
  const [step, setStep] = useState(0);
  const current = trailSteps[step];
  return (
    <div className="site-trail">
      <ol className="site-trail-steps" aria-label="One request through AVEN.">{trailSteps.map((item, i) => (
        <li key={item.key}><button type="button" aria-pressed={i === step} className={i < step ? 'is-past' : undefined} onClick={() => setStep(i)}><span aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>{item.label}</button></li>
      ))}</ol>
      <div className="site-demo site-trail-card" aria-live="polite">
        <p className="site-cap-label">{current.label}</p>
        <h3 className="site-cap-title">{current.title}</h3>
        <p className="site-cap-text">{current.body}</p>
        <div className="site-demo-controls">
          {step < trailSteps.length - 1 ? <button type="button" className="site-mini-btn" onClick={() => setStep(step + 1)}>Next: {trailSteps[step + 1].label.toLowerCase()}</button> : <button type="button" className="site-mini-btn is-quiet" onClick={() => setStep(0)}>Start again</button>}
          <Link className="site-arrow-link" href={current.href}>{current.link}</Link>
        </div>
      </div>
    </div>
  );
}
