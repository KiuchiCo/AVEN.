import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

describe('dashboard builder', { skip }, () => {
  let t; let W; let ws; let project; let secret;
  const note = (text, extra = {}) => ({ id: 'n', widget: 'note', x: 0, y: 0, w: 3, h: 2, config: { text }, ...extra });
  const create = async (who, body = {}) => (await t.call(who, 'POST', `${ws}/dashboards`, body)).body;
  const save = (who, board, layout, version = board.version) => t.call(who, 'PATCH', `${ws}/dashboards/${board.id}`, { version, layout });
  before(async () => {
    t = await boot({ MARKETPLACE_MODERATOR_EMAILS: '' });
    for (const name of ['lead', 'member', 'guest', 'outsider']) await t.user(name);
    W = await t.workspace('lead'); ws = `/workspaces/${W.id}`;
    await t.member(W.id, 'member', 'MEMBER'); await t.member(W.id, 'guest', 'GUEST'); await t.workspace('outsider', 'Other');
    project = (await t.call('lead', 'POST', `${ws}/projects`, { name: 'Open project' })).body;
    secret = (await t.call('lead', 'POST', `${ws}/projects`, { name: 'Secret project', visibility: 'TEAM' })).body;
  });
  after(async () => { await t?.close(); });

  test('a stale save is refused and nothing is overwritten; the version moves with each save', async () => {
    const board = await create('member', { name: 'Mine' });
    assert.deepEqual(board.layout, []); assert.equal(board.version, 1);
    assert.equal((await t.call('member', 'PATCH', `${ws}/dashboards/${board.id}`, { layout: [] })).status, 400, 'version is required');
    const first = await save('member', board, [note('first')]);
    assert.equal(first.body.version, 2);
    assert.equal((await save('member', board, [note('second tab')])).status, 409);
    const listed = (await t.call('member', 'GET', `${ws}/dashboards`)).body.dashboards.find((row) => row.id === board.id);
    assert.equal(listed.layout[0].config.text, 'first');
    const [a, b] = await Promise.all([save('member', first.body, [note('a')]), save('member', first.body, [note('b')])]);
    assert.deepEqual([a.status, b.status].sort(), [200, 409]);
  });

  test('thirty widgets persist with their places, and a project setting must be one the editor can see', async () => {
    const board = await create('member');
    const many = Array.from({ length: 30 }, (_, i) => ({ id: `n${i}`, widget: 'note', x: (i % 4) * 3, y: Math.floor(i / 4) * 2, w: 3, h: 2, config: { text: `note ${i}` } }));
    const saved = (await save('member', board, many)).body;
    assert.equal(saved.layout.length, 30);
    assert.deepEqual(saved.layout.find((item) => item.id === 'n29'), { ...many[29], pinned: false, hidden: false, collapsed: false });
    const pick = (projectId) => [{ id: 'p', widget: 'projectOverview', x: 0, y: 0, w: 6, h: 3, config: { projectId } }];
    assert.equal((await save('member', saved, pick(secret.id))).status, 400);
    assert.equal((await save('member', saved, pick(project.id))).status, 200);
  });

  test('permissions: others’ personal dashboards are not found, guests read only, outsiders see nothing', async () => {
    const board = await create('lead');
    assert.equal((await save('member', board, [])).status, 404);
    assert.equal((await t.call('member', 'DELETE', `${ws}/dashboards/${board.id}`)).status, 404);
    const shared = await create('lead', { scope: 'WORKSPACE', preset: 'home' });
    assert.equal((await save('member', shared, [])).status, 403);
    assert.equal((await t.call('guest', 'GET', `${ws}/dashboards`)).body.dashboards.find((row) => row.id === shared.id).canEdit, false);
    assert.equal((await t.call('guest', 'POST', `${ws}/dashboards`, {})).status, 403);
    assert.equal((await t.call('guest', 'PUT', `${ws}/dashboards/order`, { ids: [] })).status, 403);
    assert.equal((await t.call('outsider', 'GET', `${ws}/dashboards`)).status, 404);
    assert.equal((await t.call('outsider', 'POST', `${ws}/dashboards/suggest`, {})).status, 404);
  });

  test('an old saved layout opens with real positions, and reorder, duplicate and delete leave the records alone', async () => {
    const board = await create('member', { name: 'Old' });
    await t.prisma.dashboard.update({ where: { id: board.id }, data: { gridVersion: 1, layout: [{ id: 'a', widget: 'tasks', x: 0, y: 0, w: 6, h: 2 }, { id: 'b', widget: 'focus', x: 0, y: 1, w: 6, h: 2 }] } });
    const read = (await t.call('member', 'GET', `${ws}/dashboards`)).body.dashboards.find((row) => row.id === board.id);
    assert.deepEqual(read.layout.map((item) => [item.x, item.y]), [[0, 0], [6, 0]]);
    const copy = (await t.call('member', 'POST', `${ws}/dashboards/${board.id}/duplicate`)).body;
    assert.deepEqual(copy.layout, read.layout);
    await t.call('member', 'PUT', `${ws}/dashboards/order`, { ids: [copy.id, board.id] });
    const order = (await t.call('member', 'GET', `${ws}/dashboards`)).body.dashboards.map((row) => row.id);
    assert.ok(order.indexOf(copy.id) < order.indexOf(board.id));
    const projects = await t.prisma.project.count({ where: { workspaceId: W.id } });
    assert.equal((await t.call('member', 'DELETE', `${ws}/dashboards/${board.id}`)).status, 200);
    assert.equal(await t.prisma.project.count({ where: { workspaceId: W.id } }), projects);
  });

  test('a shared template carries the arrangement, never the notes, links or chosen projects', async () => {
    const board = await create('lead', { name: 'Template source' });
    await save('lead', board, [note('private words'), { id: 'p', widget: 'projectOverview', x: 3, y: 0, w: 6, h: 3, config: { projectId: secret.id, title: 'Hush' } }]);
    const listing = (await t.call('lead', 'POST', `${ws}/marketplace/listings`, { kind: 'DASHBOARD', sourceId: board.id, summary: 'A layout', visibility: 'WORKSPACE' })).body;
    const stored = JSON.stringify((await t.prisma.marketplaceListing.findUnique({ where: { id: listing.id } })).payload);
    assert.ok(!stored.includes('private words') && !stored.includes(secret.id) && !stored.includes('Hush'));
    const installed = (await t.call('member', 'POST', `${ws}/marketplace/listings/${listing.id}/install`)).body;
    const made = (await t.call('member', 'GET', `${ws}/dashboards`)).body.dashboards.find((row) => row.id === installed.created[0].id);
    assert.deepEqual(made.layout.map((item) => item.widget), ['note', 'projectOverview']);
  });

  test('suggestions propose from the words or from real counts, and change nothing', async () => {
    const before = await t.prisma.dashboard.count({ where: { workspaceId: W.id } });
    const asked = (await t.call('member', 'POST', `${ws}/dashboards/suggest`, { prompt: 'manage my university semester' })).body;
    assert.equal(asked.preset, 'student'); assert.ok(asked.layout.length > 3);
    const me = (await t.prisma.workspaceMember.findFirst({ where: { workspaceId: W.id, role: 'MEMBER' } })).userId;
    await t.call('lead', 'POST', `${ws}/tasks`, { title: 'Late', assigneeId: me, dueAt: '2020-01-01T00:00:00.000Z' });
    const now = (await t.call('member', 'POST', `${ws}/dashboards/suggest`, {})).body;
    assert.deepEqual(now.additions.find((row) => row.widget === 'overdueTasks').count, 1);
    assert.equal(await t.prisma.dashboard.count({ where: { workspaceId: W.id } }), before);
  });
});
