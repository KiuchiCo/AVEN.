import { BadRequestException } from '@nestjs/common';

/**
 * Command Dashboard rules. Every widget reads one real AVEN system (the endpoint is named here); a widget a person's role cannot use shows a
 * permission state instead of data. Layouts sit on a 12-column grid. Presets only use widgets that exist.
 */
export const widgets = {
  pulse: { title: 'Pulse', source: '/pulse', minW: 4, lead: false },
  tasks: { title: 'My tasks', source: '/tasks', minW: 3, lead: false },
  events: { title: 'Today', source: '/intelligence/briefing', minW: 3, lead: false },
  projects: { title: 'Project progress', source: '/dashboard', minW: 3, lead: false },
  portfolio: { title: 'Project risk', source: '/portfolio', minW: 4, lead: false },
  workload: { title: 'Workload', source: '/workload', minW: 4, lead: false },
  planner: { title: 'My plan', source: '/planner/plans', minW: 3, lead: false },
  focus: { title: 'Focus', source: '/focus/stats', minW: 3, lead: false },
  approvals: { title: 'Approvals', source: '/approvals?status=pending', minW: 3, lead: false },
  mission: { title: 'Mission Control', source: '/mission', minW: 4, lead: false },
  decisions: { title: 'Decisions to review', source: '/decisions/insights', minW: 3, lead: false },
  learning: { title: 'Study', source: '/learning/due', minW: 3, lead: false },
  memory: { title: 'Memory', source: '/memory', minW: 3, lead: false },
  automations: { title: 'Automations', source: '/workflows/suggestions', minW: 3, lead: false },
  governance: { title: 'Security alerts', source: '/governance', minW: 4, lead: true },
  command: { title: 'Command', source: '/command/preview', minW: 4, lead: false },
} as const;
export type WidgetKey = keyof typeof widgets;
export type LayoutItem = { id: string; widget: WidgetKey; x: number; y: number; w: number; h: number; pinned: boolean; hidden: boolean };

const keys = Object.keys(widgets) as WidgetKey[];
const bad = (message: string): never => { throw new BadRequestException(message); };

export function parseLayout(value: unknown): LayoutItem[] {
  if (!Array.isArray(value) || value.length > 24) return bad('A dashboard holds up to 24 widgets.');
  const seen = new Set<string>();
  return value.map((raw, index) => {
    const item = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
    const widget = keys.includes(item.widget as WidgetKey) ? item.widget as WidgetKey : bad('Choose a widget AVEN provides.');
    const id = typeof item.id === 'string' && /^[a-z0-9-]{1,40}$/.test(item.id) ? item.id : `${widget}-${index}`;
    if (seen.has(id)) bad('Each widget needs its own id.'); seen.add(id);
    const int = (key: string, min: number, max: number, fallback: number) => (item[key] === undefined ? fallback : Number.isInteger(item[key]) && (item[key] as number) >= min && (item[key] as number) <= max ? item[key] as number : bad(`${key} must be a whole number from ${min} to ${max}.`));
    const w = int('w', widgets[widget].minW, 12, Math.max(widgets[widget].minW, 4));
    return { id, widget, x: Math.min(int('x', 0, 11, 0), 12 - w), y: int('y', 0, 200, index), w, h: int('h', 1, 4, 2), pinned: item.pinned === true, hidden: item.hidden === true };
  });
}

/** Pinned widgets first, then top-to-bottom, left-to-right: the order screen readers and narrow screens use. */
export const ordered = (layout: LayoutItem[]) => [...layout].sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.y - b.y || a.x - b.x);

const row = (list: [WidgetKey, number][]): LayoutItem[] => { let x = 0; let y = 0; return list.map(([widget, w], index) => { if (x + w > 12) { x = 0; y += 2; } const item = { id: `${widget}-${index}`, widget, x, y, w, h: 2, pinned: index === 0, hidden: false }; x += w; return item; }); };

export const presets: Record<string, { name: string; description: string; layout: LayoutItem[] }> = {
  student: { name: 'Student', description: 'Study cards, focus time, deadlines and your plan.', layout: row([['learning', 6], ['focus', 6], ['tasks', 6], ['events', 6], ['pulse', 12], ['planner', 6], ['command', 6]]) },
  freelancer: { name: 'Freelancer', description: 'Client work, time, approvals and automations.', layout: row([['pulse', 6], ['tasks', 6], ['projects', 6], ['planner', 6], ['approvals', 4], ['focus', 4], ['automations', 4]]) },
  'project-manager': { name: 'Project manager', description: 'Risk, workload, decisions and approvals across projects.', layout: row([['portfolio', 6], ['pulse', 6], ['workload', 12], ['decisions', 4], ['approvals', 4], ['mission', 4]]) },
  developer: { name: 'Developer', description: 'Your tasks, focus, automations and AI runs.', layout: row([['tasks', 6], ['focus', 6], ['automations', 4], ['mission', 4], ['command', 4], ['pulse', 12]]) },
  researcher: { name: 'Researcher', description: 'Memory, Knowledge, study and decisions.', layout: row([['memory', 6], ['learning', 6], ['decisions', 6], ['command', 6], ['focus', 6], ['pulse', 6]]) },
  'business-owner': { name: 'Business owner', description: 'Risk, workload, security and what waits for you.', layout: row([['portfolio', 6], ['pulse', 6], ['workload', 6], ['governance', 6], ['approvals', 6], ['decisions', 6]]) },
  executive: { name: 'Executive', description: 'Portfolio risk, decisions and alerts at a glance.', layout: row([['portfolio', 12], ['decisions', 6], ['governance', 6], ['pulse', 12]]) },
  personal: { name: 'Personal', description: 'Today, your tasks, focus and study.', layout: row([['events', 6], ['tasks', 6], ['focus', 4], ['learning', 4], ['planner', 4], ['pulse', 12]]) },
};
