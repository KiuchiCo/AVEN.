/** Shapes and cookie names shared by the website and the workspace. The rules themselves live in the API (experience-rules.ts). */
export type Selection = {
  primaryRole: string | null; secondaryRoles: string[]; industries: string[]; subcategories: string[]; objectives: string[];
  knowledgeLevel: string | null; languageStyle: string | null; featureInterests: string[];
};
export type Profile = Selection & { mode: 'adaptive' | 'standard'; complete: boolean; navOrder: string[]; dismissed: string[] };
export type Entry = { label: string; features: string[]; core?: boolean; sub?: string[] };
export type Registry = { role: Record<string, Entry>; industry: Record<string, Entry>; objective: Record<string, Entry>; interest: Record<string, Entry> };
export type Payload = Partial<Record<'kicker' | 'headline' | 'lead' | 'intro' | 'cta' | 'ctaSecondary' | 'title' | 'body' | 'points' | 'href', string>> & { key: string };
export type Config = {
  personalised: boolean; audience: string | null; featurePriorities: string[]; objectives: string[]; navOrder: string[];
  recommended: { feature: string; label: string; href: string; reason: string }[];
};
export type Resolved = { config: Config; content: Record<string, Payload> };

export const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, '');
/** The visitor's own choices (this browser only), and an audience being previewed. */
export const visitorCookie = 'aven-experience';
export const previewCookie = 'aven-experience-preview';
export const emptySelection: Selection = { primaryRole: null, secondaryRoles: [], industries: [], subcategories: [], objectives: [], knowledgeLevel: null, languageStyle: null, featureInterests: [] };

export const hasChoices = (value: Selection) => Boolean(value.primaryRole || value.secondaryRoles.length || value.industries.length || value.objectives.length || value.featureInterests.length);

export function selectionOf(value: Partial<Selection>): Selection {
  return Object.fromEntries(Object.entries(emptySelection).map(([key, fallback]) => [key, value[key as keyof Selection] ?? fallback])) as Selection;
}

export function parseCookie(raw: string | undefined): Selection | null {
  if (!raw) return null;
  try { const value = JSON.parse(decodeURIComponent(raw)) as Partial<Selection>; return value && typeof value === 'object' ? selectionOf(value) : null; } catch { return null; }
}

export const cookieFor = (name: string, value: Selection | null) => (value
  ? `${name}=${encodeURIComponent(JSON.stringify(value))}; path=/; max-age=31536000; samesite=lax${typeof location !== 'undefined' && location.protocol === 'https:' ? '; secure' : ''}`
  : `${name}=; path=/; max-age=0; samesite=lax`);

/** A counted event: name, audience key and page. Never blocks the page and never carries who the person is. */
export function track(name: string, audience: string | null = null, page: string | null = null) {
  if (!apiBase) return;
  void fetch(`${apiBase}/public/experience/events`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, audience, page }), keepalive: true, credentials: 'omit' }).catch(() => undefined);
}

/** Items with a feature rank come first, in that order; the rest keep their own order after them. Nothing is dropped. */
export function byPriority<T>(items: readonly T[], featureOf: (item: T) => string, priorities: readonly string[]): T[] {
  const rank = (item: T) => { const at = priorities.indexOf(featureOf(item)); return at < 0 ? priorities.length : at; };
  return [...items].sort((a, b) => rank(a) - rank(b));
}

/** The website's feature page for a feature the engine ranks; People and teams is explained on the Workspaces page. */
export const siteSlug = (feature: string) => (feature === 'members' ? 'workspaces' : feature);
export const featureOfSlug = (slug: string) => (slug === 'workspaces' ? 'members' : slug);
