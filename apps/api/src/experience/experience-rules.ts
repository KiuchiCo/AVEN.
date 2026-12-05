import { BadRequestException } from '@nestjs/common';
import { body, list, onlyKeys } from '../common/parse.js';

/**
 * The Experience Engine's pure rules: the registries, profile validation, priority resolution and content selection. No database and no AI.
 * A profile only changes order and wording. It never grants a permission, changes a price or removes a feature.
 */
export type Entry = { label: string; features: string[]; widgets?: string[]; core?: boolean; sub?: string[] };
export type RegistryKind = 'role' | 'industry' | 'objective' | 'interest';
export const registryKinds: RegistryKind[] = ['role', 'industry', 'objective', 'interest'];
export type Registry = Record<RegistryKind, Record<string, Entry>>;

/** Every feature, in the default order. `nav` is its dock entry; `href` is where a recommendation leads. */
export const features: Record<string, { label: string; href: string; nav?: string }> = Object.fromEntries(([
  ['tasks', 'Tasks'], ['calendar', 'Calendar'], ['projects', 'Projects'], ['documents', 'Documents'], ['intelligence', 'AVEN Intelligence'],
  ['messages', 'Messages'], ['meetings', 'Meetings'], ['decisions', 'Decisions'], ['knowledge', 'Knowledge'], ['databases', 'Databases'],
  ['whiteboards', 'Whiteboards'], ['files', 'Files'], ['intake', 'Intake'], ['activity', 'Activity'], ['automations', 'Automations'],
  ['approvals', 'Approvals'], ['analytics', 'Analytics'], ['labels', 'Task Labels'], ['members', 'People and teams'],
] as const).map(([key, label]) => [key, { label, href: `/workspace/${key}`, nav: `/workspace/${key}` }]));
for (const [key, label] of [['pulse', 'Pulse'], ['focus', 'Focus'], ['planner', 'Planner'], ['workload', 'Workload']] as const) features[key] = { label, href: `/workspace/intelligence/${key}`, nav: `/workspace/intelligence/${key}` };
features.learning = { label: 'Learning', href: '/workspace/intelligence/learning' };
features.mission = { label: 'Mission Control', href: '/workspace/intelligence/mission' };

const e = (label: string, uses: string, extra: Partial<Entry> = {}): Entry => ({ label, features: uses.split(' ').filter(Boolean), ...extra });
const w = (names: string) => names.split(' ');

