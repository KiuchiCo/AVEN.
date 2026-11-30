import { BadRequestException } from '@nestjs/common';
import { createHash } from 'node:crypto';

/** Decision and commitment graph: the rules that need no database, kept here so they can be tested on their own. */
export const decisionKinds = ['DECISION', 'COMMITMENT'] as const;
export const decisionStatuses = ['DRAFT', 'UNDER_REVIEW', 'APPROVED', 'ACTIVE', 'SUPERSEDED', 'REVERSED', 'ARCHIVED', 'PROPOSED', 'RETIRED'] as const;
export type DecisionStatus = (typeof decisionStatuses)[number];
/**
 * The lifecycle: which status may follow which. PROPOSED (older records) behaves as UNDER_REVIEW and RETIRED as ARCHIVED.
 * SUPERSEDED is reached only through “Supersede”, so the replacement is recorded.
 */
export const lifecycle: Record<DecisionStatus, DecisionStatus[]> = {
  DRAFT: ['UNDER_REVIEW', 'ARCHIVED'],
  UNDER_REVIEW: ['DRAFT', 'APPROVED', 'ACTIVE', 'ARCHIVED'],
  PROPOSED: ['DRAFT', 'UNDER_REVIEW', 'APPROVED', 'ACTIVE', 'ARCHIVED', 'RETIRED'],
  APPROVED: ['ACTIVE', 'UNDER_REVIEW', 'ARCHIVED'],
  ACTIVE: ['REVERSED', 'ARCHIVED', 'UNDER_REVIEW', 'RETIRED'],
  REVERSED: ['ARCHIVED'],
  SUPERSEDED: ['ARCHIVED'],
  RETIRED: ['UNDER_REVIEW', 'ARCHIVED'],
  ARCHIVED: ['UNDER_REVIEW'],
};
export const canMove = (from: string, to: string) => from === to || (lifecycle[from as DecisionStatus] ?? []).includes(to as DecisionStatus);
/** Live decisions are the ones the team is acting on. */
export const liveStatuses = ['APPROVED', 'ACTIVE'] as const;
export const outcomeStatuses = ['AS_EXPECTED', 'BETTER', 'WORSE', 'MIXED', 'TOO_EARLY'] as const;
export type DecisionOption = { title: string; pros: string; cons: string; chosen: boolean };
export type DecisionRisk = { text: string; likelihood: 'LOW' | 'MEDIUM' | 'HIGH'; mitigation: string };
export const relations = ['DECIDES', 'DEPENDS_ON', 'IMPLEMENTED_BY', 'SUPERSEDES', 'EVIDENCE_FOR'] as const;
export const targetTypes = ['TASK', 'PROJECT', 'DOCUMENT', 'EVENT', 'DECISION'] as const;
export const sourceTypes = ['MEETING', 'DOCUMENT', 'TASK', 'PROJECT', 'EVENT', 'MESSAGE', 'CAPTURE'] as const;
export type Relation = (typeof relations)[number];
export type TargetType = (typeof targetTypes)[number];

/** The fields whose change can affect linked work, with how a person would say them. */
export const materialFields = { title: 'title', details: 'details', status: 'status', decidedOn: 'decision date', reviewOn: 'review date', kind: 'kind', options: 'chosen option' } as const;
type Material = keyof typeof materialFields;

export type DecisionInput = {
  kind?: (typeof decisionKinds)[number]; title?: string; details?: string; rationale?: string | null; status?: (typeof decisionStatuses)[number];
  ownerId?: string | null; decidedBy?: string | null; decidedOn?: Date | null; reviewOn?: Date | null;
  sourceType?: string | null; sourceId?: string | null; sourceLabel?: string | null;
  options?: DecisionOption[]; risks?: DecisionRisk[]; outcome?: string | null; outcomeStatus?: (typeof outcomeStatuses)[number] | null;
};

