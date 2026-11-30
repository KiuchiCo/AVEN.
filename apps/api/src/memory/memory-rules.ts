import { createHash } from 'node:crypto';
import { tokens } from '../graph/graph-rules.js';

/**
 * Memory rules that need no database: scopes, sensitivity checks, de-duplication, conflict detection, candidate detection and retrieval
 * ranking. Detection only proposes CANDIDATE memories, each with the rule that found it; a person approves before AVEN uses them.
 */
export const scopes = ['WORKSPACE', 'PERSONAL', 'PROJECT', 'AGENT'] as const;
export type Scope = (typeof scopes)[number];
export const kinds = ['FACT', 'PREFERENCE', 'PROCESS', 'GLOSSARY', 'CONTEXT'] as const;
export type Kind = (typeof kinds)[number];
export const statuses = ['CANDIDATE', 'ACTIVE', 'REJECTED', 'ARCHIVED'] as const;
export const limits = { subject: 120, content: 2000, scanPerRun: 40 } as const;

export const normalise = (value: string) => value.toLocaleLowerCase().replace(/\s+/g, ' ').trim();

export function fingerprint(memory: { scope: string; ownerId?: string | null; projectId?: string | null; agentKey?: string | null; content: string }): string {
  return createHash('sha256').update(JSON.stringify([memory.scope, memory.ownerId ?? '', memory.projectId ?? '', memory.agentKey ?? '', normalise(memory.content)])).digest('hex');
}

/** A subject from the start of the content when none is given: its first eight words. */
export const subjectFrom = (content: string) => normalise(content).split(' ').slice(0, 8).join(' ').replace(/[.,;:!?]+$/, '').slice(0, limits.subject);

