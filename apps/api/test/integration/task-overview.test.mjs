import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

/** My Tasks counted and grouped on the server: right numbers, right groups, and nothing from tasks the person may not see. */
describe('task overview (server-side My Tasks)', { skip }, () => {
  let t; let ws; let shared; let secret; let mem;
  const today = '2026-12-10'; const weekEnd = '2026-12-17';
  const at = (dayKey) => `${dayKey}T09:00:00.000Z`;
  const overview = (who, params = '') => t.call(who, 'GET', `${ws}/tasks/overview?today=${today}&weekEnd=${weekEnd}${params}`);

  before(async () => {
    t = await boot();
    for (const name of ['ov-own', 'ov-mem', 'ov-gst', 'ov-out', 'ov-team']) await t.user(name);
    const W = await t.workspace('ov-own'); ws = `/workspaces/${W.id}`; await t.workspace('ov-out');
    await t.plan(W.id, 'PRO'); mem = (await t.member(W.id, 'ov-mem', 'MEMBER')).userId; await t.member(W.id, 'ov-gst', 'GUEST');
    shared = (await t.call('ov-own', 'POST', `${ws}/projects`, { name: 'Launch' })).body;
    secret = (await t.call('ov-own', 'POST', `${ws}/projects`, { name: 'Acquisition' })).body;
    const add = async (fields) => (await t.call('ov-own', 'POST', `${ws}/tasks`, fields)).body;
    await add({ title: 'Overdue brief', dueAt: at('2026-12-01'), priority: 'URGENT', projectId: shared.id, labels: ['launch'] });
    await add({ title: 'Today call', dueAt: at(today), priority: 'HIGH', projectId: shared.id, assigneeId: mem });
    await add({ title: 'Week review', dueAt: at('2026-12-15'), priority: 'LOW' });
    await add({ title: 'Later plan', dueAt: at('2027-01-20'), labels: ['launch', 'q1'] });
    await add({ title: 'Someday idea' });
    const done = await add({ title: 'Finished thing', dueAt: at(today), projectId: shared.id });
    await t.call('ov-own', 'PATCH', `${ws}/tasks/${done.id}`, { status: 'COMPLETED' });
    for (let i = 0; i < 3; i += 1) await add({ title: `Secret deal ${i}`, dueAt: at(today), priority: 'URGENT', projectId: secret.id, labels: ['acme'] });
    assert.equal((await t.call('ov-own', 'PATCH', `${ws}/projects/${secret.id}`, { visibility: 'TEAM' })).status, 200);
    const team = await t.member(W.id, 'ov-team', 'MEMBER'); await t.prisma.projectMember.create({ data: { projectId: secret.id, userId: team.userId } });
  });
  after(async () => { await t?.close(); });

  const titles = (group) => group.items.map((item) => item.title);

  test('counts and due groups match what the screen showed, and team-only tasks count for nobody outside the team', async () => {
    const { status, body } = await overview('ov-mem');
    assert.equal(status, 200, JSON.stringify(body));
    assert.deepEqual(body.stats, { open: 5, today: 1, week: 1, high: 2 });
    assert.deepEqual(body.groups.map((group) => [group.key, group.count]), [['1', 1], ['2', 1], ['3', 1], ['4', 1], ['5', 1]]);
    assert.deepEqual(body.labels, [{ label: 'launch', taskCount: 2 }, { label: 'q1', taskCount: 1 }]);
    assert.deepEqual(body.focus.title, 'Overdue brief');
    assert.ok(!JSON.stringify(body).includes('Secret') && !JSON.stringify(body).includes('acme'), 'nothing from the hidden project');
    const owner = (await overview('ov-own')).body;
    assert.deepEqual(owner.stats, { open: 8, today: 4, week: 1, high: 5 }, 'the owner counts them');
    assert.ok(owner.labels.some((row) => row.label === 'acme'));
    const guest = (await overview('ov-gst')).body;
    assert.deepEqual(guest.stats, body.stats, 'a guest sees what a member outside the team sees');
  });

  test('filters compose: mine, project, priority, label, search (title or label), quick filters and status', async () => {
    const keysAndTitles = async (params) => (await overview('ov-mem', params)).body.groups.flatMap(titles).sort();
    assert.deepEqual(await keysAndTitles('&mine=true'), ['Today call']);
    assert.deepEqual(await keysAndTitles(`&projectId=${shared.id}`), ['Overdue brief', 'Today call']);
    assert.deepEqual(await keysAndTitles(`&projectId=${secret.id}`), [], 'a hidden project filters to nothing');
    assert.deepEqual(await keysAndTitles('&priority=LOW'), ['Week review']);
    assert.deepEqual(await keysAndTitles('&label=q1'), ['Later plan']);
    assert.deepEqual(await keysAndTitles('&q=REVIEW'), ['Week review'], 'case-insensitive title');
    assert.deepEqual(await keysAndTitles('&q=lau'), ['Later plan', 'Overdue brief'], 'part of a label');
    assert.deepEqual(await keysAndTitles('&q=acm'), [], 'not a hidden label');
    assert.deepEqual(await keysAndTitles('&quick=TODAY'), ['Today call']);
    assert.deepEqual(await keysAndTitles('&quick=HIGH'), ['Overdue brief', 'Today call']);
    assert.deepEqual(await keysAndTitles('&status=COMPLETED'), ['Finished thing']);
    assert.equal((await keysAndTitles('&status=ALL')).length, 6);
  });

  test('grouping by project, priority and status, the board columns, and paging inside a group', async () => {
    const byProject = (await overview('ov-mem', '&groupBy=PROJECT')).body.groups;
    assert.deepEqual(byProject.map((group) => [group.key === '_' ? 'none' : group.title, group.count]), [['Launch', 2], ['none', 3]]);
    const byPriority = (await overview('ov-mem', '&groupBy=PRIORITY')).body.groups.map((group) => group.key);
    assert.deepEqual(byPriority, ['URGENT', 'HIGH', 'MEDIUM', 'LOW']);
    const board = (await overview('ov-mem', '&board=true')).body.groups;
    assert.deepEqual(board.map((group) => [group.key, group.count]), [['TODO', 5], ['IN_PROGRESS', 0], ['IN_REVIEW', 0], ['COMPLETED', 1]]);
    const first = (await t.call('ov-mem', 'GET', `${ws}/tasks/overview/group?today=${today}&weekEnd=${weekEnd}&board=true&group=TODO&limit=2`)).body.items.map((item) => item.title);
    const next = (await t.call('ov-mem', 'GET', `${ws}/tasks/overview/group?today=${today}&weekEnd=${weekEnd}&board=true&group=TODO&limit=2&skip=2`)).body.items.map((item) => item.title);
    assert.equal(first.length, 2); assert.equal(next.length, 2);
    assert.equal(new Set([...first, ...next]).size, 4, 'pages do not overlap');
    assert.deepEqual(first, ['Overdue brief', 'Today call'], 'by due day, then most urgent');
    const hidden = (await t.call('ov-mem', 'GET', `${ws}/tasks/overview/group?today=${today}&weekEnd=${weekEnd}&groupBy=PROJECT&group=${secret.id}`)).body.items;
    assert.deepEqual(hidden, [], 'a hidden project group stays empty');
  });

  test('the label list used by the project screens no longer counts hidden tasks', async () => {
    const labels = (await t.call('ov-mem', 'GET', `${ws}/tasks/labels`)).body;
    assert.ok(!labels.some((row) => row.label === 'acme'), JSON.stringify(labels));
    assert.ok((await t.call('ov-own', 'GET', `${ws}/tasks/labels`)).body.some((row) => row.label === 'acme'));
  });

  test('analytics totals come from the server and leave out team-only projects for people outside the team', async () => {
    const member = (await t.call('ov-mem', 'GET', `${ws}/analytics`)).body;
    assert.ok(Array.isArray(member.projectTasks), JSON.stringify(member).slice(0, 200));
    assert.deepEqual(member.projectTasks.map((row) => row.projectId), [shared.id]);
    const launch = member.projectTasks[0];
    const startOfToday = new Date(new Date().toISOString().slice(0, 10)).getTime(); // analytics uses the real date
    const overdue = [at('2026-12-01'), at(today)].filter((due) => Date.parse(due) < startOfToday).length;
    assert.deepEqual([launch.total, launch.open, launch.completed, launch.overdue], [3, 2, 1, overdue]);
    assert.equal(member.statusAll.TODO, 5); assert.equal(member.statusAll.COMPLETED, 1);
    const owner = (await t.call('ov-own', 'GET', `${ws}/analytics`)).body;
    assert.equal(owner.statusAll.TODO, 8, 'the owner counts the team-only tasks');
    assert.ok(owner.projectTasks.some((row) => row.projectId === secret.id));
  });

  test('the label counts (SQL) agree with the visibility rule (Prisma) for owner, member, team member and guest', async () => {
    for (const who of ['ov-own', 'ov-mem', 'ov-team', 'ov-gst']) {
      const sql = (await overview(who)).body.labels;
      const prisma = (await t.call(who, 'GET', `${ws}/tasks/labels`)).body;
      assert.deepEqual(sql, prisma, who);
    }
    assert.ok((await overview('ov-team')).body.labels.some((row) => row.label === 'acme'), 'the team sees its own project');
  });

  test('another workspace and bad parameters are refused', async () => {
    assert.equal((await overview('ov-out')).status, 404);
    assert.equal((await t.call('ov-mem', 'GET', `${ws}/tasks/overview`)).status, 400, 'today is required');
    assert.equal((await overview('ov-mem', '&groupBy=OWNER')).status, 400);
    assert.equal((await overview('ov-mem', '&limit=5000')).status, 400);
    assert.equal((await overview('ov-mem', '&projectId=x')).status, 400);
  });
});
