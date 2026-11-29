import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { dockOrder, workspaceNavigation } from '../app/workspace/workspace-navigation.ts';

test('the dock lists every workspace destination exactly once, plus Search and Settings, and nothing else', () => {
  const modules = workspaceNavigation.map((item) => item.href);
  assert.equal(new Set(dockOrder).size, dockOrder.length, 'no destination twice');
  assert.deepEqual([...dockOrder].sort(), [...modules, '/workspace/search', '/workspace/settings'].sort());
  assert.equal(dockOrder[0], '/workspace', 'Home comes first');
});

test('every destination in the dock is a real page in the app', () => {
  for (const href of dockOrder) {
    const page = new URL(`../app${href}/page.tsx`, import.meta.url);
    assert.doesNotThrow(() => readFileSync(page), `${href} has a page`);
  }
});
