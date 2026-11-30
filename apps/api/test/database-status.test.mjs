import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_STATUSES, parseStatusOptions, planStatusChange } from '../dist/productivity/database-status.js';

const usage = (entries) => new Map(Object.entries(entries));

test('a status list is 1 to 20 distinct names of up to 40 characters, trimmed, in the given order', () => {
  assert.deepEqual(parseStatusOptions([' To do ', 'Doing', 'Done']), ['To do', 'Doing', 'Done']);
  for (const bad of [[], ['a', 'A'], [''], ['x'.repeat(41)], Array.from({ length: 21 }, (_, i) => `s${i}`), 'Done', [3]]) assert.throws(() => parseStatusOptions(bad), undefined, JSON.stringify(bad));
});

test('renaming moves records to the new name; reordering and adding move nothing', () => {
  const plan = planStatusChange(DEFAULT_STATUSES, { options: ['Idea', 'Planning', 'Doing', 'On track', 'At risk', 'Completed'], renames: { 'In progress': 'Doing' } }, usage({ 'In progress': 4 }));
  assert.deepEqual(plan.moves, [['In progress', 'Doing']]);
  assert.deepEqual(planStatusChange(DEFAULT_STATUSES, { options: [...DEFAULT_STATUSES].reverse() }, usage({ Planning: 2 })).moves, []);
});

test('removing a status that records use is refused until a destination is chosen; an unused one just goes', () => {
  assert.throws(() => planStatusChange(DEFAULT_STATUSES, { options: ['Planning', 'In progress', 'Completed'] }, usage({ 'At risk': 3 })), /“At risk” \(3 records\)/);
  assert.deepEqual(planStatusChange(DEFAULT_STATUSES, { options: ['Planning', 'In progress', 'Completed'], replacements: { 'At risk': 'In progress' } }, usage({ 'At risk': 3 })).moves, [['At risk', 'In progress']]);
  assert.deepEqual(planStatusChange(DEFAULT_STATUSES, { options: ['Planning', 'Completed'] }, usage({})).moves, []);
  assert.throws(() => planStatusChange(DEFAULT_STATUSES, { options: ['Planning'], replacements: { Completed: 'Gone' } }, usage({ Completed: 1 })), /only move to a status in the new list/);
  assert.throws(() => planStatusChange(DEFAULT_STATUSES, { options: ['Planning'], renames: { Nope: 'Planning' } }, usage({})), /isn’t one of/);
});
