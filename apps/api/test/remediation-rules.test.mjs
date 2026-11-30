import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canInviteAs, canManage } from '../dist/productivity/member-rules.js';
import { storageRetryDelayMs } from '../dist/files/file-rules.js';
import { importedVisibility } from '../dist/calendar-sync/calendar-sync.service.js';
import { deletionBlocker } from '../dist/auth/account.service.js';
import { visibleEventWhere } from '../dist/productivity/project-rules.js';

const roles = ['OWNER', 'ADMINISTRATOR', 'MANAGER', 'MEMBER', 'GUEST'];

test('inviting follows the same ladder as changing roles: only the owner can bring in an administrator, and nobody is invited as owner', () => {
  for (const actor of roles) for (const role of roles) {
    const expected = role !== 'OWNER' && (actor === 'OWNER' || (actor === 'ADMINISTRATOR' && ['MANAGER', 'MEMBER', 'GUEST'].includes(role)));
    assert.equal(canInviteAs(actor, role), expected, `${actor} inviting as ${role}`);
  }
  // Inviting is never more permissive than promoting an existing member to the same role.
  for (const actor of roles) for (const role of ['ADMINISTRATOR', 'MANAGER', 'MEMBER', 'GUEST']) if (canInviteAs(actor, role)) assert.ok(canManage(actor, 'GUEST', role), `${actor} → ${role}`);
});

test('a failed removal from storage waits longer each time, at most a day', () => {
  assert.deepEqual([1, 2, 3, 4].map((n) => storageRetryDelayMs(n) / 60_000), [1, 4, 16, 64]);
  assert.equal(storageRetryDelayMs(30), 24 * 60 * 60_000);
});

test('an imported event is shared only when its calendar is shared and the calendar does not mark it private', () => {
  const connection = (shareEvents) => ({ id: 'c1', connectedById: 'u1', shareEvents });
  assert.deepEqual(importedVisibility(connection(false), {}), { sourceConnectionId: 'c1', providerPrivate: false, privateToId: 'u1' });
  assert.deepEqual(importedVisibility(connection(true), {}), { sourceConnectionId: 'c1', providerPrivate: false, privateToId: null });
  assert.deepEqual(importedVisibility(connection(true), { private: true }), { sourceConnectionId: 'c1', providerPrivate: true, privateToId: 'u1' });
  assert.deepEqual(visibleEventWhere('u2'), { OR: [{ privateToId: null }, { privateToId: 'u2' }] });
});

test('account deletion names the exact step for each workspace that holds it up, and none for one that can simply go', () => {
  const ws = (members, plan = null, personal = false) => ({ name: 'Home', personalOwnerId: personal ? 'me' : null, _count: { members }, subscription: plan ? { planKey: plan, status: 'ACTIVE' } : null });
  assert.equal(deletionBlocker(ws(1)), null);
  assert.equal(deletionBlocker(ws(1, 'FREE')), null);
  assert.match(deletionBlocker(ws(1, 'PRO')), /paid plan: cancel it first/);
  assert.match(deletionBlocker(ws(3)), /make one of them its owner, or delete the workspace/);
  assert.match(deletionBlocker(ws(3, null, true)), /personal workspace .* make one of them its owner .* or remove them/);
  assert.match(deletionBlocker(ws(3, 'PRO')), /cancel the plan .* then make another member its owner/);
  assert.equal(deletionBlocker({ ...ws(1, 'PRO'), subscription: { planKey: 'PRO', status: 'CANCELED' } }), null, 'a cancelled plan no longer holds it up');
});
