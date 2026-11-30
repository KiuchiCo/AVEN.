/**
 * Document Intelligence rules. Everything here reads the document's own blocks: the outline, documented checks for structure, completeness,
 * quality and consistency, possible contradictions, and extraction of tasks, decisions, commitments and dates. Every finding cites the
 * block and the words it came from. Suggestions are proposals; nothing edits the document.
 */
export type Block = { id: string; type: string; text: string; checked?: boolean };
export type Citation = { blockId: string; quote: string };
export type Issue = { kind: 'STRUCTURE' | 'COMPLETENESS' | 'QUALITY' | 'CONSISTENCY' | 'CONTRADICTION'; severity: 'info' | 'warning'; message: string; citation: Citation | null };
export type Extracted = { kind: 'TASK' | 'DECISION' | 'COMMITMENT' | 'DATE'; text: string; date: string | null; citation: Citation };

const headingLevel: Record<string, number> = { HEADING_1: 1, HEADING_2: 2, HEADING_3: 3 };
const quote = (text: string, at = 0, length = 120) => text.slice(Math.max(0, at - 20), Math.max(0, at - 20) + length).trim();

/** Text blocks of a stored document (block JSON), or one paragraph per line for older plain-text documents. */
export function blocksOf(content: string): Block[] {
  try {
    const parsed = JSON.parse(content) as { format?: string; blocks?: Record<string, unknown>[] };
    if (parsed.format === 'aven-doc-v1' && Array.isArray(parsed.blocks)) return parsed.blocks.filter((block) => typeof block.id === 'string' && typeof block.text === 'string').map((block) => ({ id: block.id as string, type: String(block.type ?? 'PARAGRAPH'), text: (block.text as string).replace(/\{[a-z0-9,-]+:([^}]*)\}/gi, '$1'), checked: block.checked === true }));
  } catch { /* plain text */ }
  return content.split(/\n/).map((text, index) => ({ id: `line-${index}`, type: 'PARAGRAPH', text })).filter((block) => block.text.trim());
}

const months = 'january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec';
const datePatterns = [new RegExp(`\\b(\\d{4})-(\\d{2})-(\\d{2})\\b`, 'g'), new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${months})\\.?,?\\s+(\\d{4})\\b`, 'gi'), new RegExp(`\\b(${months})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, 'gi')];
const monthIndex = (name: string) => months.split('|').findIndex((month) => month === name.toLocaleLowerCase()) % 12;

/** Explicit dates only (2026-03-12, 12 March 2026, March 12, 2026), as ISO days. Relative words like "next week" are not guessed. */
export function datesIn(text: string): { iso: string; at: number; raw: string }[] {
  const out: { iso: string; at: number; raw: string }[] = [];
  for (const [index, pattern] of datePatterns.entries()) for (const match of text.matchAll(pattern)) {
    const [year, month, day] = index === 0 ? [Number(match[1]), Number(match[2]) - 1, Number(match[3])] : index === 1 ? [Number(match[3]), monthIndex(match[2]), Number(match[1])] : [Number(match[3]), monthIndex(match[1]), Number(match[2])];
    const date = new Date(Date.UTC(year, month, day));
    if (date.getUTCMonth() === month && date.getUTCDate() === day) out.push({ iso: date.toISOString().slice(0, 10), at: match.index ?? 0, raw: match[0] });
  }
  return out.sort((a, b) => a.at - b.at);
}

const requiredSections: Record<string, string[]> = {
  'meeting-notes': ['attendees', 'decisions', 'actions'], meeting: ['attendees', 'decisions', 'actions'],
  spec: ['goal', 'requirements', 'out of scope'], prd: ['goal', 'requirements', 'out of scope'],
  report: ['summary', 'findings'], proposal: ['problem', 'proposal', 'cost'],
};
const termVariants: [string, string][] = [['e-mail', 'email'], ['set-up', 'setup'], ['log-in', 'login'], ['colour', 'color'], ['organise', 'organize'], ['analyse', 'analyze'], ['to-do', 'todo'], ['web site', 'website']];

