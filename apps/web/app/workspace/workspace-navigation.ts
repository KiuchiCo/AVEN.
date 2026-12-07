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
  { key: 'sy.nav.pulse', label: 'Pulse', href: '/workspace/intelligence/pulse', icon: 'pulse' },
  { key: 'sy.nav.focus', label: 'Focus', href: '/workspace/intelligence/focus', icon: 'focus' },
  { key: 'sy.nav.planner', label: 'Planner', href: '/workspace/intelligence/planner', icon: 'planner' },
  { key: 'sy.nav.workload', label: 'Workload', href: '/workspace/intelligence/workload', icon: 'workload' },
  { key: 'nav.activity', label: 'Activity', href: '/workspace/activity', icon: 'activity' },
  { key: 'nav.people', label: 'People', href: '/workspace/members', icon: 'people' },
] as const satisfies readonly { key: Key; label: string; href: string; icon: string }[];

/** The dock holds the places people use every day; everything else is one click away in its More apps panel, in these groups. */
export const dockCore = [
  '/workspace', '/workspace/inbox', '/workspace/tasks', '/workspace/calendar', '/workspace/projects', '/workspace/documents', '/workspace/intelligence', '/workspace/messages',
] as const;

/**
 * The More apps panel, group by group. Each entry is a workspaceNavigation href, '/workspace/search' or '/workspace/settings'.
 * tests/dock-destinations.test.mjs keeps the dock and the panel together complete: every module appears exactly once.
 */
export const moreApps = [
  { key: 'dock.g.create', items: ['/workspace/whiteboards', '/workspace/files', '/workspace/databases', '/workspace/knowledge'] },
  { key: 'dock.g.plan', items: ['/workspace/intelligence/pulse', '/workspace/intelligence/focus', '/workspace/intelligence/planner', '/workspace/intelligence/workload'] },
  { key: 'dock.g.team', items: ['/workspace/meetings', '/workspace/decisions', '/workspace/intake', '/workspace/members'] },
  { key: 'dock.g.run', items: ['/workspace/automations', '/workspace/approvals', '/workspace/analytics', '/workspace/activity', '/workspace/labels', '/workspace/search', '/workspace/settings'] },
] as const satisfies readonly { key: Key; items: readonly string[] }[];

export type DockGroup = { key: Key; items: readonly string[] };
/**
 * The dock rearranged for an order, Home always first. A suggested order only reorders the main apps already on the dock; an order the
 * person made themselves may also bring other apps onto it. Without an order it is exactly the standard dock. Nothing is ever removed.
 */
export function arrangeDock(order?: readonly string[] | null, own = false): { core: readonly string[]; groups: readonly DockGroup[] } {
  if (!order?.length) return { core: dockCore, groups: moreApps };
  const places = new Set<string>([...dockCore, ...moreApps.flatMap((group) => group.items)]);
  const ranked = [...new Set(order)].filter((href) => places.has(href) && href !== '/workspace' && href !== '/workspace/search' && href !== '/workspace/settings');
  const rank = (href: string) => { const at = ranked.indexOf(href); return at < 0 ? ranked.length : at; };
  const core: string[] = own ? [...new Set<string>(['/workspace', ...ranked, ...dockCore])].slice(0, dockCore.length) : ['/workspace', ...dockCore.filter((href) => href !== '/workspace').sort((a, b) => rank(a) - rank(b))];
  const left = (items: readonly string[]) => items.filter((href) => !core.includes(href)).sort((a, b) => rank(a) - rank(b));
  const groups: DockGroup[] = [{ key: 'dock.g.everyday', items: left(dockCore) }, ...moreApps.map((group) => ({ key: group.key, items: left(group.items) }))];
  return { core, groups: groups.filter((group) => group.items.length) };
}
