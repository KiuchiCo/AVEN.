import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

// Agent 3: the workspace export holds what the workspace holds that is not personal, says what it leaves out, and is for administrators only.
describe('workspace export completeness and privacy', { skip }, () => {
  let t; let W; let ws; const U = {};
  before(async () => {
    t = await boot();
    for (const name of ['own', 'mem']) U[name] = await t.user(name);
    W = await t.workspace('own'); ws = `/workspaces/${W.id}`; await t.plan(W.id, 'PRO'); await t.member(W.id, 'mem', 'MEMBER');
    const project = (await t.call('own', 'POST', `${ws}/projects`, { name: 'Alpha' })).body;
    const task = (await t.call('own', 'POST', `${ws}/tasks`, { title: 'Exported task', projectId: project.id })).body;
    await t.call('own', 'POST', `${ws}/tasks/${task.id}/collaboration/comments`, { body: 'Exported comment' });
    await t.call('own', 'POST', `${ws}/tasks/${task.id}/collaboration/checklist`, { title: 'Exported checklist item' });
    await t.call('own', 'POST', `${ws}/events`, { title: 'Shared event', startsAt: '2027-05-03T09:00:00Z', endsAt: '2027-05-03T10:00:00Z' });
    await t.prisma.calendarEvent.create({ data: { workspaceId: W.id, title: 'Private appointment', startsAt: new Date(), endsAt: new Date(Date.now() + 3_600_000), privateToId: U.mem.id } });
    await t.call('own', 'POST', `${ws}/whiteboards`, { name: 'Exported board' });
    await t.call('own', 'POST', `${ws}/captures`, { content: 'Exported capture text' });
    await t.call('own', 'POST', `${ws}/ai/agents`, { name: 'Exported agent', description: '', instructions: 'Help.', tools: [] });
    await t.call('own', 'POST', `${ws}/tasks/views`, { name: 'Exported view', filters: { search: '' } });
    await t.call('own', 'POST', `${ws}/documents`, { title: 'Exported doc', content: '' });
  });
  after(async () => { await t?.close(); });

  test('only owners and administrators can export; the export is recorded', async () => {
    assert.equal((await t.call('mem', 'GET', `${ws}/governance/export`)).status, 403);
    const exported = await t.call('own', 'GET', `${ws}/governance/export`);
    assert.equal(exported.status, 200, JSON.stringify(exported.body));
    assert.ok(await t.prisma.workspaceActivity.findFirst({ where: { workspaceId: W.id, message: 'exported the workspace’s data' } }));
  });

  test('it contains each kind of content the workspace holds, and leaves out private events and messages', async () => {
    const data = (await t.call('own', 'GET', `${ws}/governance/export`)).body;
    const has = (key, text) => assert.ok(JSON.stringify(data[key] ?? null).includes(text), `${key} should contain “${text}”`);
    has('tasks', 'Exported task'); has('taskComments', 'Exported comment'); has('checklistItems', 'Exported checklist item'); has('events', 'Shared event');
    has('whiteboards', 'Exported board'); has('captures', 'Exported capture text'); has('aiAgents', 'Exported agent'); has('taskViews', 'Exported view'); has('documents', 'Exported doc');
    assert.ok(!JSON.stringify(data).includes('Private appointment'), 'a private calendar event belongs to its owner');
    assert.ok(Array.isArray(data.notIncluded) && data.notIncluded.some((line) => /direct and group messages/.test(line)), 'says what is left out');
    assert.match(data.restore, /no one-click import/i, 'honest about restoring');
    assert.ok(!JSON.stringify(data).includes('keyHash'), 'no secrets');
  });
});
