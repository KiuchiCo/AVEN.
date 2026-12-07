import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

// Agent 3 audit: the task features that had no API-level proof (recurrence, subtasks, checklists, comments, dependencies, saved views, guest read-only).
describe('tasks: recurrence, subtasks, checklists, comments, dependencies, saved views, permissions', { skip }, () => {
  let t; let W; let ws; let parent; let other;
  const tasks = (who, path = '') => t.call(who, 'GET', `${ws}/tasks${path}`);
  before(async () => {
    t = await boot();
    for (const name of ['own', 'guest', 'out']) await t.user(name);
    W = await t.workspace('own'); ws = `/workspaces/${W.id}`;
    await t.member(W.id, 'guest', 'GUEST'); await t.workspace('out', 'Other');
    parent = (await t.call('own', 'POST', `${ws}/tasks`, { title: 'Parent', dueAt: '2027-03-01T09:00:00Z' })).body;
    other = (await t.call('own', 'POST', `${ws}/tasks`, { title: 'Other' })).body;
  });
  after(async () => { await t?.close(); });

  test('a repeating task needs a due date, cannot be a subtask, and spawns the next one when completed', async () => {
    assert.equal((await t.call('own', 'POST', `${ws}/tasks`, { title: 'No date', recurrence: 'WEEKLY' })).status, 400);
    assert.equal((await t.call('own', 'POST', `${ws}/tasks`, { title: 'Sub', parentId: parent.id, dueAt: '2027-03-02T09:00:00Z', recurrence: 'DAILY' })).status, 400);
    const weekly = (await t.call('own', 'POST', `${ws}/tasks`, { title: 'Weekly sync', dueAt: '2027-03-01T09:00:00Z', recurrence: 'WEEKLY' })).body;
    assert.equal((await t.call('own', 'PATCH', `${ws}/tasks/${weekly.id}`, { status: 'COMPLETED' })).status, 200);
    const next = (await t.prisma.task.findMany({ where: { workspaceId: W.id, title: 'Weekly sync', status: { not: 'COMPLETED' } } }));
    assert.equal(next.length, 1, 'exactly one follow-up');
    assert.ok(next[0].dueAt > new Date(weekly.dueAt), 'its due date moved forward');
  });

  test('subtasks hang under a parent and cannot nest a second level', async () => {
    const child = await t.call('own', 'POST', `${ws}/tasks`, { title: 'Child', parentId: parent.id });
    assert.equal(child.status, 201);
    assert.equal((await t.call('own', 'POST', `${ws}/tasks`, { title: 'Grandchild', parentId: child.body.id })).status, 400);
    assert.equal((await t.call('out', 'POST', `${ws}/tasks`, { title: 'Intruder', parentId: parent.id })).status, 404);
  });

  test('checklist items: add, tick, reorder, delete; and comments with their limits', async () => {
    const base = `${ws}/tasks/${parent.id}/collaboration`;
    const a = (await t.call('own', 'POST', `${base}/checklist`, { title: 'First' })).body; const b = (await t.call('own', 'POST', `${base}/checklist`, { title: 'Second' })).body;
    assert.equal((await t.call('own', 'POST', `${base}/checklist`, { title: '' })).status, 400, 'a title is required');
    assert.equal((await t.call('own', 'PATCH', `${base}/checklist/${a.id}`, { completed: true })).status, 200);
    assert.equal((await t.call('own', 'POST', `${base}/checklist/${b.id}/move`, { direction: 'UP' })).status, 201);
    assert.equal((await t.call('own', 'DELETE', `${base}/checklist/${a.id}`)).status, 200);
    assert.equal((await t.call('own', 'GET', `${base}/checklist`)).body.length, 1);
    assert.equal((await t.call('own', 'POST', `${base}/comments`, { body: 'x'.repeat(2001) })).status, 400);
    const comment = await t.call('own', 'POST', `${base}/comments`, { body: 'Looks good' });
    assert.equal(comment.status, 201);
    assert.equal((await t.call('own', 'GET', `${base}/comments`)).body.length, 1);
    assert.equal((await t.call('out', 'GET', `${base}/comments`)).status, 404);
  });

  test('dependencies refuse a cycle and a self-dependency', async () => {
    assert.equal((await t.call('own', 'PUT', `${ws}/tasks/${other.id}/dependencies`, { dependsOnTaskIds: [parent.id] })).status, 200);
    assert.equal((await t.call('own', 'PUT', `${ws}/tasks/${parent.id}/dependencies`, { dependsOnTaskIds: [other.id] })).status, 400, 'cycle');
    assert.equal((await t.call('own', 'PUT', `${ws}/tasks/${parent.id}/dependencies`, { dependsOnTaskIds: [parent.id] })).status, 400, 'itself');
  });

  test('saved views: create, duplicate name refused, rename, delete; empty list is an empty list', async () => {
    assert.deepEqual((await t.call('own', 'GET', `${ws}/tasks/views`)).body, []);
    const view = await t.call('own', 'POST', `${ws}/tasks/views`, { name: 'Mine', filters: { search: '' } });
    assert.equal(view.status, 201);
    assert.equal((await t.call('own', 'POST', `${ws}/tasks/views`, { name: 'mine', filters: { search: '' } })).status, 400);
    assert.equal((await t.call('own', 'PATCH', `${ws}/tasks/views/${view.body.id}`, { name: 'Mine renamed' })).status, 200);
    assert.equal((await t.call('own', 'DELETE', `${ws}/tasks/views/${view.body.id}`)).status, 200);
  });

  test('a guest can read tasks but not create, change or delete them; another workspace sees nothing', async () => {
    assert.equal((await tasks('guest')).status, 200);
    assert.equal((await t.call('guest', 'POST', `${ws}/tasks`, { title: 'Nope' })).status, 403);
    assert.equal((await t.call('guest', 'PATCH', `${ws}/tasks/${parent.id}`, { title: 'Nope' })).status, 403);
    assert.equal((await t.call('guest', 'DELETE', `${ws}/tasks/${parent.id}`)).status, 403);
    assert.equal((await t.call('guest', 'POST', `${ws}/tasks/${parent.id}/collaboration/comments`, { body: 'hi' })).status, 403);
    assert.equal((await tasks('out')).status, 404);
  });
});
