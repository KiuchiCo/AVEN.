import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

// Agent 3: nobody is emailed or pushed about something they cannot open. A person who followed a task and then is outside its team-only project
// (never on the team, or removed from it) must not receive its title or comments by email, push or Inbox; people on the team still do; nothing is sent twice.
describe('notifications respect team-only projects', { skip }, () => {
  let t; let W; let ws; let service; let sent; let emailer; let project; let task; const U = {};
  const minutes = (n) => new Date(Date.now() + n * 60_000);
  const mailsTo = (name) => sent.filter((mail) => mail.to[0] === U[name].email);
  before(async () => {
    sent = [];
    service = createServer((req, res) => { let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => { sent.push(JSON.parse(b)); res.writeHead(200, { 'content-type': 'application/json' }).end('{"id":"m"}'); }); });
    await new Promise((resolve) => service.listen(0, '127.0.0.1', resolve));
    t = await boot({ EMAIL_API_KEY: 're_test_key', EMAIL_FROM: 'AVEN <hello@aven.test>', EMAIL_BASE_URL: `http://127.0.0.1:${service.address().port}`, WEB_ORIGIN: 'https://app.aven.test' });
    for (const name of ['ann', 'bob', 'cat']) U[name] = await t.user(name);
    W = await t.workspace('ann'); ws = `/workspaces/${W.id}`; await t.plan(W.id, 'ENTERPRISE');
    for (const name of ['bob', 'cat']) await t.member(W.id, name, 'MEMBER');
    for (const name of ['bob', 'cat']) await t.call(name, 'PATCH', '/session/me', { emailNotifications: true });
    project = (await t.call('ann', 'POST', `${ws}/projects`, { name: 'Secret launch', visibility: 'TEAM' })).body;
    assert.equal((await t.call('ann', 'POST', `${ws}/projects/${project.id}/team`, { userId: U.cat.id })).status, 201);
    task = (await t.call('ann', 'POST', `${ws}/tasks`, { title: 'Quietly rename the product', projectId: project.id })).body;
    emailer = t.get((await import('../../dist/email/notification-emailer.service.js')).NotificationEmailer);
    // Bob once followed the task (for example before it moved into a team-only project), and cat follows it as a team member.
    await t.prisma.taskFollower.createMany({ data: [U.bob, U.cat].map((user) => ({ workspaceId: W.id, taskId: task.id, userId: user.id })) });
  });
  after(async () => { await t?.close(); await new Promise((resolve) => service.close(resolve)); });

  test('a comment on a team-only task is emailed to the team and never to a follower outside it', async () => {
    assert.equal((await t.call('ann', 'POST', `${ws}/tasks/${task.id}/collaboration/comments`, { body: 'The new name is Falcon' })).status, 201);
    assert.ok(await t.prisma.activityReceipt.count({ where: { userId: U.bob.id, activity: { entityId: task.id } } }), 'setup: bob has a notification row');
    assert.deepEqual((await t.call('bob', 'GET', `${ws}/activity/inbox`)).body.filter((row) => row.entityId === task.id), [], 'the Inbox already hides it');
    const result = await emailer.tick(minutes(6));
    assert.equal(result.emails, 1, 'only the team member is emailed');
    assert.equal(mailsTo('bob').length, 0);
    const [mail] = mailsTo('cat');
    assert.match(mail.text, /Quietly rename the product|Falcon/);
    assert.ok(!JSON.stringify(sent.filter((m) => m.to[0] === U.bob.email)).includes('Falcon'));
  });

  test('de-duplication: ticking again sends nothing, and the hidden notification is marked handled, not retried', async () => {
    assert.deepEqual(await emailer.tick(minutes(12)), { emails: 0, skipped: 0 });
    assert.equal((await t.prisma.activityReceipt.findFirstOrThrow({ where: { userId: U.bob.id, activity: { entityId: task.id } } })).emailedAt !== null, true);
    assert.equal(mailsTo('cat').length, 1);
  });

  test('removing someone from the team stops notifications about its tasks at once', async () => {
    assert.equal((await t.call('ann', 'DELETE', `${ws}/projects/${project.id}/team/${U.cat.id}`)).status, 200);
    assert.equal((await t.call('ann', 'POST', `${ws}/tasks/${task.id}/collaboration/comments`, { body: 'Second note' })).status, 201);
    const before = sent.length;
    await emailer.tick(minutes(20));
    assert.equal(sent.length, before, 'cat is outside the project now, so nothing is sent');
  });
});