export function analyse(blocks: Block[], title: string, docType: string | null) {
  const issues: Issue[] = [];
  const outline = blocks.filter((block) => headingLevel[block.type]).map((block) => ({ blockId: block.id, level: headingLevel[block.type], text: block.text.trim() || '(empty heading)' }));
  const words = blocks.reduce((sum, block) => sum + (block.text.match(/\S+/g)?.length ?? 0), 0);
  // Structure
  let previous = 0;
  for (const heading of outline) { if (previous && heading.level > previous + 1) issues.push({ kind: 'STRUCTURE', severity: 'info', message: `A level-${heading.level} heading follows a level-${previous} one; a level is skipped.`, citation: { blockId: heading.blockId, quote: heading.text } }); previous = heading.level; }
  for (const [index, block] of blocks.entries()) {
    if (!headingLevel[block.type]) continue;
    const next = blocks.slice(index + 1).find((item) => item.text.trim() || headingLevel[item.type]);
    if (!next || headingLevel[next.type] && headingLevel[next.type] <= headingLevel[block.type]) issues.push({ kind: 'STRUCTURE', severity: 'warning', message: `The section “${block.text.trim() || 'untitled'}” is empty.`, citation: { blockId: block.id, quote: block.text } });
  }
  if (words > 600 && !outline.length) issues.push({ kind: 'STRUCTURE', severity: 'info', message: `${words} words with no headings; headings would make it easier to scan.`, citation: null });
  // Completeness
  for (const block of blocks) {
    const marker = /\b(TODO|TBD|TBC|FIXME|XXX)\b|\?\?\?|\[\s*(?:insert|add|fill)[^\]]*\]|lorem ipsum/i.exec(block.text);
    if (marker) issues.push({ kind: 'COMPLETENESS', severity: 'warning', message: `Unfinished: “${marker[0]}”.`, citation: { blockId: block.id, quote: quote(block.text, marker.index) } });
  }
  const required = requiredSections[(docType ?? '').toLocaleLowerCase()] ?? (/meeting/i.test(title) ? requiredSections.meeting : []);
  for (const section of required) if (!outline.some((heading) => heading.text.toLocaleLowerCase().includes(section))) issues.push({ kind: 'COMPLETENESS', severity: 'info', message: `No “${section}” section, which documents like this usually have.`, citation: null });
  if (!words) issues.push({ kind: 'COMPLETENESS', severity: 'warning', message: 'The document is empty.', citation: null });
  // Quality
  for (const block of blocks) {
    for (const sentence of block.text.split(/(?<=[.!?])\s+/)) { const count = sentence.match(/\S+/g)?.length ?? 0; if (count > 40) { issues.push({ kind: 'QUALITY', severity: 'info', message: `A ${count}-word sentence; consider splitting it.`, citation: { blockId: block.id, quote: quote(sentence, 0) } }); break; } }
    const repeated = /\b(\w{2,})\s+\1\b/i.exec(block.text);
    if (repeated) issues.push({ kind: 'QUALITY', severity: 'warning', message: `Repeated word “${repeated[1]}”.`, citation: { blockId: block.id, quote: quote(block.text, repeated.index) } });
  }
  // Consistency
  const all = blocks.map((block) => block.text).join('\n').toLocaleLowerCase();
  for (const [a, b] of termVariants) if (new RegExp(`\\b${a}\\b`).test(all) && new RegExp(`\\b${b}\\b`).test(all)) issues.push({ kind: 'CONSISTENCY', severity: 'info', message: `Both “${a}” and “${b}” are used.`, citation: null });
  const isoDates = /\b\d{4}-\d{2}-\d{2}\b/.test(all); const writtenDates = new RegExp(`\\b\\d{1,2}\\s+(${months})\\b`, 'i').test(all);
  if (isoDates && writtenDates) issues.push({ kind: 'CONSISTENCY', severity: 'info', message: 'Dates are written in two styles (2026-03-12 and 12 March).', citation: null });
  // Possible contradictions: the same "Label: value" written twice with different values, or the same subject given two dates.
  const facts = new Map<string, { value: string; citation: Citation }>();
  for (const block of blocks) {
    const pair = /^\s*([A-Z][\w /-]{2,30}):\s*(.{1,80})$/.exec(block.text);
    if (!pair) continue;
    const key = pair[1].toLocaleLowerCase().trim(); const value = pair[2].trim();
    const seen = facts.get(key);
    if (seen && seen.value.toLocaleLowerCase() !== value.toLocaleLowerCase()) issues.push({ kind: 'CONTRADICTION', severity: 'warning', message: `“${pair[1]}” is given as “${seen.value}” and as “${value}”.`, citation: { blockId: block.id, quote: block.text.trim() } });
    else if (!seen) facts.set(key, { value, citation: { blockId: block.id, quote: block.text.trim() } });
  }
  const deadlines = blocks.flatMap((block) => /\b(deadline|due|launch|go-live|release)\b/i.test(block.text) ? datesIn(block.text).map((date) => ({ subject: /\b(deadline|due|launch|go-live|release)\b/i.exec(block.text)![1].toLocaleLowerCase(), ...date, block })) : []);
  const bySubject = new Map<string, typeof deadlines>();
  for (const item of deadlines) bySubject.set(item.subject, [...(bySubject.get(item.subject) ?? []), item]);
  for (const [subject, items] of bySubject) { const distinct = [...new Set(items.map((item) => item.iso))]; if (distinct.length > 1) issues.push({ kind: 'CONTRADICTION', severity: 'warning', message: `The ${subject} is given different dates: ${distinct.join(', ')}.`, citation: { blockId: items[1].block.id, quote: quote(items[1].block.text, items[1].at) } }); }
  const penalty = (kind: Issue['kind']) => issues.filter((issue) => issue.kind === kind).reduce((sum, issue) => sum + (issue.severity === 'warning' ? 15 : 5), 0);
  const score = (kind: Issue['kind']) => Math.max(0, 100 - penalty(kind));
  return { outline, words, issues, scores: { structure: score('STRUCTURE'), completeness: score('COMPLETENESS'), quality: score('QUALITY'), consistency: Math.max(0, 100 - penalty('CONSISTENCY') - penalty('CONTRADICTION')) }, method: 'Each score starts at 100 and loses 15 per warning and 5 per note of that kind.' };
}

