import type { IconName } from '../workspace/home-icons';

/**
 * Everything the public website says about the product, in one place. Every statement here describes code that exists in this repository
 * (apps/api and apps/web); when a feature changes, change its entry here too. Plan-gated items name the plan feature they depend on
 * (apps/api/src/billing/plans.ts).
 */
export type Feature = {
  slug: string;
  name: string;
  icon: IconName;
  group: 'Plan your work' | 'Write and store' | 'Find and remember' | 'Work with others';
  /** One line for menus and grids. */
  line: string;
  /** For the six parts most people use every day: a plain sentence for beginners, shown first on the homepage and in the Product menu. */
  everyday?: string;
  title: string;
  intro: string;
  capabilities: { title: string; body: string }[];
  details: string[];
  /** A real screenshot in /public/site/workspace, when one exists. */
  shot?: { src: string; alt: string };
  related: string[];
};

export const features: Feature[] = [
  {
    slug: 'tasks', name: 'Tasks', icon: 'tasks', group: 'Plan your work',
    everyday: 'Your to-do list, with dates and people.',
    line: 'Capture, plan and finish work: lists, boards and your own day.',
    title: 'Tasks that stay where the work is.',
    intro: 'Write a task the way you would say it, give it a date and a person, and it appears in the project, on the calendar and in My Tasks. Nothing to copy between tools.',
    capabilities: [
      { title: 'Quick to capture', body: 'Add a task from anywhere with one line. Status, priority, start and due dates, labels and an assignee are all one click away.' },
      { title: 'Views for every way of working', body: 'Switch between list, board and timeline, filter by status, priority, label or person, and save the views you use every week. Shared views help the whole team.' },
      { title: 'Break work down', body: 'Subtasks, checklists and dependencies between tasks. Repeating tasks come back on their own schedule.' },
      { title: 'Talk about it in place', body: 'Comment with @mentions, follow a task to hear about changes, and see every change in its activity history.' },
      { title: 'Plan in bulk', body: 'Select many tasks and reschedule, reassign or relabel them at once. Import and export tasks as CSV.' },
      { title: 'My Tasks', body: 'One board of everything assigned to you across the workspace, with quick filters to narrow it down.' },
    ],
    details: ['Statuses: to do, in progress, in review, completed and cancelled', 'Priorities: low, medium, high and urgent', 'Undo after completing a task by mistake', 'Works offline: changes made without a connection are kept and sent when you are back online'],
    shot: { src: '/site/workspace/tasks.jpg', alt: 'My Tasks in AVEN., with tasks grouped by when they are due' },
    related: ['projects', 'calendar', 'automations'],
  },
  {
    slug: 'projects', name: 'Projects', icon: 'layers', group: 'Plan your work',
    everyday: 'A bigger piece of work, like a group assignment or a client job.',
    line: 'Goals, milestones, timelines and the team behind them.',
    title: 'Every project, from first idea to done.',
    intro: 'A project in AVEN. holds its tasks, milestones, files, team and budget in one place, so anyone can open it and see where things stand.',
    capabilities: [
      { title: 'A home for each project', body: 'Overview, tasks, milestones, files, team and settings, each in its own tab. Choose who owns it, who works on it and who can see it.' },
      { title: 'Timeline and dependencies', body: 'See the plan as a timeline (Gantt), link tasks that depend on each other, and see what is ready to start next.' },
      { title: 'Start from a plan', body: 'More than fifty starter plans, each with its tasks, milestones, day offsets and dependencies ready to adjust. Save your own projects as templates.' },
      { title: 'Budgets', body: 'Keep a budget per project in Australian dollars next to the work it pays for.' },
    ],
    details: ['Progress from real task completion, not a number someone typed', 'Project files sit next to the tasks they belong to'],
    shot: { src: '/site/workspace/projects.jpg', alt: 'An AVEN. project overview with milestones and progress' },
    related: ['tasks', 'files', 'analytics', 'project-radar'],
  },
  {
    slug: 'project-radar', name: 'Project Radar', icon: 'alert', group: 'Plan your work',
    line: 'Early warning signs from your project data, each with its reasons.',
    title: 'See the warning signs earlier.',
    intro: 'Project Radar reads the project’s own tasks, dependencies and milestones and points out what may slip: overdue work that others are waiting on, blocked tasks with no owner, a milestone close at hand with a lot still open. Each warning shows the facts behind it and what you could do next.',
    capabilities: [
      { title: 'Facts first, estimates labelled', body: 'Every warning lists what is true (“3 linked tasks are still open”) separately from what that might mean (“the milestone may be at risk”), so you can judge it yourself.' },
      { title: 'Six clear rules', body: 'Overdue work holding up other work, blocked tasks without an owner, busy milestones, in-progress work that has gone quiet, heavy workloads and the recent pace against the target date.' },
      { title: 'The work behind it', body: 'Each warning names the rule it came from and links to the tasks and milestones it is about.' },
      { title: 'Suggested next steps', body: 'Open the delayed task, assign an owner, review the milestone or record a change of scope or date as a decision.' },
      { title: 'Quiet when it should be', body: 'Dismiss, snooze or mark a warning as understood. It stays away until the facts behind it change.' },
      { title: 'Honest about its limits', body: 'With too few tasks to judge, it says so instead of guessing. Signals AVEN. cannot measure yet are listed plainly.' },
    ],
    details: ['Uses only the project’s own data: no private calendars and no performance scores', 'Never changes any work by itself', 'Shown on each project’s overview, for people who can see that project', 'Not a prediction: it points out patterns worth a second look'],
    related: ['projects', 'tasks', 'decisions'],
  },
  {
    slug: 'calendar', name: 'Calendar', icon: 'calendar', group: 'Plan your work',
    everyday: 'Your events and due dates. It can sync with Google or Outlook.',
    line: 'Your events and deadlines, with Google and Outlook in sync.',
    title: 'One calendar for your time and your work.',
    intro: 'Meetings, deadlines and plans side by side. Connect Google Calendar or Outlook to bring your events in, and send AVEN. events back if you want.',
    capabilities: [
      { title: 'Day, week, month and agenda', body: 'Move between views in a click, with task deadlines shown alongside your events.' },
      { title: 'Drag to reschedule', body: 'Drag an event to another day or hour, or stretch it to change how long it lasts, then undo with one click if you change your mind. On a phone, change times in the event itself.' },
      { title: 'Repeating events', body: 'Daily, weekly or monthly series, changed together as one series.' },
      { title: 'Two-way sync, private by default', body: 'Connect Google Calendar or Microsoft Outlook. Your events come into AVEN. and keep updating, visible only to you unless you share that calendar with your workspace. Events made in AVEN. go back to it only if you turn that on.' },
    ],
    details: ['Times kept correct across time zones and daylight saving', 'Export your calendar as iCal for any other calendar app', 'If someone else changes an event while you edit it, you are told instead of their change being overwritten'],
    shot: { src: '/site/workspace/calendar.jpg', alt: 'The AVEN. calendar in week view' },
    related: ['tasks', 'integrations', 'intelligence', 'meetings'],
  },
  {
    slug: 'meetings', name: 'Meetings', icon: 'clock', group: 'Plan your work',
    line: 'Get ready for a meeting, then turn your notes into tasks.',
    title: 'Turn conversations into progress.',
    intro: 'Before a meeting, open it from your calendar and AVEN. gathers what you need: open tasks, upcoming deadlines, documents and decisions, each with the reason it was picked. Afterwards, AVEN. finds the jobs and decisions in your notes and suggests each one as a task or a decision. You accept, change or skip them one by one.',
    capabilities: [
      { title: 'Prepare in a minute', body: 'Choose an event and get a suggested agenda from the linked project: what is due, what is blocked, recent changes, open decisions and questions. Keep what is useful.' },
      { title: 'Notes in one place', body: 'Type your notes during the meeting or paste them, or a transcript, afterwards. AVEN. never records or joins a call.' },
      { title: 'Proposals, not surprises', body: 'Find the action items, decisions, open questions and risks in your notes, by simple patterns or with AVEN Intelligence. Each one is only a proposal.' },
      { title: 'Review each outcome', body: 'Edit the title, owner and due date, then create the task or decision, link it to an existing task, or dismiss it.' },
      { title: 'No duplicates by accident', body: 'Before a task is created, similar existing tasks are suggested so you can link to one instead.' },
      { title: 'Traceable', body: 'Tasks and decisions remember the meeting they came from, and the meeting keeps a history of what was created.' },
    ],
    details: ['Works from events in your AVEN. calendar, including synced ones', 'Guessed owners and dates are marked so you can check them', 'The AI option uses your workspace’s AI credits and follows its AI policy', 'Nothing is created until you choose to'],
    related: ['calendar', 'decisions', 'tasks'],
  },
  {
    slug: 'capture', name: 'Intake', icon: 'inbox', group: 'Plan your work',
    line: 'One intake for requests and ideas, routed when you decide.',
    title: 'Capture everything. Organise what matters.',
    intro: 'Intake is one place for incoming work: quick notes, requests and ideas, and requests from your client spaces. AVEN. suggests what each item is and where it belongs, with its reasons, and nothing moves until someone routes it.',
    capabilities: [
      { title: 'Capture in a line', body: 'Write it the way you would say it. Captured once, even if you press the button twice or your connection drops.' },
      { title: 'Suggestions with reasons', body: 'A suggested type, project, owner, priority and due date, each with why: “mentions @Priya”, “uses urgent wording”, “mentions a date”. Confidence is only as high as the signals found.' },
      { title: 'Spot duplicates', body: 'Similar tasks and earlier requests are shown before you route, so the same work is not done twice.' },
      { title: 'Route it your way', body: 'Make it a task, a proposed decision, or link it to work that already exists. Dismiss what is not needed and reopen it later if you change your mind.' },
      { title: 'Triage together', body: 'Assign items, filter by status or to what is yours, and search. Every step is kept in the item’s history.' },
      { title: 'Keeps the source', body: 'Each item remembers where it came from, and the task it becomes points back to it.' },
    ],
    details: ['Sources today: quick capture in AVEN. and requests from client spaces', 'Works offline: captures made without a connection are sent once when you reconnect', 'Guests cannot capture or triage', 'No email or browser-extension capture yet'],
    related: ['tasks', 'client-spaces', 'decisions'],
  },
  {
    slug: 'documents', name: 'Documents', icon: 'doc', group: 'Write and store',
    everyday: 'Notes, plans and reports you can write together.',
    line: 'Write together in rich, structured documents.',
    title: 'Documents that think in blocks.',
    intro: 'Headings, lists, to-dos, tables, images, callouts, code, equations and diagrams, arranged in blocks you can move, convert and link. Several people can write in the same document at once.',
    capabilities: [
      { title: 'Rich, structured writing', body: 'Type / to add any block. Format text, add tables with typed columns, embed images and files, and keep an outline of long documents.' },
      { title: 'Write together', body: 'See who is in a document, write in it at the same time, and leave comments on any passage.' },
      { title: 'Never lose a word', body: 'Every change is saved as you type, earlier versions can be restored, and documents keep working offline.' },
      { title: 'Share and export', body: 'Share a read-only link with anyone, with or without downloads, and export as PDF or Word.' },
    ],
    details: ['Document library with folders, favourites and recent documents', 'Synced blocks that show the same content in several documents', 'Writing help from AVEN Intelligence: rewrite, fix grammar, change the tone, summarise, expand or outline'],
    shot: { src: '/site/workspace/documents.jpg', alt: 'A document open in the AVEN. editor' },
    related: ['knowledge', 'databases', 'intelligence'],
  },
  {
    slug: 'databases', name: 'Databases', icon: 'database', group: 'Write and store',
    line: 'Tables for keeping track of things, like assignments or clients.',
    title: 'Structure for anything you keep track of.',
    intro: 'A database is a table for keeping track of things, like your assignments, a reading list or your clients. Each row is one item. Each column is one detail about it, such as its due date, its status or who is doing it. Then look at the same items as a list, a board or a calendar.',
    capabilities: [
      { title: 'A column for each detail', body: 'Each column holds one kind of detail: text, a number, a tick box, a date or a status. AVEN. calls these columns properties. Formulas work out a number for you, like a total from two other columns.' },
      { title: 'Seven ways to look at it', body: 'Table, list, board, gallery, calendar, timeline and chart. Each view can show only some items, in the order you choose, and is saved for later.' },
      { title: 'Link items together', body: 'Connect an item to items in another database, such as each assignment to its subject, or each job to its client. These links are called relations, and a map shows how everything connects. A rollup adds up linked items, like the hours spent on one subject.' },
      { title: 'Bring data in and out', body: 'Bring in a spreadsheet saved as a CSV file, or save your database as one. Large databases stay quick.' },
    ],
    details: ['Each item holds the details you choose: text, numbers, dates, checkboxes, a status and links to other items', 'Formulas and rollups update when the details they use change', 'Databases can also live inside documents'],
    related: ['documents', 'analytics', 'automations'],
  },
  {
    slug: 'whiteboards', name: 'Whiteboards', icon: 'grid', group: 'Write and store',
    line: 'Think visually with notes, shapes and live links to your work.',
    title: 'Room to think, connected to the work.',
    intro: 'A canvas for brainstorms, maps and plans, where a card can be a real task, document or project instead of a copy of one.',
    capabilities: [
      { title: 'Everything you need to sketch', body: 'Sticky notes, rectangles, ellipses, text, arrows and freehand drawing.' },
      { title: 'Cards that are real', body: 'Place a task, document or project on the board. It stays linked, so its status is always current.' },
      { title: 'Start from a template', body: 'Begin with a ready-made layout or start from a blank canvas.' },
      { title: 'Comfortable to use', body: 'Undo and redo, and keyboard access to every element on the board.' },
    ],
    details: ['Saved automatically', 'Works on desktop and tablet screens'],
    related: ['projects', 'documents', 'tasks'],
  },
  {
    slug: 'offline', name: 'Work Offline', icon: 'refresh', group: 'Write and store',
    line: 'Keep working in tasks, documents and capture when the connection drops.',
    title: 'Keep your work moving.',
    intro: 'When your connection drops, AVEN. says so, keeps your task edits, document drafts and quick captures on your device, and sends them when you are back. Everything else waits for a connection, and AVEN. tells you which is which.',
    capabilities: [
      { title: 'Know where you stand', body: 'A clear banner when you are offline, and an Offline and sync page listing exactly what is waiting on this device.' },
      { title: 'Tasks', body: 'Edit tasks you have open. Changes are queued and sent on reconnect; if a teammate changed the same field meanwhile, you choose which version to keep.' },
      { title: 'Documents', body: 'Keep writing in an open document, or start a new one. Drafts stay on your device and are saved when the connection returns.' },
      { title: 'Capture', body: 'Quick captures are kept with their own key and sent once, so a retry never makes a second copy.' },
      { title: 'Nothing sent twice', body: 'A document created offline is created once on the server even if a reply is lost along the way.' },
      { title: 'Clear about the rest', body: 'Projects, calendar, messages, files, decisions, meetings, automations and AI need a connection, and the app says so.' },
    ],
    details: ['Pages are not stored for reading offline, so nothing lingers on a shared device', 'Waiting changes are kept per person and workspace and removed once they arrive', 'Sync happens on its own when you reconnect, and every 15 seconds while anything is waiting'],
    related: ['tasks', 'documents', 'capture'],
  },
  {
    slug: 'knowledge', name: 'Knowledge Hub', icon: 'paper', group: 'Find and remember',
    line: 'Guides, notes and answers you want to find again.',
    title: 'What you know, ready when you need it.',
    intro: 'Keep the things worth remembering in one place: how-to guides, study or team notes, and answers to questions people keep asking. Add files too. Then find any of it by asking in your own words.',
    capabilities: [
      { title: 'Knowledge from your files', body: 'Add Word, PowerPoint, Excel and PDF files and their text becomes searchable. Scanned PDFs are read too.' },
      { title: 'Search by meaning', body: 'Find the right page even when you do not remember the exact words. Available on plans with AI agents.' },
      { title: 'Answers with sources', body: 'AVEN Intelligence answers questions from your knowledge and shows which items it used.' },
      { title: 'Organised your way', body: 'Tag entries and link them to the projects and documents they explain.' },
    ],
    details: ['Respects workspace permissions: people only find what they are allowed to see', 'Knowledge entries are edited in a focused dialog'],
    related: ['intelligence', 'documents', 'files', 'knowledge-confidence'],
  },
  {
    slug: 'knowledge-confidence', name: 'Knowledge Reviews', icon: 'checkCircle', group: 'Find and remember',
    line: 'Owners, review dates and early signs that guidance is out of date.',
    title: 'Knowledge your team can trace.',
    intro: 'Give each Knowledge item a steward and a review schedule. AVEN. shows when it was last confirmed, flags it when its sources change or another item seems to disagree, and tells AVEN Intelligence when an answer relies on something that may be out of date.',
    capabilities: [
      { title: 'A clear status', body: 'Current, review due soon, review overdue or replaced, at a glance on every item. Items nobody has scheduled are simply marked not reviewed.' },
      { title: 'Stewards and schedules', body: 'Choose who looks after an item and how often it should be checked: every 30, 60, 90, 180 or 365 days.' },
      { title: 'Signs it needs a look', body: 'The linked document changed, the linked task or project closed, a decision about the linked work changed, or the steward left the workspace.' },
      { title: 'Possible conflicts', body: 'When two items have nearly the same title but different figures, both sets of figures are shown side by side so a person can decide which is right.' },
      { title: 'Review in one place', body: 'A review list gathers everything due, replaced or flagged, with the reason. “Still current” records the check without counting as an edit.' },
      { title: 'Answers that mention it', body: 'When AVEN Intelligence cites an item that is overdue for review or has been replaced, it says so and prefers the newer item.' },
    ],
    details: ['Conflict checks are simple rules (similar titles, different numbers and dates), not a judgement of truth', 'Replacing an item keeps it, pointing to the newer one', 'Only workspace members can be stewards', 'When a review comes due or goes overdue, the steward gets one in-app notification (checked hourly); the review list shows everything that is due'],
    related: ['knowledge', 'decisions', 'intelligence'],
  },
  {
    slug: 'decisions', name: 'Decisions', icon: 'target', group: 'Find and remember',
    line: 'Record decisions and connect them to the work they shape.',
    title: 'Decisions should move work forward.',
    intro: 'A decision is more than a note: it has an owner, a reason, a date and a status, and it shapes specific work. AVEN. keeps decisions and commitments connected to the projects, tasks, documents and events they affect, and when one changes, shows what needs a second look.',
    capabilities: [
      { title: 'A proper record', body: 'Title, details, rationale, owner, who decided, when, and a date to review it. Status moves from proposed to active, and later to superseded or retired.' },
      { title: 'Connected to real work', body: 'Link projects, tasks, documents, events and other decisions, and say how: decides, depends on, implemented by, or evidence for.' },
      { title: 'Where it came from', body: 'A decision made in a meeting or raised in Intake keeps that source, one click away.' },
      { title: 'Full history', body: 'Every change is kept as a revision. Superseding a decision keeps the old one and points to its replacement.' },
      { title: 'Change-impact review', body: 'When a decision changes in a way that matters, its linked work is listed for review. Accept, dismiss or defer each item; nothing is edited for you.' },
      { title: 'Commitments too', body: 'Record promises with an owner and a date alongside decisions, connected the same way.' },
    ],
    details: ['Decisions about team-only projects never reveal those projects to people outside them', 'Shown on each project’s overview and searchable across the workspace', 'Impact items are raised from links, not guessed'],
    related: ['meetings', 'projects', 'knowledge-confidence'],
  },
  {
    slug: 'files', name: 'Files', icon: 'folder', group: 'Find and remember',
    line: 'Files and folders next to the work they belong to.',
    title: 'Files with a place to live.',
    intro: 'Upload once and use everywhere: attach files to tasks, documents and messages, keep earlier versions, and see how much room your workspace has left.',
    capabilities: [
      { title: 'Folders and versions', body: 'Organise files in folders, upload new versions without losing the old ones, and move things around freely.' },
      { title: 'Attach anywhere', body: 'Files attach to tasks, projects, documents and messages, and open from all of them.' },
      { title: 'Readable content', body: 'The text of Word, PowerPoint, Excel and PDF files is extracted so search and AVEN Intelligence can use it.' },
      { title: 'Clear limits', body: 'Storage follows your plan, and AVEN. tells you plainly when a file will not fit instead of failing silently.' },
    ],
    details: ['File types and sizes are checked when uploaded', 'Files are only served to people with access to the workspace'],
    related: ['knowledge', 'documents', 'messages'],
  },
  {
    slug: 'intelligence', name: 'AVEN Intelligence', icon: 'sparkle', group: 'Find and remember',
    everyday: 'Ask about your work. Nothing changes until you say yes.',
    line: 'An assistant that knows your workspace and asks before it acts.',
    title: 'An assistant that knows your work.',
    intro: 'Ask about your projects, plan your week or draft a document. AVEN Intelligence reads the workspace you can see, shows its sources, and asks before it changes anything.',
    capabilities: [
      { title: 'Knows your work', body: 'It can search your workspace, list your projects and tasks, read your documents and give you a summary of your day. It only sees what you are allowed to see.' },
      { title: 'Asks before it acts', body: 'When it proposes to create a task, an event or a document, or to update a task, you see exactly what will change and confirm it first.' },
      { title: 'Helpers for special jobs', body: 'Ready-made helpers, called agents: Project Manager, Research Analyst, Writing Assistant and Study Coach, which plans study sessions and writes practice questions. You can make your own too. On Pro, Business and Enterprise.' },
      { title: 'Research the web', body: 'Where web search is switched on for your installation, it can search the web for current information and cite what it found. Without it, it answers from your workspace only and says so.' },
    ],
    details: ['Every workspace has a monthly allowance of AI credits, shown in settings', 'Conversations are kept so you can come back to them', 'Also available inside documents and as a step in automations (on plans with advanced automation)'],
    related: ['knowledge', 'automations', 'documents', 'ai-approvals'],
  },
  {
    slug: 'ai-approvals', name: 'AI Approvals', icon: 'shield', group: 'Find and remember',
    line: 'Review exactly what AI would change, then approve, edit or undo.',
    title: 'AI that works with your permission.',
    intro: 'AVEN Intelligence can draft tasks, documents and events and suggest changes to tasks, but every change waits for a person. Approvals shows each proposal with exactly what would change, keeps a record of what happened, and lets you undo what was applied.',
    capabilities: [
      { title: 'Before and after', body: 'See the exact fields a proposal would change, next to their current values.' },
      { title: 'Approve, edit, reject or later', body: 'Adjust a proposal before approving it, turn it down, or put it aside for later.' },
      { title: 'Checked again at approval', body: 'If the task changed after the proposal was made, applying it is refused rather than overwriting someone’s edit. Permissions and the workspace policy are checked again too.' },
      { title: 'Undo for 7 days', body: 'Reverse an applied change exactly, unless someone has edited the result since. Not every action can be undone, and AVEN. says which.' },
      { title: 'A clear record', body: 'Who it was proposed to, who decided, when, and whether it applied, failed (with the reason) or was undone.' },
      { title: 'A policy for the workspace', body: 'Owners and administrators can turn off reading workspace content, proposing changes, and webhook or AI steps in automations.' },
    ],
    details: ['AVEN Intelligence cannot share, send, delete or change permissions', 'A proposal never goes beyond the approving person’s own access', 'Only the person a proposal was made to can approve it; administrators can see every proposal', 'Proposals cover creating tasks, documents and events and changing a task’s status, priority or due date'],
    related: ['intelligence', 'automations', 'workspaces'],
  },
  {
    slug: 'pulse', name: 'Pulse', icon: 'trend', group: 'Find and remember',
    line: 'A briefing of what needs attention, with the reason for each item.',
    title: 'Know what needs you, and why.',
    intro: 'Pulse builds a daily or weekly briefing from the data you can already see: overdue and due tasks, risky projects, reviews that are due and items waiting on you. Each insight says why it is there, where it came from and what to do next.',
    capabilities: [
      { title: 'A reason for every item', body: 'Each insight names the records it was built from. Pulse does not guess: it shows the rule that put the item there.' },
      { title: 'Yours, a team’s or a project’s', body: 'Brief yourself, a team, one project or the whole workspace, for today or for the week.' },
      { title: 'You choose what to see', body: 'Set how often the briefing summarises (daily, weekly or off) and which kinds of insight you want.' },
      { title: 'Dismiss, finish or snooze', body: 'An insight you dismiss, finish or snooze stays away unless its facts change.' },
    ],
    details: ['Built from stored data only, using your own access', 'A simple, published scoring: for example an overdue task scores 70 plus 2 for each day overdue', 'Pulse does not send messages or change anything'],
    related: ['project-radar', 'knowledge-confidence', 'intelligence', 'analytics'],
  },
  {
    slug: 'context-graph', name: 'Context Graph', icon: 'link', group: 'Find and remember',
    line: 'See how tasks, projects, documents and decisions connect.',
    title: 'See how your work is connected.',
    intro: 'The Context Graph shows what links to what: the tasks in a project, the document behind a decision, what depends on what. Every link is read from a stored record or was added by a person, and each one says where it is stored.',
    capabilities: [
      { title: 'Links and their source', body: 'Pick a project, task, document or decision and see its links, with the record each one comes from.' },
      { title: 'Impact', body: 'See what depends on an item before you change or close it.' },
      { title: 'Missing links and trails', body: 'AVEN. suggests links that look missing, and finds a chain of up to four links between two items.' },
      { title: 'Possible duplicates', body: 'Items with nearly the same title are listed. You can mark them as duplicates; nothing is merged for you.' },
    ],
    details: ['You see only items you have access to', 'Links you add can be removed again', 'No links are invented by AI'],
    related: ['knowledge', 'decisions', 'projects', 'documents'],
  },
  {
    slug: 'universal-command', name: 'Universal Command', icon: 'search', group: 'Find and remember',
    line: 'Type what you want in Search; check the plan; press Run.',
    title: 'Say it once, check it, run it.',
    intro: 'In Search you can type a command such as “create task Send invoice due friday” or “plan my week”. AVEN. turns it into a plan that shows each step and what it would change. Nothing changes until you press Run.',
    capabilities: [
      { title: 'Twelve everyday commands', body: 'Create a task, plan, focus, risks, blockers, remember, briefing, study, what if, ask, open and search. They are recognised by fixed rules, not by AI.' },
      { title: 'Multi-step plans', body: 'For a longer request, where your installation has an AI provider set up, the assistant can write a plan of several steps. You can leave out any step, then run the rest.' },
      { title: 'Preview first', body: 'Each step is marked as reading, changing or opening something, with what AVEN. looked at.' },
      { title: 'Recorded and undoable', body: 'Changes are recorded in Approvals and can be undone where AVEN. says they can.' },
    ],
    details: ['Commands run with your own permissions', 'A command history is kept', 'A multi-step plan uses AI credits; the fixed commands do not. Without an AI provider set up, the fixed commands still work'],
    related: ['ai-approvals', 'intelligence', 'tasks'],
  },
  {
    slug: 'mission-control', name: 'Mission Control', icon: 'rocket', group: 'Find and remember',
    line: 'Every AI and automation run: state, steps, credits and controls.',
    title: 'See what AI and automations are doing.',
    intro: 'Mission Control lists the AI runs and automation runs you may see, with their state, steps and the credits they used. You can start an agent team on a request and watch it; teams only propose changes, and you approve each one.',
    capabilities: [
      { title: 'Runs and their steps', body: 'Queued, planning, working, waiting for approval, paused, completed, failed or cancelled, with the output and any proposed changes.' },
      { title: 'Credits at a glance', body: 'Credits left this month, the most a run may spend, and credits used by purpose.' },
      { title: 'Agent teams', body: 'Ask a team of specialist agents to work on a request within a set limit of credits and steps (on plans with AI agents).' },
      { title: 'Waiting for you', body: 'Proposals that need approval are listed, with a link to review them in Approvals.' },
    ],
    details: ['You see your own runs; administrators can see everyone’s', 'Teams read with your access and never act without approval', 'Administrators can limit credits per run and per person'],
    related: ['ai-approvals', 'automations', 'intelligence'],
  },
  {
    slug: 'memory', name: 'Memory', icon: 'history', group: 'Find and remember',
    line: 'What AVEN. remembers for you and your workspace, under your control.',
    title: 'Memory you can read, correct and delete.',
    intro: 'Memory holds facts, preferences, processes and terms that help AVEN. work the way you do. Personal memory is only yours. Shared memory waits for an owner, administrator or manager to approve it before it is used.',
    capabilities: [
      { title: 'Add it or let AVEN. suggest it', body: 'Remember something yourself, or let AVEN. look for decisions and preferences worth keeping and review them one by one.' },
      { title: 'Sensitive things need consent', body: 'Anything that looks sensitive is skipped unless you say you want it kept.' },
      { title: 'Conflicts are shown', body: 'When two memories disagree, you are told so you can say which is right.' },
      { title: 'Versions and deletion', body: 'Correct a memory, go back to an earlier version, expire it, or delete it with its history.' },
    ],
    details: ['A workspace’s AI policy can turn shared memory off; personal memory keeps working', 'Memory is scoped: only me, workspace, project or agent', 'Nothing shared is used before it is approved'],
    related: ['intelligence', 'knowledge', 'ai-approvals'],
  },
  {
    slug: 'marketplace', name: 'Marketplace', icon: 'grid', group: 'Find and remember',
    line: 'Free templates, recipes, agent teams and dashboards to install.',
    title: 'Start from something that works.',
    intro: 'The Marketplace lists project templates, workflow recipes, agent teams, dashboards and packs. Everything in it is free. Before you install, you see exactly what it would create, and workflows install switched off.',
    capabilities: [
      { title: 'Preview before install', body: 'Each listing shows what installing creates and whether your plan includes what it needs.' },
      { title: 'Share your own', body: 'Publish something for your workspace at once, or submit it for everyone. Public listings are checked by a moderator first.' },
      { title: 'Safe by design', body: 'Webhook steps and links to your own people or projects are not allowed in public listings.' },
      { title: 'Versions', body: 'Listings are versioned and show how many times they were installed.' },
    ],
    details: ['Free: there are no paid listings', 'Installed workflows start switched off until you turn them on', 'Public listings wait for a moderator; if none is set up on an installation, they wait'],
    related: ['automations', 'projects', 'intelligence'],
  },
  {
    slug: 'adaptive-experience', name: 'Adaptive Experience', icon: 'sliders', group: 'Find and remember',
    line: 'AVEN. adjusts its order and suggestions to your role and goals.',
    title: 'A workspace that fits the way you work.',
    intro: 'Tell AVEN. your role, industry and goals and it puts the most useful parts first: the dock order, suggested dashboard widgets and guidance. It only changes order and suggestions. Every part stays available.',
    capabilities: [
      { title: 'Order, not access', body: 'A profile never changes permissions, prices, plan limits or which features exist.' },
      { title: 'Suggestions with reasons', body: 'Dashboard widgets are suggested with the reason, and you add them yourself.' },
      { title: 'Rules, not AI', body: 'What is shown first is decided by fixed, documented rules. No AI model reads your profile to choose.' },
      { title: 'Visitors too', body: 'Choices you make on this website are kept in a cookie on your browser and reach your account only if you say so.' },
    ],
    details: ['The default order is what you get with no profile', 'Your profile is removed when you delete your account'],
    related: ['workspaces', 'analytics', 'tasks'],
  },
  {
    slug: 'messages',name: 'Messages', icon: 'chat', group: 'Work with others',
    everyday: 'Group chats and private messages, next to the work.',
    line: 'Chat with your team, in group chats or one to one.',
    title: 'Conversations next to the work.',
    intro: 'Group chats for a team or a topic (called channels), private messages to one person or a few, and replies to a single message (called threads) that keep a discussion in one place.',
    capabilities: [
      { title: 'Channels and direct messages', body: 'Channels for teams and topics, plus one-to-one and group conversations, with unread counts that stay accurate.' },
      { title: 'Live', body: 'New messages, edits and reactions appear for everyone at once, without refreshing.' },
      { title: 'Reply in threads', body: 'Answer a message in its own thread so the channel stays readable.' },
      { title: 'Mentions, files and reactions', body: 'Mention a person to notify them, attach files, and react to a message with a quick emoji.' },
    ],
    details: ['Edit or delete your own messages', 'Guests can read the conversations they are invited to'],
    related: ['workspaces', 'files', 'tasks'],
  },
  {
    slug: 'client-spaces', name: 'Client Spaces', icon: 'userPlus', group: 'Work with others',
    line: 'Share chosen project milestones, documents and files with outside people.',
    title: 'Give clients a space of their own.',
    intro: 'A client space shares the milestones, documents and files you choose from one project, with the people you invite, and nothing else. They can send your team requests, and you can see what they opened and remove access at any time.',
    capabilities: [
      { title: 'Only what you choose', body: 'Tick the milestones, documents and files to share. Everything else in the project and the workspace stays private.' },
      { title: 'Outside, by design', body: 'Invited people are not members or guests of your workspace. They see only their space, and only its shared items.' },
      { title: 'Requests that land in Intake', body: 'Clients send requests from their space; your team triages them with everything else in Intake.' },
      { title: 'Invite by email', body: 'Invitations work only for the address they were sent to and expire after 14 days. You can also copy the link yourself.' },
      { title: 'Access you control', body: 'Remove one person or close the whole space, and access ends at once.' },
      { title: 'A full trail', body: 'Joins, documents opened, files downloaded and every sharing change are recorded on the space.' },
    ],
    details: ['Managed by the project’s owner or a workspace administrator', 'Shared documents appear as clean, readable text', 'An item moved out of the project disappears from the space automatically', 'Clients cannot comment or edit yet'],
    related: ['projects', 'capture', 'workspaces'],
  },
  {
    slug: 'automations', name: 'Automations', icon: 'bolt', group: 'Work with others',
    line: 'Rules that do routine jobs for you.',
    title: 'Let the routine run itself.',
    intro: 'An automation is a rule: when something happens, AVEN. does the next job for you. For example, when a task is marked done, tell the person who created it. A rule (AVEN. calls it a workflow) can start when a task is created or changes, at a set time, or when you start it yourself.',
    capabilities: [
      { title: 'Triggers', body: 'When a task is created, when its status changes, every day, week or month at a set time, or when you run it yourself.' },
      { title: 'Steps and conditions', body: 'Create or update tasks, tell the creator or the person assigned, wait, or do different things depending on a detail of the task, such as its priority.' },
      { title: 'Other apps and AI steps', body: 'Send an update to another service (a webhook), or ask AVEN Intelligence to draft or summarise as part of the workflow. On Pro, Business and Enterprise.' },
      { title: 'See what happened', body: 'Every run is recorded with its outcome, and a failed step says why it failed.' },
    ],
    details: ['Workflows cannot call internal network addresses', 'The number of workflows follows your plan'],
    related: ['tasks', 'intelligence', 'integrations'],
  },
  {
    slug: 'analytics', name: 'Analytics', icon: 'chart', group: 'Work with others',
    line: 'How work is going, from the work itself.',
    title: 'See how the work is going.',
    intro: 'Completion, workload and progress calculated from your real tasks and projects, so the numbers match what actually happened.',
    capabilities: [
      { title: 'Progress over time', body: 'Tasks created and completed day by day, what is open, overdue or due soon, and how long work takes from start to finish.' },
      { title: 'Workload', body: 'Who has what on their plate, and open work by status and priority.' },
      { title: 'AI usage', body: 'AI credits used each day across the workspace.' },
    ],
    details: ['Available on Pro, Business and Enterprise', 'Calculated from the workspace data you can see'],
    related: ['projects', 'tasks', 'workspaces'],
  },
  {
    slug: 'workspaces', name: 'Workspaces & Roles', icon: 'users', group: 'Work with others',
    line: 'Who is in your space, and what each person can do.',
    title: 'A workspace for every team.',
    intro: 'A workspace is a private space for you, your class or your team. Invite people, give each one a role that decides what they can see and change, and keep each workspace separate. Switch between workspaces in a click.',
    capabilities: [
      { title: 'Five roles', body: 'Owner, Administrator, Manager, Member and Guest, each allowed only what their role permits. Every check happens on the server, not just in the interface.' },
      { title: 'Safe invitations', body: 'An invitation only works for the email address it was sent to, once that address has been verified.' },
      { title: 'Custom permissions', body: 'Choose which roles may create projects, manage automations and create public share links, and keep an audit log of important changes. On Business and Enterprise.' },
      { title: 'Your data, your call', body: 'Export your data at any time, transfer ownership, or delete your account.' },
    ],
    details: ['Several workspaces per person', 'Notifications in the app, by email and as push notifications', 'Light and dark appearance, in English, German, French and Spanish'],
    related: ['messages', 'analytics', 'intelligence'],
  },
];

