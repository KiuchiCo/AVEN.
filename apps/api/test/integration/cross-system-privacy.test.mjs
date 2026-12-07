import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

// A calendar event imported from someone's own calendar (privateToId set) is theirs alone. The newer systems read events too,
// so each one is checked here: nothing about the event reaches a teammate, not even an administrator, while its owner still sees it.
const soon = (days, hour = 10) => new Date(Date.now() + days * 86_400_000 - (Date.now() % 86_400_000) + hour * 3_600_000);

describe('private calendar events stay private across the intelligence systems', { skip }, () => {
  let t; let W; let project; let hidden; let shared; const U = {};
  const ws = () => `/workspaces/${W.id}`;
  const leaks = (body) => JSON.stringify(body ?? '').includes('Oncology appointment');
  before(async () => {
    t = await boot();
    for (const name of ['ora', 'adm', 'mem']) U[name] = await t.user(name);
    W = await t.workspace('ora'); await t.member(W.id, 'adm', 'ADMINISTRATOR'); await t.member(W.id, 'mem', 'MEMBER');
    project = (await t.call('ora', 'POST', `${ws()}/projects`, { name: 'Launch' })).body;
    hidden = await t.prisma.calendarEvent.create({ data: { workspaceId: W.id, projectId: project.id, title: 'Oncology appointment', startsAt: soon(1), endsAt: soon(1, 11), privateToId: U.ora.id } });
    shared = await t.prisma.calendarEvent.create({ data: { workspaceId: W.id, projectId: project.id, title: 'Launch review', startsAt: soon(2), endsAt: soon(2, 11) } });
  });
  after(async () => { await t?.close(); });

  test('context graph: search, the event itself and its project’s neighbourhood', async () => {
    for (const who of ['adm', 'mem']) {
      assert.ok(!leaks((await t.call(who, 'GET', `${ws()}/graph/search?q=Oncology`)).body), `${who}: search`);
      assert.equal((await t.call(who, 'GET', `${ws()}/graph/nodes/EVENT/${hidden.id}`)).status, 404, `${who}: the node`);
      const around = await t.call(who, 'GET', `${ws()}/graph/nodes/PROJECT/${project.id}`);
      assert.equal(around.status, 200); assert.ok(!leaks(around.body), `${who}: project neighbourhood`);
      assert.ok(JSON.stringify(around.body).includes('Launch review'), 'shared events still show');
    }
    assert.equal((await t.call('ora', 'GET', `${ws()}/graph/nodes/EVENT/${hidden.id}`)).status, 200, 'its owner sees it');
  });

  test('pulse, universal command and the planner', async () => {
    for (const who of ['adm', 'mem']) {
      for (const scope of ['PERSONAL', 'WORKSPACE']) { const r = await t.call(who, 'GET', `${ws()}/pulse?scope=${scope}&period=WEEKLY`); if (r.status === 200) assert.ok(!leaks(r.body), `${who}: pulse ${scope}`); }
      const preview = await t.call(who, 'POST', `${ws()}/command/preview`, { text: 'find Oncology appointment' });
      assert.ok(preview.status < 500, JSON.stringify(preview.body));
      // Step labels repeat the person's own words, so only what the command found is checked: what it matched, its context and its results.
      const found = { entity: preview.body.entity, alternatives: preview.body.alternatives, context: preview.body.context, results: preview.body.steps?.map((step) => step.result) };
      assert.ok(!leaks(found), `${who}: command`);
      const planner = await t.call(who, 'GET', `${ws()}/planner/candidates`);
      if (planner.status === 200) assert.ok(!leaks(planner.body), `${who}: planner`);
    }
  });
});
