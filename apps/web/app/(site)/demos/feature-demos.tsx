'use client';

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';

/**
 * One small, hands-on visualisation per feature page. Each shows how that part of AVEN. really behaves, with made-up demo content.
 * Nothing is sent anywhere or saved; every demo says so on screen.
 */
const Note = ({ children = 'Demo, nothing is saved' }: { children?: string }) => <p className="site-demo-note">{children}</p>;
const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* Projects: dependencies move the plan. */
export function ProjectTimeline() {
  const [design, setDesign] = useState(4);
  const [researchDone, setResearchDone] = useState(false);
  const bars = [
    { name: 'Research', start: 0, length: 3, ready: !researchDone, done: researchDone },
    { name: 'Design', start: 3, length: design, ready: researchDone, done: false },
    { name: 'Build', start: 3 + design, length: 5, ready: false, done: false },
  ];
  const launch = 3 + design + 5;
  return (
    <div className="site-demo">
      <div className="site-timeline" role="img" aria-label={`Timeline: Research 3 days, Design ${design} days, Build 5 days, launch on day ${launch}`}>
        <div className="site-timeline-scale" aria-hidden="true">{Array.from({ length: 21 }, (_, i) => <span key={i}>{i % 5 === 0 ? `Day ${i}` : ''}</span>)}</div>
        {bars.map((bar) => (
          <div key={bar.name} className="site-timeline-row">
            <span className="site-timeline-name">{bar.name}{bar.done ? ' ✓' : bar.ready ? <em> ready to start</em> : null}</span>
            <span className="site-timeline-track"><b className={bar.done ? 'is-done' : bar.ready ? 'is-ready' : undefined} style={{ left: `${(bar.start / 20) * 100}%`, width: `${(bar.length / 20) * 100}%` }} /></span>
          </div>
        ))}
        <div className="site-timeline-row"><span className="site-timeline-name">Launch</span><span className="site-timeline-track"><i className="site-milestone" style={{ left: `${(launch / 20) * 100}%` }} /></span></div>
      </div>
      <div className="site-demo-controls">
        <label htmlFor="design-days">Design takes {design} days</label>
        <input id="design-days" type="range" min={2} max={10} value={design} onChange={(event) => setDesign(Number(event.target.value))} />
        <button type="button" className="site-mini-btn is-quiet" onClick={() => setResearchDone(!researchDone)}>{researchDone ? 'Reopen research' : 'Complete research'}</button>
      </div>
      <p className="site-demo-status" aria-live="polite">Launch lands on day {launch}. {researchDone ? 'Design is unblocked and ready to start.' : 'Design waits for research.'}</p>
      <Note />
    </div>
  );
}

/* Calendar: pick an event up, put it down on another day, undo. */
const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
export function CalendarDemo() {
  const [events, setEvents] = useState([{ id: 1, title: 'Design critique', day: 1, time: '2:00 PM' }, { id: 2, title: 'Launch review', day: 0, time: '10:00 AM' }, { id: 3, title: 'Customer interview', day: 2, time: '11:00 AM' }]);
  const [held, setHeld] = useState<number | null>(null);
  const [undo, setUndo] = useState<{ id: number; day: number } | null>(null);
  const drop = (day: number) => {
    if (held === null) return;
    const event = events.find((item) => item.id === held)!;
    setUndo({ id: held, day: event.day });
    setEvents((list) => list.map((item) => (item.id === held ? { ...item, day } : item))); setHeld(null);
  };
  return (
    <div className="site-demo">
      <p className="site-demo-status">{held === null ? 'Choose an event, then the day to move it to.' : `Moving “${events.find((item) => item.id === held)!.title}”: choose a day.`}</p>
      <div className="site-cal-demo">
        {days.map((name, day) => (
          <div key={name} className={`site-cal-day${held !== null ? ' is-target' : ''}`}>
            {/* The day's button fills the whole box under its events, so clicking anywhere in the day moves the event there. */}
            <button type="button" className="site-cal-dayname" disabled={held === null} onClick={() => drop(day)}>{name}{held !== null ? <span className="site-trap">: move here</span> : null}</button>
            {events.filter((item) => item.day === day).map((item) => (
              <button key={item.id} type="button" className={`site-cal-event${held === item.id ? ' is-held' : ''}`} aria-pressed={held === item.id} onClick={() => setHeld(held === item.id ? null : item.id)}>
                <small>{item.time}</small>{item.title}
              </button>
            ))}
          </div>
        ))}
      </div>
      <div className="site-demo-status" aria-live="polite">{undo ? <>Moved. In AVEN. this also updates connected Google or Outlook calendars. <button type="button" className="site-mini-btn is-quiet" onClick={() => { setEvents((list) => list.map((item) => (item.id === undo.id ? { ...item, day: undo.day } : item))); setUndo(null); }}>Undo</button></> : null}</div>
      <Note />
    </div>
  );
}

