/** Help Centre articles. Each one describes the app as it is; update the article when the screen it describes changes. */
export type HelpArticle = { slug: string; title: string; summary: string; sections: { heading: string; paragraphs: string[] }[] };

export const helpArticles: HelpArticle[] = [
  {
    slug: 'getting-started', title: 'Getting started with AVEN.', summary: 'Create your account, set up your first workspace and find your way around.',
    sections: [
      { heading: 'Create your account', paragraphs: ['Choose Start free or Get started on this website and sign up with your email address. You will be asked to verify it with a code.', 'When you first sign in, AVEN. creates a personal workspace for you on the Free plan.'] },
      { heading: 'Find your way around', paragraphs: ['The sidebar lists every part of the workspace: Home, Tasks, Projects, Calendar, Documents, Databases, Files, Knowledge, Messages, Whiteboards, Automations and Intelligence.', 'Home shows what needs your attention today. Press ⌘K (Ctrl+K on Windows) or use the search box to find anything.'] },
      { heading: 'Make it yours', paragraphs: ['In Settings you can change your name, language (English, German, French or Spanish), time zone, appearance (light, dark or system) and which notifications you receive.'] },
    ],
  },
  {
    slug: 'workspaces-and-members', title: 'Workspaces, members and roles', summary: 'Invite people, choose their role and understand what each role can do.',
    sections: [
      { heading: 'Invite people', paragraphs: ['Open Members and invite someone by email. The invitation only works for that email address, once its owner has verified it.'] },
      { heading: 'Roles', paragraphs: ['Roles go from Owner and Administrator through Manager and Member to Guest, and each role can do everything the ones below it can. Owners and Administrators manage members and settings, Members create and edit work, and Guests can read but not change anything.', 'On Business and Enterprise you can choose which roles may create projects, manage automations and create public share links.'] },
      { heading: 'Several workspaces', paragraphs: ['You can belong to several workspaces and switch between them from the top of the sidebar. Each workspace keeps its own content, members and plan.'] },
    ],
  },
  {
    slug: 'tasks-and-projects', title: 'Tasks and projects', summary: 'Create tasks, organise them in projects and keep track of progress.',
    sections: [
      { heading: 'Create a task', paragraphs: ['Use the quick-add field at the top of Tasks, or press the add button in any project. Open a task to set its status, priority, dates, assignee, labels, subtasks and checklist.'] },
      { heading: 'Views and filters', paragraphs: ['Switch between list, board and timeline. Filter by status, priority, label or person, and save a view to come back to it. My Tasks collects everything assigned to you.'] },
      { heading: 'Projects', paragraphs: ['A project has tabs for its overview, tasks, milestones, files, team and settings. Start a project from one of the starter plans to get its tasks, milestones and dependencies ready-made.'] },
      { heading: 'Bring tasks in', paragraphs: ['Import tasks from a CSV file in Tasks. You can also export your tasks as CSV at any time.'] },
    ],
  },
  {
    slug: 'documents-and-sharing', title: 'Documents and sharing', summary: 'Write, collaborate, restore earlier versions, share links and export.',
    sections: [
      { heading: 'Write', paragraphs: ['Type / in a document to add a block: headings, lists, to-dos, tables, images, files, callouts, code, equations and more. Your changes are saved as you type.'] },
      { heading: 'Work together', paragraphs: ['Everyone with access can edit at the same time. Select text to comment on it. Earlier versions can be restored from the document’s history.'] },
      { heading: 'Share and export', paragraphs: ['Use Share to create a read-only link for people outside the workspace, and decide whether they may download a copy. Turn the link off at any time.', 'Export a document as PDF or Word from its menu.'] },
    ],
  },
  {
    slug: 'calendar-sync', title: 'Calendar and connecting Google or Outlook', summary: 'Use the calendar, move events and keep Google Calendar or Outlook in sync.',
    sections: [
      { heading: 'Use the calendar', paragraphs: ['Switch between day, week, month and agenda. Click a free slot to add an event, or open an event to change it.', 'On a computer or tablet, drag an event to another day or hour, or drag the bottom edge of an event in the day view to change how long it lasts. Use Undo in the notice that appears if you change your mind. Repeating events are changed from the event itself.'] },
      { heading: 'Connect a calendar', paragraphs: ['Go to Settings → Connections and choose Google Calendar or Outlook. You will be asked to allow AVEN. access to your calendar; afterwards events sync in both directions.', 'Disconnect at any time from the same page. AVEN. then stops syncing and removes its access.'] },
    ],
  },
  {
    slug: 'intelligence', title: 'Using AVEN Intelligence', summary: 'Ask questions, get briefings, use agents and understand AI credits.',
    sections: [
      { heading: 'Ask anything about your work', paragraphs: ['Open Intelligence and ask in your own words: what is due this week, what changed in a project, or to draft a plan. Answers show the items they were based on.'] },
      { heading: 'Changes need your confirmation', paragraphs: ['When the assistant suggests creating a task, an event or a document, or changing a task, it shows you exactly what it will do. Nothing happens until you confirm.'] },
      { heading: 'Agents and credits', paragraphs: ['On Pro, Business and Enterprise you can choose specialist agents or create your own. Each workspace has a monthly allowance of AI credits; you can see how much is left in Settings.'] },
    ],
  },
  {
    slug: 'plans-and-billing', title: 'Plans and billing', summary: 'Upgrade, manage seats, change plans and cancel.',
    sections: [
      { heading: 'Upgrade', paragraphs: ['The workspace Owner can upgrade from Settings → Billing. Payment happens on Stripe’s secure checkout page; AVEN. never sees your card number.'] },
      { heading: 'Business seats', paragraphs: ['Business is billed per seat. Seats follow the number of members who are not guests.'] },
      { heading: 'Change or cancel', paragraphs: ['Manage the subscription, payment method and invoices from Settings → Billing. Downgrading never deletes anything: you can keep using what you have, but cannot add more than the new plan allows.'] },
    ],
  },
  {
    slug: 'your-data', title: 'Your data, privacy and account', summary: 'Export your data, delete your account and understand what AVEN. stores.',
    sections: [
      { heading: 'Export', paragraphs: ['In Settings, under your data, download a copy of everything you have created.'] },
      { heading: 'Delete your account', paragraphs: ['You can delete your account from the same place. A workspace you own that has other members or a paid plan has to be handed over or deleted first, so nobody else loses their work by surprise.'] },
      { heading: 'Learn more', paragraphs: ['The privacy policy explains what AVEN. stores, why, and which services help us run it.'] },
    ],
  },
];

export const helpBySlug = (slug: string) => helpArticles.find((article) => article.slug === slug);
