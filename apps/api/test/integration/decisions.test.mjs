import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

describe('decision and commitment graph', { skip }, () => {
  let t; let W; let ws; let task; let doc; let hiddenTask; let project;
  before(async () => {
    t = await boot();
    for (const name of ['owner', 'member', 'guest', 'outsider']) await t.user(name);
    W = await t.workspace('owner'); ws = `/workspaces/${W.id}`;
    await t.member(W.id, 'member', 'MEMBER'); await t.member(W.id, 'guest', 'GUEST');
    await t.workspace('outsider', 'Elsewhere');
    project = (await t.call('owner', 'POST', `${ws}/projects`, { name: 'Launch' })).body;
    task = (await t.call('owner', 'POST', `${ws}/tasks`, { title: 'Prepare press kit', projectId: project.id })).body;
    doc = (await t.call('owner', 'POST', `${ws}/documents`, { title: 'Launch plan', content: '' })).body;
    const secret = (await t.call('owner', 'POST', `${ws}/projects`, { name: 'Secret', visibility: 'TEAM' })).body;
    hiddenTask = (await t.call('owner', 'POST', `${ws}/tasks`, { title: 'Secret task', projectId: secret.id })).body;
  });
  after(async () => { await t?.close(); });

  test('a member records a decision linked to canonical work; it is searchable and has history', async () => {
    const created = await t.call('member', 'POST', `${ws}/decisions`, { title: 'Launch on the 17th', details: 'Customers first.', links: [{ targetType: 'TASK', targetId: task.id, relation: 'IMPLEMENTED_BY' }, { targetType: 'DOCUMENT', targetId: doc.id, relation: 'EVIDENCE_FOR' }] });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(created.body.links.length, 2);
    assert.deepEqual(created.body.links.map((link) => link.target.href).sort(), [`/workspace/documents/${doc.id}`, `/workspace/tasks/${task.id}`].sort());
    assert.equal(created.body.revisions.length, 1);
    const found = await t.call('member', 'GET', `${ws}/decisions?q=17th`);
    assert.equal(found.body.length, 1);
    const byTask = await t.call('member', 'GET', `${ws}/decisions?targetType=TASK&targetId=${task.id}`);
    assert.equal(byTask.body.length, 1);
  });

  test('guests read but cannot write; other workspaces get not found; team-only work cannot be linked by an outsider to it', async () => {
    const [decision] = (await t.call('member', 'GET', `${ws}/decisions`)).body;
    assert.equal((await t.call('guest', 'GET', `${ws}/decisions/${decision.id}`)).status, 200);
    assert.equal((await t.call('guest', 'POST', `${ws}/decisions`, { title: 'No' })).status, 403);
    assert.equal((await t.call('outsider', 'GET', `${ws}/decisions/${decision.id}`)).status, 404);
    assert.equal((await t.call('member', 'POST', `${ws}/decisions/${decision.id}/links`, { targetType: 'TASK', targetId: hiddenTask.id })).status, 404);
  });

  test('a material change raises impact review for linked work without changing it; dismissed items are not raised again for the same change', async () => {
    const [decision] = (await t.call('member', 'GET', `${ws}/decisions`)).body;
    const dependent = (await t.call('member', 'POST', `${ws}/decisions`, { title: 'Press embargo until launch', links: [{ targetType: 'DECISION', targetId: decision.id, relation: 'DEPENDS_ON' }, { targetType: 'PROJECT', targetId: project.id, relation: 'DECIDES' }] })).body;
    const changed = (await t.call('member', 'PATCH', `${ws}/decisions/${decision.id}`, { title: 'Launch on the 24th' })).body;
    const kinds = changed.impacts.map((impact) => `${impact.basis}:${impact.targetType}`).sort();
    assert.deepEqual(kinds, ['INDIRECT:PROJECT', 'LINK:DECISION', 'LINK:DOCUMENT', 'LINK:TASK'].sort());
    assert.match(changed.impacts.find((impact) => impact.targetType === 'TASK').reason, /implements this decision.*17th to Launch on the 24th/);
    const stored = await t.prisma.task.findUnique({ where: { id: task.id }, select: { title: true, updatedAt: true } });
    assert.equal(stored.title, 'Prepare press kit', 'linked work is never edited');
    const item = changed.impacts.find((impact) => impact.targetType === 'TASK');
    const after = (await t.call('member', 'POST', `${ws}/decisions/${decision.id}/impacts/${item.id}`, { state: 'DISMISSED' })).body;
    assert.ok(!after.impacts.some((impact) => impact.id === item.id));
    // Saving the same title again is no change; a rationale-only change is not material: nothing new is raised.
    const again = (await t.call('member', 'PATCH', `${ws}/decisions/${decision.id}`, { title: 'Launch on the 24th', rationale: 'Press availability' })).body;
    assert.ok(!again.impacts.some((impact) => impact.targetType === 'TASK' && impact.state === 'OPEN'));
    assert.equal(again.revisions.length, 3, 'created, title change, rationale change');
    assert.ok(dependent.id);
  });

  test('superseding keeps the old decision and its history, points to the replacement, and offers linked work for review', async () => {
    const [old] = (await t.call('member', 'GET', `${ws}/decisions?q=24th`)).body;
    const replacement = await t.call('member', 'POST', `${ws}/decisions/${old.id}/supersede`, { title: 'Launch on the 31st' });
    assert.equal(replacement.status, 201, JSON.stringify(replacement.body));
    assert.equal(replacement.body.source.id, old.id);
    const previous = (await t.call('member', 'GET', `${ws}/decisions/${old.id}`)).body;
    assert.equal(previous.status, 'SUPERSEDED'); assert.equal(previous.supersededBy.id, replacement.body.id);
    assert.ok(previous.revisions.some((revision) => revision.changes.status?.to === 'SUPERSEDED'));
    assert.equal((await t.call('member', 'PATCH', `${ws}/decisions/${old.id}`, { title: 'Edit the past' })).status, 409);
    assert.ok(previous.impacts.some((impact) => impact.targetType === 'TASK' && impact.state === 'OPEN'), 'a new change raises review again even after an earlier dismissal');
    const search = (await t.call('member', 'GET', `${ws}/search?q=31st`)).body;
    assert.ok(search.results.some((result) => result.type === 'Decision' && result.href === `/workspace/decisions/${replacement.body.id}`), 'decisions are found by workspace search');
  });
  test('filtering decisions by a team-only target you are outside confirms nothing; a bad filter is a 400', async () => {
    await t.call('owner', 'POST', `${ws}/decisions`, { title: 'Team-only call', links: [{ targetType: 'TASK', targetId: hiddenTask.id, relation: 'DECIDES' }] });
    assert.equal((await t.call('owner', 'GET', `${ws}/decisions?targetType=TASK&targetId=${hiddenTask.id}`)).body.length, 1);
    assert.deepEqual((await t.call('member', 'GET', `${ws}/decisions?targetType=TASK&targetId=${hiddenTask.id}`)).body, [], 'filtering by a team-only task confirms nothing');
    assert.equal((await t.call('member', 'GET', `${ws}/decisions?targetType=BOGUS&targetId=${task.id}`)).status, 400, 'a bad filter is a 400, not a server error');
  });
});