export const defaultRegistry: Registry = {
  role: {
    student: e('Student', 'learning documents tasks calendar projects intelligence', { core: true, widgets: w('learning deadlines week studyPacks'), sub: ['University student', 'College student', 'Vocational student', 'Postgraduate student', 'Research student', 'Other'] }),
    professional: e('Professional', 'tasks calendar documents meetings intelligence', { core: true, widgets: w('todayTasks agenda focusTimer documents') }),
    entrepreneur: e('Entrepreneur', 'projects tasks decisions automations intelligence', { core: true, widgets: w('projects tasks decisions activeAutomations') }),
    business_owner: e('Business owner', 'projects analytics members mission tasks documents', { core: true, widgets: w('workspaceStats projectStats team workload approvals') }),
    construction: e('Construction professional', 'projects tasks calendar documents members', { core: true, widgets: w('timeline deadlines tasks documents'), sub: ['Site manager', 'Builder', 'Contractor', 'Civil engineer', 'Architect', 'Project coordinator', 'Construction business owner', 'Quantity surveyor', 'Other'] }),
    freelancer: e('Freelancer', 'projects tasks calendar files approvals', { core: true, widgets: w('projects tasks planner approvals') }),
    employee: e('Employee', 'tasks calendar messages documents', { widgets: w('todayTasks agenda inbox') }),
    project_manager: e('Project manager', 'projects tasks calendar members analytics', { widgets: w('portfolio timeline workload') }),
    developer: e('Developer / IT professional', 'tasks documents automations intelligence databases', { widgets: w('tasks activeAutomations mission') }),
    executive: e('Executive / director', 'analytics decisions projects mission', { widgets: w('portfolio decisions pulse') }),
    educator: e('Educator', 'documents calendar learning tasks', { widgets: w('week documents studyPacks') }),
    researcher: e('Researcher', 'knowledge documents intelligence learning', { widgets: w('knowledge memory documents') }),
    healthcare: e('Healthcare professional', 'calendar tasks documents knowledge', { widgets: w('agenda tasks knowledge') }),
    creative: e('Creative professional', 'projects whiteboards files calendar', { widgets: w('projects documents deadlines') }),
    consultant: e('Consultant', 'projects documents meetings calendar', { widgets: w('projects meetings deadlines') }),
    other: e('Other', ''),
  },
  industry: {
    education: e('Education', 'documents calendar learning'), construction: e('Construction', 'projects documents calendar', { widgets: w('timeline') }),
    technology: e('Technology', 'tasks automations documents'), finance: e('Finance', 'analytics approvals documents'),
    healthcare: e('Healthcare', 'calendar knowledge tasks'), retail: e('Retail', 'tasks databases calendar'),
    professional_services: e('Professional services', 'projects documents meetings'), hospitality: e('Hospitality', 'calendar tasks messages'),
    manufacturing: e('Manufacturing', 'tasks databases automations'), logistics: e('Logistics', 'calendar databases tasks'),
    real_estate: e('Real estate', 'databases files calendar'), media: e('Media and creative', 'whiteboards files projects'), other: e('Other', ''),
  },
  objective: {
    organise_work: e('Organise daily work', 'tasks calendar intake', { widgets: w('todayTasks agenda') }),
    manage_projects: e('Manage projects', 'projects tasks calendar analytics', { widgets: w('projects timeline') }),
    track_deadlines: e('Track deadlines', 'calendar tasks projects', { widgets: w('deadlines upcomingTasks') }),
    productivity: e('Improve productivity', 'tasks calendar intelligence focus automations', { widgets: w('focusTimer completion') }),
    coordinate_teams: e('Coordinate teams', 'members projects tasks automations messages', { widgets: w('team workload activity') }),
    business_operations: e('Manage business operations', 'projects analytics members documents', { widgets: w('workspaceStats projectStats') }),
    automate: e('Automate repetitive tasks', 'automations intelligence mission', { widgets: w('activeAutomations mission') }),
    studies: e('Organise studies', 'learning documents tasks calendar', { widgets: w('learning week') }),
    assignments: e('Manage assignments', 'tasks calendar projects documents', { widgets: w('deadlines upcomingTasks') }),
    performance: e('Analyse performance', 'analytics projects databases', { widgets: w('completion projectStats') }),
    decisions: e('Make better decisions', 'decisions analytics intelligence', { widgets: w('decisions pulse') }),
    knowledge: e('Manage documents and knowledge', 'documents knowledge intelligence files', { widgets: w('documents knowledge') }),
    resources: e('Coordinate people and resources', 'members workload calendar projects databases', { widgets: w('workload team') }),
    personal: e('Manage personal responsibilities', 'tasks calendar documents', { widgets: w('todayTasks note') }),
    grow_business: e('Build and grow a business', 'projects decisions analytics automations', { widgets: w('projects decisions') }),
  },
  interest: {
    tasks: e('Tasks and productivity', 'tasks'), projects: e('Projects', 'projects'), calendar: e('Calendar and scheduling', 'calendar meetings'),
    documents: e('Documents', 'documents files'), knowledge: e('Knowledge', 'knowledge'), ai: e('AI and automation', 'intelligence automations mission'),
    analytics: e('Analytics', 'analytics'), team: e('Team management', 'members messages'), learning: e('Learning', 'learning'),
    operations: e('Business operations', 'databases approvals analytics'),
  },
};

export type RegistryRow = { kind: string; key: string; data: unknown; enabled: boolean };
/** Admin entries laid over the defaults, so the registries grow without a code change. A disabled entry stops being offered. */
export function mergeRegistry(rows: RegistryRow[]): Registry {
  const merged = Object.fromEntries(registryKinds.map((kind) => [kind, { ...defaultRegistry[kind] }])) as Registry;
  for (const row of rows) {
    if (!registryKinds.includes(row.kind as RegistryKind)) continue;
    if (!row.enabled) delete merged[row.kind as RegistryKind][row.key];
    else merged[row.kind as RegistryKind][row.key] = row.data as Entry;
  }
  return merged;
}

const bad = (message: string): never => { throw new BadRequestException(message); };
const keyPattern = /^[a-z][a-z0-9_]{1,39}$/;

