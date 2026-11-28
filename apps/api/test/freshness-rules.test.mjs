import assert from 'node:assert/strict';
import { test } from 'node:test';
import { conflictWith, figures, freshnessOf } from '../dist/freshness/freshness-rules.js';

const now = new Date('2026-11-29T12:00:00Z');
const at = (days) => new Date(now.getTime() + days * 86_400_000);

test('freshness comes from the review cadence and the last review', () => {
  assert.equal(freshnessOf({ createdAt: at(-10), reviewedAt: null, reviewEveryDays: null, supersededById: null }, now).state, 'UNREVIEWED');
  assert.deepEqual(freshnessOf({ createdAt: at(-100), reviewedAt: at(-40), reviewEveryDays: 30, supersededById: null }, now), { state: 'OVERDUE', dueOn: '2026-11-19' });
  assert.equal(freshnessOf({ createdAt: at(-100), reviewedAt: at(-25), reviewEveryDays: 30, supersededById: null }, now).state, 'DUE_SOON');
  assert.equal(freshnessOf({ createdAt: at(-100), reviewedAt: at(-1), reviewEveryDays: 30, supersededById: null }, now).state, 'REVIEWED');
  assert.equal(freshnessOf({ createdAt: at(-100), reviewedAt: null, reviewEveryDays: 30, supersededById: null }, now).state, 'OVERDUE', 'never reviewed counts from creation');
  assert.equal(freshnessOf({ createdAt: at(-1), reviewedAt: null, reviewEveryDays: 30, supersededById: 'x' }, now).state, 'SUPERSEDED');
});

test('figures picks out amounts, durations and dates', () => {
  assert.deepEqual([...figures('Refunds within 14 days, up to €200, from 2026-01-01.')], ['14 days', '€200', '2026-01-01']);
});

test('a possible conflict needs a similar title and different figures, and shows both', () => {
  const item = { id: 'a', title: 'Refund policy for customers', content: 'Refunds within 14 days.' };
  const same = { id: 'b', title: 'Customer refund policy', content: 'Refunds within 14 days.' };
  const differs = { id: 'c', title: 'Refund policy for customers (EU)', content: 'Refunds within 30 days.' };
  const unrelated = { id: 'd', title: 'Office opening hours', content: 'Open 9 to 17, 5 days.' };
  assert.equal(conflictWith(item, [same, unrelated]), null);
  const found = conflictWith(item, [unrelated, differs]);
  assert.equal(found.kind, 'POSSIBLE_CONFLICT'); assert.match(found.text, /14 days here, 30 days there/); assert.equal(found.objects[0].id, 'c');
});