/* Documents: type / for a block; a teammate is writing too. */
const blockKinds = [{ kind: 'h', label: 'Heading', text: 'Launch checklist' }, { kind: 'todo', label: 'To-do', text: 'Approve the press kit' }, { kind: 'callout', label: 'Callout', text: 'Decision: launch moves to the 17th.' }, { kind: 'quote', label: 'Quote', text: '“Customers hear it from us first.”' }];
export function DocumentDemo() {
  const [blocks, setBlocks] = useState([{ kind: 'p', text: 'We launch to existing customers first, then to the press a week later.' }]);
  const [draft, setDraft] = useState('');
  const [saved, setSaved] = useState(true);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const add = (kind: string, text: string) => {
    setBlocks((list) => [...list, { kind, text }]); setDraft(''); setSaved(false);
    window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setSaved(true), reduced() ? 0 : 700);
  };
  const slash = draft.startsWith('/');
  const options = blockKinds.filter((item) => item.label.toLowerCase().startsWith(draft.slice(1).toLowerCase()));
  return (
    <div className="site-demo site-doc-demo">
      <header><strong>Autumn launch plan</strong><span aria-live="polite">{saved ? 'All changes saved' : 'Saving…'}</span><span className="site-doc-presence" title="Sam is here">S</span></header>
      <div className="site-doc-blocks">
        {blocks.map((block, i) => <p key={i} className={`site-doc-block is-${block.kind}`}>{block.kind === 'todo' ? '☐ ' : ''}{block.text}{i === 0 ? <span className="site-doc-caret" aria-hidden="true">Sam</span> : null}</p>)}
      </div>
      <div className="site-doc-input">
        <label className="site-trap" htmlFor="doc-demo">Write in the demo document; type / for blocks</label>
        <input id="doc-demo" value={draft} placeholder="Type / for blocks, or write and press Enter" onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => { if (event.key === 'Enter' && draft.trim()) { event.preventDefault(); if (slash) { if (options[0]) add(options[0].kind, options[0].text); } else add('p', draft.trim()); } }} />
        {slash ? <ul className="site-doc-menu" role="listbox" aria-label="Blocks">{options.map((item) => <li key={item.kind}><button type="button" onClick={() => add(item.kind, item.text)}>{item.label}</button></li>)}{options.length ? null : <li className="site-demo-status">No block called that</li>}</ul> : null}
      </div>
      <Note />
    </div>
  );
}

