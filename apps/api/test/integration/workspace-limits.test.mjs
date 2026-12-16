import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

describe('plans: how many workspaces a person can use, and the rest stay readable', { skip }, () => {
  let t; let first; let second; let third;
  const ws = (workspace) => `/workspaces/${workspace.id}`;
  const addTask = (user, workspace, title) => t.call(user, 'POST', `${ws(workspace)}/tasks`, { title });
  before(async () => {
    t = await boot();
    for (const name of ['ana', 'bo', 'cy']) await t.user(name);
    first = await t.workspace('ana', 'First'); await new Promise((resolve) => setTimeout(resolve, 15));
    second = await t.workspace('ana', 'Second'); await new Promise((resolve) => setTimeout(resolve, 15));
    third = await t.workspace('ana', 'Third');
    await t.member(second.id, 'bo', 'MEMBER');
  });
  after(async () => { await t?.close(); });

  test('Free uses one workspace: the oldest works, the others can be read but not changed, and nothing is deleted', async () => {
    assert.equal((await addTask('ana', first, 'In the first')).status, 201);
    await t.prisma.task.create({ data: { workspaceId: second.id, title: 'Already there', createdById: (await t.prisma.user.findFirst({ where: { email: `ana-${t.run}@integration.test` } })).id } });
    for (const workspace of [second, third]) {
      const refused = await addTask('ana', workspace, 'New');
      assert.equal(refused.status, 403); assert.equal(refused.body.code, 'workspace_read_only');
      assert.equal((await t.call('ana', 'PATCH', `${ws(workspace)}/tasks/${(await t.prisma.task.findFirst({ where: { workspaceId: workspace.id } }))?.id ?? '00000000-0000-4000-8000-000000000000'}`, { title: 'x' })).status, 403);
    }
    const read = await t.call('ana', 'GET', `${ws(second)}/tasks`);
    assert.equal(read.status, 200); assert.ok(JSON.stringify(read.body).includes('Already there'), 'the work is still readable');
    assert.equal((await addTask('bo', second, 'A member cannot either')).status, 403, 'the same for the other people in it');
    const billing = await t.call('ana', 'GET', `${ws(second)}/billing`);
    assert.equal(billing.status, 200); assert.equal(billing.body.readOnly, true, 'billing stays reachable, so it can be upgraded');
    assert.equal((await t.call('ana', 'GET', `${ws(first)}/billing`)).body.readOnly, false);
    const listed = (await t.call('ana', 'GET', '/session/workspaces')).body;
    assert.deepEqual(listed.map((item) => [item.name.split(' ')[0], item.readOnly]).sort(), [['First', false], ['Second', true], ['Third', true]]);
    assert.equal((await t.call('ana', 'POST', '/session/workspaces', { name: 'One more' })).status, 402, 'and no new one on Free');
    assert.equal(await t.prisma.workspace.count({ where: { id: { in: [first.id, second.id, third.id] } } }), 3);
  });

  test('Pro brings back up to three; going back to Free makes the extra ones read-only again, with their work intact', async () => {
    await t.plan(first.id, 'PRO');
    assert.equal((await addTask('ana', second, 'Added on Pro')).status, 201);
    assert.equal((await addTask('ana', third, 'Added on Pro too')).status, 201);
    assert.equal((await t.call('ana', 'POST', '/session/workspaces', { name: 'Fourth' })).status, 402, 'three on Pro');
    await t.plan(first.id, 'FREE');
    assert.equal((await addTask('ana', second, 'Too late')).status, 403);
    const read = await t.call('ana', 'GET', `${ws(second)}/tasks`);
    assert.ok(JSON.stringify(read.body).includes('Added on Pro'), 'what was added while it was paid for is still there');
    assert.equal((await addTask('ana', first, 'The first still works')).status, 201);
  });

  test('Plus allows two, a personal workspace is never locked, and a person with one workspace is unaffected', async () => {
    await t.plan(first.id, 'PLUS');
    assert.equal((await addTask('ana', second, 'Second on Plus')).status, 201);
    assert.equal((await addTask('ana', third, 'Third is beyond Plus')).status, 403);
    const personal = await t.prisma.workspace.create({ data: { name: 'Personal', personalOwnerId: (await t.prisma.user.findFirst({ where: { email: `cy-${t.run}@integration.test` } })).id, createdById: (await t.prisma.user.findFirst({ where: { email: `cy-${t.run}@integration.test` } })).id } });
    await t.member(personal.id, 'cy', 'OWNER');
    assert.equal((await addTask('cy', personal, 'Fine')).status, 201);
  });
});