function parseOptions(value: unknown): DecisionOption[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > 10) throw new BadRequestException('Options must be a list of at most 10.');
  const options = value.map((item) => { const row = object(item); return { title: text(row.title, 'Option', 200, true)!, pros: text(row.pros, 'Pros', 1000, false) ?? '', cons: text(row.cons, 'Cons', 1000, false) ?? '', chosen: row.chosen === true }; });
  if (options.filter((option) => option.chosen).length > 1) throw new BadRequestException('Mark at most one option as chosen.');
  return options;
}
function parseRisks(value: unknown): DecisionRisk[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > 10) throw new BadRequestException('Risks must be a list of at most 10.');
  return value.map((item) => { const row = object(item); return { text: text(row.text, 'Risk', 500, true)!, likelihood: pick(row.likelihood ?? 'MEDIUM', ['LOW', 'MEDIUM', 'HIGH'] as const, 'Likelihood')!, mitigation: text(row.mitigation, 'Mitigation', 500, false) ?? '' }; });
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const object = (value: unknown) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException('A JSON object is required.');
  return value as Record<string, unknown>;
};
const text = (value: unknown, label: string, max: number, required: boolean) => {
  if (value === undefined) return undefined;
  if (value === null || value === '') { if (required) throw new BadRequestException(`${label} is required.`); return null; }
  if (typeof value !== 'string') throw new BadRequestException(`${label} must be text.`);
  const clean = value.trim();
  if (required && !clean) throw new BadRequestException(`${label} is required.`);
  if (clean.length > max) throw new BadRequestException(`${label} can be at most ${max} characters.`);
  return clean;
};
const day = (value: unknown, label: string) => {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new BadRequestException(`${label} must be a date like 2026-12-01.`);
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) throw new BadRequestException(`${label} is not a real date.`);
  return date;
};
const pick = <T extends readonly string[]>(value: unknown, allowed: T, label: string): T[number] | undefined => {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !(allowed as readonly string[]).includes(value)) throw new BadRequestException(`${label} must be one of ${allowed.join(', ')}.`);
  return value as T[number];
};
const id = (value: unknown, label: string) => {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  if (typeof value !== 'string' || !uuid.test(value)) throw new BadRequestException(`${label} must be an id.`);
  return value;
};

/** Validates a create (`creating`) or a partial update. */
export function parseDecision(input: unknown, creating: boolean): DecisionInput {
  const body = object(input);
  const out: DecisionInput = {
    kind: pick(body.kind, decisionKinds, 'Kind'),
    title: text(body.title, 'Title', 200, creating || body.title !== undefined) ?? undefined,
    details: text(body.details, 'Details', 20_000, false) ?? (body.details === undefined ? undefined : ''),
    rationale: text(body.rationale, 'Rationale', 10_000, false),
    status: pick(body.status, decisionStatuses, 'Status'),
    ownerId: id(body.ownerId, 'Owner'),
    decidedBy: text(body.decidedBy, 'Decided by', 120, false),
    decidedOn: day(body.decidedOn, 'Decision date'),
    reviewOn: day(body.reviewOn, 'Review date'),
    sourceType: body.sourceType === undefined || body.sourceType === null ? (body.sourceType as null | undefined) : pick(body.sourceType, sourceTypes, 'Source'),
    sourceId: id(body.sourceId, 'Source'),
    sourceLabel: text(body.sourceLabel, 'Source label', 200, false),
    options: parseOptions(body.options),
    risks: parseRisks(body.risks),
    outcome: text(body.outcome, 'Outcome', 10_000, false),
    outcomeStatus: body.outcomeStatus === null ? null : pick(body.outcomeStatus, outcomeStatuses, 'Outcome'),
  };
  if (creating && !out.title) throw new BadRequestException('Title is required.');
  if (out.status === 'SUPERSEDED') throw new BadRequestException('Use “Supersede” to replace a decision, so the replacement is recorded.');
  if (out.sourceType && !out.sourceId) throw new BadRequestException('A source needs the id of the object it came from.');
  return Object.fromEntries(Object.entries(out).filter(([, value]) => value !== undefined)) as DecisionInput;
}

export function parseLink(input: unknown): { targetType: TargetType; targetId: string; relation: Relation; note: string | null } {
  const body = object(input);
  const targetType = pick(body.targetType, targetTypes, 'Linked object');
  const relation = pick(body.relation ?? 'DECIDES', relations, 'Relationship');
  const targetId = id(body.targetId, 'Linked object');
  if (!targetType || !targetId || !relation) throw new BadRequestException('Choose what to link and how.');
  return { targetType, targetId, relation, note: text(body.note, 'Note', 240, false) ?? null };
}