export function parseRegistryEntry(input: unknown) {
  const data = body(input); onlyKeys(data, ['kind', 'key', 'label', 'features', 'widgets', 'core', 'sub', 'enabled']);
  const kind = registryKinds.includes(data.kind as RegistryKind) ? data.kind as RegistryKind : bad('Choose role, industry, objective or interest.');
  const key = typeof data.key === 'string' && keyPattern.test(data.key) ? data.key : bad('A key is 2 to 40 lowercase letters, numbers or underscores.');
  const label = typeof data.label === 'string' && data.label.trim() && data.label.length <= 60 ? data.label.trim() : bad('A name of up to 60 characters is required.');
  const names = (value: unknown, what: string, max: number) => list(value, what, max, (item) => (typeof item === 'string' && item.trim() && item.length <= 60 ? item.trim() : bad(`${what} holds short pieces of text.`)));
  const uses = names(data.features, 'Features', 30);
  if (uses.some((feature) => !features[feature])) bad('Choose features AVEN provides.');
  return { kind, key, enabled: data.enabled !== false, entry: { label, features: uses, widgets: names(data.widgets, 'Widgets', 12), core: data.core === true, sub: names(data.sub, 'Subcategories', 20) } satisfies Entry };
}

export const knowledgeLevels = ['beginner', 'intermediate', 'advanced', 'expert'] as const;
export const languageStyles = ['simple', 'balanced', 'technical'] as const;
export const modes = ['adaptive', 'standard'] as const;
export type Profile = {
  primaryRole: string | null; secondaryRoles: string[]; industries: string[]; subcategories: string[]; objectives: string[];
  knowledgeLevel: (typeof knowledgeLevels)[number] | null; languageStyle: (typeof languageStyles)[number] | null; featureInterests: string[];
  mode: (typeof modes)[number]; complete: boolean; navOrder: string[]; dismissed: string[];
};
export const emptyProfile: Profile = { primaryRole: null, secondaryRoles: [], industries: [], subcategories: [], objectives: [], knowledgeLevel: null, languageStyle: null, featureInterests: [], mode: 'adaptive', complete: false, navOrder: [], dismissed: [] };

const profileFields = Object.keys(emptyProfile);
export const navEntries = () => ['/workspace', '/workspace/inbox', ...Object.values(features).flatMap((feature) => feature.nav ?? [])];

/** Reads stored or visitor data without ever throwing: choices that no longer exist in the registry are dropped. */
export function readProfile(value: unknown, registry: Registry = defaultRegistry): Profile {
  const input = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const known = (given: unknown, kind: RegistryKind) => (Array.isArray(given) ? [...new Set(given.filter((key): key is string => typeof key === 'string' && Boolean(registry[kind][key])))] : []);
  const strings = (given: unknown) => (Array.isArray(given) ? given.filter((item): item is string => typeof item === 'string').slice(0, 60) : []);
  const one = <T extends string>(given: unknown, allowed: readonly T[]) => (allowed.includes(given as T) ? given as T : null);
  const primaryRole = known([input.primaryRole], 'role')[0] ?? null;
  return {
    primaryRole, secondaryRoles: known(input.secondaryRoles, 'role').filter((role) => role !== primaryRole), industries: known(input.industries, 'industry'),
    subcategories: strings(input.subcategories), objectives: known(input.objectives, 'objective'), knowledgeLevel: one(input.knowledgeLevel, knowledgeLevels),
    languageStyle: one(input.languageStyle, languageStyles), featureInterests: known(input.featureInterests, 'interest'), mode: one(input.mode, modes) ?? 'adaptive',
    complete: input.complete === true, navOrder: strings(input.navOrder).filter((href) => navEntries().includes(href)), dismissed: strings(input.dismissed),
  };
}

/** A change from a client: unknown fields and unknown choices are refused, then laid over what is saved. */
export function parseProfileChange(input: unknown, saved: Profile, registry: Registry = defaultRegistry): Profile {
  const data = body(input); onlyKeys(data, profileFields);
  if (!Object.keys(data).length) bad('Provide at least one setting to change.');
  const next = readProfile({ ...saved, ...data }, registry);
  for (const [field, value] of Object.entries(data)) {
    const kept = next[field as keyof Profile];
    if (Array.isArray(kept)) {
      if (!Array.isArray(value) || value.length > 60 || value.some((item) => typeof item !== 'string' || item.length > 120)) bad(`${field} must be a list.`);
      // A secondary role that repeats the primary one is simply left out; anything else unknown is an error.
      if ((value as string[]).some((item) => !kept.includes(item) && !(field === 'secondaryRoles' && item === next.primaryRole))) bad(`${field} contains a choice AVEN does not offer.`);
    } else if (field === 'complete') { if (typeof value !== 'boolean') bad('complete must be true or false.'); }
    else if (value !== null && kept !== value) bad(`${field} is not a valid choice.`);
  }
  next.dismissed = [...new Set(next.dismissed)];
  return next;
}