const sensitiveRules: [RegExp, string][] = [
  [/[\w.+-]+@[\w-]+\.[\w.-]+/, 'an email address'],
  [/(?:\+?\d[\s-]?){9,15}\d/, 'a phone or account number'],
  [/\b\d{3}-\d{2}-\d{4}\b/, 'a government id number'],
  [/\b(?:password|passcode|passwort|contraseña|mot de passe|pin code|api[ _-]?key|secret key|access token|private key)\b/i, 'a password or key'],
  [/\b(?:iban|routing number|sort code|credit card|card number|cvv|bank account)\b/i, 'bank or card details'],
  [/\b(?:passport|driver'?s licen[cs]e|social security|tax file number|national id)\b/i, 'an identity document'],
  [/\b(?:diagnos\w*|medication|prescription|therapy|therapist|pregnan\w*|disabilit\w*|illness|mental health|hiv|cancer)\b/i, 'health information'],
  [/\b(?:religio\w*|sexual orientation|political (?:party|view)|trade union|ethnicity)\b/i, 'a special category of personal data'],
];

/** Why a text looks sensitive (empty when it does not). Sensitive memory is never stored without the person's consent. */
export function sensitivity(text: string): string[] {
  return [...new Set(sensitiveRules.filter(([pattern]) => pattern.test(text)).map(([, label]) => label))];
}

export type MemoryLike = { id: string; scope: string; ownerId: string | null; projectId: string | null; agentKey: string | null; subject: string; content: string; status: string; expiresAt?: Date | null };

const sameContext = (a: MemoryLike, b: MemoryLike) => a.scope === b.scope && (a.ownerId ?? '') === (b.ownerId ?? '') && (a.projectId ?? '') === (b.projectId ?? '') && (a.agentKey ?? '') === (b.agentKey ?? '');

/** Two active memories in the same scope with the same subject but different content: AVEN would not know which to use. */
export function conflictsOf(memory: MemoryLike, others: MemoryLike[]): MemoryLike[] {
  return others.filter((other) => other.id !== memory.id && other.status === 'ACTIVE' && sameContext(memory, other) && normalise(other.subject) === normalise(memory.subject) && normalise(other.content) !== normalise(memory.content));
}

export const isExpired = (memory: { expiresAt?: Date | null }, now = new Date()) => Boolean(memory.expiresAt && memory.expiresAt <= now);

export type Candidate = { scope: Scope; kind: Kind; subject: string; content: string; ownerId: string | null; projectId: string | null; sourceType: string; sourceId: string | null; sourceLabel: string; reason: string };
export type DetectionInput = {
  decisions: { id: string; title: string; details: string; rationale: string | null; kind: string; projectId: string | null }[];
  chat: { conversationId: string; userId: string; text: string }[];
  glossary: { documentId: string; title: string; projectId: string | null; text: string }[];
  preferences: { userId: string; label: string; value: string; sourceId: string | null }[];
};

const chatCue = /^(?:please\s+)?(?:remember(?: that)?|note that|keep in mind(?: that)?|i (?:always|never|prefer|usually)|my (?:preferred|default|usual))\b[:,]?\s*/i;
const glossaryLine = /^\s*([\p{L}][\p{L}\p{N} '’()/-]{1,40}?)\s*[:—–-]\s+(.{8,300})$/u;

/**
 * Candidate memories from stored data, each with the rule that found it. Sensitive text is skipped (counted, never stored).
 * Rules: an active decision or commitment becomes a workspace (or project) fact; a chat message the person starts with “remember…” or
 * “I prefer…” becomes their own preference; “Term: definition” lines in a document titled Glossary or Definitions become glossary
 * entries; a working-hours setting becomes a personal preference.
 */
export function detectCandidates(input: DetectionInput, limit: number = limits.scanPerRun): { candidates: Candidate[]; skippedSensitive: number } {
  const candidates: Candidate[] = []; let skippedSensitive = 0;
  const push = (candidate: Candidate) => {
    if (candidates.length >= limit) return;
    if (sensitivity(`${candidate.subject} ${candidate.content}`).length) { skippedSensitive += 1; return; }
    candidates.push({ ...candidate, subject: candidate.subject.slice(0, limits.subject), content: candidate.content.slice(0, limits.content) });
  };
  for (const decision of input.decisions) {
    const why = (decision.rationale ?? decision.details ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
    push({ scope: decision.projectId ? 'PROJECT' : 'WORKSPACE', kind: 'FACT', subject: normalise(decision.title), content: `${decision.kind === 'COMMITMENT' ? 'Committed' : 'Decided'}: ${decision.title}${why ? ` — ${why}` : ''}`, ownerId: null, projectId: decision.projectId, sourceType: 'DECISION', sourceId: decision.id, sourceLabel: decision.title, reason: `An active ${decision.kind === 'COMMITMENT' ? 'commitment' : 'decision'} is something the team has agreed and may want AVEN to keep in mind.` });
  }
  for (const message of input.chat) {
    const match = chatCue.exec(message.text.trim());
    if (!match) continue;
    const content = message.text.trim().replace(chatCue, '').replace(/\s+/g, ' ').slice(0, 400);
    if (content.length < 6) continue;
    push({ scope: 'PERSONAL', kind: /prefer|usually|always|never|default|usual/i.test(match[0]) ? 'PREFERENCE' : 'FACT', subject: subjectFrom(content), content, ownerId: message.userId, projectId: null, sourceType: 'CONVERSATION', sourceId: message.conversationId, sourceLabel: 'Your conversation with AVEN Intelligence', reason: `You started a message with “${match[0].trim()}”.` });
  }
  for (const document of input.glossary) {
    for (const line of document.text.split(/\n+/)) {
      const match = glossaryLine.exec(line);
      if (match) push({ scope: document.projectId ? 'PROJECT' : 'WORKSPACE', kind: 'GLOSSARY', subject: normalise(match[1]), content: `${match[1].trim()}: ${match[2].trim()}`, ownerId: null, projectId: document.projectId, sourceType: 'DOCUMENT', sourceId: document.documentId, sourceLabel: document.title, reason: `A “term: definition” line in the document “${document.title}”.` });
    }
  }
  for (const preference of input.preferences) push({ scope: 'PERSONAL', kind: 'PREFERENCE', subject: normalise(preference.label), content: `${preference.label}: ${preference.value}`, ownerId: preference.userId, projectId: null, sourceType: 'SETTINGS', sourceId: preference.sourceId, sourceLabel: 'Your planning settings', reason: 'From the working hours you set for planning.' });
  return { candidates, skippedSensitive };
}

/**
 * Ranks memories for a question: shared significant words with the subject count double, with the content once, plus 0.5 for a memory
 * used in the last 30 days. Memories with no shared words are left out. Returns the top `limit`.
 */
export function rank<T extends { subject: string; content: string; lastUsedAt?: Date | null }>(query: string, memories: T[], limit = 8, now = new Date()): T[] {
  const wanted = tokens(query);
  if (!wanted.size) return memories.slice(0, limit);
  return memories.map((memory) => {
    let score = 0;
    for (const word of tokens(memory.subject)) if (wanted.has(word)) score += 2;
    for (const word of tokens(memory.content)) if (wanted.has(word)) score += 1;
    if (score && memory.lastUsedAt && now.getTime() - memory.lastUsedAt.getTime() < 30 * 86_400_000) score += 0.5;
    return { memory, score };
  }).filter((item) => item.score > 0).sort((a, b) => b.score - a.score).slice(0, limit).map((item) => item.memory);
}