/* Databases: one set of records, four ways to look at it. */
const records = [{ name: 'Northwind', owner: 'Mayu', stage: 'Lead', value: 12 }, { name: 'Harbour & Co', owner: 'Sam', stage: 'Proposal', value: 28 }, { name: 'Lumen Studio', owner: 'Mayu', stage: 'Won', value: 40 }, { name: 'Field Notes', owner: 'Ana', stage: 'Proposal', value: 18 }, { name: 'Orbit Labs', owner: 'Sam', stage: 'Lead', value: 9 }, { name: 'Kettle', owner: 'Ana', stage: 'Won', value: 22 }];
const stages = ['Lead', 'Proposal', 'Won'];
export function DatabaseDemo() {
  const [view, setView] = useState<'Table' | 'Board' | 'Gallery' | 'Chart'>('Table');
  const [owner, setOwner] = useState('Everyone');
  const shown = records.filter((record) => owner === 'Everyone' || record.owner === owner);
  return (
    <div className="site-demo">
      <div className="site-db-toolbar">
        <div className="site-seg" role="group" aria-label="View">{(['Table', 'Board', 'Gallery', 'Chart'] as const).map((name) => <button key={name} type="button" aria-pressed={view === name} onClick={() => setView(name)}>{name}</button>)}</div>
        <div className="site-owners">
          <span className="site-owners-label" aria-hidden="true">{owner}</span>
          <div className="site-owners-stack" role="radiogroup" aria-label="Filter by owner">
            {['Everyone', 'Mayu', 'Sam', 'Ana'].map((name) => (
              <button key={name} type="button" role="radio" aria-checked={owner === name} aria-label={name} title={name} className={`is-${name.toLowerCase()}`} onClick={() => setOwner(name)}>{name === 'Everyone' ? '∗' : name[0]}</button>
            ))}
          </div>
        </div>
      </div>
      <div className="site-db-view" aria-live="polite">
        {view === 'Table' ? <table className="site-db-table"><thead><tr><th scope="col">Client</th><th scope="col">Owner</th><th scope="col">Stage</th><th scope="col">Value</th></tr></thead><tbody>{shown.map((r) => <tr key={r.name}><th scope="row">{r.name}</th><td>{r.owner}</td><td><span className="site-pill is-calm">{r.stage}</span></td><td>A${r.value}k</td></tr>)}</tbody></table> : null}
        {view === 'Board' ? <div className="site-db-board">{stages.map((stage) => <div key={stage}><h4>{stage}</h4>{shown.filter((r) => r.stage === stage).map((r) => <p key={r.name}>{r.name}<small>{r.owner}</small></p>)}</div>)}</div> : null}
        {view === 'Gallery' ? <div className="site-db-gallery">{shown.map((r) => <div key={r.name}><b aria-hidden="true">{r.name[0]}</b><strong>{r.name}</strong><small>{r.stage} · A${r.value}k</small></div>)}</div> : null}
        {view === 'Chart' ? <div className="site-db-chart">{stages.map((stage) => { const total = shown.filter((r) => r.stage === stage).reduce((sum, r) => sum + r.value, 0); return <div key={stage}><span style={{ height: `${Math.max(4, total * 1.6)}px` }} /><small>{stage}<br />A${total}k</small></div>; })}</div> : null}
      </div>
      <Note>Same six records in every view. Demo, nothing is saved</Note>
    </div>
  );
}

