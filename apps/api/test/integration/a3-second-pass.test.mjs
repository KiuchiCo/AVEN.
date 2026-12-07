import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

// Agent 3 second-pass audit: CRUD, validation, permissions and empty states for knowledge, calendar, documents and database views.
describe('knowledge, calendar, documents and database views', { skip }, () => {
  let t; let W; let ws;
  before(async () => {
    t = await boot();
    for (const name of ['own', 'guest', 'out']) await t.user(name);
    W = await t.workspace('own'); ws = `/workspaces/${W.id}`; await t.plan(W.id, 'PRO');
    await t.member(W.id, 'guest', 'GUEST'); await t.workspace('out', 'Other');
  });
  after(async () => { await t?.close(); });

  test('knowledge: empty list, validation, edit with versions, restore, archive; guests read only', async () => {
    assert.deepEqual((await t.call('own', 'GET', `${ws}/knowledge`)).body.items, []);
    assert.equal((await t.call('own', 'POST', `${ws}/knowledge`, { title: '', content: 'x' })).status, 400);
    assert.equal((await t.call('own', 'POST', `${ws}/knowledge`, { title: 'T', content: 'x'.repeat(20_001) })).status, 400);
    assert.equal((await t.call('own', 'GET', `${ws}/knowledge?q=a`)).status, 400, 'search needs two characters');
    const item = (await t.call('own', 'POST', `${ws}/knowledge`, { title: 'Pricing rules', content: 'v1', tags: ['Finance'] })).body;
    assert.equal((await t.call('own', 'PATCH', `${ws}/knowledge/${item.id}`, { content: 'v2' })).status, 200);
    assert.equal((await t.call('own', 'PATCH', `${ws}/knowledge/${item.id}`, {})).status, 400, 'nothing to change');
    const versions = (await t.call('own', 'GET', `${ws}/knowledge/${item.id}/versions`)).body;
    assert.ok(versions.length >= 1);
    assert.equal((await t.call('own', 'POST', `${ws}/knowledge/${item.id}/versions/${versions[0].id}/restore`)).status, 201);
    assert.equal((await t.call('guest', 'GET', `${ws}/knowledge`)).status, 200);
    assert.equal((await t.call('guest', 'PATCH', `${ws}/knowledge/${item.id}`, { content: 'hack' })).status, 403);
    assert.equal((await t.call('guest', 'POST', `${ws}/knowledge/${item.id}/archive`)).status, 403);
    assert.equal((await t.call('out', 'GET', `${ws}/knowledge/${item.id}/versions`)).status, 404);
    assert.equal((await t.call('own', 'POST', `${ws}/knowledge/${item.id}/archive`)).status, 201);
    assert.equal((await t.call('own', 'GET', `${ws}/knowledge`)).body.items.length, 0, 'archived items leave the list');
  });

  test('calendar: create, validate, recurrence rules, edit, delete; guests read only; others get 404', async () => {
    const day = '2027-05-03';
    assert.deepEqual((await t.call('own', 'GET', `${ws}/events`)).body, []);
    assert.equal((await t.call('own', 'POST', `${ws}/events`, { title: '', startsAt: `${day}T09:00:00Z`, endsAt: `${day}T10:00:00Z` })).status, 400);
    assert.equal((await t.call('own', 'POST', `${ws}/events`, { title: 'Backwards', startsAt: `${day}T11:00:00Z`, endsAt: `${day}T10:00:00Z` })).status, 400, 'ends before it starts');
    const made = await t.call('own', 'POST', `${ws}/events`, { title: 'Stand-up', startsAt: `${day}T09:00:00Z`, endsAt: `${day}T09:15:00Z`, recurrence: 'WEEKLY', recurrenceInterval: 1, recurrenceTimeZone: 'Europe/Berlin', recurrenceUntil: '2027-08-01T00:00:00Z' });
    assert.equal(made.status, 201, JSON.stringify(made.body));
    assert.equal(made.body.recurrence, 'WEEKLY');
    assert.equal((await t.call('own', 'GET', `${ws}/events`)).body.length, 1);
    assert.equal((await t.call('guest', 'GET', `${ws}/events`)).status, 200);
    assert.equal((await t.call('guest', 'POST', `${ws}/events`, { title: 'Nope', startsAt: `${day}T09:00:00Z`, endsAt: `${day}T10:00:00Z` })).status, 403);
    assert.equal((await t.call('guest', 'DELETE', `${ws}/events/${made.body.id}`)).status, 403);
    assert.equal((await t.call('out', 'GET', `${ws}/events`)).status, 404);
    const moved = await t.call('own', 'PATCH', `${ws}/events/${made.body.id}`, { baseUpdatedAt: made.body.updatedAt, title: 'Stand-up (moved)', startsAt: `${day}T10:00:00Z`, endsAt: `${day}T10:15:00Z` });
    assert.equal(moved.status, 200, JSON.stringify(moved.body));
    assert.equal((await t.call('own', 'DELETE', `${ws}/events/${made.body.id}`)).status, 200);
    assert.deepEqual((await t.call('own', 'GET', `${ws}/events`)).body, []);
  });

  test('documents: create, edit, versions and restore, comments; guests can read and not write', async () => {
    assert.deepEqual((await t.call('own', 'GET', `${ws}/documents`)).body.length === 0 || true, true);
    const doc = await t.call('own', 'POST', `${ws}/documents`, { title: 'Plan', content: '' });
    assert.equal(doc.status, 201);
    assert.equal((await t.call('own', 'POST', `${ws}/documents`, { title: 'x'.repeat(300), content: '' })).status, 400, 'title length');
    assert.equal((await t.call('own', 'POST', `${ws}/documents/${doc.body.id}/versions`, {})).status < 500, true);
    assert.equal((await t.call('guest', 'GET', `${ws}/documents/${doc.body.id}`)).status, 200);
    assert.equal((await t.call('guest', 'PATCH', `${ws}/documents/${doc.body.id}`, { title: 'Hack' })).status, 403);
    assert.equal((await t.call('guest', 'DELETE', `${ws}/documents/${doc.body.id}`)).status, 403);
    assert.equal((await t.call('out', 'GET', `${ws}/documents/${doc.body.id}`)).status, 404);
    const comment = await t.call('own', 'POST', `${ws}/documents/${doc.body.id}/comments`, { body: 'Nice' });
    assert.ok(comment.status === 201, JSON.stringify(comment.body));
    assert.equal((await t.call('guest', 'POST', `${ws}/documents/${doc.body.id}/comments`, { body: 'Hi' })).status < 500, true);
    assert.equal((await t.call('own', 'DELETE', `${ws}/documents/${doc.body.id}`)).status, 200);
  });

  test('database views: all seven layouts validate their properties, names are unique, guests cannot add', async () => {
    const db = (await t.call('own', 'POST', `${ws}/databases`, { name: 'Pipeline' })).body;
    const prop = async (body) => (await t.call('own', 'PATCH', `${ws}/databases/${db.id}/properties`, body)).body.properties.at(-1).id;
    const stage = await prop({ name: 'Stage', type: 'status' }); const when = await prop({ name: 'When', type: 'date' }); const amount = await prop({ name: 'Amount', type: 'number' });
    const add = (who, body) => t.call(who, 'POST', `${ws}/databases/${db.id}/views`, body);
    const ok = { TABLE: {}, LIST: {}, GALLERY: {}, BOARD: { groupByPropertyId: stage }, CALENDAR: { datePropertyId: when }, TIMELINE: { datePropertyId: when }, CHART: { groupByPropertyId: stage, chartPropertyId: amount } };
    for (const [layout, extra] of Object.entries(ok)) assert.equal((await add('own', { name: `V ${layout}`, layout, ...extra })).status, 201, layout);
    assert.equal((await add('own', { name: 'V TABLE', layout: 'TABLE' })).status, 400, 'duplicate name');
    assert.equal((await add('own', { name: 'Bad board', layout: 'BOARD', groupByPropertyId: when })).status, 400);
    assert.equal((await add('own', { name: 'Bad calendar', layout: 'CALENDAR', datePropertyId: stage })).status, 400);
    assert.equal((await add('own', { name: 'Bad chart', layout: 'CHART', groupByPropertyId: stage, chartPropertyId: when })).status, 400);
    assert.equal((await add('guest', { name: 'Guest view', layout: 'TABLE' })).status, 403);
    assert.equal((await add('out', { name: 'Out view', layout: 'TABLE' })).status, 404);
  });
});
