import type { Payload, Selectors, Variant } from './experience-rules.js';

/**
 * The approved copy that ships with AVEN. A published row with the same key in the database replaces an entry here. Every line must describe
 * something the product does today (see web/app/(site)/site-content.ts). Prices and plan limits are never written here.
 */
const v = (slot: string, name: string, selectors: Selectors, payload: Payload): Variant => ({ key: `${slot}.${name}`, slot, selectors, payload });
const role = (slot: string, key: string, payload: Payload) => v(slot, key, { role: key }, payload);

const hero = (key: string, kicker: string, headline: string, lead: string, cta: string) => role('home.hero', key, { kicker, headline, lead, cta, ctaSecondary: 'See how it works' });

const heroes = [
  hero('student', 'For students', 'Your semester. Organised.', 'Keep assignments, notes, deadlines and group projects for every subject together, with study cards and an assistant that asks before it changes anything.', 'Start organising your studies'),
  hero('professional', 'For professionals', 'Your working day, in one clear place.', 'Tasks, calendar, notes and files side by side, so the next thing to do is always obvious. AVEN Intelligence suggests, and you decide.', 'Start organising your work'),
  hero('entrepreneur', 'For entrepreneurs', 'Build, organise and grow with clarity.', 'Turn ideas into projects, record the decisions behind them and let simple automations handle the routine while you build.', 'Start building'),
  hero('business_owner', 'For business owners', 'Your entire operation. Connected.', 'Projects, responsibilities, approvals and reports in one workspace, with roles that control who sees and changes what.', 'Set up your workspace'),
  hero('construction', 'For construction teams', 'Every project. Every deadline. Under control.', 'Milestones, site tasks, schedules, drawings and responsibilities for each job, in one place the whole crew can check.', 'Plan your first job'),
  hero('freelancer', 'For freelancers', 'Every client job, neatly in order.', 'Run each job as a project with its tasks, files and deadlines, and show a client only what you choose.', 'Start with one client'),
  hero('developer', 'For developers', 'Technical work, documented and moving.', 'Task dependencies, linked documents, structured databases and workflows with signed webhooks, in one workspace.', 'Open a workspace'),
];

const usecase = (objective: string, title: string, body: string, slug: string) => v(`usecase.${objective}`, 'general', {}, { title, body, href: `/features/${slug}` });
const usecases = [
  usecase('organise_work', 'Plan today in one list', 'Capture tasks as they arrive, give them dates and see your day beside your calendar.', 'tasks'),
  usecase('manage_projects', 'See where each project stands', 'Milestones, tasks, files and people in one place, with progress from finished work.', 'projects'),
  usecase('track_deadlines', 'Never lose a due date', 'Due dates appear on your calendar, and Project Radar points at what is slipping.', 'calendar'),
  usecase('productivity', 'Spend less time arranging work', 'Plan your day, focus on one thing and let the assistant draft the next steps for your approval.', 'tasks'),
  usecase('coordinate_teams', 'Everyone knows their part', 'Assign work, set roles and talk about a task where it lives.', 'messages'),
  usecase('business_operations', 'Run operations from one place', 'Projects, records, approvals and reports that share the same people and permissions.', 'analytics'),
  usecase('automate', 'Hand off the repetitive steps', 'Start a workflow when something changes, and check each run step by step.', 'automations'),
  usecase('studies', 'Keep each subject together', 'Notes, deadlines and study cards for every subject, ready when exams arrive.', 'documents'),
  usecase('assignments', 'Break assignments into steps', 'Give each part a date, track what is left and share group work.', 'projects'),
  usecase('performance', 'See how work is really going', 'Charts built from your real tasks and projects, not typed-in percentages.', 'analytics'),
  usecase('decisions', 'Record why you chose', 'Keep each decision with its reasons and see what it affects.', 'decisions'),
  usecase('knowledge', 'Find what you already wrote', 'Documents and the Knowledge Hub, searchable by meaning.', 'knowledge'),
  usecase('resources', 'Match people to the work', 'Calendars, workload and shared records show who has room.', 'projects'),
  usecase('personal', 'Keep life admin in view', 'Personal tasks, reminders and documents in your own workspace.', 'tasks'),
  usecase('grow_business', 'Turn plans into progress', 'Roadmaps, decisions and routine automations as the business grows.', 'projects'),
  v('usecase.manage_projects', 'construction', { role: 'construction' }, { title: 'Run each job to its milestones', body: 'Stages, site tasks, drawings and who is responsible, on one timeline.', href: '/features/projects' }),
  v('usecase.assignments', 'student', { role: 'student' }, { title: 'Break each assessment into steps', body: 'Set a date for research, drafting and checking, and share group work with classmates.', href: '/features/projects' }),
];

