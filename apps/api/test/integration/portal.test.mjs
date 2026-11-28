import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

describe('client and partner spaces', { skip }, () => {
  let t; let W; let ws; let project; let other; let space; let token; let shared; const ids = {};
  before(async () => {
    t = await boot();
    for (const name of ['lead', 'member', 'guest', 'client', 'stranger']) await t.user(name);
    W = await t.workspace('lead'); ws = `/workspaces/${W.id}`;
    await t.member(W.id, 'member', 'MEMBER'); await t.member(W.id, 'guest', 'GUEST');
    project = (await t.call('lead', 'POST', `${ws}/projects`, { name: 'Brand refresh' })).body;
    other = (await t.call('lead', 'POST', `${ws}/projects`, { name: 'Internal budget' })).body;
    ids.milestone = (await t.call('lead', 'POST', `${ws}/projects/${project.id}/milestones`, { title: 'Concepts presented', dueAt: '2031-02-01T12:00:00.000Z' })).body.id;
    ids.hiddenMilestone = (await t.call('lead', 'POST', `${ws}/projects/${project.id}/milestones`, { title: 'Internal margin review' })).body.id;
    ids.doc = (await t.call('lead', 'POST', `${ws}/documents`, { title: 'Creative brief', content: '', projectId: project.id })).body.id;
    ids.privateDoc = (await t.call('lead', 'POST', `${ws}/documents`, { title: 'Pricing notes', content: '', projectId: project.id })).body.id;
    ids.otherDoc = (await t.call('lead', 'POST', `${ws}/documents`, { title: 'Budget sheet', content: '', projectId: other.id })).body.id;
    const file = (await t.upload('lead', W.id, Buffer.from('logo bytes'), 'name=logo.txt', 'text/plain')).body;
    await t.call('lead', 'POST', `${ws}/files/attachments`, { fileId: file.id, projectId: project.id });
    ids.file = file.id;
  });
  after(async () => { await t?.close(); });

  test('only the project’s administrators manage a space, and only this project’s items can be shared', async () => {
    assert.equal((await t.call('guest', 'POST', `${ws}/projects/${project.id}/client-spaces`, { name: 'Acme' })).status, 403);
    assert.equal((await t.call('member', 'POST', `${ws}/projects/${project.id}/client-spaces`, { name: 'Acme' })).status, 403);
    space = (await t.call('lead', 'POST', `${ws}/projects/${project.id}/client-spaces`, { name: 'Acme portal', intro: 'Hello Acme' })).body;
    assert.equal(space.candidates.documents.length, 2); assert.ok(space.candidates.files.some((file) => file.id === ids.file));
    assert.equal((await t.call('lead', 'POST', `${ws}/client-spaces/${space.id}/items`, { items: [{ type: 'DOCUMENT', id: ids.otherDoc }] })).status, 400, 'another project’s document is refused');
    shared = (await t.call('lead', 'POST', `${ws}/client-spaces/${space.id}/items`, { items: [{ type: 'MILESTONE', id: ids.milestone }, { type: 'DOCUMENT', id: ids.doc }, { type: 'FILE', id: ids.file }] })).body;
    assert.equal(shared.candidates.documents.find((doc) => doc.id === ids.doc).shared, true);
    assert.equal(shared.candidates.documents.find((doc) => doc.id === ids.privateDoc).shared, false);
  });

  test('an invitation works only for the invited email, and joins the space, not the workspace', async () => {
    const invite = (await t.call('lead', 'POST', `${ws}/client-spaces/${space.id}/invites`, { email: `client-${t.run}@integration.test` })).body;
    token = new URL(invite.link).searchParams.get('token');
    assert.equal((await t.call('lead', 'POST', `${ws}/client-spaces/${space.id}/invites`, { email: `client-${t.run}@integration.test` })).status, 409);
    assert.equal((await t.call('stranger', 'POST', `/portal/invites/${token}/accept`)).status, 403, 'someone else signed in cannot use it');
    assert.equal((await t.call('client', 'GET', `/portal/invites/${token}`)).body.spaceName, 'Acme portal');
    assert.equal((await t.call('client', 'POST', `/portal/invites/${token}/accept`)).body.spaceId, space.id);
    assert.equal(await t.prisma.workspaceMember.count({ where: { workspaceId: W.id, user: { email: `client-${t.run}@integration.test` } } }), 0, 'not a workspace member');
    for (const path of ['/tasks', '/projects', '/documents', `/documents/${ids.doc}`, '/knowledge', '/files', '/captures', '/members']) assert.equal((await t.call('client', 'GET', `${ws}${path}`)).status, 404, `${path} stays closed`);
  });

  test('the portal shows only what is shared, serves only shared documents and files, and logs each open', async () => {
    const view = (await t.call('client', 'GET', `/portal/spaces/${space.id}`)).body;
    assert.deepEqual(view.milestones.map((row) => row.title), ['Concepts presented']);
    assert.deepEqual(view.documents.map((row) => row.title), ['Creative brief']);
    assert.deepEqual(view.files.map((row) => row.name), ['logo.txt']);
    assert.equal((await t.call('client', 'GET', `/portal/spaces/${space.id}/documents/${ids.doc}`)).status, 200);
    assert.equal((await t.call('client', 'GET', `/portal/spaces/${space.id}/documents/${ids.privateDoc}`)).status, 404);
    assert.equal((await t.call('client', 'GET', `/portal/spaces/${space.id}/documents/${ids.otherDoc}`)).status, 404);
    const download = await fetch(`${t.base}/portal/spaces/${space.id}/files/${ids.file}`, { headers: t.headers('client') });
    assert.equal(download.status, 200); assert.equal(await download.text(), 'logo bytes');
    assert.equal((await t.call('stranger', 'GET', `/portal/spaces/${space.id}`)).status, 404);
    // A shared document moved out of the project disappears from the space without anyone editing the space.
    await t.prisma.document.update({ where: { id: ids.doc }, data: { projectId: other.id } });
    assert.equal((await t.call('client', 'GET', `/portal/spaces/${space.id}`)).body.documents.length, 0);
    const trail = (await t.call('lead', 'GET', `${ws}/client-spaces/${space.id}`)).body.trail.map((row) => row.message).join('\n');
    assert.match(trail, /opened “Creative brief”/); assert.match(trail, /downloaded “logo.txt”/); assert.match(trail, /joined the client space/);
  });

  test('a request lands in the capture inbox for the project, once per key', async () => {
    const body = { content: 'Could we see a darker colour option?', idempotencyKey: 'portal-req-0001' };
    const [a, b] = await Promise.all([t.call('client', 'POST', `/portal/spaces/${space.id}/requests`, body), t.call('client', 'POST', `/portal/spaces/${space.id}/requests`, body)]);
    assert.equal(a.body.id, b.body.id);
    const inbox = (await t.call('member', 'GET', `${ws}/captures`)).body.filter((item) => item.channel === 'PORTAL');
    assert.equal(inbox.length, 1); assert.equal(inbox[0].project?.id ?? inbox[0].projectId, project.id);
    assert.equal((await t.call('client', 'GET', `/portal/spaces/${space.id}`)).body.requests[0].status, 'RECEIVED');
  });

  test('removing a person or closing the space ends access at once', async () => {
    const detail = (await t.call('lead', 'GET', `${ws}/client-spaces/${space.id}`)).body;
    const person = detail.people.find((row) => row.acceptedAt);
    await t.call('lead', 'POST', `${ws}/client-spaces/${space.id}/people/${person.id}/revoke`);
    assert.equal((await t.call('client', 'GET', `/portal/spaces/${space.id}`)).status, 404);
    assert.equal((await t.call('client', 'POST', `/portal/spaces/${space.id}/requests`, { content: 'still there?' })).status, 404);
    assert.deepEqual((await t.call('client', 'GET', '/portal/spaces')).body, []);
    await t.call('lead', 'POST', `${ws}/client-spaces/${space.id}/close`);
    assert.equal((await t.call('lead', 'POST', `${ws}/client-spaces/${space.id}/invites`, { email: 'new@integration.test' })).status, 409);
    assert.equal((await t.call('client', 'GET', `/portal/invites/${token}`)).status, 404);
  });
});