export type Recommendation = { widget: string; reason: string; score: number };
export type Experience = {
  personalised: boolean; audience: string | null; roles: { primary: string | null; secondary: string[] }; industries: string[]; objectives: string[];
  knowledgeLevel: string; languageStyle: string; experienceMode: string; featurePriorities: string[]; recommended: { feature: string; label: string; href: string; reason: string }[];
  navOrder: string[]; dashboard: Recommendation[];
};

/** Whether there is anything to adapt to. Without this every surface shows its ordinary page. */
export const adapts = (profile: Profile) => profile.mode === 'adaptive' && Boolean(profile.primaryRole || profile.secondaryRoles.length || profile.industries.length || profile.objectives.length || profile.featureInterests.length);

/**
 * Priority is strict: any objective match outranks the current page, which outranks the primary role, then secondary roles, industry and
 * interests; the default order settles ties. Every feature is always in the result, so ordering can never hide one.
 */
export function resolve(profile: Profile, registry: Registry = defaultRegistry, context?: string): Experience {
  const on = adapts(profile);
  const order = Object.keys(features);
  const groups: [RegistryKind, string[]][] = [['objective', profile.objectives], ['role', profile.primaryRole ? [profile.primaryRole] : []], ['role', profile.secondaryRoles], ['industry', profile.industries], ['interest', profile.featureInterests]];
  const scoreIn = (feature: string, kind: RegistryKind, keys: string[]) => keys.reduce((sum, key) => {
    const uses = registry[kind][key]?.features ?? []; const at = uses.indexOf(feature);
    return sum + (at < 0 ? 0 : uses.length - at);
  }, 0);
  const vectors = new Map(order.map((feature) => {
    const [objective, ...rest] = groups.map(([kind, keys]) => (on ? scoreIn(feature, kind, keys) : 0));
    return [feature, [objective, on && feature === context ? 1 : 0, ...rest]];
  }));
  const featurePriorities = [...order].sort((a, b) => {
    const left = vectors.get(a)!; const right = vectors.get(b)!;
    for (let i = 0; i < left.length; i += 1) if (left[i] !== right[i]) return right[i] - left[i];
    return order.indexOf(a) - order.indexOf(b);
  });
  const why = (feature: string) => {
    for (const [kind, keys] of groups) {
      const key = keys.find((candidate) => registry[kind][candidate]?.features.includes(feature));
      if (key) return kind === 'objective' ? `You want to: ${registry[kind][key].label.toLowerCase()}` : `Suits your ${kind === 'interest' ? 'interest in' : kind}: ${registry[kind][key].label}`;
    }
    return '';
  };
  const recommended = on ? featurePriorities.map((feature) => ({ feature, label: features[feature].label, href: features[feature].href, reason: why(feature) })).filter((row) => row.reason).slice(0, 5) : [];
  const nav = featurePriorities.flatMap((feature) => features[feature].nav ?? []);
  return {
    personalised: on, audience: profile.primaryRole, roles: { primary: profile.primaryRole, secondary: profile.secondaryRoles }, industries: profile.industries, objectives: profile.objectives,
    knowledgeLevel: profile.knowledgeLevel ?? 'intermediate', languageStyle: profile.languageStyle ?? 'balanced', experienceMode: profile.mode,
    featurePriorities, recommended, navOrder: ['/workspace', '/workspace/inbox', ...nav],
    dashboard: on ? recommendWidgets(profile, registry) : [],
  };
}

/** The interface the dashboard side consumes: catalogue keys with a reason. Objectives weigh most. */
export function recommendWidgets(profile: Profile, registry: Registry = defaultRegistry): Recommendation[] {
  const found = new Map<string, Recommendation>();
  const add = (kind: RegistryKind, keys: string[], score: number, reason: (label: string) => string) => {
    for (const key of keys) for (const widget of registry[kind][key]?.widgets ?? []) if (!found.has(widget)) found.set(widget, { widget, score, reason: reason(registry[kind][key].label) });
  };
  add('objective', profile.objectives, 5, (label) => `Because you want to: ${label.toLowerCase()}`);
  add('role', profile.primaryRole ? [profile.primaryRole] : [], 4, (label) => `Useful for your main role: ${label}`);
  add('role', profile.secondaryRoles, 3, (label) => `Useful for your role: ${label}`);
  add('industry', profile.industries, 2, (label) => `Common in your industry: ${label}`);
  add('interest', profile.featureInterests, 1, (label) => `Matches your interest: ${label}`);
  return [...found.values()].slice(0, 8);
}