const feature = (slug: string, key: string, title: string, intro: string, points: string[]) => role(`feature.${slug}`, key, { title, intro, points: points.join('\n') });
const featurePages = [
  feature('projects', 'student', 'Coursework that stays on track.', 'Make a project for an assessment or a group assignment, with its tasks, files and due date in one place.', ['Coursework and assessments', 'Group projects', 'Deadlines', 'Study planning']),
  feature('projects', 'professional', 'Every piece of work, with its next step.', 'Give bigger work its own home, so the tasks, files and dates are never scattered.', ['Clear next actions', 'Milestones', 'Files beside tasks', 'Templates for repeat work']),
  feature('projects', 'entrepreneur', 'Turn an idea into a plan.', 'Break a launch into milestones and tasks, keep the budget beside it and see what is ready to start.', ['Launch plans', 'Budgets', 'Dependencies', 'Starter templates']),
  feature('projects', 'business_owner', 'Delivery you can see.', 'Each operational project shows its owner, team, budget and progress from completed work.', ['Operational projects', 'Resource allocation', 'Team responsibilities', 'Delivery performance']),
  feature('projects', 'construction', 'Every job, from first stage to handover.', 'Keep milestones, site tasks, schedules, drawings and responsibilities for each job together.', ['Project milestones', 'Site coordination', 'Responsibilities and scheduling', 'Documentation']),
  feature('projects', 'freelancer', 'One project per client job.', 'Tasks, files and dates for each job, with a client space when you want the client to see progress.', ['Client work', 'Deadlines', 'Files and approvals', 'Client spaces']),
  feature('projects', 'developer', 'Ship with the plan in view.', 'Dependencies, milestones and templates for releases, with documentation linked to the work.', ['Releases', 'Dependencies', 'Linked documentation', 'Templates']),
  feature('tasks', 'student', 'Every deadline, one list.', 'Add readings, drafts and revision as tasks with dates, and see them on your calendar.', ['Readings and drafts', 'Revision', 'Group tasks', 'Reminders']),
  feature('tasks', 'business_owner', 'Clear ownership for every job.', 'Assign work, set priorities and see what is overdue before it becomes a problem.', ['Assignments', 'Priorities', 'Overdue work', 'Repeating tasks']),
  feature('tasks', 'construction', 'Site tasks with a name and a date.', 'Give each job on site an owner, a due date and a checklist, and link tasks that depend on each other.', ['Site checklists', 'Owners and dates', 'Dependencies', 'Works offline']),
  feature('documents', 'student', 'Notes for every subject.', 'Write lecture notes and drafts, comment with classmates and turn notes into study material.', ['Lecture notes', 'Essay drafts', 'Group editing', 'Study material']),
  feature('documents', 'construction', 'Job paperwork where the job is.', 'Keep method statements, meeting notes and checklists beside the project they belong to.', ['Meeting notes', 'Checklists', 'Version history', 'Sharing by link']),
  feature('calendar', 'student', 'Classes and due dates together.', 'See lectures, study time and deadlines in one calendar, connected to Google or Outlook if you use them.', ['Lectures', 'Study time', 'Due dates', 'Calendar sync']),
  feature('calendar', 'construction', 'The schedule everyone checks.', 'Milestones, deliveries you add as events and task dates in one view.', ['Milestones', 'Events', 'Task dates', 'Calendar sync']),
  feature('automations', 'student', 'Let reminders set themselves up.', 'For example: create a follow-up task when an assignment’s status changes.', ['Follow-up tasks', 'Reminders', 'Status changes', 'Run history']),
  feature('automations', 'business_owner', 'Routine steps that run themselves.', 'Trigger workflows when statuses change or an approval is needed.', ['Status triggers', 'Approvals', 'Notifications', 'Run history']),
  feature('analytics', 'business_owner', 'Operations in numbers you can trust.', 'Completion and activity figures come from the work itself.', ['Completion', 'Workload', 'Project progress', 'AI usage']),
];

