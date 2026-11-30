import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyChanges, diffStates, evaluate, parseChanges } from '../dist/scenario/scenario-rules.js';
import { analyse, blocksOf, datesIn, diffLines, extract, ruleSuggestions } from '../dist/documents-intel/document-rules.js';
import { generatePack, grade, mastery, review } from '../dist/learning/learning-rules.js';

const now = new Date('2026-12-02T10:00:00Z');
const A = '11111111-1111-4111-8111-111111111111'; const B = '22222222-2222-4222-8222-222222222222'; const C = '33333333-3333-4333-8333-333333333333';
const task = (id, extra = {}) => ({ id, title: id.slice(0, 1), status: 'TODO', priority: 'MEDIUM', dueAt: null, assigneeId: null, assigneeName: null, milestoneId: null, updatedAt: now, createdAt: now, completedAt: null, dependsOn: [], estimateMinutes: null, ...extra });

test('scenario changes are validated, applied to a copy with cascades, recalculated and diffed', () => {
  assert.throws(() => parseChanges([{ type: 'drop_table' }]));
  assert.throws(() => parseChanges([{ type: 'add_dependency', taskId: A, dependsOnId: A }]));
  const state = { tasks: [task(A, { dueAt: new Date('2026-12-05T17:00:00Z') }), task(B, { dueAt: new Date('2026-12-06T17:00:00Z'), dependsOn: [A] }), task(C)], milestones: [] };
  const changes = parseChanges([{ type: 'move_due', taskId: A, dueAt: '2026-12-10T17:00:00Z', cascade: true }, { type: 'cut_task', taskId: C }, { type: 'add_task', title: 'New', dueAt: null }]);
  const result = applyChanges(state, changes, now);
  assert.equal(state.tasks[0].dueAt.toISOString().slice(0, 10), '2026-12-05', 'the real state is untouched');
  assert.equal(result.shifts.find((shift) => shift.taskId === B && shift.cascaded).to.slice(0, 10), '2026-12-11');
  const diff = diffStates(state, result.state, result.shifts);
  assert.ok(diff.some((row) => row.id === B && row.cascaded) && diff.some((row) => row.field === 'status' && row.to === 'CANCELLED') && diff.some((row) => row.added));
  const evaluated = evaluate({ id: 'p', name: 'P', dueAt: null }, result.state, now);
  assert.equal(evaluated.openTasks, 3); assert.ok('score' in evaluated && Array.isArray(evaluated.calendar.weekendDue));
});

test('document analysis: outline, structure, completeness, quality, consistency and contradictions, each cited', () => {
  const content = JSON.stringify({ format: 'aven-doc-v1', blocks: [
    { id: 'h1', type: 'HEADING_1', text: 'Launch plan' }, { id: 'h3', type: 'HEADING_3', text: 'Detail' }, { id: 'p1', type: 'PARAGRAPH', text: 'Deadline: 2026-03-12' },
    { id: 'p2', type: 'PARAGRAPH', text: 'Deadline: 2026-04-01' }, { id: 'p3', type: 'PARAGRAPH', text: 'Send the the e-mail TBD.' }, { id: 'p4', type: 'PARAGRAPH', text: 'Our email goes out on 12 March 2026.' },
    { id: 't1', type: 'TODO', text: 'Book the venue by 2026-02-01', checked: false }, { id: 't2', type: 'TODO', text: 'Done thing', checked: true },
    { id: 'p5', type: 'PARAGRAPH', text: 'Decision: we use the riverside venue' }, { id: 'p6', type: 'PARAGRAPH', text: 'I will send the contract.' },
  ] });
  const blocks = blocksOf(content);
  const report = analyse(blocks, 'Launch plan', null);
  const kinds = report.issues.map((issue) => issue.kind);
  assert.ok(kinds.includes('STRUCTURE') && kinds.includes('COMPLETENESS') && kinds.includes('QUALITY') && kinds.includes('CONSISTENCY') && kinds.includes('CONTRADICTION'));
  assert.ok(report.issues.find((issue) => issue.kind === 'CONTRADICTION').citation.blockId);
  assert.ok(report.scores.consistency < 100 && report.method);
  const found = extract(blocks);
  assert.deepEqual(found.filter((item) => item.kind === 'TASK').map((item) => [item.text, item.date]), [['Book the venue by 2026-02-01', '2026-02-01']]);
  assert.ok(found.some((item) => item.kind === 'DECISION' && item.text === 'we use the riverside venue'));
  assert.ok(found.some((item) => item.kind === 'COMMITMENT')); assert.ok(found.every((item) => item.citation.blockId));
  assert.deepEqual(datesIn('due March 5, 2026 or 31 February 2026').map((d) => d.iso), ['2026-03-05']);
  const suggestions = ruleSuggestions(blocks);
  assert.ok(suggestions.some((item) => item.blockId === 'p3' && item.replacement.includes('the email') && !item.replacement.includes('the the')));
  assert.deepEqual(diffLines('a\nb\nc', 'a\nc\nd').map((line) => line.type), ['same', 'removed', 'same', 'added']);
});

test('learning: packs cite sources; SM-2 intervals; answers marked; mastery and gaps from evidence only', () => {
  const blocks = [{ id: 'h', type: 'HEADING_2', text: 'Finance terms' }, ...['MRR: monthly recurring revenue', 'ARR: annual recurring revenue', 'Churn: the share of customers who leave', 'CAC: the cost of acquiring a customer'].map((text, i) => ({ id: `d${i}`, type: 'PARAGRAPH', text })), { id: 'f', type: 'PARAGRAPH', text: 'In 2025 the company grew its revenue by 40% across all regions.' }];
  const pack = generatePack([{ type: 'DOCUMENT', id: 'doc', title: 'Finance', blocks }]);
  assert.equal(pack.objectives[0].text, 'Understand Finance terms');
  assert.ok(pack.items.filter((item) => item.kind === 'QUIZ').every((item) => item.choices.length === 4 && item.choices.includes(item.answer)));
  assert.ok(pack.items.some((item) => item.prompt.includes('____')));
  assert.ok(pack.items.every((item) => item.citation.id === 'doc' && item.citation.quote));
  let state = { easiness: 2.5, interval: 0, repetitions: 0, lapses: 0, dueAt: now };
  state = review(state, 5, now); assert.equal(state.interval, 1); state = review(state, 5, now); assert.equal(state.interval, 6);
  const failed = review(state, 1, now); assert.equal(failed.interval, 1); assert.equal(failed.lapses, 1); assert.ok(failed.easiness < state.easiness);
  assert.deepEqual(grade({ kind: 'FLASHCARD', answer: 'monthly recurring revenue' }, 'Monthly recurring revenue!'), { correct: true, grade: 5 });
  assert.equal(grade({ kind: 'QUIZ', answer: 'x' }, 'y').correct, false);
  const items = [{ id: 'i1', objectiveId: 'o1', prompt: 'p' }, { id: 'i2', objectiveId: 'o1', prompt: 'q' }];
  const result = mastery([{ id: 'o1', text: 'A' }, { id: 'o2', text: 'B' }], items, [{ itemId: 'i1', correct: false, createdAt: new Date(1) }, { itemId: 'i1', correct: false, createdAt: new Date(2) }, { itemId: 'i1', correct: true, createdAt: new Date(3) }], new Map());
  assert.equal(result.objectives[0].mastery, 50); assert.equal(result.coverage, 50); assert.equal(result.objectives[1].mastery, null);
  assert.ok(result.gaps.some((gap) => gap.kind === 'NO_PRACTICE') && result.gaps.some((gap) => gap.kind === 'WEAK_OBJECTIVE'));
});