/* Whiteboards: drag notes around; the task card is live. */
const noteColours = ['#efe6f5', '#dcebf3', '#f9dcc4', '#e3ecdc', '#f4e7b8', '#f2dcd2', '#e6e1f7', '#d9efe8'];
const noteIdeas = ['New idea', 'Customer quote', 'Open question', 'Next step', 'Risk', 'Follow-up', 'Big idea', 'Parking lot'];
const noteSpots = [{ x: 30, y: 8 }, { x: 4, y: 50 }, { x: 52, y: 30 }, { x: 22, y: 34 }, { x: 74, y: 44 }, { x: 46, y: 62 }, { x: 12, y: 70 }, { x: 60, y: 4 }];
export function WhiteboardDemo() {
  const [notes, setNotes] = useState([{ id: 1, text: 'Hero story', x: 6, y: 10, c: '#f4e7b8' }, { id: 2, text: 'Press list', x: 38, y: 48, c: '#e3ecdc' }, { id: 3, text: 'Launch FAQ', x: 66, y: 12, c: '#f2dcd2' }]);
  const [status, setStatus] = useState(0);
  const board = useRef<HTMLDivElement>(null);
  const statuses = ['To do', 'In progress', 'Done'];
  const drag = (id: number) => (down: ReactPointerEvent<HTMLButtonElement>) => {
    const box = board.current!.getBoundingClientRect(); const target = down.currentTarget; target.setPointerCapture(down.pointerId);
    const move = (event: PointerEvent) => setNotes((list) => list.map((note) => (note.id === id ? { ...note, x: Math.min(78, Math.max(0, ((event.clientX - box.left) / box.width) * 100 - 10)), y: Math.min(78, Math.max(0, ((event.clientY - box.top) / box.height) * 100 - 8)) } : note)));
    const up = () => { target.removeEventListener('pointermove', move); target.removeEventListener('pointerup', up); };
    target.addEventListener('pointermove', move); target.addEventListener('pointerup', up);
  };
  const nudge = (id: number) => (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = { ArrowLeft: [-4, 0], ArrowRight: [4, 0], ArrowUp: [0, -4], ArrowDown: [0, 4] }[event.key];
    if (!step) return; event.preventDefault();
    setNotes((list) => list.map((note) => (note.id === id ? { ...note, x: Math.min(78, Math.max(0, note.x + step[0])), y: Math.min(78, Math.max(0, note.y + step[1])) } : note)));
  };
  return (
    <div className="site-demo">
      <div className="site-wb" ref={board}>
        {notes.map((note) => <button key={note.id} type="button" className="site-wb-note" style={{ left: `${note.x}%`, top: `${note.y}%`, background: note.c }} onPointerDown={drag(note.id)} onKeyDown={nudge(note.id)} aria-label={`${note.text}: drag, or use the arrow keys to move`}>{note.text}</button>)}
        <button type="button" className="site-wb-card" onClick={() => setStatus((status + 1) % 3)}>
          <small>Linked task</small><strong>Prepare press kit</strong><span className={`site-pill${status === 2 ? ' is-calm' : ''}`}>{statuses[status]}</span><span className="site-trap">: change status</span>
        </button>
        <button type="button" className="site-mini-btn site-wb-add" onClick={() => setNotes((list) => {
          // Each new note takes the next colour and the next free spot, so new ideas never pile up in one place or one colour.
          const n = list.length - 3;
          return [...list, { id: Date.now(), text: noteIdeas[n % noteIdeas.length], ...noteSpots[n % noteSpots.length], c: noteColours[n % noteColours.length] }];
        })}>+ Sticky note</button>
      </div>
      <p className="site-demo-status">Drag the notes. Click the task card to change its status: on a real board it is the actual task, always up to date.</p>
      <Note />
    </div>
  );
}

/* Knowledge: ask in your own words; results are ranked by meaning, not matching words. */
const entries = [{ title: 'Returning a customer’s payment', tag: 'Finance' }, { title: 'Who signs off on spending', tag: 'Finance' }, { title: 'Brand voice and tone', tag: 'Marketing' }, { title: 'Setting up a new starter’s laptop', tag: 'IT' }, { title: 'Press contacts and embargoes', tag: 'Marketing' }];
const questions = [
  { q: 'How do refunds work?', scores: [0.94, 0.41, 0.08, 0.05, 0.12] },
  { q: 'Who approves a budget?', scores: [0.33, 0.91, 0.06, 0.09, 0.1] },
  { q: 'What do I do on someone’s first day?', scores: [0.04, 0.12, 0.18, 0.88, 0.07] },
];
export function KnowledgeDemo() {
  const [asked, setAsked] = useState<number | null>(null);
  const scores = asked === null ? entries.map(() => 0) : questions[asked].scores;
  const order = entries.map((entry, i) => ({ ...entry, score: scores[i] })).sort((a, b) => b.score - a.score);
  return (
    <div className="site-demo">
      <div className="site-ai-prompts" role="group" aria-label="Ask the Knowledge Hub">{questions.map((item, i) => <button key={item.q} type="button" aria-pressed={asked === i} onClick={() => setAsked(i)}>{item.q}</button>)}</div>
      <ol className="site-kb" aria-live="polite">
        {order.map((entry) => <li key={entry.title} className={asked !== null && entry.score > 0.8 ? 'is-top' : undefined}><span><strong>{entry.title}</strong><small>{entry.tag}</small></span><i aria-hidden="true"><b style={{ width: `${entry.score * 100}%` }} /></i></li>)}
      </ol>
      <p className="site-demo-status">{asked === null ? 'Ask a question: none of them share words with the right answer.' : `Best match: “${order[0].title}”, found by meaning. AVEN Intelligence cites it when it answers.`}</p>
      <Note>Example relevance, nothing is searched or saved</Note>
    </div>
  );
}

