import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

describe('early-warning project radar', { skip }, () => {
  let t; let ws; let project; let late; let waiting;
  before(async () => {
    t = await boot();
    for (const name of ['lead', 'guest', 'outsider']) await t.user(name);
    const W = await t.workspace('lead'); ws = `/workspaces/${W.id}`;
    await t.member(W.id, 'guest', 'GUEST'); await t.workspace('outsider', 'Other');
    project = (await t.call('lead', 'POST', `${ws}/projects`, { name: 'Launch' })).body;
    late = (await t.call('lead', 'POST', `${ws}/tasks`, { title: 'Sign venue contract', projectId: project.id, dueAt: '2020-01-01T12:00:00.000Z' })).body;
    waiting = (await t.call('lead', 'POST', `${ws}/tasks`, { title: 'Send invitations', projectId: project.id })).body;
    await t.call('lead', 'POST', `${ws}/tasks`, { title: 'Write FAQ', projectId: project.id });
    await t.prisma.task.update({ where: { id: waiting.id }, data: { dependsOn: { connect: { id: late.id } } } });
  });
  after(async () => { await t?.close(); });

  test('risks are calculated on the server with facts, rule, objects and freshness; nothing is changed', async () => {
    const before = await t.prisma.task.findUnique({ where: { id: late.id } });
    const radar = (await t.call('lead', 'GET', `${ws}/projects/${project.id}/radar`)).body;
    const overdue = radar.risks.find((risk) => risk.key === `overdue-path:${late.id}`);
    assert.ok(overdue, JSON.stringify(radar.risks.map((risk) => risk.key)));
    assert.ok(radar.risks.some((risk) => risk.key === `blocked-unowned:${waiting.id}`));
    assert.ok(Date.parse(radar.calculatedAt)); assert.ok(radar.unsupported.length);
    const after = await t.prisma.task.findUnique({ where: { id: late.id } });
    assert.equal(after.updatedAt.getTime(), before.updatedAt.getTime(), 'the radar changes nothing');
  });

  test('dismissed risks stay hidden until their evidence changes; guests can look but not respond; other workspaces cannot see it', async () => {
    assert.equal((await t.call('guest', 'GET', `${ws}/projects/${project.id}/radar`)).status, 200);
    assert.equal((await t.call('guest', 'POST', `${ws}/projects/${project.id}/radar/feedback`, { riskKey: `overdue-path:${late.id}`, state: 'DISMISSED' })).status, 403);
    assert.equal((await t.call('outsider', 'GET', `${ws}/projects/${project.id}/radar`)).status, 404);
    const dismissed = (await t.call('lead', 'POST', `${ws}/projects/${project.id}/radar/feedback`, { riskKey: `overdue-path:${late.id}`, state: 'DISMISSED' })).body;
    assert.ok(!dismissed.risks.some((risk) => risk.key === `overdue-path:${late.id}`)); assert.equal(dismissed.hiddenCount, 1);
    // New evidence: another task now waits on the late one, so the warning returns.
    const another = (await t.call('lead', 'POST', `${ws}/tasks`, { title: 'Print badges', projectId: project.id })).body;
    await t.prisma.task.update({ where: { id: another.id }, data: { dependsOn: { connect: { id: late.id } } } });
    const back = (await t.call('lead', 'GET', `${ws}/projects/${project.id}/radar`)).body;
    assert.ok(back.risks.some((risk) => risk.key === `overdue-path:${late.id}`), 'changed evidence brings it back');
  });
});
