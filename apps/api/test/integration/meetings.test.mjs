import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

describe('meeting-to-work', { skip }, () => {
  let t; let ws; let project; let event; let existing;
  before(async () => {
    t = await boot();
    for (const name of ['lead', 'guest', 'outsider']) await t.user(name);
    const W = await t.workspace('lead'); ws = `/workspaces/${W.id}`;
    await t.member(W.id, 'guest', 'GUEST'); await t.workspace('outsider', 'Other');
    project = (await t.call('lead', 'POST', `${ws}/projects`, { name: 'Autumn launch' })).body;
    existing = (await t.call('lead', 'POST', `${ws}/tasks`, { title: 'Prepare the press kit', projectId: project.id, dueAt: '2020-01-01T12:00:00.000Z' })).body;
    event = (await t.call('lead', 'POST', `${ws}/events`, { title: 'Launch review', startsAt: '2031-03-03T10:00:00Z', endsAt: '2031-03-03T11:00:00Z', projectId: project.id })).body;
    await t.call('lead', 'POST', `${ws}/decisions`, { title: 'Customers hear first', links: [{ targetType: 'PROJECT', targetId: project.id }] });
  });
  after(async () => { await t?.close(); });

  test('preparation gathers permitted context and says why each item is there', async () => {
    const prep = await t.call('lead', 'GET', `${ws}/meetings/prep?eventId=${event.id}`);
    assert.equal(prep.status, 200);
    const types = new Set(prep.body.items.map((item) => item.type));
    for (const type of ['TASK', 'DECISION', 'PERSON']) assert.ok(types.has(type), type);
    assert.match(prep.body.items.find((item) => item.id === existing.id).why, /overdue since 2020-01-01/);
    assert.equal((await t.call('outsider', 'GET', `${ws}/meetings/prep?eventId=${event.id}`)).status, 404);
  });

  test('notes become proposals; nothing is created until confirmed; a likely duplicate is shown first; links and provenance are kept', async () => {
    const meeting = (await t.call('lead', 'POST', `${ws}/meetings`, { eventId: event.id, agenda: [{ type: 'TASK', id: existing.id, title: existing.title, href: `/workspace/tasks/${existing.id}`, why: 'Open' }] })).body;
    assert.equal(meeting.title, 'Launch review'); assert.equal(meeting.project.id, project.id); assert.equal(meeting.agenda.length, 1);
    await t.call('lead', 'PATCH', `${ws}/meetings/${meeting.id}`, { notes: 'Action: prepare press kit\nAction: book the photographer by 2031-03-10\nDecision: launch moves to the 24th\nWho owns the FAQ?' });
    const tasksBefore = await t.prisma.task.count({ where: { projectId: project.id } });
    const extracted = (await t.call('lead', 'POST', `${ws}/meetings/${meeting.id}/extract`, {})).body;
    assert.deepEqual(extracted.proposals.map((item) => item.kind), ['ACTION', 'ACTION', 'DECISION', 'QUESTION']);
    assert.equal(await t.prisma.task.count({ where: { projectId: project.id } }), tasksBefore, 'extraction creates nothing');
    const [kit, photo, decision] = extracted.proposals;
    const warned = (await t.call('lead', 'POST', `${ws}/meetings/${meeting.id}/proposals/${kit.id}`, { action: 'confirm' })).body;
    assert.equal(warned.duplicates.candidates[0].id, existing.id); assert.match(warned.duplicates.candidates[0].why, /words match/);
    const linked = (await t.call('lead', 'POST', `${ws}/meetings/${meeting.id}/proposals/${kit.id}`, { action: 'link', taskId: existing.id })).body;
    assert.equal(linked.proposals[0].resultId, existing.id);
    assert.equal(await t.prisma.task.count({ where: { projectId: project.id } }), tasksBefore, 'linking created no duplicate');
    const confirmed = (await t.call('lead', 'POST', `${ws}/meetings/${meeting.id}/proposals/${photo.id}`, { action: 'confirm', title: 'Book the launch photographer' })).body;
    const task = await t.prisma.task.findUnique({ where: { id: confirmed.proposals[1].resultId } });
    assert.equal(task.title, 'Book the launch photographer'); assert.equal(task.sourceType, 'MEETING'); assert.equal(task.sourceId, meeting.id); assert.equal(task.projectId, project.id);
    assert.equal(task.dueAt.toISOString(), '2031-03-10T12:00:00.000Z');
    const decided = (await t.call('lead', 'POST', `${ws}/meetings/${meeting.id}/proposals/${decision.id}`, { action: 'confirm' })).body;
    const record = (await t.call('lead', 'GET', `${ws}/decisions/${decided.proposals[2].resultId}`)).body;
    assert.equal(record.source.href, `/workspace/meetings/${meeting.id}`);
    assert.ok(record.links.some((link) => link.target.id === event.id) && record.links.some((link) => link.target.id === project.id));
    assert.equal((await t.call('lead', 'POST', `${ws}/meetings/${meeting.id}/proposals/${decision.id}`, { action: 'confirm' })).status, 409, 'reviewed once only');
  });

  test('guests can read meetings but not change them; the next preparation shows the open question', async () => {
    const [meeting] = (await t.call('lead', 'GET', `${ws}/meetings`)).body;
    assert.equal((await t.call('guest', 'GET', `${ws}/meetings/${meeting.id}`)).status, 200);
    assert.equal((await t.call('guest', 'PATCH', `${ws}/meetings/${meeting.id}`, { notes: 'x' })).status, 403);
    const prep = (await t.call('lead', 'GET', `${ws}/meetings/prep?eventId=${event.id}`)).body;
    assert.ok(prep.items.some((item) => item.type === 'QUESTION' && /FAQ/.test(item.title)));
  });
});
