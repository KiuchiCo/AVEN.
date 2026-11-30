import { createHash } from 'node:crypto';
import type { Block } from '../documents-intel/document-rules.js';

/**
 * Learning Engine rules. Packs are built from the text of sources the person could read: objectives from headings, an extractive summary
 * (first sentences, labelled as such), flashcards from “term: definition” lines and “X is a …” sentences, fill-in cards from sentences with
 * a figure or date, and multiple-choice questions whose wrong answers are the pack's other definitions. Every item quotes its source.
 * Spaced repetition is SM-2; mastery is measured only from answers given.
 */
export type Source = { type: 'DOCUMENT' | 'KNOWLEDGE'; id: string; title: string; blocks: Block[] };
export type Objective = { id: string; text: string };
export type Item = { kind: 'FLASHCARD' | 'QUIZ'; prompt: string; answer: string; choices: string[]; objectiveId: string | null; citation: { type: string; id: string; title: string; quote: string } };

const heading = new Set(['HEADING_1', 'HEADING_2', 'HEADING_3']);
const hashOrder = (seed: string, values: string[]) => [...values].sort((a, b) => createHash('md5').update(seed + a).digest('hex').localeCompare(createHash('md5').update(seed + b).digest('hex')));

export function generatePack(sources: Source[]): { objectives: Objective[]; summary: string; items: Item[] } {
  const objectives: Objective[] = []; const summary: string[] = []; const items: Item[] = [];
  const definitions: { term: string; definition: string; objectiveId: string | null; citation: Item['citation'] }[] = [];
  for (const source of sources) {
    let objective: string | null = null; let takeSummary = true;
    for (const block of source.blocks) {
      const text = block.text.trim(); if (!text) continue;
      const cite = (quote: string) => ({ type: source.type, id: source.id, title: source.title, quote: quote.slice(0, 300) });
      if (heading.has(block.type)) { if (objectives.length < 12) { objective = `o${objectives.length + 1}`; objectives.push({ id: objective, text: `Understand ${text.replace(/[:.]+$/, '')}` }); } takeSummary = true; continue; }
      if (takeSummary && summary.length < 12) { const first = /^[^.!?]{12,280}[.!?]/.exec(text)?.[0]; if (first) { summary.push(first); takeSummary = false; } }
      const pair = /^\s*([\p{L}][\p{L}\p{N} '’()/-]{1,40}?)\s*[:—–]\s+(.{8,300})$/u.exec(text);
      const isA = /^([A-Z][\p{L}\p{N}'’-]*(?:\s+[\p{L}\p{N}'’-]+){0,4}) (?:is|are|means) (?:an?|the) (.{8,240}?)[.!]?$/u.exec(text.split(/(?<=[.!?])\s+/)[0] ?? '');
      const found = pair ? { term: pair[1].trim(), definition: pair[2].trim() } : isA ? { term: isA[1].trim(), definition: `${/ are /.test(text) ? '' : ''}${isA[2].trim()}` } : null;
      if (found && definitions.length < 40) { definitions.push({ ...found, objectiveId: objective, citation: cite(text) }); items.push({ kind: 'FLASHCARD', prompt: `What is ${found.term}?`, answer: found.definition, choices: [], objectiveId: objective, citation: cite(text) }); continue; }
      for (const sentence of text.split(/(?<=[.!?])\s+/)) {
        if (items.length >= 60) break;
        const words = sentence.split(/\s+/);
        const figure = /\b(\d{4}-\d{2}-\d{2}|\d+(?:[.,]\d+)?%?)\b/.exec(sentence);
        if (figure && words.length >= 8 && words.length <= 45) { items.push({ kind: 'FLASHCARD', prompt: `Fill in the blank: ${sentence.replace(figure[0], '____')}`, answer: figure[0], choices: [], objectiveId: objective, citation: cite(sentence) }); break; }
      }
    }
    if (!source.blocks.some((block) => heading.has(block.type)) && objectives.length < 12) objectives.push({ id: `o${objectives.length + 1}`, text: `Understand ${source.title}` });
  }
  if (definitions.length >= 4) for (const definition of definitions.slice(0, 20)) {
    const wrong = hashOrder(definition.term, definitions.filter((other) => other.term !== definition.term).map((other) => other.definition)).slice(0, 3);
    items.push({ kind: 'QUIZ', prompt: `Which of these describes ${definition.term}?`, answer: definition.definition, choices: hashOrder(definition.definition, [definition.definition, ...wrong]), objectiveId: definition.objectiveId, citation: definition.citation });
  }
  return { objectives, summary: summary.join(' '), items: items.slice(0, 80) };
}

export type CardState = { easiness: number; interval: number; repetitions: number; lapses: number; dueAt: Date };

/** SM-2: grades 0–5; below 3 restarts the card (and counts a lapse), otherwise the interval grows by the easiness factor (never below 1.3). */
export function review(state: CardState, grade: number, now: Date): CardState {
  const g = Math.max(0, Math.min(5, Math.round(grade)));
  const easiness = Math.max(1.3, state.easiness + 0.1 - (5 - g) * (0.08 + (5 - g) * 0.02));
  if (g < 3) return { easiness, interval: 1, repetitions: 0, lapses: state.lapses + 1, dueAt: new Date(now.getTime() + 86_400_000) };
  const repetitions = state.repetitions + 1;
  const interval = repetitions === 1 ? 1 : repetitions === 2 ? 6 : Math.round(state.interval * easiness);
  return { easiness, interval, repetitions, lapses: state.lapses, dueAt: new Date(now.getTime() + interval * 86_400_000) };
}

const normal = (value: string) => value.toLocaleLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}%.]+/gu, ' ').trim();

