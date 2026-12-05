import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build, collides, parseLayout, presets, readLayout, recommend, safeHref, themeFor, widgets } from '../dist/dashboards/dashboard-rules.js';

const overlapping = (layout) => layout.some((a) => layout.some((b) => collides(a, b)));
const at = (widget, x, y, w, h, extra = {}) => ({ id: `${widget}-${x}-${y}`, widget, x, y, w, h, ...extra });

test('every template is valid, has no overlaps and survives validation unchanged', () => {
  for (const preset of Object.values(presets)) {
    assert.ok(!overlapping(preset.layout), preset.name);
    assert.deepEqual(parseLayout(preset.layout), preset.layout, preset.name);
  }
});

test('a saved layout never overlaps: later widgets move down, and widgets float up into free rows', () => {
  const layout = parseLayout([at('tasks', 0, 0, 6, 3), at('pulse', 0, 0, 6, 2), at('focus', 6, 9, 6, 2)]);
  assert.ok(!overlapping(layout));
  assert.deepEqual(layout.map((item) => [item.widget, item.x, item.y]), [['tasks', 0, 0], ['pulse', 0, 3], ['focus', 6, 0]]);
});

test('one large widget beside two stacked small ones stays as placed', () => {
  const layout = parseLayout([at('month', 0, 0, 9, 4), at('note', 9, 0, 3, 2), at('aiCredits', 9, 2, 3, 2)]);
  assert.deepEqual(layout.map((item) => [item.x, item.y]), [[0, 0], [9, 0], [9, 2]]);
});

test('sizes, widget names, copies and the widget limit are enforced', () => {
  assert.throws(() => parseLayout([{ widget: 'shell' }]), /widget AVEN provides/);
  assert.throws(() => parseLayout([at('month', 0, 0, 3, 4)]), /w must be/);
  assert.throws(() => parseLayout([at('tasks', 0, 0, 3, 99)]), /h must be/);
  assert.throws(() => parseLayout([at('pulse', 0, 0, 6, 2), at('pulse', 6, 0, 6, 2)]), /only once/);
  assert.equal(parseLayout([at('note', 0, 0, 3, 2), at('note', 3, 0, 3, 2)]).length, 2);
  assert.throws(() => parseLayout(Array.from({ length: 61 }, (_, i) => at('note', 0, i, 3, 2))), /up to 60/);
  assert.equal(parseLayout(Array.from({ length: 30 }, (_, i) => ({ ...at('note', 0, i, 3, 2), id: `n${i}` }))).length, 30);
});

test('settings: only what the widget declares is kept, each checked; unsafe links are refused', () => {
  const [item] = parseLayout([at('note', 0, 0, 3, 2, { config: { text: 'hello', projectId: 'x', evil: 1 } })]);
  assert.deepEqual(item.config, { text: 'hello' });
  assert.throws(() => parseLayout([at('tasks', 0, 0, 3, 2, { config: { projectId: 'nope' } })]), /project/);
  assert.throws(() => parseLayout([at('tasks', 0, 0, 3, 2, { config: { limit: 500 } })]), /between 1 and 30/);
  assert.throws(() => parseLayout([at('links', 0, 0, 3, 2, { config: { links: [{ label: 'x', href: 'javascript:alert(1)' }] } })]), /Links must start/);
  for (const bad of ['javascript:alert(1)', '//evil.example', 'data:text/html,x', '/workspace\\\\evil', '/elsewhere']) assert.equal(safeHref(bad), false, bad);
  for (const good of ['https://example.com/a?b=1', '/workspace/tasks', '/workspace']) assert.equal(safeHref(good), true, good);
});

test('layouts saved before positions existed keep their shown order and are packed into rows', () => {
  const old = [{ id: 'b', widget: 'focus', x: 0, y: 1, w: 6, h: 2, pinned: false }, { id: 'a', widget: 'tasks', x: 0, y: 0, w: 6, h: 2, pinned: true }, { id: 'c', widget: 'pulse', x: 0, y: 2, w: 12, h: 1, hidden: true }, { id: 'z', widget: 'retired', x: 0, y: 3, w: 6, h: 2 }];
  const read = readLayout(old, 1);
  assert.deepEqual(read.map((item) => [item.id, item.x, item.y, item.w, item.h]), [['a', 0, 0, 6, 2], ['b', 6, 0, 6, 2], ['c', 0, 2, 12, 2]], 'hidden widgets keep their old place and take no room');
  assert.deepEqual(read[0].config, {});
  assert.equal(readLayout('garbage', 1).length, 0);
});

test('suggestions follow the words asked for and only propose what is missing and has something to show', () => {
  assert.equal(themeFor('Build me a dashboard for managing my university semester'), 'student');
  assert.equal(themeFor('Create a dashboard for managing my business.'), 'business-owner');
  assert.equal(themeFor('something nice'), 'personal');
  const signals = { overdue: 2, dueSoon: 0, activeProjects: 4, approvals: 1, unread: 0 };
  assert.deepEqual(recommend([{ widget: 'portfolio' }], signals).map((row) => row.widget), ['overdueTasks', 'approvals']);
  assert.deepEqual(recommend(build([['overdueTasks', 'S'], ['approvals', 'S'], ['projects', 'S']]), signals), []);
  assert.ok(Object.values(widgets).every((widget) => widget.minW <= widget.maxW && widget.minH <= widget.maxH));
});
