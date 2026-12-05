import assert from 'node:assert/strict';
import { arrangeDock, dockCore, moreApps } from '../../../web/app/workspace/workspace-navigation.ts';

const everything = [...dockCore, ...moreApps.flatMap((group) => group.items)];

/** A ranked dock is the ordinary dock rearranged: nothing missing, nothing twice, Home first and the dock no longer than before. */
export function dockOrderCheck(order) {
  const { core, groups } = arrangeDock(order);
  assert.deepEqual([...core, ...groups.flatMap((group) => group.items)].sort(), [...everything].sort());
  assert.equal(core[0], '/workspace');
  assert.equal(core.length, dockCore.length);
  // A suggested order never moves a main app off the dock; the person's own order may.
  assert.deepEqual([...core].sort(), [...dockCore].sort());
  const mine = arrangeDock(['/workspace/files'], true);
  assert.ok(mine.core.includes('/workspace/files'));
  assert.ok(!arrangeDock(['/workspace/files']).core.includes('/workspace/files'));
}
