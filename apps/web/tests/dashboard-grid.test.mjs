import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collides, columnsFor, hide, move, place, remove, resize, sizeFor, sizesFor, step, swap, view } from '../app/workspace/dashboard-builder/grid.ts';

const item = (id, x, y, w, h, extra = {}) => ({ id, widget: id, x, y, w, h, pinned: false, hidden: false, collapsed: false, config: {}, ...extra });
const at = (layout) => Object.fromEntries(layout.map((row) => [row.id, [row.x, row.y, row.w, row.h]]));
const clean = (layout) => assert.ok(!layout.some((a) => !a.hidden && layout.some((b) => !b.hidden && collides(a, b))), JSON.stringify(at(layout)));
const limits = { minW: 3, minH: 2, maxW: 12, maxH: 10 };

test('dragging onto a widget makes it move out of the way, and the gap closes', () => {
  const start = [item('a', 0, 0, 12, 2), item('b', 0, 2, 12, 2)];
  const down = move(start, 'a', 0, 2); clean(down);
  assert.deepEqual(at(down), { b: [0, 0, 12, 2], a: [0, 2, 12, 2] });
  assert.deepEqual(at(move(down, 'a', 0, 0)), { a: [0, 0, 12, 2], b: [0, 2, 12, 2] });
});

test('moves stay inside the grid and never overlap, whatever is asked', () => {
  let layout = [item('a', 0, 0, 3, 2), item('b', 3, 0, 6, 3), item('c', 9, 0, 3, 2), item('d', 0, 3, 12, 4)];
  for (const [id, x, y] of [['a', 99, -5], ['d', 0, 0], ['c', -3, 1], ['b', 5, 40], ['a', 4, 4]]) { layout = move(layout, id, x, y); clean(layout); assert.ok(layout.every((row) => row.x >= 0 && row.x + row.w <= 12 && row.y >= 0)); }
  assert.equal(layout.length, 4);
});

test('resizing keeps within the widget’s limits and pushes neighbours down', () => {
  const start = [item('a', 0, 0, 3, 2), item('b', 3, 0, 3, 2), item('c', 9, 0, 3, 2)];
  const wide = resize(start, 'a', 6, 4, limits); clean(wide);
  assert.deepEqual(at(wide).a, [0, 0, 6, 4]); assert.equal(at(wide).b[1], 4); assert.deepEqual(at(wide).c, [9, 0, 3, 2]);
  assert.deepEqual(at(resize(start, 'a', 1, 99, limits)).a, [0, 0, 3, 10]);
  assert.deepEqual(at(resize(start, 'c', 12, 2, limits)).c.slice(0, 1), [0], 'a widget made wider moves left to fit');
});

test('three preset sizes, only where the widget allows them', () => {
  assert.deepEqual(sizesFor(limits), ['S', 'M', 'L']);
  assert.deepEqual(sizesFor({ ...limits, minW: 6 }), ['M', 'L']);
  assert.deepEqual(sizeFor('S', { ...limits, minH: 3 }), { w: 3, h: 3 });
});

test('keyboard steps shift sideways and trade places up and down', () => {
  const start = [item('a', 0, 0, 6, 4), item('b', 0, 4, 6, 2)];
  assert.deepEqual(at(step(start, 'a', 'right')).a.slice(0, 1), [1]);
  assert.deepEqual(at(step(start, 'a', 'down')), { b: [0, 0, 6, 2], a: [0, 2, 6, 4] });
  assert.deepEqual(at(step(start, 'b', 'up')), { b: [0, 0, 6, 2], a: [0, 2, 6, 4] });
  assert.equal(step(start, 'a', 'up'), start);
});

test('adding takes the first free space without moving anything; removing and hiding close the gap', () => {
  const start = [item('a', 0, 0, 3, 2), item('b', 6, 0, 6, 2)];
  const added = place(start, item('new', 0, 0, 3, 2)); clean(added);
  assert.deepEqual(at(added), { a: [0, 0, 3, 2], b: [6, 0, 6, 2], new: [3, 0, 3, 2] });
  assert.deepEqual(at(place(start, item('wide', 0, 0, 12, 2))).wide, [0, 2, 12, 2]);
  const stack = [item('a', 0, 0, 12, 2), item('b', 0, 2, 12, 2)];
  assert.deepEqual(at(remove(stack, 'a')), { b: [0, 0, 12, 2] });
  const hidden = hide(stack, 'a');
  assert.equal(hidden.find((row) => row.id === 'b').y, 0); assert.equal(hidden.find((row) => row.id === 'a').hidden, true);
  clean(swap(stack, 'a', 'b')); assert.equal(at(swap(stack, 'a', 'b')).b[1], 0);
});

test('tablet and phone views are derived, and never change the saved layout', () => {
  const saved = [item('s1', 0, 0, 3, 2), item('s2', 3, 0, 3, 2), item('m', 6, 0, 6, 3), item('l', 0, 3, 12, 4, { collapsed: true }), item('h', 0, 7, 12, 2, { hidden: true })];
  const copy = structuredClone(saved);
  const tablet = view(saved, 6); clean(tablet);
  assert.deepEqual(at(tablet), { s1: [0, 0, 3, 2], s2: [3, 0, 3, 2], m: [0, 2, 6, 3], l: [0, 5, 6, 1] });
  const phone = view(saved, 1); clean(phone);
  assert.deepEqual(phone.map((row) => [row.id, row.x, row.w]), [['s1', 0, 1], ['s2', 0, 1], ['m', 0, 1], ['l', 0, 1]]);
  assert.deepEqual(saved, copy);
  assert.deepEqual([320, 560, 879, 880, 1920].map(columnsFor), [1, 6, 6, 12, 12]);
});

test('sixty widgets stay free of overlaps through many moves', () => {
  let layout = [];
  for (let i = 0; i < 60; i += 1) layout = place(layout, item(`w${i}`, 0, 0, [3, 6, 12, 3][i % 4], 2 + (i % 3)));
  const started = Date.now();
  for (let i = 0; i < 200; i += 1) layout = move(layout, `w${(i * 7) % 60}`, (i * 5) % 12, (i * 3) % 30);
  clean(layout); assert.equal(layout.length, 60); assert.ok(Date.now() - started < 5000);
});
