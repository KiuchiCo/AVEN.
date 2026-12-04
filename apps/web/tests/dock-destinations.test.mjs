import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { dockCore, moreApps, workspaceNavigation } from '../app/workspace/workspace-navigation.ts';

const all = [...dockCore, ...moreApps.flatMap((group) => group.items)];

test('the dock and its More apps panel list every workspace destination exactly once, plus Search and Settings, and nothing else', () => {
  const modules = workspaceNavigation.map((item) => item.href);
  assert.equal(new Set(all).size, all.length, 'no destination twice');
  assert.deepEqual([...all].sort(), [...modules, '/workspace/search', '/workspace/settings'].sort());
  assert.equal(dockCore[0], '/workspace', 'Home comes first');
  assert.ok(dockCore.length <= 8, 'the dock itself stays short enough not to scroll on a laptop');
});

test('every destination is a real page in the app', () => {
  for (const href of all) {
    const page = new URL(`../app${href}/page.tsx`, import.meta.url);
    assert.doesNotThrow(() => readFileSync(page), `${href} has a page`);
  }
});
