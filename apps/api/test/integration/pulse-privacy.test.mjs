import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

// A Manager outside a team-only project is a "lead", so TEAM and WORKSPACE briefings are open to them. Nothing tied to that project
// (Intake, meetings, follow-ups, blockers, knowledge) may reach them, anywhere in the serialized response or in the facts behind it.
const SECRET = 'ZQXSECRET';
const soon = (days, hour = 10) => new Date(Date.now() + days * 86_400_000 - (Date.now() % 86_400_000) + hour * 3_600_000);

describe('pulse briefings keep team-only project material from a manager outside it', { skip }, () => {
  let t; let W; let PulseService; let memberContext; const U = {};
  const ws = () => `/workspaces/${W.id}`;
  const facts = async (who, scope, period) => {
    const ctx = await memberContext(t.prisma, { issuer: 'https://integration.test', subject: `${who}-${t.run}` }, W.id);
    return JSON.stringify(await t.get(PulseService).facts(ctx, scope, period, null, new Date()));
  };
  before(async () => {
    t = await boot();
    ({ PulseService } = await import('../../dist/pulse/pulse.service.js')); ({ memberContext } = await import('../../dist/auth/member-context.js'));
    for (const name of ['ora', 'mgr', 'ins']) U[name] = await t.user(name);
    W = await t.workspace('ora'); await t.member(W.id, 'mgr', 'MANAGER'); await t.member(W.id, 'ins', 'MANAGER');
    const p = t.prisma; const base = { workspaceId: W.id };
    const secret = await p.project.create({ data: { ...base, createdById: U.ora.id, ownerId: U.ora.id, name: `${SECRET} project`, visibility: 'TEAM' } });
    await p.projectMember.create({ data: { projectId: secret.id, userId: U.ins.id } });
    const open = await p.project.create({ data: { ...base, createdById: U.ora.id, ownerId: U.ora.id, name: 'Open project' } });
    const old = new Date(Date.now() - 3 * 86_400_000);
    await p.captureItem.create({ data: { ...base, channel: 'WEB', title: `${SECRET} intake`, content: 'x', suggestion: {}, projectId: secret.id, createdAt: old } });
    await p.captureItem.create({ data: { ...base, channel: 'WEB', title: 'Open intake', content: 'x', suggestion: {}, createdAt: old } });
    await p.calendarEvent.create({ data: { ...base, projectId: secret.id, type: 'MEETING', title: `${SECRET} meeting`, startsAt: soon(0, 23), endsAt: soon(1, 0) } });
    await p.calendarEvent.create({ data: { ...base, projectId: open.id, type: 'MEETING', title: 'Open meeting', startsAt: soon(0, 23), endsAt: soon(1, 0) } });
    await p.meetingRecord.create({ data: { ...base, projectId: secret.id, title: `${SECRET} record`, createdById: U.ora.id, proposals: [{ state: 'PROPOSED' }] } });
    const hiddenTask = await p.task.create({ data: { ...base, createdById: U.ora.id, projectId: secret.id, title: `${SECRET} blocker`, status: 'TODO' } });
    await p.task.create({ data: { ...base, createdById: U.ora.id, projectId: open.id, assigneeId: U.mgr.id, title: 'Open task', dueAt: soon(0, 12), dependsOn: { connect: { id: hiddenTask.id } } } });
  });
  after(async () => { await t?.close(); });

  for (const scope of ['PERSONAL', 'TEAM', 'WORKSPACE']) {
    for (const period of ['DAILY', 'WEEKLY']) {
      test(`${scope} ${period}: nothing of the team-only project reaches the outside manager`, async () => {
        const r = await t.call('mgr', 'GET', `${ws()}/pulse?scope=${scope}&period=${period}`);
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.ok(!JSON.stringify(r.body).includes(SECRET), `${scope} ${period}: response leaked`);
        assert.ok(!(await facts('mgr', scope, period)).includes(SECRET), `${scope} ${period}: facts leaked`);
      });
    }
  }

  test('positive control: the project member sees the material, and the outside manager still sees the open items', async () => {
    const inside = await facts('ins', 'WORKSPACE', 'WEEKLY');
    for (const title of ['intake', 'meeting', 'record']) assert.ok(inside.includes(`${SECRET} ${title}`), `insider sees ${title}`);
    const outside = await facts('mgr', 'WORKSPACE', 'WEEKLY');
    for (const title of ['Open intake', 'Open meeting', 'Open task']) assert.ok(outside.includes(title), `${title} still shows`);
  });
});
