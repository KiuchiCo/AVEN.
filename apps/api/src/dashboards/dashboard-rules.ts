import { BadRequestException } from '@nestjs/common';
import { uuidPattern } from '../common/parse.js';

/**
 * Dashboard rules: the one widget catalogue (sizes and settings), layout validation and the starter templates. Every widget reads a real
 * AVEN system; a widget a person's role or plan cannot use says so instead of showing data. Layouts sit on a 12-column grid.
 */
export const columns = 12;
export const limits = { widgets: 60, maxH: 10, rows: 600 };
export const categories = ['productivity', 'projects', 'calendar', 'documents', 'knowledge', 'ai', 'analytics', 'communication', 'learning', 'business', 'custom'] as const;
export type Category = (typeof categories)[number];
export type Size = 'S' | 'M' | 'L';
export const settingNames = ['title', 'showTitle', 'showDescription', 'emphasis', 'compact', 'limit', 'projectId', 'status', 'priority', 'sort', 'range', 'details', 'text', 'links', 'items'] as const;
export type Setting = (typeof settingNames)[number];

export type WidgetDef = { category: Category; minW: number; minH: number; maxW: number; maxH: number; settings: readonly Setting[]; multi: boolean; lead: boolean };
const w = (category: Category, minW: number, minH: number, settings: Setting[] = [], extra: Partial<WidgetDef> = {}): WidgetDef => ({ category, minW, minH, maxW: 12, maxH: limits.maxH, settings: ['title', 'showTitle', 'showDescription', 'emphasis', 'compact', ...settings], multi: false, lead: false, ...extra });
const list: Setting[] = ['limit', 'details'];
const tasks: Setting[] = ['limit', 'projectId', 'priority', 'sort', 'details'];

/** Keys are stored in people's layouts and Marketplace listings: add new ones, never rename. */
export const widgets = {
  tasks: w('productivity', 3, 2, [...tasks, 'status'], { multi: true }),
  todayTasks: w('productivity', 3, 2, tasks),
  upcomingTasks: w('productivity', 3, 2, [...tasks, 'range']),
  overdueTasks: w('productivity', 3, 2, tasks),
  taskProgress: w('productivity', 3, 2, ['projectId'], { multi: true }),
  focusTimer: w('productivity', 3, 2, []),
  focus: w('productivity', 3, 2, list),
  planner: w('productivity', 3, 2, list),

  projects: w('projects', 3, 2, [...list, 'sort']),
  projectOverview: w('projects', 3, 3, ['projectId', 'details'], { multi: true }),
  timeline: w('projects', 6, 3, ['projectId', 'limit'], { multi: true }),
  deadlines: w('projects', 3, 2, [...list, 'range']),
  portfolio: w('projects', 3, 2, list),

  agenda: w('calendar', 3, 2, ['details']),
  week: w('calendar', 6, 3, []),
  month: w('calendar', 6, 4, []),
  events: w('calendar', 3, 2, list),
  meetings: w('calendar', 3, 2, list),

  documents: w('documents', 3, 2, [...list, 'projectId'], { multi: true }),
  favourites: w('documents', 3, 2, list),

  knowledge: w('knowledge', 3, 2, list),
  memory: w('knowledge', 3, 2, list),
  connections: w('knowledge', 3, 3, ['projectId', 'limit'], { multi: true }),

  assistant: w('ai', 3, 2, []),
  command: w('ai', 4, 1, [], { maxH: 3 }),
  pulse: w('ai', 4, 2, list),
  aiCredits: w('ai', 3, 2, [], { maxH: 4 }),
  aiConversations: w('ai', 3, 2, list),
  agents: w('ai', 3, 2, list),
  mission: w('ai', 4, 2, list),
  activeAutomations: w('ai', 3, 2, list),
  automations: w('ai', 3, 2, list),

  completion: w('analytics', 3, 2, ['range']),
  aiUsage: w('analytics', 3, 2, ['range']),
  projectStats: w('analytics', 4, 2, list),

  inbox: w('communication', 3, 2, list),
  messages: w('communication', 3, 2, list),
  approvals: w('communication', 3, 2, list),
  activity: w('communication', 3, 2, list),

  learning: w('learning', 3, 2, list),
  learningForecast: w('learning', 3, 2, []),
  studyPacks: w('learning', 3, 2, list),

  team: w('business', 3, 2, list),
  workload: w('business', 4, 2, list),
  workspaceStats: w('business', 4, 2, []),
  decisions: w('business', 3, 2, list),
  governance: w('business', 4, 2, list, { lead: true }),

  note: w('custom', 3, 2, ['text'], { multi: true }),
  links: w('custom', 3, 2, ['links'], { multi: true }),
  checklist: w('custom', 3, 2, ['items'], { multi: true }),
} as const satisfies Record<string, WidgetDef>;
export type WidgetKey = keyof typeof widgets;