export type Selectors = { role?: string; industry?: string; objective?: string; knowledge?: string; language?: string };
export type Payload = Record<string, string>;
export type Variant = { key: string; slot: string; selectors: Selectors; payload: Payload };

const selectorNames = ['role', 'industry', 'objective', 'knowledge', 'language'];
const payloadFields = ['kicker', 'headline', 'lead', 'intro', 'cta', 'ctaSecondary', 'title', 'body', 'points', 'href'];

export function parseVariant(input: unknown): Variant {
  const data = body(input); onlyKeys(data, ['key', 'slot', 'selectors', 'payload']);
  const name = (value: unknown, label: string) => (typeof value === 'string' && /^[a-z0-9][a-z0-9_.-]{1,79}$/.test(value) ? value : bad(`${label} uses lowercase letters, numbers, dots, dashes and underscores.`));
  const selectors = body(data.selectors ?? {}); onlyKeys(selectors, selectorNames);
  const payload = body(data.payload); onlyKeys(payload, payloadFields);
  for (const value of Object.values(selectors)) if (typeof value !== 'string' || value.length > 40) bad('Each audience choice is one short key.');
  for (const [field, value] of Object.entries(payload)) if (typeof value !== 'string' || !value.trim() || value.length > 600) bad(`${field} must be 1 to 600 characters of text.`);
  if (!Object.keys(payload).length) bad('Write some content first.');
  // Only pages of this site: never javascript:, another site or a protocol-relative address.
  if (payload.href !== undefined && !/^\/(?!\/)[A-Za-z0-9/_#-]*$/.test(payload.href as string)) bad('A link must be a page of this site, starting with /.');
  return { key: name(data.key, 'A key'), slot: name(data.slot, 'A slot'), selectors: selectors as Selectors, payload: payload as Payload };
}

function rank(variant: Variant, profile: Profile): number[] | null {
  const { role, industry, objective, knowledge, language } = variant.selectors;
  if (role && role !== profile.primaryRole && !profile.secondaryRoles.includes(role)) return null;
  if (industry && !profile.industries.includes(industry)) return null;
  if (objective && !profile.objectives.includes(objective)) return null;
  if (knowledge && knowledge !== (profile.knowledgeLevel ?? 'intermediate')) return null;
  if (language && language !== (profile.languageStyle ?? 'balanced')) return null;
  const level = objective && (role || industry) ? 4 : objective ? 3 : role || industry ? 2 : 1;
  return [level, role ? (role === profile.primaryRole ? 2 : 1) : 0, industry ? 1 : 0, Number(Boolean(knowledge)) + Number(Boolean(language))];
}

/** The best approved variant for each slot. A slot with none is left out, and the page shows its own copy. Deterministic. */
export function selectContent(variants: Variant[], profile: Profile, slots: string[]): Record<string, Payload & { key: string }> {
  const out: Record<string, Payload & { key: string }> = {};
  if (!adapts(profile)) return out;
  for (const slot of slots) {
    const best = variants.filter((variant) => variant.slot === slot).map((variant) => ({ variant, score: rank(variant, profile) })).filter((row) => row.score)
      .sort((a, b) => { for (let i = 0; i < 4; i += 1) if (a.score![i] !== b.score![i]) return b.score![i] - a.score![i]; return a.variant.key.localeCompare(b.variant.key); })[0];
    if (best) out[slot] = { ...best.variant.payload, key: best.variant.key };
  }
  return out;
}

/** What the assistant is told about how to talk to this person. Their own request in the conversation always wins. */
export function communicationSection(value: unknown): string {
  const profile = readProfile(value);
  if (!profile.knowledgeLevel && !profile.languageStyle && !profile.primaryRole) return '';
  const knowledge = { beginner: 'Explain in simple terms, define unfamiliar words, avoid jargon and break processes into steps.', intermediate: 'Use professional language and explain specialised terms where useful.', advanced: 'Use the field’s terminology and give detail; common concepts need no explanation.', expert: 'Be precise, technical and brief; skip basic explanations.' };
  const style = { simple: 'Keep the wording plain and straightforward.', balanced: 'Keep the wording balanced and professional.', technical: 'Advanced and technical wording is welcome.' };
  const role = profile.primaryRole ? defaultRegistry.role[profile.primaryRole]?.label : null;
  const industry = profile.industries.map((key) => defaultRegistry.industry[key]?.label).filter(Boolean).join(', ');
  return ['', 'How this person prefers answers (their saved defaults, not facts about the workspace):',
    role ? `Role: ${role}${industry ? `; industry: ${industry}` : ''}.` : '', profile.knowledgeLevel ? knowledge[profile.knowledgeLevel] : '', profile.languageStyle ? style[profile.languageStyle] : '',
    'What the person asks for in their message always overrides these defaults.'].filter(Boolean).join('\n');
}

const hints: [RegistryKind, string, RegExp][] = [
  ['role', 'construction', /construction|building site|builder|site manager/i], ['role', 'student', /\bstudent|studying|university|semester/i],
  ['role', 'freelancer', /freelanc|self.employed/i], ['role', 'business_owner', /(own|run)s? (a|my|the) (business|company|shop|firm)|business owner/i],
  ['role', 'entrepreneur', /start.?up|entrepreneur|founder/i], ['role', 'developer', /developer|software engineer|programmer/i], ['role', 'project_manager', /project manager|manage (\w+ )?projects/i],
  ['industry', 'construction', /construction|building site|builder/i], ['industry', 'education', /university|school|student|teach/i], ['industry', 'technology', /software|tech|developer/i],
  ['industry', 'healthcare', /health|clinic|nurs|medical/i], ['industry', 'retail', /retail|shop|store/i], ['industry', 'finance', /financ|account/i],
  ['objective', 'track_deadlines', /deadline|due date/i], ['objective', 'coordinate_teams', /team coordination|coordinat\w+ (the |my |a )?(team|crew|staff)|my team/i],
  ['objective', 'manage_projects', /\bprojects?\b/i], ['objective', 'assignments', /assignment|coursework/i], ['objective', 'studies', /study|studies|exam|revision/i],
  ['objective', 'automate', /automat|repetitive/i], ['objective', 'knowledge', /document|knowledge|notes/i], ['objective', 'performance', /analy|report|performance/i],
  ['objective', 'business_operations', /operations/i], ['objective', 'grow_business', /grow (my|the|a) business/i],
];

/** Reads a plain-language description into suggested changes, by fixed rules (no AI call). Nothing is saved until the person applies it. */
export function propose(text: string, current: Profile, registry: Registry = defaultRegistry): Partial<Profile> {
  const found = (kind: RegistryKind) => hints.filter(([k, key, pattern]) => k === kind && registry[kind][key] && pattern.test(text)).map(([, key]) => key);
  const out: Partial<Profile> = {};
  const roles = found('role').filter((role) => role !== current.primaryRole && !current.secondaryRoles.includes(role));
  if (roles.length) { if (current.primaryRole) out.secondaryRoles = [...current.secondaryRoles, ...roles]; else { out.primaryRole = roles[0]; if (roles.length > 1) out.secondaryRoles = [...current.secondaryRoles, ...roles.slice(1)]; } }
  for (const [field, kind] of [['industries', 'industry'], ['objectives', 'objective']] as const) {
    const added = found(kind).filter((key) => !current[field].includes(key));
    if (added.length) out[field] = [...current[field], ...added];
  }
  return out;
}

export const eventNames = ['onboarding_started', 'onboarding_completed', 'onboarding_abandoned', 'profile_updated', 'profile_reset', 'mode_changed', 'page_viewed', 'feature_opened', 'pricing_viewed', 'signup_clicked', 'visitor_profile_saved', 'recommendation_accepted', 'recommendation_dismissed'] as const;

/** An analytics event: a fixed name, an audience key and a page path. Never a person, never free text. */
export function parseEvent(input: unknown, registry: Registry = defaultRegistry) {
  const data = body(input); onlyKeys(data, ['name', 'audience', 'page']);
  const name = (eventNames as readonly unknown[]).includes(data.name) ? data.name as string : bad('Unknown event.');
  const audience = typeof data.audience === 'string' && registry.role[data.audience] ? data.audience : null;
  const page = typeof data.page === 'string' && /^\/(?:features\/[a-z-]{1,40}|pricing|product|teams|workspace)?$/.test(data.page) ? data.page : null;
  return { name, audience, page };
}
