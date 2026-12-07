import assert from 'node:assert/strict';
import { createECDH, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';
import { generateVapidKeys } from '../../dist/push/push-crypto.js';

// Agent 3: push respects team-only projects (fake push service, the same scenario as the email test), and the PUSH_DISABLED / EMAIL_DISABLED
// switches really stop the background timers (a runner reads them when it starts).
describe('push visibility and the delivery switches', { skip }, () => {
  let t; let W; let ws; let fake; let received; let push; let emailer; let project; let task; const U = {};
  before(async () => {
    received = [];
    fake = createServer((req, res) => { req.on('data', () => {}); req.on('end', () => { received.push(req.url); res.writeHead(201).end(); }); });
    await new Promise((resolve) => fake.listen(0, '127.0.0.1', resolve));
    const keys = generateVapidKeys();
    t = await boot({ VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey, VAPID_SUBJECT: 'mailto:ops@aven.test', WORKFLOW_ALLOW_PRIVATE_WEBHOOKS: 'true', WEB_ORIGIN: 'https://app.aven.test', EMAIL_API_KEY: 're_test_key', EMAIL_FROM: 'AVEN <hello@aven.test>' });
    for (const name of ['ann', 'bob', 'cat']) U[name] = await t.user(name);
    W = await t.workspace('ann'); ws = `/workspaces/${W.id}`; await t.plan(W.id, 'ENTERPRISE');
    for (const name of ['bob', 'cat']) await t.member(W.id, name, 'MEMBER');
    push = t.get((await import('../../dist/push/push.service.js')).PushService);
    emailer = t.get((await import('../../dist/email/notification-emailer.service.js')).NotificationEmailer);
    // Both people have a device. Cat is on the team of the team-only project; bob is not, but follows one of its tasks.
    for (const [name, path] of [['bob', 'bob'], ['cat', 'cat']]) await t.prisma.pushSubscription.create({ data: { userId: U[name].id, endpoint: `http://127.0.0.1:${fake.address().port}/${path}`, ...(() => { const ua = createECDH('prime256v1'); ua.generateKeys(); return { p256dh: ua.getPublicKey().toString('base64url'), auth: randomBytes(16).toString('base64url') }; })() } });
    project = (await t.call('ann', 'POST', `${ws}/projects`, { name: 'Boards only', visibility: 'TEAM' })).body;
    await t.call('ann', 'POST', `${ws}/projects/${project.id}/team`, { userId: U.cat.id });
    task = (await t.call('ann', 'POST', `${ws}/tasks`, { title: 'Hidden push task', projectId: project.id })).body;
    await t.prisma.taskFollower.createMany({ data: [U.bob, U.cat].map((user) => ({ workspaceId: W.id, taskId: task.id, userId: user.id })) });
  });
  after(async () => { await t?.close(); await new Promise((resolve) => fake.close(resolve)); });

  test('a comment on a team-only task is pushed to the team member, never to a follower outside the team', async () => {
    assert.equal((await t.call('ann', 'POST', `${ws}/tasks/${task.id}/collaboration/comments`, { body: 'Hidden push comment' })).status, 201);
    assert.ok(await t.prisma.activityReceipt.count({ where: { userId: U.bob.id, activity: { entityId: task.id } } }), 'setup: bob has a notification row');
    await push.tick();
    assert.ok(received.some((url) => url === '/cat'), 'the team member is pushed');
    assert.ok(!received.some((url) => url === '/bob'), 'the outsider is not');
    const before = received.length;
    await push.tick();
    assert.equal(received.length, before, 'nothing is pushed twice');
  });

  for (const [label, service, name] of [['push', () => push, 'PUSH_DISABLED'], ['the email summary', () => emailer, 'EMAIL_DISABLED']]) {
    test(`${name}=true stops ${label} from starting its timer; without it, outside tests, it starts`, () => {
      const original = { node: process.env.NODE_ENV, flag: process.env[name] };
      try {
        process.env.NODE_ENV = 'production';
        process.env[name] = 'true'; service().onModuleInit();
        assert.equal(service().timer, undefined, 'disabled: no timer'); service().onModuleDestroy();
        delete process.env[name]; service().onModuleInit();
        assert.ok(service().timer, 'enabled: a timer is running'); service().onModuleDestroy();
        service().timer = undefined;
        process.env.NODE_ENV = 'test'; service().onModuleInit();
        assert.equal(service().timer, undefined, 'tests never start background senders');
      } finally {
        if (original.node === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = original.node;
        if (original.flag === undefined) delete process.env[name]; else process.env[name] = original.flag;
        service().onModuleDestroy();
      }
    });
  }
});
