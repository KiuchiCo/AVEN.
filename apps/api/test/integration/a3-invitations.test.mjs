import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

// Agent 3: workspace invitations (invite, accept, expire, revoke, wrong person, accept twice) and what a guest can and cannot do everywhere.
describe('invitations and guest access', { skip }, () => {
  let t; let W; let ws; const U = {};
  const email = (name) => U[name].email;
  const invite = (to, role = 'MEMBER') => t.call('own', 'POST', `${ws}/members/invitations`, { email: to, role });
  before(async () => {
    t = await boot();
    for (const name of ['own', 'ann', 'ben', 'cy', 'gus']) U[name] = await t.user(name);
    W = await t.workspace('own'); ws = `/workspaces/${W.id}`; await t.plan(W.id, 'PRO');
  });
  after(async () => { await t?.close(); });

  test('an invitation works once, only for the invited email, and shows the workspace before joining', async () => {
    const made = await invite(email('ann')); assert.equal(made.status, 201, JSON.stringify(made.body));
    const token = made.body.token;
    const preview = await t.call('ann', 'GET', `/invitations/${token}`);
    assert.equal(preview.status, 200);
    assert.equal((await t.call('ben', 'POST', `/invitations/${token}/accept`)).status >= 400, true, 'another person cannot use it');
    assert.equal(await t.prisma.workspaceMember.count({ where: { workspaceId: W.id, userId: U.ben.id } }), 0);
    assert.equal((await t.call('ann', 'POST', `/invitations/${token}/accept`)).status, 201);
    assert.equal((await t.prisma.workspaceMember.findFirstOrThrow({ where: { workspaceId: W.id, userId: U.ann.id } })).role, 'MEMBER');
    assert.ok((await t.call('ann', 'POST', `/invitations/${token}/accept`)).status >= 400, 'accepting twice does not create a second membership');
    assert.equal(await t.prisma.workspaceMember.count({ where: { workspaceId: W.id, userId: U.ann.id } }), 1);
  });

  test('an expired invitation is refused and a revoked one stops working', async () => {
    const expired = (await invite(email('ben'))).body;
    await t.prisma.workspaceInvite.updateMany({ where: { workspaceId: W.id, email: email('ben') }, data: { expiresAt: new Date(Date.now() - 1000) } });
    assert.ok((await t.call('ben', 'POST', `/invitations/${expired.token}/accept`)).status >= 400, 'expired');
    assert.equal(await t.prisma.workspaceMember.count({ where: { workspaceId: W.id, userId: U.ben.id } }), 0);
    const live = (await invite(email('cy'))).body;
    assert.equal((await t.call('own', 'DELETE', `${ws}/members/invitations/${live.invitation.id}`)).status, 200);
    assert.ok((await t.call('cy', 'POST', `/invitations/${live.token}/accept`)).status >= 400, 'revoked');
    assert.equal(await t.prisma.workspaceMember.count({ where: { workspaceId: W.id, userId: U.cy.id } }), 0);
  });

  test('a member cannot invite or revoke; a guest invitation joins read-only', async () => {
    assert.equal((await t.call('ann', 'POST', `${ws}/members/invitations`, { email: email('gus'), role: 'MEMBER' })).status, 403);
    const guest = (await invite(email('gus'), 'GUEST')).body;
    assert.equal((await t.call('gus', 'POST', `/invitations/${guest.token}/accept`)).status, 201);
    assert.equal((await t.prisma.workspaceMember.findFirstOrThrow({ where: { workspaceId: W.id, userId: U.gus.id } })).role, 'GUEST');
  });

  test('a guest can read but not write: projects, tasks, documents, databases, knowledge, events, whiteboards and files; every write is refused', async () => {
    const project = (await t.call('own', 'POST', `${ws}/projects`, { name: 'Shared' })).body;
    const doc = (await t.call('own', 'POST', `${ws}/documents`, { title: 'Shared doc', content: '' })).body;
    for (const path of ['projects', 'tasks', 'documents', 'databases', 'knowledge', 'events', 'whiteboards', 'files', 'decisions', 'meetings']) assert.equal((await t.call('gus', 'GET', `${ws}/${path}`)).status, 200, `read ${path}`);
    const writes = [
      ['POST', 'projects', { name: 'x' }], ['PATCH', `projects/${project.id}`, { name: 'x' }], ['POST', 'tasks', { title: 'x' }], ['POST', 'documents', { title: 'x', content: '' }], ['PATCH', `documents/${doc.id}`, { title: 'x' }],
      ['POST', 'databases', { name: 'x' }], ['POST', 'knowledge', { title: 'x', content: 'x' }], ['POST', 'events', { title: 'x', startsAt: '2027-05-03T09:00:00Z', endsAt: '2027-05-03T10:00:00Z' }],
      ['POST', 'whiteboards', { name: 'x' }], ['POST', 'captures', { content: 'hello there' }], ['POST', 'decisions', { title: 'x' }], ['POST', 'channels', { name: 'x' }],
      ['POST', 'members/invitations', { email: 'z@integration.test', role: 'MEMBER' }], ['POST', 'workflows', { name: 'x' }], ['POST', 'api-keys', { name: 'x' }],
    ];
    for (const [method, path, body] of writes) { const r = await t.call('gus', method, `${ws}/${path}`, body); assert.equal(r.status, 403, `${method} ${path} -> ${r.status}`); }
    assert.equal(await t.prisma.project.count({ where: { workspaceId: W.id } }), 1, 'nothing was created');
  });
});
