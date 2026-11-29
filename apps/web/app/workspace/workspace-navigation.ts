import type { Key } from '../i18n/en';

export const workspaceNavigation = [
  { key: 'nav.home', label: 'Home', href: '/workspace', icon: 'home' },
  { key: 'nav.inbox', label: 'Inbox', href: '/workspace/inbox', icon: 'inbox' },
  { key: 'nav.intake', label: 'Intake', href: '/workspace/intake', icon: 'intake' },
  { key: 'nav.tasks', label: 'My Tasks', href: '/workspace/tasks', icon: 'tasks' },
  { key: 'nav.labels', label: 'Task Labels', href: '/workspace/labels', icon: 'labels' },
  { key: 'nav.projects', label: 'Projects', href: '/workspace/projects', icon: 'projects' },
  { key: 'nav.documents', label: 'Documents', href: '/workspace/documents', icon: 'documents' },
  { key: 'nav.messages', label: 'Messages', href: '/workspace/messages', icon: 'messages' },
  { key: 'nav.whiteboards', label: 'Whiteboards', href: '/workspace/whiteboards', icon: 'whiteboards' },
  { key: 'nav.files', label: 'Files', href: '/workspace/files', icon: 'files' },
  { key: 'nav.knowledge', label: 'Knowledge', href: '/workspace/knowledge', icon: 'knowledge' },
  { key: 'nav.decisions', label: 'Decisions', href: '/workspace/decisions', icon: 'decisions' },
  { key: 'nav.meetings', label: 'Meetings', href: '/workspace/meetings', icon: 'meetings' },
  { key: 'nav.calendar', label: 'Calendar', href: '/workspace/calendar', icon: 'calendar' },
  { key: 'nav.databases', label: 'Databases', href: '/workspace/databases', icon: 'databases' },
  { key: 'nav.intelligence', label: 'Intelligence', href: '/workspace/intelligence', icon: 'intelligence' },
  { key: 'nav.approvals', label: 'Approvals', href: '/workspace/approvals', icon: 'approvals' },
  { key: 'nav.automations', label: 'Automations', href: '/workspace/automations', icon: 'automations' },
  { key: 'nav.analytics', label: 'Analytics', href: '/workspace/analytics', icon: 'analytics' },
  { key: 'nav.activity', label: 'Activity', href: '/workspace/activity', icon: 'activity' },
  { key: 'nav.people', label: 'People', href: '/workspace/members', icon: 'people' },
] as const satisfies readonly { key: Key; label: string; href: string; icon: string }[];

/**
 * The dock's order: every destination, everyday places first. Search and Settings close the list; pinned pages follow them.
 * Each entry is a workspaceNavigation href, '/workspace/search' or '/workspace/settings'. The test in tests/dock-destinations.test.mjs
 * keeps this complete: every module appears exactly once.
 */
export const dockOrder = [
  '/workspace', '/workspace/inbox', '/workspace/tasks', '/workspace/calendar', '/workspace/projects', '/workspace/documents', '/workspace/intelligence',
  '/workspace/messages', '/workspace/meetings', '/workspace/decisions', '/workspace/knowledge', '/workspace/databases', '/workspace/whiteboards', '/workspace/files',
  '/workspace/intake', '/workspace/activity', '/workspace/automations', '/workspace/approvals', '/workspace/analytics', '/workspace/labels', '/workspace/members',
  '/workspace/search', '/workspace/settings',
] as const;