export const featureGroups = ['Plan your work', 'Write and store', 'Find and remember', 'Work with others'] as const;
/** The six everyday parts, in the order beginners meet them. */
export const everydayFeatures = ['tasks', 'projects', 'calendar', 'documents', 'messages', 'intelligence'].map((slug) => features.find((feature) => feature.slug === slug)!);
export const featureBySlug = (slug: string) => features.find((feature) => feature.slug === slug);

export type Integration = { name: string; kind: string; body: string; status: 'Available' | 'Built in' };
/** Only connections AVEN. has code for. */
export const integrations: Integration[] = [
  { name: 'Google Calendar', kind: 'Calendar', body: 'Two-way sync of events, private to you unless you share them. Connect your Google account in Settings → Connected apps; disconnecting removes AVEN.’s access.', status: 'Available' },
  { name: 'Microsoft Outlook', kind: 'Calendar', body: 'Two-way sync with your Outlook or Microsoft 365 calendar, connected the same way.', status: 'Available' },
  { name: 'iCal', kind: 'Calendar', body: 'Export your AVEN. calendar as an .ics file for any calendar app.', status: 'Built in' },
  { name: 'Public API', kind: 'Developers', body: 'Read a workspace’s projects and tasks from your own scripts with an API key that owners and administrators create (read-only for now).', status: 'Built in' },
  { name: 'Webhooks', kind: 'Automations', body: 'Outgoing: on Pro, Business and Enterprise, automation steps can send a message to any public web address. Incoming: an automation can start when another system calls its secret web address (up to 20 simple text, number or true/false fields are read; nothing in them is run).', status: 'Built in' },
  { name: 'Web search', kind: 'Intelligence', body: 'Where it is switched on for your installation, AVEN Intelligence can search the web for current information and cite its sources. It is off until a search provider is configured.', status: 'Built in' },
  { name: 'CSV', kind: 'Data', body: 'Import and export tasks and database records as CSV, for spreadsheets and other tools.', status: 'Built in' },
  { name: 'PDF and Word', kind: 'Documents', body: 'Export any document as PDF or Word, including from a share link when downloads are allowed.', status: 'Built in' },
  { name: 'Office files and PDFs', kind: 'Files', body: 'Text from Word, PowerPoint, Excel and PDF files (scanned ones too) becomes searchable and usable by AVEN Intelligence.', status: 'Built in' },
  { name: 'Email and push', kind: 'Notifications', body: 'Notifications by email and as browser or phone notifications, according to each person’s preferences.', status: 'Built in' },
];