const pricing = (key: string, title: string, body: string) => role('pricing.intro', key, { title, body });
const pricingNotes = [
  pricing('student', 'Choosing a plan as a student', 'Start on Free and move up only if you need more room or a Pro feature. Prices are the same for everyone; choosing “Student” here does not change them.'),
  pricing('professional', 'Choosing a plan for your own work', 'Start on Free. Compare the limits below when you need more projects, storage or AI credits.'),
  pricing('entrepreneur', 'Choosing a plan while you build', 'Start on Free, then compare member and automation limits as people join you.'),
  pricing('business_owner', 'Choosing a plan for a business', 'Compare member limits, roles and per-seat allowances. Business is priced per person, and guests are free.'),
  pricing('construction', 'Choosing a plan for your jobs', 'Count your active projects and who needs to edit, then compare those limits below.'),
  pricing('freelancer', 'Choosing a plan as a freelancer', 'Start on Free. Compare project and storage limits as your client list grows.'),
  pricing('developer', 'Choosing a plan for technical work', 'Compare automation, database and AI credit limits below.'),
];

const section = (kind: 'empty' | 'guide', name: string, key: string, selectors: Selectors, title: string, body: string) => v(`${kind}.${name}`, key, selectors, { title, body });
const app = [
  section('empty', 'projects', 'student', { role: 'student' }, 'Create your first study project', 'Organise assignments, resources and deadlines in one place.'),
  section('empty', 'projects', 'business_owner', { role: 'business_owner' }, 'Create your first operational project', 'Organise responsibilities, deliverables and timelines.'),
  section('empty', 'projects', 'construction', { role: 'construction' }, 'Create your first job', 'Set out stages, site tasks, documents and who is responsible.'),
  section('empty', 'projects', 'freelancer', { role: 'freelancer' }, 'Create your first client project', 'Keep the tasks, files and deadlines for one job together.'),
  section('empty', 'projects', 'entrepreneur', { role: 'entrepreneur' }, 'Turn your first idea into a project', 'Give it milestones and a first set of tasks.'),
  section('empty', 'projects', 'professional', { role: 'professional' }, 'Create your first work project', 'Group the tasks and files for one outcome.'),
  section('empty', 'tasks', 'student', { role: 'student' }, 'Nothing open. Add your next deadline', 'A reading, a draft or an exam: give it a date.'),
  section('empty', 'tasks', 'business_owner', { role: 'business_owner' }, 'Nothing open. Add the next job', 'Give it an owner and a due date.'),
  section('empty', 'tasks', 'construction', { role: 'construction' }, 'Nothing open. Add the next site task', 'Name who does it and by when.'),
  section('empty', 'documents', 'student', { role: 'student' }, 'Start your first subject notes', 'One page per subject or lecture keeps revision easy.'),
  section('empty', 'documents', 'construction', { role: 'construction' }, 'Start your first job document', 'Meeting notes, checklists and method statements live here.'),
  section('guide', 'automations', 'student', { role: 'student' }, 'What an automation can do', 'It can create a task for you when something changes, such as an assignment moving to “in review”.'),
  section('guide', 'automations', 'business_owner', { role: 'business_owner' }, 'Where automations help operations', 'Trigger workflows when project statuses change or an approval is required.'),
  section('guide', 'automations', 'beginner', { knowledge: 'beginner' }, 'What is an automation?', 'A rule you write once: when something happens (the trigger), AVEN does a step for you (the action).'),
  section('guide', 'automations', 'expert', { knowledge: 'expert' }, 'Automations', 'Event and schedule triggers, conditions, approvals, versions and signed webhooks; every run is recorded step by step.'),
  section('guide', 'projects', 'beginner', { knowledge: 'beginner' }, 'What is a project?', 'A bigger piece of work made of smaller tasks, with its own dates, files and people.'),
  section('guide', 'projects', 'construction', { role: 'construction' }, 'Projects as jobs', 'Use one project per job; milestones mark stages and dependencies show what must finish first.'),
  section('guide', 'intelligence', 'beginner', { knowledge: 'beginner' }, 'What the assistant does', 'Ask about your work in everyday words. It cannot change anything until you say yes.'),
  section('guide', 'documents', 'beginner', { knowledge: 'beginner' }, 'Writing in AVEN', 'Type / on an empty line to add headings, lists and tables.'),
  section('guide', 'analytics', 'beginner', { knowledge: 'beginner' }, 'Reading these numbers', '“Completion” is the share of tasks finished in the period shown.'),
];

export const builtInContent: Variant[] = [...heroes, ...usecases, ...featurePages, ...pricingNotes, ...app];
export const appSlots = [...new Set(app.map((variant) => variant.slot))];
