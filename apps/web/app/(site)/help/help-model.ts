/**
 * The Help Centre's content model. Articles are plain data (see articles/*.ts), rendered by one article template and searched by help-search.ts.
 * Every statement describes the app as it is in this repository; when a screen or a rule changes, change its article and its `updated` date.
 * Text may contain [link text](/path) and **bold**; nothing else is interpreted.
 */
export type Block =
  | { kind: 'p'; text: string }
  | { kind: 'steps'; items: string[] }
  | { kind: 'list'; items: string[] }
  | { kind: 'table'; caption: string; head: string[]; rows: string[][] }
  | { kind: 'note'; tone: 'tip' | 'limit'; text: string };
export type HelpSection = { heading: string; blocks: Block[] };

export const helpCategories = [
  { id: 'getting-started', title: 'Getting started', blurb: 'Your account, your first workspace and the first week.' },
  { id: 'plans-billing', title: 'Plans, billing and subscriptions', blurb: 'What each plan includes, how billing works and how to change it.' },
  { id: 'projects-tasks', title: 'Projects and tasks', blurb: 'Plan work, track it, and see what needs attention.' },
  { id: 'documents-knowledge', title: 'Documents and knowledge', blurb: 'Write, collaborate, share and keep what your team knows.' },
  { id: 'databases', title: 'Databases', blurb: 'Properties, views, relations and moving data in and out.' },
  { id: 'calendar', title: 'Calendar and meetings', blurb: 'Events, Google and Outlook sync, and turning meetings into work.' },
  { id: 'intelligence', title: 'AVEN Intelligence and AI', blurb: 'What the assistant can see and do, credits, agents and approvals.' },
  { id: 'automations', title: 'Automations', blurb: 'Triggers, steps, webhooks, AI steps and run history.' },
  { id: 'teams', title: 'Teams, workspaces and permissions', blurb: 'Roles, invitations, sharing and working with people outside.' },
  { id: 'security', title: 'Security, privacy and data', blurb: 'How your information is protected, exported and deleted.' },
  { id: 'platforms', title: 'Integrations and platforms', blurb: 'Connected services, devices, offline, languages and accessibility.' },
  { id: 'troubleshooting', title: 'Troubleshooting', blurb: 'Step-by-step fixes for the problems people run into most.' },
] as const;
export type CategoryId = (typeof helpCategories)[number]['id'];

export type HelpArticle = {
  slug: string;
  title: string;
  summary: string;
  category: CategoryId;
  /** When the article was last checked against the product (YYYY-MM-DD). */
  updated: string;
  /** Other words people use for this, so search finds it. */
  keywords: string[];
  sections: HelpSection[];
  related?: string[];
  featured?: boolean;
  popular?: boolean;
};

// Small helpers so the article files read like documents.
export const p = (text: string): Block => ({ kind: 'p', text });
export const steps = (...items: string[]): Block => ({ kind: 'steps', items });
export const list = (...items: string[]): Block => ({ kind: 'list', items });
export const table = (caption: string, head: string[], rows: string[][]): Block => ({ kind: 'table', caption, head, rows });
export const tip = (text: string): Block => ({ kind: 'note', tone: 'tip', text });
export const limit = (text: string): Block => ({ kind: 'note', tone: 'limit', text });
export const section = (heading: string, ...blocks: Block[]): HelpSection => ({ heading, blocks });

export const anchor = (heading: string) => heading.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
/** The words of a text without link targets or emphasis marks. */
export const plain = (text: string) => text.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\*\*/g, '');
/** Text as sentences, so search snippets never run a table cell or list item into the next one. */
const sentence = (text: string) => { const t = plain(text).trim(); return /[.!?:…”)]$/.test(t) ? t : `${t}.`; };
export function blockText(block: Block): string {
  if (block.kind === 'p' || block.kind === 'note') return sentence(block.text);
  if (block.kind === 'table') return block.rows.map((row) => sentence(row.filter(Boolean).map(plain).join(': '))).join(' ');
  return block.items.map(sentence).join(' ');
}
/** The searchable body of an article: its blocks only (headings are searched separately). */
export const articleText = (article: HelpArticle) => article.sections.flatMap((s) => s.blocks.map(blockText)).join(' ');
export const readingMinutes = (article: HelpArticle) => Math.max(1, Math.round(`${article.summary} ${article.sections.map((s) => s.heading).join(' ')} ${articleText(article)}`.split(/\s+/).length / 200));
