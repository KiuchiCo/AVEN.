import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

// Agent 3, integrated tree: the search block carries Agent 2's task filter, Agent 3's decision filter and Agent 4's project.created event together.
describe('search after the merge', { skip }, () => {
  let t; let W; let ws; let wf; const U = {};
  before(async () => {
    t = await boot();
    for (const name of ['own', 'tm', 'out']) U[name] = await t.user(name);
    W = await t.workspace('own'); ws = `/workspaces/${W.id}`; await t.member(W.id, 'tm', 'MEMBER'); await t.member(W.id, 'out', 'MEMBER');
    wf = (await t.call('own', 'POST', `${ws}/workflows`, { name: 'On new project', trigger: { type: 'project_created' }, steps: [{ id: 'n1', type: 'notify', message: 'new {{trigger.name}}', recipients: 'creator' }] })).body;
    assert.ok(wf?.id, JSON.stringify(wf));
    await t.call('own', 'PATCH', `${ws}/workflows/${wf.id}`, { enabled: true });
  });
  after(async () => { await t?.close(); });

  test('one search: hidden tasks and decisions stay hidden from outsiders, the team and owner find them, and a project made meanwhile still starts its workflow', async () => {
    const project = (await t.call('own', 'POST', `${ws}/projects`, { name: 'Zebra vault', visibility: 'TEAM' })).body;
    await t.call('own', 'POST', `${ws}/projects/${project.id}/team`, { userId: U.tm.id });
    const task = (await t.call('own', 'POST', `${ws}/tasks`, { title: 'Zebra secret task', projectId: project.id })).body;
    await t.call('own', 'POST', `${ws}/decisions`, { title: 'Zebra secret decision', links: [{ targetType: 'TASK', targetId: task.id, relation: 'IMPLEMENTED_BY' }] });
    await t.call('own', 'POST', `${ws}/tasks`, { title: 'Zebra open task' });
    await t.call('own', 'POST', `${ws}/decisions`, { title: 'Zebra open decision' });
    const titles = async (who) => (await t.call(who, 'GET', `${ws}/search?q=Zebra`)).body.results.map((row) => row.title).sort();
    assert.deepEqual(await titles('out'), ['Zebra open decision', 'Zebra open task']);
    for (const who of ['own', 'tm']) assert.deepEqual(await titles(who), ['Zebra open decision', 'Zebra open task', 'Zebra secret decision', 'Zebra secret task', 'Zebra vault']);
    const runs = await t.prisma.workflowRun.count({ where: { workflowId: wf.id } });
    assert.ok(runs >= 1, 'creating a project started the project_created workflow');
  });
});
