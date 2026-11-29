import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

describe('task list options: one project, open only, summary', { skip }, () => {
  let t; let ws; let shared; let secret;
  before(async () => {
    t = await boot();
    for (const name of ['tl-own', 'tl-mem', 'tl-gst', 'tl-out']) await t.user(name);
    const W = await t.workspace('tl-own'); ws = `/workspaces/${W.id}`; await t.workspace('tl-out');
    await t.plan(W.id, 'PRO'); await t.member(W.id, 'tl-mem', 'MEMBER'); await t.member(W.id, 'tl-gst', 'GUEST');
    shared = (await t.call('tl-own', 'POST', `${ws}/projects`, { name: 'Launch' })).body;
    secret = (await t.call('tl-own', 'POST', `${ws}/projects`, { name: 'Acquisition' })).body;
    await t.call('tl-own', 'POST', `${ws}/tasks`, { title: 'Write the brief', description: 'Long background text', projectId: shared.id });
    const done = (await t.call('tl-own', 'POST', `${ws}/tasks`, { title: 'Book the venue', projectId: shared.id })).body;
    await t.call('tl-own', 'PATCH', `${ws}/tasks/${done.id}`, { status: 'COMPLETED' });
    await t.call('tl-own', 'POST', `${ws}/tasks`, { title: 'Quietly buy Acme', projectId: secret.id });
    await t.call('tl-own', 'POST', `${ws}/tasks`, { title: 'Loose task' });
    assert.equal((await t.call('tl-own', 'PATCH', `${ws}/projects/${secret.id}`, { visibility: 'TEAM' })).status, 200);
  });
  after(async () => { await t?.close(); });

  const titles = (rows) => rows.map((row) => row.title).sort();

  test('projectId returns only that project, and a team-only project stays hidden from people outside its team', async () => {
    assert.deepEqual(titles((await t.call('tl-mem', 'GET', `${ws}/tasks?projectId=${shared.id}`)).body), ['Book the venue', 'Write the brief']);
    assert.deepEqual((await t.call('tl-mem', 'GET', `${ws}/tasks?projectId=${secret.id}`)).body, [], 'a member outside the team sees nothing');
    assert.deepEqual((await t.call('tl-gst', 'GET', `${ws}/tasks?projectId=${secret.id}`)).body, [], 'nor does a guest');
    assert.deepEqual(titles((await t.call('tl-own', 'GET', `${ws}/tasks?projectId=${secret.id}`)).body), ['Quietly buy Acme'], 'the owner still does');
    assert.equal((await t.call('tl-out', 'GET', `${ws}/tasks?projectId=${shared.id}`)).status, 404, 'another workspace is not revealed');
  });

  test('open leaves out completed tasks; summary leaves out descriptions and dependencies but keeps what lists show', async () => {
    const open = (await t.call('tl-mem', 'GET', `${ws}/tasks?open=true&view=summary`)).body;
    assert.deepEqual(titles(open), ['Loose task', 'Write the brief']);
    const brief = open.find((row) => row.title === 'Write the brief');
    assert.equal(brief.description, undefined); assert.equal(brief.dependsOn, undefined);
    assert.deepEqual(brief.project, { id: shared.id, name: 'Launch' });
    for (const key of ['id', 'status', 'priority', 'labels', 'dueAt', 'subtasks', 'events']) assert.ok(key in brief, key);
    const full = (await t.call('tl-mem', 'GET', `${ws}/tasks`)).body;
    assert.equal(full.find((row) => row.title === 'Write the brief').description, 'Long background text', 'the default stays the full shape');
    assert.ok(!JSON.stringify(full).includes('Acme') && !JSON.stringify(open).includes('Acme'), 'hidden tasks stay hidden in every shape');
  });

  test('bad options are refused', async () => {
    assert.equal((await t.call('tl-mem', 'GET', `${ws}/tasks?projectId=not-an-id`)).status, 400);
    assert.equal((await t.call('tl-mem', 'GET', `${ws}/tasks?view=everything`)).status, 400);
  });
});