const show = (value: unknown) => (value instanceof Date ? value.toISOString().slice(0, 10) : Array.isArray(value) ? (value.length ? value.map((item) => (item && typeof item === 'object' ? String((item as { title?: unknown; text?: unknown }).title ?? (item as { text?: unknown }).text ?? '') : String(item))).join('; ').slice(0, 300) : '—') : value === null || value === undefined || value === '' ? '—' : String(value));

/** Field-by-field changes between the stored decision and an update, for the history and for impact review. */
export function diffDecision(before: Record<string, unknown>, update: DecisionInput): Record<string, { from: string; to: string }> {
  const changes: Record<string, { from: string; to: string }> = {};
  for (const [key, value] of Object.entries(update)) {
    const from = show(before[key]); const to = show(value);
    if (from !== to) changes[key] = { from: key === 'details' || key === 'rationale' ? short(from) : from, to: key === 'details' || key === 'rationale' ? short(to) : to };
  }
  return changes;
}
const short = (value: string) => (value.length > 140 ? `${value.slice(0, 139)}…` : value);

export function isMaterial(changes: Record<string, unknown>): boolean {
  return Object.keys(changes).some((key) => key in materialFields);
}

/** A stable id for "this change", so a dismissed impact is not raised again unless the decision changes again in a meaningful way. */
export function fingerprint(changes: Record<string, { from: string; to: string }>): string {
  const material = Object.entries(changes).filter(([key]) => key in materialFields).sort(([a], [b]) => a.localeCompare(b));
  return createHash('sha256').update(JSON.stringify(material)).digest('hex').slice(0, 40);
}

const relationPhrase: Record<Relation, string> = {
  DECIDES: 'is decided by this decision',
  DEPENDS_ON: 'is something this decision depends on',
  IMPLEMENTED_BY: 'implements this decision',
  SUPERSEDES: 'was replaced by this decision',
  EVIDENCE_FOR: 'is evidence for this decision',
};
const describe = (changes: Record<string, { from: string; to: string }>) => Object.entries(changes)
  .filter(([key]) => key in materialFields)
  .map(([key, change]) => `${materialFields[key as Material]} changed from ${change.from} to ${change.to}`).join('; ');

/** Why a directly linked object may need review after a change. Deterministic: from the link itself. */
export function directReason(relation: Relation, changes: Record<string, { from: string; to: string }>): string {
  return `It ${relationPhrase[relation]}, and the decision’s ${describe(changes)}.`.slice(0, 400);
}

/** Why an object linked to a dependent decision may need review. Still deterministic, but one step removed, so it is labelled indirect. */
export function indirectReason(viaTitle: string, changes: Record<string, { from: string; to: string }>): string {
  return `Indirect: it is linked to “${viaTitle}”, which depends on this decision; this decision’s ${describe(changes)}.`.slice(0, 400);
}

/**
 * Possible conflicts between live decisions (approved or active): two that DECIDE the same object, or whose titles share most of their
 * significant words (60% or more) — a hint to compare, never a verdict.
 */
export function decisionConflicts(decisions: { id: string; title: string; links: { targetType: string; targetId: string; relation: string }[] }[], similar: (a: string, b: string) => number) {
  const out: { a: string; b: string; reason: string }[] = [];
  for (let i = 0; i < decisions.length; i += 1) for (let j = i + 1; j < decisions.length; j += 1) {
    const a = decisions[i]; const b = decisions[j];
    const shared = a.links.filter((link) => link.relation === 'DECIDES' && b.links.some((other) => other.relation === 'DECIDES' && other.targetType === link.targetType && other.targetId === link.targetId));
    if (shared.length) out.push({ a: a.id, b: b.id, reason: `Both decide the same ${shared[0].targetType.toLowerCase()}.` });
    else if (similar(a.title, b.title) >= 0.6) out.push({ a: a.id, b: b.id, reason: 'Their titles are very similar; check they do not say different things.' });
  }
  return out.slice(0, 50);
}
