import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { countFrame, flipLimit, flipMoves, parseMs, resolveMotionLevel } from '../app/workspace/motion/core.ts';

test('the saved motion level applies, nothing saved is full, and reduce-motion always means minimal', () => {
  for (const level of ['full', 'balanced', 'minimal']) {
    assert.equal(resolveMotionLevel(level, false), level);
    assert.equal(resolveMotionLevel(level, true), 'minimal');
  }
  for (const nothing of [null, undefined, '', 'FULL', 3]) assert.equal(resolveMotionLevel(nothing, false), 'full');
  assert.equal(resolveMotionLevel(null, true), 'minimal');
});

test('CSS times read as milliseconds', () => {
  assert.equal(parseMs(' 240ms', 9), 240);
  assert.equal(parseMs('.4s', 9), 400);
  assert.equal(parseMs('', 9), 9);
  assert.equal(parseMs('var(--x)', 9), 9);
});

test('FLIP moves only items that survived and changed place, and skips long lists', () => {
  const before = new Map([['a', { x: 0, y: 0 }], ['b', { x: 0, y: 40 }], ['gone', { x: 0, y: 80 }], ['still', { x: 0, y: 120 }]]);
  const after = new Map([['b', { x: 0, y: 0 }], ['a', { x: 0, y: 40 }], ['new', { x: 0, y: 80 }], ['still', { x: 0, y: 120 }]]);
  assert.deepEqual(flipMoves(before, after), [['b', { x: 0, y: 40 }], ['a', { x: 0, y: -40 }]]);
  const long = new Map(Array.from({ length: flipLimit + 1 }, (_, i) => [String(i), { x: 0, y: i }]));
  assert.deepEqual(flipMoves(new Map([['0', { x: 9, y: 9 }]]), long), []);
});

test('counting starts at the old value, ends exactly on the new one and keeps whole numbers whole', () => {
  assert.equal(countFrame(10, 20, 0), 10);
  assert.equal(countFrame(10, 20, 1), 20);
  assert.equal(countFrame(10, 20, 7), 20);
  assert.ok(Number.isInteger(countFrame(0, 7, 0.3)));
  assert.equal(countFrame(20, 10, 0.5), 11);
  assert.equal(countFrame(0.5, 1.5, 1), 1.5);
});

// `:root:has(.x)` made Chrome restyle the whole page on every change: about 340 ms to complete one task.
test('the motion stylesheet only gates the root on a direct child of body', () => {
  const css = readFileSync(new URL('../app/workspace/motion.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.deepEqual(css.match(/:has\((?!> body > \.workspace-app)[^)]*\)/g), null);
});
