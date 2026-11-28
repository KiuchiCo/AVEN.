import { randomUUID } from 'node:crypto';

/**
 * Meeting-to-work: turning notes a person typed or pasted into proposals they review. No audio, no call joining: the notes are the input.
 * Pattern extraction is deterministic and always available; anything guessed (an owner from "@Name", a date from "by Friday") is listed in `inferred`.
 */
export type ProposalKind = 'ACTION' | 'DECISION' | 'QUESTION' | 'RISK';
export type Proposal = {
  id: string; kind: ProposalKind; text: string; title: string;
  ownerId: string | null; dueAt: string | null; projectId: string | null;
  inferred: ('owner' | 'dueAt' | 'project' | 'title')[];
  origin: 'PATTERN' | 'AI';
  state: 'PROPOSED' | 'CONFIRMED' | 'DISMISSED';
  resultType?: 'TASK' | 'DECISION'; resultId?: string;
};

const prefixes: [ProposalKind, RegExp][] = [
  ['ACTION', /^(?:-\s*)?(?:\[\s?\]|action(?: item)?s?|todo|to do|ap|next step)\s*[:\-–]?\s*/i],
  ['DECISION', /^(?:-\s*)?(?:decision|decided|agreed)\s*[:\-–]?\s*/i],
  ['QUESTION', /^(?:-\s*)?(?:open question|question|q)\s*[:\-–]\s*/i],
  ['RISK', /^(?:-\s*)?(?:risk|blocker|concern|follow[- ]?up)\s*[:\-–]\s*/i],
];
const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

/** A due date said in words: an ISO date, "tomorrow", or a weekday (the next one after `today`). Dates only, as UTC noon, like the rest of AVEN. */
export function dueFrom(text: string, today: Date): string | null {
  const iso = /\b(\d{4}-\d{2}-\d{2})\b/.exec(text);
  if (iso) return `${iso[1]}T12:00:00.000Z`;
  const lower = text.toLowerCase();
  const day = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate(), 12));
  if (/\bby tomorrow\b|\btomorrow\b/.test(lower)) { day.setUTCDate(day.getUTCDate() + 1); return day.toISOString(); }
  const weekday = weekdays.findIndex((name) => new RegExp(`\\b(?:by|on|before) ${name}\\b`).test(lower));
  if (weekday === -1) return null;
  const ahead = (weekday - day.getUTCDay() + 7) % 7 || 7;
  day.setUTCDate(day.getUTCDate() + ahead);
  return day.toISOString();
}

/** An owner named as @First or @"First Last", matched against workspace members' display names (first name or full name, case-insensitive). */
export function ownerFrom(text: string, members: { userId: string; displayName: string }[]): string | null {
  const mention = /@"([^"]+)"|@([\p{L}][\p{L}'-]*)/u.exec(text);
  if (!mention) return null;
  const name = (mention[1] ?? mention[2]).toLowerCase();
  const matches = members.filter((member) => member.displayName.toLowerCase() === name || member.displayName.toLowerCase().split(/\s+/)[0] === name);
  return matches.length === 1 ? matches[0].userId : null; // two people called Sam: do not guess
}

const clean = (text: string) => text.replace(/@"[^"]+"|@[\p{L}][\p{L}'-]*/gu, '').replace(/\b(?:by|on|before) (?:tomorrow|\d{4}-\d{2}-\d{2}|sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/gi, '').replace(/\s{2,}/g, ' ').replace(/[\s,.;:–-]+$/, '').trim();

/** Proposals from notes, by line. Lines without a recognised prefix stay as notes; a line ending in "?" is a question. */
export function extractProposals(notes: string, context: { today: Date; projectId: string | null; members: { userId: string; displayName: string }[] }): Proposal[] {
  const out: Proposal[] = [];
  for (const raw of notes.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.length < 4) continue;
    let kind: ProposalKind | null = null; let body = line;
    for (const [candidate, pattern] of prefixes) if (pattern.test(line)) { kind = candidate; body = line.replace(pattern, ''); break; }
    if (!kind && /\?\s*$/.test(line)) kind = 'QUESTION';
    if (!kind || body.length < 3) continue;
    const ownerId = kind === 'ACTION' ? ownerFrom(body, context.members) : null;
    const dueAt = kind === 'ACTION' ? dueFrom(body, context.today) : null;
    const title = (kind === 'ACTION' ? clean(body) : body).slice(0, 200);
    out.push({ id: randomUUID(), kind, text: line.slice(0, 1000), title: title || body.slice(0, 200), ownerId, dueAt, projectId: context.projectId,
      inferred: [...(ownerId ? ['owner' as const] : []), ...(dueAt ? ['dueAt' as const] : []), ...(context.projectId && kind === 'ACTION' ? ['project' as const] : [])],
      origin: 'PATTERN', state: 'PROPOSED' });
    if (out.length >= 60) break;
  }
  return out;
}

/** AVEN Intelligence's action-item text (one per line, bullets or numbers) as proposals, all marked as AI suggestions. */
export function proposalsFromAi(text: string, projectId: string | null): Proposal[] {
  return text.split(/\r?\n/).map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)]|\[\s?\])\s*/, '').trim()).filter((line) => line.length >= 4 && !/^(action items?|here are)/i.test(line)).slice(0, 30)
    .map((line) => ({ id: randomUUID(), kind: 'ACTION' as const, text: line.slice(0, 1000), title: line.slice(0, 200), ownerId: null, dueAt: null, projectId, inferred: ['title' as const, ...(projectId ? ['project' as const] : [])], origin: 'AI' as const, state: 'PROPOSED' as const }));
}

const filler = new Set(['the', 'and', 'for', 'with', 'our', 'this', 'that', 'from', 'into', 'about']);
const words = (text: string) => new Set(text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 2 && !filler.has(word)));
/** How alike two task titles are (shared words over all words). 1 is identical wording. */
export function similarity(a: string, b: string): number {
  const x = words(a); const y = words(b);
  if (!x.size || !y.size) return 0;
  let shared = 0; for (const word of x) if (y.has(word)) shared += 1;
  return shared / new Set([...x, ...y]).size;
}
