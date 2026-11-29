import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

/**
 * Tenant-isolation sweep over EVERY registered route, so new modules are covered without anyone listing them.
 * Alice owns workspace A full of real records; Mallory owns workspace M and is not in A. For each route:
 *  1. Mallory, with her own workspace id and Alice's record ids  → must never succeed (no 2xx).
 *  2. Mallory, with Alice's workspace id and Alice's record ids  → must never succeed (no 2xx).
 * A route that succeeds for her is either an isolation bug or listed below with the reason it is safe.
 */
const safeBecause = new Map([
  // Lists and creates scoped to Mallory's OWN workspace ignore the foreign id in the query/body or reject it; they return her data only.
]);
const randomId = '11111111-1111-4111-8111-111111111111';

describe('security sweep: no route crosses a workspace boundary', { skip }, () => {
  let t; let A; let M; let routes; const ids = {};
  before(async () => {
    t = await boot();
    for (const name of ['alice', 'bob', 'mallory']) await t.user(name);
    A = await t.workspace('alice', 'Alpha'); M = await t.workspace('mallory', 'Mallory');
    await t.member(A.id, 'bob', 'MEMBER');
    const ws = `/workspaces/${A.id}`;
    const made = async (path, body) => { const r = await t.call('alice', 'POST', `${ws}${path}`, body); assert.ok(r.status < 300, `${path}: ${r.status} ${JSON.stringify(r.body)}`); return r.body; };
    ids.project = (await made('/projects', { name: 'Secret project' })).id;
    ids.task = (await made('/tasks', { title: 'Secret task', projectId: ids.project })).id;
    ids.milestone = (await made(`/projects/${ids.project}/milestones`, { title: 'Secret milestone' })).id;
    ids.document = (await made('/documents', { title: 'Secret document', content: '', projectId: ids.project })).id;
    ids.event = (await made('/events', { title: 'Secret event', startsAt: '2031-01-05T10:00:00Z' })).id;
    ids.database = (await made('/databases', { name: 'Secret database' })).id;
    ids.record = (await made(`/databases/${ids.database}/records`, { values: { name: 'Secret record' } })).id;
    ids.knowledge = (await made('/knowledge', { title: 'Secret note', content: 'hidden' })).id;
    ids.workflow = (await made('/workflows', { name: 'Secret workflow', trigger: { type: 'manual' }, steps: [{ id: 's1', type: 'notify', message: 'x', recipients: 'creator' }] })).id;
    ids.file = (await t.upload('alice', A.id, Buffer.from('secret bytes'), 'name=secret.txt', 'text/plain')).body.id;
    ids.conversation = (await made('/ai/conversations', {})).id;
    ids.decision = (await made('/decisions', { title: 'Secret decision', links: [{ targetType: 'TASK', targetId: ids.task, relation: 'DECIDES' }] })).id;
    ids.meeting = (await made('/meetings', { title: 'Secret meeting' })).id;
    ids.capture = (await made('/captures', { content: 'Secret request' })).id;
    ids.space = (await made(`/projects/${ids.project}/client-spaces`, { name: 'Secret space' })).id;
    const channel = await made('/channels', { name: 'secret' }).catch(() => null);
    ids.channel = channel?.id ?? randomId;
    const whiteboard = await made('/whiteboards', { title: 'Secret board' }).catch(() => null);
    ids.whiteboard = whiteboard?.id ?? randomId;
    ids.synced = randomUUID(); // fresh each run: an id already used in another workspace is (correctly) refused
    assert.equal((await t.call('alice', 'PUT', `${ws}/synced-blocks/${ids.synced}`, { text: 'Secret shared text' })).status, 200);
    const bob = await t.prisma.user.findFirstOrThrow({ where: { email: { contains: `bob-${t.run}` } } });
    ids.member = bob.id;
    const decision = await t.prisma.decisionLink.findFirst({ where: { decisionId: ids.decision } });
    ids.link = decision?.id ?? randomId;
    const stack = t.app.getHttpAdapter().getInstance().router.stack;
    routes = stack.filter((layer) => layer.route).flatMap((layer) => Object.keys(layer.route.methods).map((method) => ({ method: method.toUpperCase(), path: layer.route.path })))
      .filter((route) => route.path.includes(':workspaceId') && !route.path.includes(':token'));
  });
  after(async () => { await t?.close(); });

  /** The real record id for a parameter, chosen by the path segment in front of it (":itemId" after "/knowledge" is a knowledge item). */
  function idFor(path, param) {
    const before = path.slice(0, path.indexOf(`:${param}`)).split('/').filter(Boolean).at(-1) ?? '';
    const bySegment = { projects: ids.project, tasks: ids.task, milestones: ids.milestone, documents: ids.document, events: ids.event, databases: ids.database, records: ids.record, knowledge: ids.knowledge, workflows: ids.workflow, files: ids.file, conversations: ids.conversation, decisions: ids.decision, meetings: ids.meeting, captures: ids.capture, 'client-spaces': ids.space, channels: ids.channel, whiteboards: ids.whiteboard, members: ids.member, links: ids.link, 'synced-blocks': ids.synced };
    return bySegment[before] ?? { projectId: ids.project, taskId: ids.task, documentId: ids.document, databaseId: ids.database, fileId: ids.file, decisionId: ids.decision, meetingId: ids.meeting, spaceId: ids.space }[param] ?? randomId;
  }
  const body = { title: 'pwned', name: 'pwned', content: 'pwned', text: 'pwned', body: 'pwned', decision: 'decline', items: [], email: 'x@example.test', values: {}, priority: 'LOW', status: 'TODO', as: 'DISMISS', action: 'dismiss', notes: 'pwned' };

  async function sweep(workspaceId) {
    const leaks = [];
    for (const { method, path } of routes) {
      const url = path.replace(/:([A-Za-z]+)/g, (_, param) => (param === 'workspaceId' ? workspaceId : idFor(path, param)));
      if (!/:[A-Za-z]/.test(path.replace(':workspaceId', ''))) continue; // routes with no record id are covered by the membership check below
      const response = await fetch(`${t.base.replace('/api/v1', '')}${url}`, { method, headers: t.headers('mallory'), body: ['GET', 'HEAD', 'DELETE'].includes(method) ? undefined : JSON.stringify(body) });
      if (response.status < 300 && !safeBecause.has(`${method} ${path}`)) leaks.push(`${method} ${path} -> ${response.status}`);
    }
    return leaks;
  }

  test('the route list was found', () => assert.ok(routes.length > 150, `found ${routes.length} routes`));

  test('another workspace’s record ids never work from inside your own workspace', async () => {
    assert.deepEqual(await sweep(M.id), []);
  });

  test('a non-member gets nothing from any route of a workspace, with or without record ids', async () => {
    const leaks = [];
    for (const { method, path } of routes) {
      const url = path.replace(/:([A-Za-z]+)/g, (_, param) => (param === 'workspaceId' ? A.id : idFor(path, param)));
      const response = await fetch(`${t.base.replace('/api/v1', '')}${url}`, { method, headers: t.headers('mallory'), body: ['GET', 'HEAD', 'DELETE'].includes(method) ? undefined : JSON.stringify(body) });
      if (response.status < 300) leaks.push(`${method} ${path} -> ${response.status}`);
    }
    assert.deepEqual(leaks, []);
  });

  test('Alice’s records are untouched after the sweep', async () => {
    assert.equal((await t.prisma.task.findUniqueOrThrow({ where: { id: ids.task } })).title, 'Secret task');
    assert.equal((await t.prisma.project.findUniqueOrThrow({ where: { id: ids.project } })).name, 'Secret project');
    assert.equal((await t.prisma.document.findUniqueOrThrow({ where: { id: ids.document } })).title, 'Secret document');
    assert.equal((await t.prisma.decision.findUniqueOrThrow({ where: { id: ids.decision } })).title, 'Secret decision');
    assert.equal((await t.prisma.knowledgeItem.findUniqueOrThrow({ where: { id: ids.knowledge } })).title, 'Secret note');
    assert.equal((await t.prisma.syncedBlock.findUniqueOrThrow({ where: { id: ids.synced } })).text, 'Secret shared text');
    assert.equal((await t.prisma.captureItem.findUniqueOrThrow({ where: { id: ids.capture } })).status, 'NEW');
    assert.equal(await t.prisma.workspaceActivity.count({ where: { workspaceId: A.id, actorId: (await t.prisma.user.findFirstOrThrow({ where: { email: { contains: `mallory-${t.run}` } } })).id } }), 0);
  });
});