/** Settings that hold what a person typed or picked inside this workspace. They never leave with a shared Marketplace template. */
export const privateSettings = ['title', 'projectId', 'text', 'links', 'items'];

export type Config = Record<string, unknown>;
export type LayoutItem = { id: string; widget: WidgetKey; x: number; y: number; w: number; h: number; pinned: boolean; hidden: boolean; collapsed: boolean; config: Config };

const keys = Object.keys(widgets) as WidgetKey[];
const bad = (message: string): never => { throw new BadRequestException(message); };
const record = (value: unknown) => (value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {});
const oneOf = (value: unknown, allowed: readonly unknown[], label: string) => (allowed.includes(value) ? value : bad(`${label} is not a valid choice.`));
const short = (value: unknown, max: number, label: string) => (typeof value === 'string' && value.length <= max ? value : bad(`${label} can be at most ${max} characters of text.`));
const array = (value: unknown, max: number, label: string) => (Array.isArray(value) && value.length <= max ? value : bad(`${label} can hold at most ${max} entries.`));
/** Web addresses, or a page inside AVEN. Anything else (javascript:, data:, protocol-relative) is refused. */
export const safeHref = (value: string) => /^https?:\/\/[^\s]+$/i.test(value) || /^\/workspace(?:[/?#][^\s\\]*)?$/.test(value);

/** A widget keeps only the settings its type declares, each one checked. Empty values are dropped. */
export function parseConfig(widget: WidgetKey, value: unknown): Config {
  const input = record(value); const out: Config = {};
  for (const name of widgets[widget].settings as readonly Setting[]) {
    const given = input[name];
    if (given === undefined || given === null || given === '') continue;
    switch (name) {
      case 'title': out.title = short(given, 60, 'A title'); break;
      case 'limit': out.limit = Number.isInteger(given) && (given as number) >= 1 && (given as number) <= 30 ? given : bad('Show between 1 and 30 rows.'); break;
      case 'projectId': out.projectId = typeof given === 'string' && uuidPattern.test(given) ? given.toLowerCase() : bad('Choose a project.'); break;
      case 'status': if (given === 'BLOCKED') break; /* tasks have no Blocked status; an older saved widget keeps working unfiltered */ out.status = oneOf(given, ['TODO', 'IN_PROGRESS', 'IN_REVIEW'], 'Status'); break;
      case 'priority': out.priority = oneOf(given, ['LOW', 'MEDIUM', 'HIGH', 'URGENT'], 'Priority'); break;
      case 'sort': out.sort = oneOf(given, ['due', 'priority', 'title', 'updated'], 'Sort'); break;
      case 'range': out.range = oneOf(given, [7, 30, 90], 'Range'); break;
      case 'details': case 'showTitle': case 'showDescription': case 'emphasis': case 'compact': out[name] = typeof given === 'boolean' ? given : bad(`${name} must be true or false.`); break;
      case 'text': out.text = short(given, 4000, 'A note'); break;
      case 'links': out.links = array(given, 20, 'Links').map((raw) => { const row = record(raw); const href = short(row.href, 500, 'A link address'); return safeHref(href as string) ? { label: short(row.label, 60, 'A link name'), href } : bad('Links must start with https://, http:// or /workspace.'); }); break;
      case 'items': out.items = array(given, 50, 'A list').map((raw) => { const row = record(raw); return { text: short(row.text, 200, 'A list entry'), done: row.done === true }; }); break;
    }
  }
  return out;
}

type Box = { id: string; x: number; y: number; w: number; h: number; pinned?: boolean };
export const collides = (a: Box, b: Box) => a.id !== b.id && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Floats every widget to the highest free row of its columns, in reading order (pinned first), so a stored layout never overlaps. Mirrors web/app/workspace/dashboard/grid.ts. */
export function compact<T extends Box>(items: T[]): T[] {
  const placed: T[] = [];
  for (const item of ordered(items)) {
    let y = 0;
    for (let hit = placed.find((other) => collides({ ...item, y }, other)); hit; hit = placed.find((other) => collides({ ...item, y }, other))) y = hit.y + hit.h;
    placed.push({ ...item, y });
  }
  return placed;
}

/** Pinned widgets first, then top-to-bottom, left-to-right: the order screen readers and narrow screens use. */
export function ordered<T extends Box>(layout: T[]): T[] { return [...layout].sort((a, b) => Number(b.pinned ?? false) - Number(a.pinned ?? false) || a.y - b.y || a.x - b.x); }

/** Fills rows left to right in the given order: templates, and layouts saved before widgets had real positions. */
export function flow<T extends Box>(items: T[]): T[] {
  let x = 0; let y = 0; let tall = 0;
  return compact(items.map((item) => {
    if (x + item.w > columns) { y += tall; x = 0; tall = 0; }
    const next = { ...item, x, y }; x += item.w; tall = Math.max(tall, item.h); return next;
  }));
}

export function parseLayout(value: unknown): LayoutItem[] {
  if (!Array.isArray(value) || value.length > limits.widgets) return bad(`A dashboard holds up to ${limits.widgets} widgets.`);
  const seen = new Set<string>(); const single = new Set<string>();
  const items = value.map((raw, index) => {
    const item = record(raw);
    const widget = keys.includes(item.widget as WidgetKey) ? item.widget as WidgetKey : bad('Choose a widget AVEN provides.');
    const def: WidgetDef = widgets[widget];
    const id = typeof item.id === 'string' && /^[A-Za-z0-9-]{1,40}$/.test(item.id) ? item.id : `${widget}-${index}`;
    if (seen.has(id)) bad('Each widget needs its own id.'); seen.add(id);
    if (!def.multi) { if (single.has(widget)) bad('That widget can be on a dashboard only once.'); single.add(widget); }
    const int = (key: string, min: number, max: number, fallback: number) => (item[key] === undefined ? fallback : Number.isInteger(item[key]) && (item[key] as number) >= min && (item[key] as number) <= max ? item[key] as number : bad(`${key} must be a whole number from ${min} to ${max}.`));
    const width = int('w', def.minW, def.maxW, Math.max(def.minW, 4));
    return { id, widget, x: Math.min(int('x', 0, columns - 1, 0), columns - width), y: int('y', 0, limits.rows, index), w: width, h: int('h', def.minH, def.maxH, Math.max(def.minH, 2)), pinned: item.pinned === true, hidden: item.hidden === true, collapsed: item.collapsed === true, config: parseConfig(widget, item.config) };
  });
  return settle(items, compact);
}

/**
 * A stored layout as it is read: sizes brought inside today's limits, unknown widgets and extra copies left out, and anything saved before
 * real positions (gridVersion 1: the order was what showed) packed into rows. Never throws, so an old dashboard always opens.
 */
export function readLayout(value: unknown, gridVersion: number): LayoutItem[] {
  const single = new Set<string>();
  const items = (Array.isArray(value) ? value : []).flatMap((raw, index) => {
    const item = record(raw); const widget = item.widget as WidgetKey;
    if (!keys.includes(widget) || (!widgets[widget].multi && single.has(widget))) return [];
    single.add(widget);
    const def: WidgetDef = widgets[widget];
    const clamp = (given: unknown, min: number, max: number, fallback: number) => Math.min(max, Math.max(min, Number.isInteger(given) ? given as number : fallback));
    const width = clamp(item.w, def.minW, def.maxW, 4);
    let config: Config = {};
    try { config = parseConfig(widget, item.config); } catch { /* a setting no longer allowed is dropped */ }
    return [{ id: typeof item.id === 'string' ? item.id : `${widget}-${index}`, widget, x: clamp(item.x, 0, columns - width, 0), y: clamp(item.y, 0, limits.rows, index), w: width, h: clamp(item.h, def.minH, def.maxH, 2), pinned: item.pinned === true, hidden: item.hidden === true, collapsed: item.collapsed === true, config }];
  });
  return settle(items, gridVersion >= 2 ? compact : (shown) => flow(ordered(shown)));
}

/** Hidden widgets take no room: they keep their last place and get a new one when shown again. */
const settle = <T extends Box & { hidden?: boolean }>(items: T[], pack: (shown: T[]) => T[]) => [...pack(items.filter((item) => !item.hidden)), ...items.filter((item) => item.hidden)];

export const sizes: Record<Size, { w: number; h: number }> = { S: { w: 3, h: 2 }, M: { w: 6, h: 3 }, L: { w: 12, h: 4 } };
export const sized = (widget: WidgetKey, size: Size) => { const def: WidgetDef = widgets[widget]; return { w: Math.min(def.maxW, Math.max(def.minW, sizes[size].w)), h: Math.min(def.maxH, Math.max(def.minH, sizes[size].h)) }; };

/** A list of [widget, size, height?] turned into a placed layout. */
type Entry = [WidgetKey, Size, number?];
export function build(entries: Entry[]): LayoutItem[] {
  return flow(entries.map(([widget, size, h], index) => ({ id: `${widget}-${index}`, widget, ...sized(widget, size), ...(h ? { h } : {}), x: 0, y: 0, pinned: false, hidden: false, collapsed: false, config: {} })));
}

const preset = (name: string, description: string, entries: Entry[]) => ({ name, description, layout: build(entries) });
export const presets: Record<string, { name: string; description: string; layout: LayoutItem[] }> = {
  home: preset('My Home', 'The standard Home, as widgets you can rearrange.', [['workspaceStats', 'L', 2], ['tasks', 'M'], ['agenda', 'M'], ['pulse', 'M'], ['projects', 'M'], ['documents', 'M'], ['activity', 'M']]),
  personal: preset('Personal productivity', 'Today, your week, focus, notes and deadlines.', [['todayTasks', 'M'], ['week', 'M'], ['focusTimer', 'S'], ['note', 'S'], ['deadlines', 'M'], ['completion', 'M'], ['focus', 'M']]),
  student: preset('Student workspace', 'Study cards, deadlines, calendar and recent documents.', [['learning', 'M'], ['learningForecast', 'M'], ['studyPacks', 'S'], ['focusTimer', 'S'], ['tasks', 'M'], ['week', 'L'], ['deadlines', 'M'], ['documents', 'M'], ['planner', 'M']]),
  freelancer: preset('Freelancer', 'Client work, time, approvals and automations.', [['pulse', 'M'], ['tasks', 'M'], ['projects', 'M'], ['planner', 'M'], ['approvals', 'S'], ['focus', 'S'], ['automations', 'M']]),
  'project-manager': preset('Project manager', 'Projects, timeline, risk, workload and approvals.', [['projects', 'M'], ['taskProgress', 'M'], ['timeline', 'L'], ['portfolio', 'M'], ['approvals', 'M'], ['workload', 'L'], ['decisions', 'M'], ['activity', 'M']]),
  developer: preset('Developer', 'Your tasks, focus, automations and AI runs.', [['tasks', 'M'], ['focus', 'M'], ['activeAutomations', 'M'], ['mission', 'M'], ['command', 'L'], ['pulse', 'L']]),
  researcher: preset('Researcher', 'Memory, Knowledge, study and decisions.', [['knowledge', 'M'], ['memory', 'M'], ['learning', 'M'], ['decisions', 'M'], ['command', 'M'], ['documents', 'M']]),
  'business-owner': preset('Business owner', 'Figures, team, projects, workload, AI and meetings.', [['workspaceStats', 'L', 2], ['team', 'S'], ['projectStats', 'M'], ['projects', 'S'], ['workload', 'L'], ['mission', 'M'], ['meetings', 'M'], ['approvals', 'M'], ['governance', 'M']]),
  executive: preset('Executive', 'Portfolio risk, decisions and alerts at a glance.', [['portfolio', 'L'], ['decisions', 'M'], ['governance', 'M'], ['pulse', 'L']]),
  'ai-command': preset('AI command centre', 'Mission Control, agents, credits, automations and insights.', [['command', 'L'], ['mission', 'M'], ['agents', 'M'], ['aiCredits', 'S'], ['aiUsage', 'M'], ['aiConversations', 'S'], ['activeAutomations', 'M'], ['pulse', 'M']]),
};

// ---- suggestions: rules over the request's words and the workspace's own counts. No AI call, and nothing changes until a person applies it. ----

const themes: [string, RegExp][] = [
  ['student', /\b(stud(y|ent|ies)|semester|university|college|school|exams?|courses?|class(es)?|revision|flashcards?|learn(ing)?)\b/i],
  ['business-owner', /\b(business|company|owner|founder|sales|clients? and team|operations)\b/i],
  ['project-manager', /\b(projects?|delivery|sprint|roadmap|milestones?|manag(e|er|ing) a team)\b/i],
  ['ai-command', /\b(ai|agents?|automations?|mission control|credits?)\b/i],
  ['freelancer', /\b(freelanc\w*|contractor|invoic\w*|client work)\b/i],
  ['researcher', /\b(research\w*|knowledge|thesis|reading)\b/i],
  ['developer', /\b(develop\w*|engineer\w*|code|coding)\b/i],
  ['executive', /\b(executive|leadership|board|portfolio)\b/i],
  ['personal', /\b(personal|day|week|planning|life|home|focus)\b/i],
];
export const themeFor = (prompt: string) => themes.find(([, pattern]) => pattern.test(prompt))?.[0] ?? 'personal';

export type Signals = { overdue: number; dueSoon: number; activeProjects: number; approvals: number; unread: number };
export type Reason = 'overdue' | 'dueSoon' | 'activeProjects' | 'approvals' | 'unread';
/** Widgets worth adding to this dashboard right now, each with the count that says why. */
export function recommend(layout: { widget: string; hidden?: boolean }[], signals: Signals): { widget: WidgetKey; reason: Reason; count: number }[] {
  const has = new Set(layout.filter((item) => !item.hidden).map((item) => item.widget));
  const rules: [Reason, number, WidgetKey, WidgetKey[]][] = [
    ['overdue', 1, 'overdueTasks', ['overdueTasks']],
    ['dueSoon', 1, 'deadlines', ['deadlines', 'upcomingTasks', 'timeline']],
    ['activeProjects', 3, 'projects', ['projects', 'projectOverview', 'portfolio', 'projectStats']],
    ['approvals', 1, 'approvals', ['approvals']],
    ['unread', 5, 'inbox', ['inbox', 'messages']],
  ];
  return rules.filter(([reason, least, , covers]) => signals[reason] >= least && !covers.some((key) => has.has(key))).map(([reason, , widget]) => ({ widget, reason, count: signals[reason] }));
}
