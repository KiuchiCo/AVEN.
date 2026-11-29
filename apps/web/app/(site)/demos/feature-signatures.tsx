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

/* Documents: a typeset page, with the blocks it is built from named in the margin. */
export function DocPaper() {
  return (
    <div className="site-sig site-paper-wrap">
      <figure className="site-paper" aria-label="Example document: Autumn launch plan">
        <aside className="site-paper-outline" aria-label="Outline">
          <p>Outline</p>
          <ol><li className="is-on">Overview</li><li>Timeline</li><li>Open questions</li></ol>
        </aside>
        <article>
          <p className="site-paper-meta"><span className="site-doc-presence" aria-hidden="true">S</span> Sam is here · All changes saved</p>
          <h2 className="site-paper-title">Autumn launch plan</h2>
          <div className="site-paper-block" data-kind="Text"><p>We launch to existing customers first, then to the press a week later, so the people who use AVEN. hear it from us.</p></div>
          <div className="site-paper-block" data-kind="Callout"><p className="site-paper-callout">Decision: the public launch moves to the 17th.</p></div>
          <div className="site-paper-block" data-kind="To-do">
            <ul className="site-paper-todo"><li className="is-done">Approve the press kit</li><li>Brief the support team</li></ul>
          </div>
          <div className="site-paper-block" data-kind="Table">
            <table className="site-paper-table"><thead><tr><th scope="col">Channel</th><th scope="col">Date</th><th scope="col">Owner</th></tr></thead><tbody><tr><td>Customers</td><td>10 Oct</td><td>Mayu</td></tr><tr><td>Press</td><td>17 Oct</td><td>Sam</td></tr></tbody></table>
          </div>
          <div className="site-paper-block" data-kind="Quote"><blockquote>“Customers hear it from us first.”</blockquote></div>
        </article>
        <aside className="site-paper-comment" aria-label="Comment">
          <p><b>Ana</b> on “a week later”</p>
          <p>Can we confirm the press date with Sam before Friday?</p>
        </aside>
      </figure>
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