/**
 * Extraction with citations. Tasks: unticked checklist items, and lines starting “Action:”, “TODO:”, “Next step:”, or “@name will …”.
 * Decisions: lines starting “Decision:”, “Decided:”, “Agreed:”, or containing “we decided” / “we agreed”. Commitments: “I will”, “we will”,
 * “will deliver”, “committed to”, “promise to”. Dates: explicit dates only. A task keeps the first date in its own line as its due date.
 */
export function extract(blocks: Block[]): Extracted[] {
  const out: Extracted[] = [];
  for (const block of blocks) {
    const text = block.text.trim();
    if (!text) continue;
    const firstDate = datesIn(text)[0]?.iso ?? null;
    const citation = { blockId: block.id, quote: text.slice(0, 200) };
    const task = block.type === 'TODO' && !block.checked ? text : /^(?:action(?: item)?|todo|next step)s?\s*[:-]\s*(.+)$/i.exec(text)?.[1] ?? (/^@[\w.-]+\s+(?:will|to)\s+.+/i.test(text) ? text : null);
    if (task) out.push({ kind: 'TASK', text: task.slice(0, 200), date: firstDate, citation });
    else if (/^(?:decision|decided|agreed)\s*[:-]\s*/i.test(text) || /\bwe (?:decided|agreed)\b/i.test(text)) out.push({ kind: 'DECISION', text: text.replace(/^(?:decision|decided|agreed)\s*[:-]\s*/i, '').slice(0, 200), date: firstDate, citation });
    else if (/\b(?:i will|we will|will deliver|committed to|commit to|promise to)\b/i.test(text)) out.push({ kind: 'COMMITMENT', text: text.slice(0, 200), date: firstDate, citation });
    for (const date of datesIn(text)) out.push({ kind: 'DATE', text: date.raw, date: date.iso, citation: { blockId: block.id, quote: quote(text, date.at) } });
  }
  return out.slice(0, 200);
}

export type Suggestion = { blockId: string; kind: string; original: string; replacement: string; reason: string };

/** Rule-based edits, each limited to one block: double spaces, a repeated word, and the less-used spelling of a term the document spells two ways. */
export function ruleSuggestions(blocks: Block[]): Suggestion[] {
  const out: Suggestion[] = [];
  const all = blocks.map((block) => block.text).join('\n').toLocaleLowerCase();
  const prefer = termVariants.flatMap(([a, b]) => { const countA = all.match(new RegExp(`\\b${a}\\b`, 'g'))?.length ?? 0; const countB = all.match(new RegExp(`\\b${b}\\b`, 'g'))?.length ?? 0; return countA && countB ? [countA > countB ? [b, a] : [a, b]] : []; });
  for (const block of blocks) {
    if (!block.id || block.id.startsWith('line-')) continue;
    let text = block.text; const reasons: string[] = [];
    if (/ {2,}/.test(text)) { text = text.replace(/(\S) {2,}(\S)/g, '$1 $2'); reasons.push('removes double spaces'); }
    const repeated = /\b(\w{2,})\s+\1\b/i.exec(text);
    if (repeated) { text = text.replace(repeated[0], repeated[1]); reasons.push(`removes the repeated “${repeated[1]}”`); }
    for (const [from, to] of prefer) if (new RegExp(`\\b${from}\\b`, 'i').test(text)) { text = text.replace(new RegExp(`\\b${from}\\b`, 'gi'), (match) => (match[0] === match[0].toUpperCase() ? to[0].toUpperCase() + to.slice(1) : to)); reasons.push(`uses “${to}”, the spelling used more often in this document`); }
    if (text !== block.text) out.push({ blockId: block.id, kind: 'EDIT', original: block.text, replacement: text, reason: `This ${reasons.join(' and ')}.` });
  }
  return out.slice(0, 50);
}

/** A line diff (longest common subsequence) between two texts, for comparing versions. Capped at 1,500 lines a side. */
export function diffLines(before: string, after: string): { type: 'same' | 'added' | 'removed'; text: string }[] {
  const a = before.split('\n').slice(0, 1500); const b = after.split('\n').slice(0, 1500);
  const table = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i -= 1) for (let j = b.length - 1; j >= 0; j -= 1) table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
  const out: { type: 'same' | 'added' | 'removed'; text: string }[] = [];
  let i = 0; let j = 0;
  while (i < a.length && j < b.length) { if (a[i] === b[j]) { out.push({ type: 'same', text: a[i] }); i += 1; j += 1; } else if (table[i + 1][j] >= table[i][j + 1]) { out.push({ type: 'removed', text: a[i] }); i += 1; } else { out.push({ type: 'added', text: b[j] }); j += 1; } }
  while (i < a.length) out.push({ type: 'removed', text: a[i++] });
  while (j < b.length) out.push({ type: 'added', text: b[j++] });
  return out;
}
