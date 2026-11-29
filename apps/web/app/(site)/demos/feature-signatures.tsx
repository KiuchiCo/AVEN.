/**
 * One signature visual per feature page that has one: a still, server-rendered piece that shows the single idea that page is about.
 * Static markup only (no client JavaScript). Every field, status and limit shown here exists in AVEN. (see site-content.ts); names are made up.
 */

/* Tasks: one task opened up, with every field a task really has. */
const statuses = ['To do', 'In progress', 'In review', 'Completed', 'Cancelled'];
const priorities = ['Low', 'Medium', 'High', 'Urgent'];
export function TaskAnatomy() {
  return (
    <div className="site-sig site-sig-anatomy">
      <div className="site-sig-head">
        <p className="site-kicker">One task, opened up</p>
        <h2 className="site-statement">Everything about the work, <em>on the work</em>.</h2>
      </div>
      <figure className="site-anat" aria-label="Example task: Prepare press kit">
        <header><span className="site-anat-check" aria-hidden="true" /><strong>Prepare press kit</strong><span className="site-anat-project">Autumn launch</span></header>
        <dl>
          <div><dt>Status</dt><dd><span className="site-anat-status is-1">In progress</span></dd></div>
          <div><dt>Priority</dt><dd><span className="site-pill">High</span></dd></div>
          <div><dt>Assignee</dt><dd><b className="site-anat-avatar" aria-hidden="true">S</b>Sam</dd></div>
          <div><dt>Dates</dt><dd>Mon 9 → Thu 12 March</dd></div>
          <div><dt>Labels</dt><dd><span className="site-anat-label">launch</span><span className="site-anat-label">press</span></dd></div>
          <div><dt>Depends on</dt><dd>Finalise launch announcement</dd></div>
        </dl>
        <div className="site-anat-sub">
          <p>Checklist <span>2 of 4</span></p>
          <ul>
            <li className="is-done">Product photos</li><li className="is-done">Founder quote</li><li>Fact sheet</li><li>Embargo note</li>
          </ul>
        </div>
        <footer><span>3 comments · @Ana mentioned you</span><span>Repeats: no</span></footer>
      </figure>
      <div className="site-anat-legend">
        <div><p className="site-cap-label">Statuses</p><ul>{statuses.map((s, i) => <li key={s} className={`site-anat-status is-${i}`}>{s}</li>)}</ul></div>
        <div><p className="site-cap-label">Priorities</p><ul>{priorities.map((p) => <li key={p} className={p === 'High' || p === 'Urgent' ? 'site-pill' : 'site-pill is-calm'}>{p}</li>)}</ul></div>
      </div>
    </div>
  );
}

/* Databases: the property types and the seven views, as the columns of a table. */
const props = [['Aa', 'Text'], ['#', 'Number'], ['☐', 'Checkbox'], ['◷', 'Date'], ['◉', 'Status'], ['↗', 'Relation'], ['ƒ', 'Formula'], ['Σ', 'Rollup']];
export function SchemaStrip() {
  return (
    <div className="site-sig site-schema">
      <div className="site-schema-cols" role="list" aria-label="Property types">
        {props.map(([glyph, name]) => <span key={name} role="listitem"><i aria-hidden="true">{glyph}</i>{name}</span>)}
      </div>
      <p className="site-schema-views"><span className="site-kicker">Seven views of the same records</span>
        {['Table', 'List', 'Board', 'Gallery', 'Calendar', 'Timeline', 'Chart'].map((view, i) => <em key={view}>{view}{i < 6 ? <b aria-hidden="true">·</b> : null}</em>)}
      </p>
    </div>
  );
}

/* Knowledge Confidence: the statuses an item moves through, and how often it is checked. */
export function ConfidenceScale() {
  return (
    <div className="site-sig site-conf">
      <ol className="site-conf-track" aria-label="Review status">
        <li className="is-current"><b>Current</b><span>Confirmed within its schedule</span></li>
        <li className="is-soon"><b>Review due soon</b><span>Its date is coming up</span></li>
        <li className="is-overdue"><b>Review overdue</b><span>Past its date, or flagged</span></li>
        <li className="is-replaced"><b>Replaced</b><span>Kept, pointing to the newer item</span></li>
      </ol>
      <div className="site-conf-cadence">
        <p className="site-kicker">Checked every</p>
        <ul aria-label="Review schedules in days">{[30, 60, 90, 180, 365].map((days) => <li key={days}><strong>{days}</strong><span>days</span></li>)}</ul>
        <p className="site-body">Or not scheduled at all, and simply marked <em>not reviewed</em>.</p>
      </div>
    </div>
  );
}

/* Work Offline: what keeps going without a connection, and what waits for one. */
export function OfflineLedger() {
  return (
    <div className="site-sig site-ledger2">
      <div>
        <p className="site-kicker">Keeps working offline</p>
        <ul className="site-ledger2-keep">
          <li><strong>Tasks</strong><span>Edits are queued and sent on reconnect. If a teammate changed the same field, you choose.</span></li>
          <li><strong>Documents</strong><span>Keep writing in an open document, or start a new one.</span></li>
          <li><strong>Capture</strong><span>Sent once with its own key, so a retry never makes a second copy.</span></li>
        </ul>
      </div>
      <div>
        <p className="site-kicker">Waits for a connection</p>
        <ul className="site-ledger2-wait">{['Projects', 'Calendar', 'Messages', 'Files', 'Decisions', 'Meetings', 'Automations', 'AVEN Intelligence'].map((name) => <li key={name}>{name}</li>)}</ul>
        <p className="site-body">The app says so, instead of failing quietly.</p>
      </div>
    </div>
  );
}