/* Files: read a file locally to show what AVEN. extracts. It never leaves the browser. */
export function FilesDemo() {
  const [file, setFile] = useState<{ name: string; size: number; words: number | null } | null>(null);
  const [progress, setProgress] = useState(0);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((id) => window.clearInterval(id)), []);
  const take = async (picked: File) => {
    const words = /^text\/|\.(txt|md|csv)$/i.test(picked.type || picked.name) ? (await picked.text()).split(/\s+/).filter(Boolean).length : null;
    setFile({ name: picked.name, size: picked.size, words }); setProgress(reduced() ? 100 : 0);
    timers.current.forEach((id) => window.clearInterval(id));
    timers.current = [window.setInterval(() => setProgress((value) => Math.min(100, value + 9)), 60)];
  };
  const used = 1.2 + (file ? file.size / 1024 ** 3 : 0);
  return (
    <div className="site-demo">
      <label className="site-drop">
        <input type="file" className="site-trap" onChange={(event) => { const picked = event.target.files?.[0]; if (picked) void take(picked); }} />
        <strong>Choose a file to try</strong><span>It is read here in your browser only, never uploaded.</span>
      </label>
      {file ? (
        <div className="site-file-row" aria-live="polite">
          <strong>{file.name}</strong><small>{(file.size / 1024).toFixed(1)} KB</small>
          <i aria-hidden="true"><b style={{ width: `${progress}%` }} /></i>
          <span>{progress < 100 ? 'Uploading…' : file.words !== null ? `Text read: ${file.words.toLocaleString('en-AU')} words, now searchable.` : 'In AVEN., text from Word, PowerPoint, Excel and PDF files (scanned ones too) is read on upload.'}</span>
        </div>
      ) : null}
      <div className="site-board-meter" style={{ color: 'var(--s-muted)' }}><span aria-hidden="true" style={{ background: 'var(--s-sand)' }}><b style={{ width: `${(used / 5) * 100}%` }} /></span>{used.toFixed(2)} GB of 5 GB (Plus)</div>
      <Note />
    </div>
  );
}

/* Messages: a channel that answers. */
export function MessagesDemo() {
  const [messages, setMessages] = useState([{ who: 'Sam', text: 'Press kit draft is in the launch folder.', reactions: { '👍': 2 } as Record<string, number> }, { who: 'Ana', text: 'Can we move the critique to Thursday?', reactions: {} as Record<string, number> }]);
  const [draft, setDraft] = useState('');
  const [typing, setTyping] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const send = () => {
    if (!draft.trim()) return;
    setMessages((list) => [...list, { who: 'You', text: draft.trim(), reactions: {} }]); setDraft(''); setTyping(true);
    timer.current = window.setTimeout(() => { setTyping(false); setMessages((list) => [...list.slice(0, -1), { ...list[list.length - 1], reactions: { '🎉': 1 } }, { who: 'Sam', text: 'Done. Thanks!', reactions: {} }]); }, reduced() ? 0 : 1200);
  };
  const react = (i: number, emoji: string) => setMessages((list) => list.map((message, j) => (j === i ? { ...message, reactions: { ...message.reactions, [emoji]: (message.reactions[emoji] ?? 0) + 1 } } : message)));
  return (
    <div className="site-demo site-chat">
      <header><strong># launch</strong><span>3 members</span></header>
      <ol aria-live="polite">
        {messages.map((message, i) => (
          <li key={i} className={message.who === 'You' ? 'is-you' : undefined}>
            <b aria-hidden="true">{message.who[0]}</b>
            <div><strong>{message.who}</strong><p>{message.text}</p>
              <span className="site-chat-reactions">{Object.entries(message.reactions).map(([emoji, n]) => <button key={emoji} type="button" onClick={() => react(i, emoji)} aria-label={`${emoji} ${n}, react`}>{emoji} {n}</button>)}<button type="button" onClick={() => react(i, '👍')} aria-label="React with thumbs up">＋</button></span>
            </div>
          </li>
        ))}
        {typing ? <li className="site-chat-typing">Sam is typing…</li> : null}
      </ol>
      <form onSubmit={(event) => { event.preventDefault(); send(); }}>
        <label className="site-trap" htmlFor="chat-demo">Message #launch</label>
        <input id="chat-demo" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Message #launch" />
        <button type="submit" className="site-mini-btn">Send</button>
      </form>
      <Note>Demo channel, messages are not sent</Note>
    </div>
  );
}

