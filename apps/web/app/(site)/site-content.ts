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
  group: 'Plan' | 'Create' | 'Know' | 'Work together';
  /** One line for menus and grids. */
  line: string;
  title: string;
  intro: string;
  capabilities: { title: string; body: string }[];
  details: string[];
  /** A real screenshot in /public/site/shots, when one exists. */
  shot?: { src: string; alt: string };
  related: string[];
};

export const features: Feature[] = [
  {
    slug: 'tasks', name: 'Tasks', icon: 'tasks', group: 'Plan',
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
    shot: { src: '/site/shots/tasks.jpg', alt: 'My Tasks in AVEN., with tasks grouped by when they are due' },
    related: ['projects', 'calendar', 'automations'],
  },
  {
    slug: 'projects', name: 'Projects', icon: 'layers', group: 'Plan',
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
    shot: { src: '/site/shots/projects.jpg', alt: 'An AVEN. project overview with milestones and progress' },
    related: ['tasks', 'files', 'analytics'],
  },
  {
    slug: 'calendar', name: 'Calendar', icon: 'calendar', group: 'Plan',
    line: 'Your events and deadlines, with Google and Outlook in sync.',
    title: 'One calendar for your time and your work.',
    intro: 'Meetings, deadlines and plans side by side. Connect Google Calendar or Outlook and changes travel both ways.',
    capabilities: [
      { title: 'Day, week, month and agenda', body: 'Move between views in a click, with task deadlines shown alongside your events.' },
      { title: 'Drag to reschedule', body: 'Drag an event to another day or hour, or stretch it to change how long it lasts, then undo with one click if you change your mind. On a phone, change times in the event itself.' },
      { title: 'Repeating events', body: 'Daily, weekly or monthly series, with single occurrences you can change on their own.' },
      { title: 'Two-way sync', body: 'Connect Google Calendar or Microsoft Outlook. Events you add or change in either place appear in the other.' },
    ],
    details: ['Times kept correct across time zones and daylight saving', 'Export your calendar as iCal for any other calendar app', 'If someone else changes an event while you edit it, you are told instead of their change being overwritten'],
    shot: { src: '/site/shots/calendar.jpg', alt: 'The AVEN. calendar in week view' },
    related: ['tasks', 'integrations', 'intelligence'],
  },
  {
    slug: 'documents', name: 'Documents', icon: 'doc', group: 'Create',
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
    shot: { src: '/site/shots/documents.jpg', alt: 'A document open in the AVEN. editor' },
    related: ['knowledge', 'databases', 'intelligence'],
  },
  {
    slug: 'databases', name: 'Databases', icon: 'database', group: 'Create',
    line: 'Structured information with views, relations and formulas.',
    title: 'Structure for anything you keep track of.',
    intro: 'Clients, content plans, inventories, reading lists: build a database with the fields you need and look at it the way that suits the moment.',
    capabilities: [
      { title: 'Typed properties', body: 'Text, numbers, checkboxes, dates, statuses, relations to other databases, formulas and rollups.' },
      { title: 'Seven views', body: 'Table, list, board, gallery, calendar, timeline and chart, each with its own filters and sorting, saved for later.' },
      { title: 'Relations', body: 'Link records across databases and see how they connect on a relation map.' },
      { title: 'Bring data in and out', body: 'Import and export CSV, and page through large databases without slowing down.' },
    ],
    details: ['Records open as full pages you can write in', 'Formulas and rollups computed from other properties', 'Databases can also live inside documents'],
    related: ['documents', 'analytics', 'automations'],
  },
  {
    slug: 'whiteboards', name: 'Whiteboards', icon: 'grid', group: 'Create',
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
    slug: 'knowledge', name: 'Knowledge Hub', icon: 'paper', group: 'Know',
    line: 'What your team knows, organised and easy to find.',
    title: 'What you know, ready when you need it.',
    intro: 'Collect guides, decisions and reference material in one Knowledge Hub, add files to it, and find any of it by asking in your own words.',
    capabilities: [
      { title: 'Knowledge from your files', body: 'Add Word, PowerPoint, Excel and PDF files and their text becomes searchable. Scanned PDFs are read too.' },
      { title: 'Search by meaning', body: 'Find the right page even when you do not remember the exact words. Available on plans with AI agents.' },
      { title: 'Answers with sources', body: 'AVEN Intelligence answers questions from your knowledge and shows which items it used.' },
      { title: 'Organised your way', body: 'Tag entries and link them to the projects and documents they explain.' },
    ],
    details: ['Respects workspace permissions: people only find what they are allowed to see', 'Knowledge entries are edited in a focused dialog'],
    related: ['intelligence', 'documents', 'files'],
  },
  {
    slug: 'files', name: 'Files', icon: 'folder', group: 'Know',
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
    slug: 'intelligence', name: 'AVEN Intelligence', icon: 'sparkle', group: 'Know',
    line: 'An assistant that knows your workspace and asks before it acts.',
    title: 'An assistant that knows your work.',
    intro: 'Ask about your projects, plan your week or draft a document. AVEN Intelligence reads the workspace you can see, shows its sources, and asks before it changes anything.',
    capabilities: [
      { title: 'Grounded in your workspace', body: 'It can search your workspace, list projects and tasks, read documents and prepare a briefing of your day, all within your own permissions.' },
      { title: 'Asks before it acts', body: 'When it proposes to create a task, an event or a document, or to update a task, you see exactly what will change and confirm it first.' },
      { title: 'Specialist agents', body: 'Project Manager, Research Analyst, Writing Assistant and Study Coach, plus agents you define yourself. Available on plans with AI agents.' },
      { title: 'Research the web', body: 'When a question needs current information, it can search the web and cite what it found.' },
    ],
    details: ['Every workspace has a monthly allowance of AI credits, shown in settings', 'Conversations are kept so you can come back to them', 'Also available inside documents and as a step in automations (on plans with advanced automation)'],
    related: ['knowledge', 'automations', 'documents'],
  },
  {
    slug: 'messages', name: 'Messages', icon: 'chat', group: 'Work together',
    line: 'Channels and direct messages, live and in context.',
    title: 'Conversations next to the work.',
    intro: 'Channels for teams and topics, direct messages for everything else, and threads that keep a discussion in one place.',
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
    slug: 'automations', name: 'Automations', icon: 'bolt', group: 'Work together',
    line: 'Workflows that handle the routine for you.',
    title: 'Let the routine run itself.',
    intro: 'Build workflows that start when a task is created or changes status, on a schedule, or with a click, then check conditions and take the next steps for you.',
    capabilities: [
      { title: 'Triggers', body: 'When a task is created, when its status changes, every day, week or month at a set time, or when you run it yourself.' },
      { title: 'Steps and conditions', body: 'Create or update tasks, notify the creator or assignee, wait, and branch on any task field.' },
      { title: 'Webhooks and AI steps', body: 'Send an update to another service, or ask AVEN Intelligence to draft or summarise as part of the workflow. On plans with advanced automation.' },
      { title: 'See what happened', body: 'Every run is recorded with its outcome, and a failed step says why it failed.' },
    ],
    details: ['Workflows cannot call internal network addresses', 'The number of workflows follows your plan'],
    related: ['tasks', 'intelligence', 'integrations'],
  },
  {
    slug: 'analytics', name: 'Analytics', icon: 'chart', group: 'Work together',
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
    slug: 'workspaces', name: 'Workspaces', icon: 'users', group: 'Work together',
    line: 'Members, roles, permissions and administration.',
    title: 'A workspace for every team.',
    intro: 'Invite people, give them the right role, and keep each workspace separate. Switch between workspaces in a click.',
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

export const featureGroups = ['Plan', 'Create', 'Know', 'Work together'] as const;
export const featureBySlug = (slug: string) => features.find((feature) => feature.slug === slug);

export type Integration = { name: string; kind: string; body: string; status: 'Available' | 'Built in' };
/** Only connections AVEN. has code for. */
export const integrations: Integration[] = [
  { name: 'Google Calendar', kind: 'Calendar', body: 'Two-way sync of events. Connect your Google account in Settings → Connections; disconnecting removes AVEN.’s access.', status: 'Available' },
  { name: 'Microsoft Outlook', kind: 'Calendar', body: 'Two-way sync with your Outlook or Microsoft 365 calendar, connected the same way.', status: 'Available' },
  { name: 'iCal', kind: 'Calendar', body: 'Export your AVEN. calendar as an .ics file for any calendar app.', status: 'Built in' },
  { name: 'Webhooks', kind: 'Automations', body: 'Automation steps can send a message to any public web address when something happens in AVEN.', status: 'Built in' },
  { name: 'Web search', kind: 'Intelligence', body: 'AVEN Intelligence can search the web for current information and cite its sources.', status: 'Built in' },
  { name: 'CSV', kind: 'Data', body: 'Import and export tasks and database records as CSV, for spreadsheets and other tools.', status: 'Built in' },
  { name: 'PDF and Word', kind: 'Documents', body: 'Export any document as PDF or Word, including from a share link when downloads are allowed.', status: 'Built in' },
  { name: 'Office files and PDFs', kind: 'Files', body: 'Text from Word, PowerPoint, Excel and PDF files (scanned ones too) becomes searchable and usable by AVEN Intelligence.', status: 'Built in' },
  { name: 'Email and push', kind: 'Notifications', body: 'Notifications by email and as browser or phone notifications, according to each person’s preferences.', status: 'Built in' },
];

export type Faq = { q: string; a: string };
export const faqGroups: { title: string; items: Faq[] }[] = [
  { title: 'AVEN.', items: [
    { q: 'What is AVEN.?', a: 'AVEN. is one workspace for tasks, projects, documents, databases, your calendar, files, knowledge, messages and whiteboards, with an AI assistant that works across all of them.' },
    { q: 'Who is it for?', a: 'People and teams who are tired of keeping their work in five different apps: freelancers, students, small businesses and growing teams.' },
    { q: 'Can I bring my existing work?', a: 'Yes. Tasks and database records import from CSV, files upload with folders, and Google or Outlook calendars connect in two-way sync.' },
  ] },
  { title: 'Plans and billing', items: [
    { q: 'Is there a free plan?', a: 'Yes. Every new workspace starts on Free, with the core modules and room for up to three members. You can upgrade whenever you need more.' },
    { q: 'How is AVEN. billed?', a: 'Plans are billed monthly in Australian dollars, per workspace. Business is billed per seat. Payments are handled by Stripe; AVEN. never sees your card number.' },
    { q: 'What happens if I downgrade?', a: 'Nothing is deleted. Everything you have stays readable and editable; you just cannot add more than the new plan allows.' },
    { q: 'Can I cancel at any time?', a: 'Yes. The workspace owner can manage or cancel the subscription from the workspace’s billing settings at any time.' },
  ] },
  { title: 'AVEN Intelligence', items: [
    { q: 'What can the assistant do?', a: 'It can search your workspace, read documents, list projects and tasks, brief you on your day, search the web, and propose new tasks, events and documents.' },
    { q: 'Will it change things without asking?', a: 'No. Every change it proposes is shown to you first and only happens when you confirm it.' },
    { q: 'Can it see things I cannot?', a: 'No. It works with your permissions, so it only reads what you are allowed to see in that workspace.' },
    { q: 'What are AI credits?', a: 'Each workspace has a monthly allowance of AI credits that the assistant uses. The allowance depends on the plan and is shown in settings.' },
  ] },
  { title: 'Teams and security', items: [
    { q: 'How do permissions work?', a: 'Each member has a role: Owner, Administrator, Manager, Member or Guest. The server checks the role on every request, so hiding a button is never the only protection.' },
    { q: 'How do I sign in?', a: 'With your email address. Sign-in is handled by Clerk, a dedicated identity provider, so AVEN. never stores your password.' },
    { q: 'Can I export or delete my data?', a: 'Yes. You can download your data and delete your account from your settings at any time.' },
  ] },
  { title: 'Platforms', items: [
    { q: 'Where can I use AVEN.?', a: 'In any modern browser on a computer, tablet or phone. It can be installed as an app from the browser and keeps working with a weak connection.' },
    { q: 'Are there desktop and mobile apps?', a: 'Apps for Mac, Windows, iPhone and iPad are being prepared and will open the same workspace. Until they are released, the browser version works on all of these devices.' },
    { q: 'Which languages are supported?', a: 'The app is available in English, German, French and Spanish.' },
  ] },
];