/** Marks an answer: a quiz needs the exact choice; a typed answer is right when it matches, or shares at least 80% of the answer's words. */
export function grade(item: { kind: string; answer: string }, given: string): { correct: boolean; grade: number } {
  if (item.kind === 'QUIZ') { const correct = given === item.answer; return { correct, grade: correct ? 5 : 1 }; }
  const want = normal(item.answer); const got = normal(given);
  if (!got) return { correct: false, grade: 0 };
  if (want === got) return { correct: true, grade: 5 };
  const words = want.split(' ').filter(Boolean); const have = new Set(got.split(' '));
  const share = words.filter((word) => have.has(word)).length / Math.max(1, words.length);
  return share >= 0.8 ? { correct: true, grade: 4 } : { correct: false, grade: share >= 0.4 ? 2 : 1 };
}

/**
 * Mastery from evidence: each item scores the weighted share of its last 5 answers that were right (recent answers count more: 1…5); an
 * objective is the mean of its answered items. Gaps: items answered wrong 2+ times recently or with 2+ lapses, objectives under 60% after
 * 3+ answers, and objectives with no items to practise.
 */
export function mastery(objectives: Objective[], items: { id: string; objectiveId: string | null; prompt: string }[], reviews: { itemId: string; correct: boolean; createdAt: Date }[], lapses: Map<string, number>) {
  const byItem = new Map<string, { correct: boolean; createdAt: Date }[]>();
  for (const row of reviews) byItem.set(row.itemId, [...(byItem.get(row.itemId) ?? []), row]);
  const itemScore = new Map<string, number>();
  for (const [itemId, rows] of byItem) {
    const last = rows.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()).slice(-5);
    const weights = last.map((_, index) => index + 1);
    itemScore.set(itemId, last.reduce((sum, row, index) => sum + (row.correct ? weights[index] : 0), 0) / weights.reduce((sum, value) => sum + value, 0));
  }
  const perObjective = objectives.map((objective) => {
    const mine = items.filter((item) => item.objectiveId === objective.id);
    const answered = mine.filter((item) => itemScore.has(item.id));
    const answers = answered.reduce((sum, item) => sum + (byItem.get(item.id)?.length ?? 0), 0);
    return { ...objective, items: mine.length, answered: answered.length, answers, mastery: answered.length ? Math.round(answered.reduce((sum, item) => sum + itemScore.get(item.id)!, 0) / answered.length * 100) : null };
  });
  const answeredItems = items.filter((item) => itemScore.has(item.id));
  const weakItems = items.filter((item) => (lapses.get(item.id) ?? 0) >= 2 || (byItem.get(item.id) ?? []).slice(-3).filter((row) => !row.correct).length >= 2);
  return {
    overall: answeredItems.length ? Math.round(answeredItems.reduce((sum, item) => sum + itemScore.get(item.id)!, 0) / answeredItems.length * 100) : null,
    coverage: items.length ? Math.round(answeredItems.length / items.length * 100) : 0,
    objectives: perObjective,
    gaps: [
      ...perObjective.filter((objective) => objective.items === 0).map((objective) => ({ kind: 'NO_PRACTICE', text: `Nothing to practise for “${objective.text}”.`, objectiveId: objective.id })),
      ...perObjective.filter((objective) => objective.mastery !== null && objective.answers >= 3 && objective.mastery < 60).map((objective) => ({ kind: 'WEAK_OBJECTIVE', text: `${objective.mastery}% on “${objective.text}”.`, objectiveId: objective.id })),
      ...weakItems.slice(0, 10).map((item) => ({ kind: 'WEAK_ITEM', text: `Often missed: ${item.prompt.slice(0, 120)}`, itemId: item.id })),
    ],
    basis: 'Measured from your answers only; nothing is estimated.',
  };
}
