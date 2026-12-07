/**
 * The public FAQ: the most common questions, answered directly, each pointing to the Help article with the full detail.
 * Keep answers true to the app as it is; the Help Centre (help/articles) holds the depth. Text may contain [links](/path) and **bold**.
 */
export type FaqItem = { q: string; a: string; steps?: string[]; note?: string; help?: string[] };
export type FaqGroup = { id: string; title: string; items: FaqItem[] };

export const faqGroups: FaqGroup[] = [
  { id: 'aven', title: 'AVEN.', items: [
    { q: 'What is AVEN.?', a: 'One workspace for projects, tasks, documents, databases, your calendar, files, knowledge, decisions and messages, with an assistant (AVEN Intelligence) that answers from your workspace and asks before it changes anything.', help: ['what-is-aven'] },
    { q: 'Who is it for?', a: 'People and teams who are tired of keeping one piece of work in five apps: freelancers, students, small businesses and growing teams. Larger organisations can arrange custom terms on Enterprise.', help: ['what-is-aven', 'enterprise-plans'] },
    { q: 'Can I bring my existing work?', a: 'Partly. Tasks and database records import from CSV, files upload into folders (Word, PowerPoint, Excel and PDF text becomes searchable when added to Knowledge), and Google or Outlook calendars sync both ways.', note: 'Word or Markdown files can’t be imported as editable documents yet, and there are no direct importers for other project tools.', help: ['bulk-import-export-tasks', 'database-import-export', 'calendar-sync'] },
  ] },
  { id: 'words', title: 'Words AVEN. uses', items: [
    { q: 'What is a workspace?', a: 'Your own private space in AVEN., where your projects, tasks, documents and files live. You get one when you sign up, and you can make others, for example one for a team and one for a class. Nothing is shared between workspaces.', help: ['workspaces-explained'] },
    { q: 'What is a project?', a: 'A bigger piece of work, like a group assignment, a client job or a launch. It keeps that work’s tasks, deadlines, files and documents together.', help: ['projects'] },
    { q: 'What are members, guests and seats?', a: 'Members are the people who work in a workspace. Guests can read but not change anything, and are free. On Business you pay per seat, which means per member who isn’t a guest.', help: ['members-seats-and-guests'] },
    { q: 'What is an automation?', a: 'A rule that does a routine job for you, like “when a task is finished, tell the person who created it”. You choose what starts it and what it does.', help: ['automations-overview'] },
    { q: 'What is a database?', a: 'A table for keeping track of anything with details, like a reading list, contacts or orders, which you can view as a table, a board, a calendar or a chart. Each row is one item, and each column (a property) is one detail about it, like a due date. A relation is a link from an item to another one, like an assignment to its subject.', help: ['create-a-database'] },
    { q: 'What are AI credits?', a: 'What the AI helper runs on. Each time it reads or writes for you, it uses some credits. The more it reads and writes, the more it uses, so a short question uses fewer than summarising a long document. A short question usually uses at least 2, so the Free plan’s 200 a month cover at most about 100 short questions. Each workspace gets a new allowance on the 1st of every month, shared by everyone in it. Search and your daily summary use none.', help: ['ai-credits'] },
  ] },
  { id: 'getting-started', title: 'Getting started', items: [
    { q: 'How do I get started?', a: 'Create an account with your email, verify it, and you land in your own personal workspace on the Free plan.', steps: ['Set your name, language and time zone in **Settings → General**.', 'Create a project (or start from a starter plan) and add tasks with dates.', 'Invite your team from **People** when you are ready.'], help: ['getting-started', 'create-your-account'] },
    { q: 'How do I invite someone?', a: 'Owners and administrators invite from **People**.', steps: ['Open **People** and choose **Invite someone**.', 'Enter their email and choose a role (Administrator, Manager, Member or Guest).', 'They open the emailed link and sign in with that same address to join.'], note: 'Invitations expire after 7 days and only work for the address they were sent to.', help: ['workspaces-and-members', 'invitation-not-received'] },
    { q: 'What is the difference between a workspace and a project?', a: 'A workspace is a separate space with its own members, plan and settings; nothing is shared between workspaces. A project lives inside a workspace and groups tasks, milestones, files and documents for one piece of work.', help: ['workspaces-explained', 'projects'] },
  ] },
  { id: 'plans-billing', title: 'Plans and billing', items: [
    { q: 'Is there a free plan?', a: 'Yes. Every workspace starts on Free: 3 members, 5 projects, 3 databases, 3 automations, 500 MB of storage and 200 AI credits a month. It doesn’t expire.', help: ['plans-and-billing'] },
    { q: 'How is AVEN. billed?', a: 'Each workspace is billed monthly or yearly in Australian dollars; yearly costs ten months’ price, so two months are free. Plus and Pro are a flat price per workspace; Business is per seat (members who aren’t guests). Payment is taken by Stripe, so AVEN. never sees your card.', help: ['how-billing-works', 'members-seats-and-guests'] },
    { q: 'How do I upgrade?', a: 'Only the workspace owner can.', steps: ['Open **Settings → General → Plan and usage**.', 'Choose a plan under **Plans** and pay on Stripe’s page.', 'The new limits apply as soon as Stripe confirms, usually within seconds, for everyone in the workspace.'], note: 'Once you have a subscription, switch plans from **Manage billing** instead.', help: ['change-or-cancel-your-plan'] },
    { q: 'What happens if I downgrade?', a: 'Nothing is deleted. Everything stays readable and editable; you just can’t add more of something while you are over the new plan’s limit (for example, a sixth project on Free).', note: 'Webhook and AI steps in automations, specialist agents and Analytics stop on plans that don’t include them.', help: ['change-or-cancel-your-plan', 'storage-and-limits'] },
    { q: 'How do I cancel?', a: 'The owner cancels from **Plan and usage → Manage billing**. The plan stays active until the end of the period you paid for, then the workspace moves to Free with all its content intact. You can resume from Manage billing before the end date.', help: ['change-or-cancel-your-plan', 'refunds-and-trials'] },
    { q: 'Do guests count as members?', a: 'No. Guests are free on every plan and don’t use a seat. People in client spaces aren’t members at all.', help: ['members-seats-and-guests'] },
    { q: 'Do you offer trials or refunds?', a: 'There are no paid-plan trials in the app; the Free plan lets you try AVEN. for as long as you like. There is no automatic refund in the app; if you were charged unexpectedly, contact us with the workspace and invoice.', help: ['refunds-and-trials'] },
  ] },
  { id: 'projects-tasks', title: 'Projects and tasks', items: [
    { q: 'Can I make a project private to a team?', a: 'Yes. Set its visibility to team-only in the project’s **Settings**. Only its team, owner and creator, and workspace owners and administrators can see it and its tasks.', note: 'Documents filed in a team-only project are still readable by all members; keep truly sensitive documents in a separate workspace.', help: ['project-visibility'] },
    { q: 'Can tasks repeat or depend on each other?', a: 'Yes. Tasks can repeat daily, weekly or monthly, and can depend on other tasks; a task waiting on unfinished work shows as blocked.', help: ['subtasks-dependencies-repeating'] },
    { q: 'Can I undo deleting a project?', a: 'No, deleting a project is permanent. Its tasks and documents stay in the workspace. If you might need it again, set its status to Archived instead.', help: ['projects', 'missing-workspace-or-content'] },
  ] },
  { id: 'documents-databases', title: 'Documents and databases', items: [
    { q: 'Can I recover an older version of a document?', a: 'Yes. Open the document’s history and restore any earlier version; the current text is kept as a version too.', note: 'Deleting a whole document is permanent.', help: ['document-history-and-recovery'] },
    { q: 'How do I share a document with someone outside?', a: 'Choose **Share** in the document and create a link. Anyone with it can read the document without an account; you choose whether they may download it, and can turn the link off at any time.', help: ['sharing-and-exporting-documents', 'sharing-and-external-access'] },
    { q: 'What can databases do?', a: 'Typed properties (text, number, checkbox, date, status, relation, formula, rollup), seven views (table, list, board, gallery, calendar, timeline, chart) with saved filters and sorting, relations between databases, and CSV import and export.', help: ['create-a-database', 'database-views'] },
  ] },
  { id: 'intelligence', title: 'AVEN Intelligence', items: [
    { q: 'What can the assistant do?', a: 'Answer questions from your workspace (tasks, projects, documents, search, your briefing, and the web where set up), and propose new tasks, documents and events or changes to a task’s status, priority or due date.', help: ['intelligence', 'what-ai-can-access'] },
    { q: 'Will it change things without asking?', a: 'No. Every change is a proposal showing exactly what would change. Nothing happens until you approve it, and approved changes can be undone for 7 days unless someone edited them since.', help: ['ai-proposals-and-approvals'] },
    { q: 'Can it see things I can’t?', a: 'No. It works as you, with your permissions, checked on the server. It can’t read messages, other workspaces or team-only projects you aren’t part of, and it can never delete, share or change permissions.', help: ['what-ai-can-access', 'ai-privacy-and-security'] },
    { q: 'How are AI credits counted?', a: 'The workspace’s monthly allowance for AI: one credit per 1,000 tokens (pieces of words) per model call, and at least one per call. A question can take up to six calls when the assistant looks things up. Questions, writing help, Find with AI and AI automation steps use them; search and briefings don’t. Everyone in the workspace shares one allowance; on Business each paid seat adds 5,000 to it (guests share it but add none). They reset monthly: on your billing day on a paid plan, and on the 1st (UTC) on Free. When they run out, only the AI features pause.', steps: ['See usage in **Settings → General → Plan and usage**.'], help: ['ai-credits', 'ai-credits-used-up'] },
  ] },
  { id: 'automations', title: 'Automations', items: [
    { q: 'What can automations do?', a: 'Run when a task is created, when its status changes, on a daily, weekly or monthly schedule, or by hand; then create or update tasks, notify people, wait, branch on conditions, and (on Pro and above) call webhooks or AI.', help: ['automations-overview'] },
    { q: 'Why didn’t my automation run?', a: 'New automations start turned off. Then check the trigger, the run history (a failed step says why), your plan for webhook and AI steps, and the workspace AI policy.', help: ['automation-not-running'] },
  ] },
  { id: 'teams-security', title: 'Teams and security', items: [
    { q: 'How do permissions work?', a: 'Each person has one role per workspace: Owner, Administrator, Manager, Member or Guest. The server checks the role on every request, so hiding a button is never the only protection.', help: ['permission-model'] },
    { q: 'How do I change someone’s role, or my own?', a: 'Owners and administrators change roles on **People**. You can’t change your own role; ask an owner or administrator. Administrators can’t create or change other administrators.', help: ['workspaces-and-members'] },
    { q: 'How do I give a client access without showing everything?', a: 'Use a **client space** on the project: they see only the milestones, documents and files you choose, can send requests to your Intake, and are never workspace members. The Guest role, by contrast, can read the whole workspace.', help: ['client-spaces', 'sharing-and-external-access'] },
    { q: 'How do I sign in, and is my password stored?', a: 'With your verified email, through Clerk, a dedicated sign-in service. AVEN. never stores your password; manage sign-in in **Settings → Security**.', help: ['sign-in-and-account-security'] },
    { q: 'Can I export or delete my data?', a: 'Yes. **Settings → General → Your data → Download my data** downloads a copy. **Delete my account** in the same place deletes it after you hand over or delete shared or paid workspaces you own.', help: ['your-data'] },
  ] },
  { id: 'integrations', title: 'Integrations', items: [
    { q: 'How do I connect Google Calendar or Outlook?', a: 'Owners and administrators connect from **Settings → Connected apps**.', steps: ['Choose Google Calendar or Outlook and sign in to that account.', 'Allow access; the first sync starts straight away.', 'Optionally turn on **Also send events made in AVEN.**'], note: 'Calendars sync about every 5 minutes (more often while the calendar is open).', help: ['calendar-sync', 'calendar-sync-problems'] },
    { q: 'Does AVEN. integrate with Slack, Drive or Zapier?', a: 'Not directly yet. Automations can send webhooks to any https service that accepts them, which covers many tools.', help: ['integrations', 'webhooks-and-ai-steps'] },
  ] },
  { id: 'platforms', title: 'Platforms', items: [
    { q: 'Where can I use AVEN.?', a: 'In current versions of Chrome, Edge, Safari and Firefox on computers, tablets and phones. You can install it from the browser to open in its own window.', help: ['devices-and-browsers'] },
    { q: 'Are there desktop and mobile apps?', a: 'Native apps for Mac, Windows, iPhone and iPad are being prepared but aren’t in app stores yet; the browser version works on all of these. There is no Android app.', help: ['devices-and-browsers'] },
    { q: 'Does it work offline?', a: 'Partly. Task edits, document writing and quick captures are kept on your device and sent when you reconnect. Everything else needs a connection, and pages aren’t stored for offline reading.', help: ['working-offline'] },
    { q: 'Which languages are supported?', a: 'English, German, French and Spanish, chosen in **Settings → General → Language**.', help: ['languages-and-accessibility'] },
  ] },
  { id: 'troubleshooting', title: 'Troubleshooting', items: [
    { q: 'I can’t sign in or my code didn’t arrive.', a: 'Check you are using the email your account was created with, look in spam for the code, and request a new one (only the newest works).', help: ['cant-sign-in'] },
    { q: 'Where did my document go?', a: 'Check you are in the right workspace, search for it, and check Activity for a “deleted” entry. Deleted documents can’t be restored, but earlier versions of an existing document can.', help: ['missing-workspace-or-content'] },
    { q: 'Why is AVEN Intelligence not working?', a: 'The message usually says why: no AI provider set up, the workspace’s credits used up, too many requests at once, or the AI policy turned it off.', help: ['ai-not-working', 'ai-credits-used-up'] },
    { q: 'My upload failed.', a: 'Files can be up to 25 MB by default, and the workspace must have storage left. Deleted files and old versions still count until removed from the trash.', help: ['storage-and-upload-problems'] },
  ] },
];