/* AI Actions & Approvals: what AI may propose, and what it can never do. */
export function ApprovalBounds() {
  return (
    <div className="site-sig site-bounds">
      <div>
        <p className="site-kicker">May propose, for you to approve</p>
        <ul className="site-bounds-yes"><li>Create a task</li><li>Create a document</li><li>Create an event</li><li>Change a task’s status, priority or due date</li></ul>
      </div>
      <div>
        <p className="site-kicker">Can never</p>
        <ul className="site-bounds-no"><li>Share</li><li>Send</li><li>Delete</li><li>Change permissions</li></ul>
        <p className="site-body">And a proposal never goes beyond the approving person’s own access.</p>
      </div>
    </div>
  );
}

/* AVEN Intelligence: the specialist agents, by name. */
export function AgentRoster() {
  return (
    <div className="site-sig site-agents">
      <p className="site-kicker">Specialist agents</p>
      <ul>{['Project Manager', 'Research Analyst', 'Writing Assistant', 'Study Coach'].map((name) => <li key={name}>{name}</li>)}<li className="is-yours">and the ones you define</li></ul>
      <p className="site-body">On plans with AI agents. Every agent works inside your own permissions.</p>
    </div>
  );
}

/* Project Radar: one warning, with what is true kept apart from what it might mean. */
export function RadarFacts() {
  return (
    <figure className="site-sig site-radar" aria-label="Example warning: Book the venue is overdue and holding up other work">
      <p className="site-radar-title"><span className="site-pill">Warning</span> “Book the venue” is overdue and holding up other work</p>
      <div className="site-radar-cols">
        <div><p className="site-kicker">What is true</p><ul><li>Due 3 days ago, still in progress.</li><li>2 open tasks depend on it.</li></ul></div>
        <div><p className="site-kicker">What it might mean</p><p className="site-radar-estimate">Work that depends on it is likely to slip unless it moves.</p></div>
      </div>
      <figcaption>Rule: an open task past its due date that other open tasks depend on. <span>Next: open the delayed task.</span></figcaption>
    </figure>
  );
}

/* Project Radar hero: the warning in front, the project's other warnings stacked behind it. */
export function RadarStack() {
  return (
    <div className="site-radar-stack">
      <p className="site-radar-ghost is-back"><span className="site-pill is-calm">Warning</span> “Print the programme” is blocked and has no owner</p>
      <p className="site-radar-ghost"><span className="site-pill is-calm">Warning</span> Milestone “Concepts presented” is 6 days away with work still open</p>
      <RadarFacts />
    </div>
  );
}

/* Meetings to Action hero: one meeting, before, during and after. */
const meetingStops = [
  { when: 'Before', time: '09:45', title: 'Prepare', body: 'A suggested agenda from the linked project: what is due, what is blocked, open decisions. Keep what is useful.' },
  { when: 'During', time: '10:00', title: 'Take notes', body: 'Typed during the meeting or pasted afterwards, transcript included. AVEN. never records or joins a call.' },
  { when: 'After', time: '10:45', title: 'Review', body: 'Actions and decisions become proposals. Create, link or dismiss each one; nothing is created until you choose.' },
];
export function MeetingTimeline() {
  return (
    <div className="site-mtl">
      <p className="site-mtl-event"><b aria-hidden="true" /> Launch review · Tuesday 10:00 · Autumn launch</p>
      <ol>{meetingStops.map((stop) => (
        <li key={stop.when}><span className="site-mtl-time">{stop.time}</span><strong>{stop.when}</strong><h2 className="site-h3">{stop.title}</h2><p className="site-body">{stop.body}</p></li>
      ))}</ol>
    </div>
  );
}

/* Decisions & Commitments hero: one decision as a line in the register, with its status track. */
export function DecisionRegister() {
  return (
    <figure className="site-register" aria-label="Example decision: Launch on 24 October">
      <dl>
        <div className="is-title"><dt>Decision</dt><dd>Launch on 24 October</dd></div>
        <div><dt>Owner</dt><dd>Priya</dd></div>
        <div><dt>Decided by</dt><dd>Launch team · 3 Oct</dd></div>
        <div><dt>Review on</dt><dd>1 November</dd></div>
        <div><dt>Linked work</dt><dd>1 project · 2 tasks · 1 document</dd></div>
      </dl>
      <div className="site-register-foot">
        <p><b>Why</b> The venue moved our booking; the following week keeps the press slot.</p>
        <ol aria-label="Status">{['Proposed', 'Active', 'Superseded', 'Retired'].map((status) => <li key={status} className={status === 'Active' ? 'is-on' : undefined} aria-current={status === 'Active' ? 'step' : undefined}>{status}</li>)}</ol>
      </div>
    </figure>
  );
}