/* Analytics: completed work over time, explorable. */
const created = [4, 6, 3, 7, 5, 2, 1, 6, 8, 5, 7, 4, 3, 2];
const completed = [2, 4, 4, 5, 6, 1, 0, 4, 7, 6, 6, 5, 2, 1];
export function AnalyticsDemo() {
  const [range, setRange] = useState<7 | 14>(7);
  const [focus, setFocus] = useState<number | null>(null);
  const from = 14 - range;
  const max = 8;
  const sum = (list: number[]) => list.slice(from).reduce((a, b) => a + b, 0);
  return (
    <div className="site-demo">
      <div className="site-demo-controls"><div className="site-seg site-an-range" role="group" aria-label="Range">{([7, 14] as const).map((n) => <button key={n} type="button" aria-pressed={range === n} onClick={() => setRange(n)}>Last {n} days</button>)}</div></div>
      <div className="site-an-totals"><p><strong>{sum(created)}</strong>created</p><p><strong>{sum(completed)}</strong>completed</p><p><strong>{Math.round((sum(completed) / sum(created)) * 100)}%</strong>completion</p></div>
      <div className="site-an-chart" role="group" aria-label="Tasks created and completed each day">
        {created.slice(from).map((value, i) => {
          const day = from + i;
          return (
            <button key={day} type="button" className={focus === day ? 'is-on' : undefined} onMouseEnter={() => setFocus(day)} onFocus={() => setFocus(day)} onMouseLeave={() => setFocus(null)} aria-label={`Day ${day + 1}: ${value} created, ${completed[day]} completed`}>
              <span style={{ height: `${(value / max) * 100}%` }} /><span className="is-done" style={{ height: `${(completed[day] / max) * 100}%` }} />
            </button>
          );
        })}
      </div>
      <p className="site-demo-status" aria-live="polite">{focus === null ? 'Point at a day to see its numbers.' : `Day ${focus + 1}: ${created[focus]} created, ${completed[focus]} completed.`}</p>
      <Note>Example numbers. Real analytics come from your own tasks</Note>
    </div>
  );
}

/* Workspaces: what each role may do (from the API's actual checks). */
const roles = ['Owner', 'Administrator', 'Manager', 'Member', 'Guest'] as const;
const abilities: { label: string; who: (typeof roles)[number][] }[] = [
  { label: 'Read the workspace', who: ['Owner', 'Administrator', 'Manager', 'Member', 'Guest'] },
  { label: 'Create and edit tasks and documents', who: ['Owner', 'Administrator', 'Manager', 'Member'] },
  { label: 'Create projects, automations and share links*', who: ['Owner', 'Administrator', 'Manager', 'Member'] },
  { label: 'Invite people and manage invitations', who: ['Owner', 'Administrator'] },
  { label: 'Connect calendars and view the audit log', who: ['Owner', 'Administrator'] },
  { label: 'Manage billing and the plan', who: ['Owner'] },
];
export function RolesDemo() {
  const [role, setRole] = useState<(typeof roles)[number]>('Member');
  return (
    <div className="site-demo">
      <div className="site-seg" role="radiogroup" aria-label="Role">{roles.map((name) => <button key={name} type="button" role="radio" aria-checked={role === name} onClick={() => setRole(name)}>{name}</button>)}</div>
      <ul className="site-roles" aria-live="polite">{abilities.map((item) => { const yes = item.who.includes(role); return <li key={item.label} className={yes ? 'is-yes' : undefined}><b aria-hidden="true">{yes ? '✓' : '—'}</b>{item.label}<span className="site-trap">{yes ? ': allowed' : ': not allowed'}</span></li>; })}</ul>
      <p className="site-demo-status">* By default. On Business you can limit these three to managers or administrators. Every check runs on the server.</p>
    </div>
  );
}
