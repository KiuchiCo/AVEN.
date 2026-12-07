import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

// Agent 3: a decision about a team-only project (linked to it or its tasks, or recorded from its meeting) is invisible to people outside the project:
// list, by id, search and insights. People on the team and administrators still see it.
describe('decisions about a team-only project', { skip }, () => {
  let t; let W; let ws; let hidden; let open; let viaMeeting; const U = {};
  const ids = (response) => response.body.map((row) => row.id);
  before(async () => {
    t = await boot();
    for (const name of ['own', 'tm', 'out']) U[name] = await t.user(name);
    W = await t.workspace('own'); ws = `/workspaces/${W.id}`; await t.member(W.id, 'tm', 'MEMBER'); await t.member(W.id, 'out', 'MEMBER');
    const project = (await t.call('own', 'POST', `${ws}/projects`, { name: 'Sealed project', visibility: 'TEAM' })).body;
    await t.call('own', 'POST', `${ws}/projects/${project.id}/team`, { userId: U.tm.id });
    const task = (await t.call('own', 'POST', `${ws}/tasks`, { title: 'Sealed task', projectId: project.id })).body;
    const loose = (await t.call('own', 'POST', `${ws}/tasks`, { title: 'Ordinary task' })).body;
    hidden = [
      (await t.call('own', 'POST', `${ws}/decisions`, { title: 'Sealed decision via task', links: [{ targetType: 'TASK', targetId: task.id, relation: 'IMPLEMENTED_BY' }] })).body,
      (await t.call('own', 'POST', `${ws}/decisions`, { title: 'Sealed decision via project', links: [{ targetType: 'PROJECT', targetId: project.id, relation: 'IMPLEMENTED_BY' }] })).body,
    ];
    const event = (await t.call('own', 'POST', `${ws}/events`, { title: 'Sealed review', startsAt: '2027-05-03T09:00:00Z', endsAt: '2027-05-03T10:00:00Z', projectId: project.id })).body;
    const meeting = (await t.call('own', 'POST', `${ws}/meetings`, { eventId: event.id, agenda: [] })).body;
    await t.prisma.meetingRecord.update({ where: { id: meeting.id }, data: { projectId: project.id } });
    viaMeeting = await t.prisma.decision.create({ data: { workspaceId: W.id, title: 'Sealed decision via meeting', createdById: U.own.id, sourceType: 'MEETING', sourceId: meeting.id } });
    open = (await t.call('own', 'POST', `${ws}/decisions`, { title: 'Ordinary decision', links: [{ targetType: 'TASK', targetId: loose.id, relation: 'IMPLEMENTED_BY' }] })).body;
  });
  after(async () => { await t?.close(); });

  const sealed = () => [...hidden.map((d) => d.id), viaMeeting.id];

  test('the list and search show them to the team and the owner, and not to anyone else', async () => {
    for (const who of ['own', 'tm']) {
      const seen = ids(await t.call(who, 'GET', `${ws}/decisions`));
      assert.deepEqual(sealed().filter((id) => !seen.includes(id)), [], `${who} sees all three`);
      assert.ok((await t.call(who, 'GET', `${ws}/search?q=Sealed decision`)).body.results.length >= 3, `${who} finds them`);
    }
    const list = await t.call('out', 'GET', `${ws}/decisions`);
    assert.ok(ids(list).includes(open.id), `ordinary decisions stay visible: ${JSON.stringify(open).slice(0, 200)} ${JSON.stringify(list.body).slice(0, 300)}`);
    for (const id of sealed()) assert.ok(!ids(list).includes(id), 'hidden from the list');
    const found = (await t.call('out', 'GET', `${ws}/search?q=Sealed decision`)).body.results;
    assert.deepEqual(found, [], 'hidden from search');
    assert.ok((await t.call('out', 'GET', `${ws}/search?q=Ordinary decision`)).body.results.some((row) => row.title === 'Ordinary decision'));
    assert.ok(!JSON.stringify((await t.call('out', 'GET', `${ws}/decisions?q=Sealed`)).body).includes('Sealed'), 'also when searched by name in the list');
  });

  test('by id they are a plain 404 for outsiders (not 403), and insights never mention them', async () => {
    for (const id of sealed()) {
      assert.equal((await t.call('out', 'GET', `${ws}/decisions/${id}`)).status, 404);
      assert.equal((await t.call('tm', 'GET', `${ws}/decisions/${id}`)).status, 200);
    }
    assert.ok(!JSON.stringify((await t.call('out', 'GET', `${ws}/decisions/insights`)).body).includes('Sealed'));
  });
});
