import { similarity } from '../meetings/meeting-rules.js';

/**
 * Knowledge freshness: a state from the item's own review dates, plus deterministic signals that something it depends on changed since it was
 * last checked. Signals say what happened and point at the objects; none of them changes the item. "Possible conflict" is only a hint to compare.
 */
export type Freshness = 'SUPERSEDED' | 'OVERDUE' | 'DUE_SOON' | 'REVIEWED' | 'UNREVIEWED';
export type Signal = { kind: 'SOURCE_CHANGED' | 'WORK_CLOSED' | 'DECISION_CHANGED' | 'STEWARD_GONE' | 'POSSIBLE_CONFLICT'; text: string; objects: { type: string; id: string; title: string; href: string }[] };
export const dueSoonDays = 7;
const day = (date: Date) => date.toISOString().slice(0, 10);

export function freshnessOf(item: { createdAt: Date; reviewedAt: Date | null; reviewEveryDays: number | null; supersededById: string | null }, now: Date): { state: Freshness; dueOn: string | null } {
  if (item.supersededById) return { state: 'SUPERSEDED', dueOn: null };
  if (item.reviewEveryDays) {
    const due = new Date((item.reviewedAt ?? item.createdAt).getTime() + item.reviewEveryDays * 86_400_000);
    if (due < now) return { state: 'OVERDUE', dueOn: day(due) };
    if (due.getTime() - now.getTime() <= dueSoonDays * 86_400_000) return { state: 'DUE_SOON', dueOn: day(due) };
    return { state: item.reviewedAt ? 'REVIEWED' : 'UNREVIEWED', dueOn: day(due) };
  }
  return { state: item.reviewedAt ? 'REVIEWED' : 'UNREVIEWED', dueOn: null };
}

/** Figures (numbers, amounts, dates) written in a text, for comparing two items that look like they cover the same thing. */
export function figures(text: string): Set<string> {
  return new Set((text.match(/\d{4}-\d{2}-\d{2}|[$€£]?\d+(?:[.,]\d+)?\s?(?:%|days?|weeks?|hours?|months?)?/gi) ?? []).map((value) => value.toLowerCase().replace(/\s+/g, ' ').trim()).filter((value) => value.length > 1 || /\d{2,}/.test(value)));
}

/** Another active item with a near-identical title whose figures differ: shown with both sets of figures so a person can compare. */
export function conflictWith(item: { id: string; title: string; content: string }, others: { id: string; title: string; content: string }[]): Signal | null {
  const mine = figures(item.content);
  for (const other of others) {
    if (other.id === item.id || similarity(item.title, other.title) < 0.5) continue;
    const theirs = figures(other.content);
    const onlyMine = [...mine].filter((value) => !theirs.has(value)); const onlyTheirs = [...theirs].filter((value) => !mine.has(value));
    if (!onlyMine.length || !onlyTheirs.length) continue;
    return { kind: 'POSSIBLE_CONFLICT', text: `“${other.title}” covers a similar topic with different figures: ${onlyMine.slice(0, 3).join(', ')} here, ${onlyTheirs.slice(0, 3).join(', ')} there.`, objects: [{ type: 'KNOWLEDGE', id: other.id, title: other.title, href: `/workspace/knowledge?item=${other.id}` }] };
  }
  return null;
}

/** A steward is reminded once per review cycle: when the item is due soon or overdue and no reminder has been sent since it was last reviewed (or created). */
export function needsReminder(item: { createdAt: Date; reviewedAt: Date | null; reviewEveryDays: number | null; supersededById: string | null; stewardId: string | null; reviewRemindedAt: Date | null }, now: Date): boolean {
  if (!item.stewardId) return false;
  const { state } = freshnessOf(item, now);
  if (state !== 'OVERDUE' && state !== 'DUE_SOON') return false;
  return !item.reviewRemindedAt || item.reviewRemindedAt < (item.reviewedAt ?? item.createdAt);
}
