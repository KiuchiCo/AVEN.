import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

// Agent 3, commercial readiness. Every plan limit, for every self-serve plan, at the real catalog numbers:
// the 402 at the limit, a message naming the plan, nothing created above it; then a downgrade keeps and exports everything.
const GB = 1024 ** 3;
const NAME = { FREE: 'Free', PLUS: 'Plus', PRO: 'Pro', BUSINESS: 'Business' };
const EXPECTED = {
  FREE: { projects: 5, databases: 3, workflows: 3, customAgents: 0, members: 3, aiCredits: 200 },
  PLUS: { projects: 25, databases: 15, workflows: 10, customAgents: 0, members: 3, storageBytes: 5 * GB, aiCredits: 2000 },
  PRO: { projects: null, databases: null, workflows: 50, customAgents: 10, members: 5, storageBytes: 50 * GB, aiCredits: 10000 },
  BUSINESS: { projects: null, databases: null, workflows: 200, customAgents: 20, members: null, storageBytes: 25 * GB, aiCredits: 5000 },
};
const workflow = (name) => ({ name, trigger: { type: 'task_created' }, steps: [{ id: 'a', type: 'update_task', priority: 'HIGH' }] });
const CREATE = {
  projects: (name) => ['POST', '/projects', { name }],
  databases: (name) => ['POST', '/databases', { name }],
  workflows: (name) => ['POST', '/workflows', workflow(name)],
  customAgents: (name) => ['POST', '/ai/agents', { name, description: '', instructions: 'Help.', tools: [] }],
};
const MODEL = { projects: 'project', databases: 'workspaceDatabase', workflows: 'workflow', customAgents: 'aiAgent' };

describe('plan limits for Free, Plus, Pro and Business', { skip }, () => {
  let t; const W = {}; const owner = (plan) => `own${plan}`;
  const ws = (plan) => `/workspaces/${W[plan].id}`;
  const count = (plan, resource) => t.prisma[MODEL[resource]].count({ where: { workspaceId: W[plan].id } });
  const create = (plan, resource, name) => { const [method, path, body] = CREATE[resource](name); return t.call(owner(plan), method, `${ws(plan)}${path}`, body); };
  /** Brings a workspace to `target` items of one kind, by copying a real row, so large limits do not need hundreds of requests. */
  async function fill(plan, resource, target) {
    const have = await count(plan, resource);
    if (have === 0) assert.equal((await create(plan, resource, 'Seed')).status, 201);
    const row = await t.prisma[MODEL[resource]].findFirstOrThrow({ where: { workspaceId: W[plan].id } });
    const need = target - await count(plan, resource);
    if (need > 0) await t.prisma[MODEL[resource]].createMany({ data: Array.from({ length: need }, (_, i) => ({ ...row, id: randomUUID(), name: `Copy ${i}`, ...(resource === 'workflows' ? { webhookTokenHash: null } : {}) })) });
  }

  before(async () => {
    t = await boot();
    for (const plan of Object.keys(NAME)) {
      await t.user(owner(plan)); W[plan] = await t.workspace(owner(plan), plan);
      if (plan !== 'FREE') await t.plan(W[plan].id, plan, plan === 'BUSINESS' ? { seats: 1 } : {});
    }
  });
  after(async () => { await t?.close(); });

  test('the plan catalog the server enforces matches the numbers in the plans file', async () => {
    for (const plan of Object.keys(NAME)) {
      const { body } = await t.call(owner(plan), 'GET', `${ws(plan)}/billing`);
      assert.equal(body.plan.key, plan);
      for (const [key, value] of Object.entries(EXPECTED[plan])) assert.equal(body.limits[key], value, `${plan} ${key}`);
    }
  });

  for (const plan of Object.keys(NAME)) {
    for (const resource of Object.keys(CREATE)) {
      const limit = EXPECTED[plan][resource];
      test(`${NAME[plan]}: ${resource} ${limit === null ? 'are unlimited' : limit === 0 ? 'are not included' : `stop at ${limit}`}`, async () => {
        if (limit === null) { assert.equal((await create(plan, resource, 'Unlimited A')).status, 201); return; }
        if (limit === 0) {
          const refused = await create(plan, resource, 'Nope');
          assert.equal(refused.status, 402); assert.match(refused.body.message, new RegExp(NAME[plan]));
          assert.equal(await count(plan, resource), 0, 'nothing was created');
          return;
        }
        await fill(plan, resource, limit - 1);
        assert.equal((await create(plan, resource, 'The last one')).status, 201);
        assert.equal(await count(plan, resource), limit);
        const over = await create(plan, resource, 'One too many');
        assert.equal(over.status, 402); assert.match(over.body.message, new RegExp(`${NAME[plan]} plan`)); assert.match(over.body.message, /Upgrade/);
        assert.equal(await count(plan, resource), limit, 'nothing above the limit exists');
      });
    }

    test(`${NAME[plan]}: members ${EXPECTED[plan].members === null ? 'are unlimited' : `stop at ${EXPECTED[plan].members}`}, guests never count`, async () => {
      const limit = EXPECTED[plan].members; const invite = (email, role = 'MEMBER') => t.call(owner(plan), 'POST', `${ws(plan)}/members/invitations`, { email, role });
      for (let i = 0; i < (limit === null ? 6 : limit - 1); i += 1) assert.equal((await invite(`m${i}-${plan}-${t.run}@integration.test`)).status, 201, `seat ${i + 2}`);
      const before = await t.prisma.workspaceInvite.count({ where: { workspaceId: W[plan].id } });
      if (limit !== null) {
        const over = await invite(`over-${plan}-${t.run}@integration.test`);
        assert.equal(over.status, 402); assert.match(over.body.message, new RegExp(`${NAME[plan]} plan`));
        assert.equal(await t.prisma.workspaceInvite.count({ where: { workspaceId: W[plan].id } }), before, 'no invitation was created');
      }
      assert.equal((await invite(`guest-${plan}-${t.run}@integration.test`, 'GUEST')).status, 201, 'guests are free');
    });

    test(`${NAME[plan]}: storage is a 402 naming the plan once the quota is used, and nothing more is stored`, async () => {
      const { body } = await t.call(owner(plan), 'GET', `${ws(plan)}/billing`); const quota = body.limits.storageBytes;
      const me = await t.prisma.user.findFirstOrThrow({ where: { email: { contains: `${owner(plan)}-${t.run}` } } });
      const rows = []; let left = quota - 50;
      while (left > 0) { const size = Math.min(left, 1_000_000_000); rows.push({ workspaceId: W[plan].id, createdById: me.id, name: `bulk-${rows.length}.bin`, mimeType: 'application/octet-stream', sizeBytes: size, checksum: 'a'.repeat(64), storageKey: `${W[plan].id}/seed-${rows.length}` }); left -= size; }
      await t.prisma.storedFile.createMany({ data: rows });
      const before = await t.prisma.storedFile.count({ where: { workspaceId: W[plan].id } });
      const over = await t.upload(owner(plan), W[plan].id, Buffer.alloc(100, 1), 'name=over.bin');
      assert.equal(over.status, 402, JSON.stringify(over.body)); assert.match(over.body.message, new RegExp(`${NAME[plan]} plan`));
      assert.equal(await t.prisma.storedFile.count({ where: { workspaceId: W[plan].id } }), before, 'nothing was stored');
    });

    test(`${NAME[plan]}: AI credits are refused with a 402 once the allowance is spent`, async () => {
      const { AiBudgetService } = await import('../../dist/systems/ai-budget.service.js');
      const me = await t.prisma.user.findFirstOrThrow({ where: { email: { contains: `${owner(plan)}-${t.run}` } } });
      const budget = t.get(AiBudgetService); const { body } = await t.call(owner(plan), 'GET', `${ws(plan)}/billing`);
      assert.ok((await budget.budget(W[plan].id, me.id)).workspaceLeft > 0, 'credits remain at first');
      await t.prisma.aiUsage.create({ data: { workspaceId: W[plan].id, userId: me.id, model: 'm', inputTokens: 0, outputTokens: 0, credits: body.limits.aiCredits } });
      await assert.rejects(() => budget.assertCanSpend(W[plan].id, me.id), (error) => error.getStatus() === 402 && /AI credits/.test(error.message));
    });
  }
});

describe('downgrades and cancellation never delete or hide customer data', { skip }, () => {
  let t; let W; let ws;
  const ids = { projects: [], databases: [] };
  before(async () => {
    t = await boot();
    await t.user('boss'); W = await t.workspace('boss', 'Grown'); ws = `/workspaces/${W.id}`;
    await t.plan(W.id, 'BUSINESS', { seats: 2, providerSubscriptionId: `sub_${t.run}`, providerCustomerId: `cus_${t.run}`, provider: 'stripe' });
    for (let i = 0; i < 7; i += 1) ids.projects.push((await t.call('boss', 'POST', `${ws}/projects`, { name: `Project ${i}` })).body.id);
    for (let i = 0; i < 5; i += 1) ids.databases.push((await t.call('boss', 'POST', `${ws}/databases`, { name: `Database ${i}` })).body.id);
    for (let i = 0; i < 5; i += 1) assert.equal((await t.call('boss', 'POST', `${ws}/workflows`, workflow(`Flow ${i}`))).status, 201);
    for (let i = 0; i < 2; i += 1) assert.equal((await t.call('boss', 'POST', `${ws}/ai/agents`, { name: `Agent ${i}`, description: '', instructions: 'Help.', tools: [] })).status, 201);
    for (let i = 0; i < 4; i += 1) { await t.user(`mate${i}`); await t.member(W.id, `mate${i}`, 'MEMBER'); }
    await t.call('boss', 'POST', `${ws}/tasks`, { title: 'Keep me' });
  });
  after(async () => { await t?.close(); });
  const counts = async () => ({ projects: await t.prisma.project.count({ where: { workspaceId: W.id } }), databases: await t.prisma.workspaceDatabase.count({ where: { workspaceId: W.id } }), workflows: await t.prisma.workflow.count({ where: { workspaceId: W.id } }), agents: await t.prisma.aiAgent.count({ where: { workspaceId: W.id } }), members: await t.prisma.workspaceMember.count({ where: { workspaceId: W.id } }), tasks: await t.prisma.task.count({ where: { workspaceId: W.id } }) });

  for (const [how, status] of [['cancelled', 'CANCELED'], ['unpaid after failed retries', 'UNPAID'], ['incomplete', 'INCOMPLETE']]) {
    test(`a subscription that ends as ${how} leaves every item readable, exportable and editable, and blocks only new ones`, async () => {
      await t.plan(W.id, 'BUSINESS', { status: 'ACTIVE' });
      const before = await counts();
      await t.prisma.subscription.update({ where: { workspaceId: W.id }, data: { status } });
      assert.deepEqual(await counts(), before, 'nothing was deleted');
      const billing = (await t.call('boss', 'GET', `${ws}/billing`)).body;
      assert.equal(billing.plan.key, 'FREE'); assert.ok(billing.usage.projects > billing.limits.projects, 'usage is shown above the limit, not trimmed');
      assert.equal((await t.call('boss', 'GET', `${ws}/projects`)).body.length, before.projects, 'every project is still listed');
      assert.equal((await t.call('boss', 'GET', `${ws}/databases`)).body.length, before.databases);
      assert.equal((await t.call('boss', 'GET', `${ws}/workflows`)).body.length, before.workflows);
      assert.equal((await t.call('boss', 'GET', `${ws}/ai/agents`)).status, 200);
      assert.equal((await t.call('boss', 'PATCH', `${ws}/projects/${ids.projects[6]}`, { name: 'Renamed while over the limit' })).status, 200, 'over-limit items stay editable');
      const exported = (await t.call('boss', 'GET', `${ws}/governance/export`)).body;
      assert.equal(exported.projects.length, before.projects); assert.equal(exported.databases.length, before.databases); assert.equal(exported.workflows.length, before.workflows);
      for (const [resource, path, body] of [['projects', '/projects', { name: 'x' }], ['databases', '/databases', { name: 'x' }], ['workflows', '/workflows', workflow('x')]]) {
        const refused = await t.call('boss', 'POST', `${ws}${path}`, body);
        assert.equal(refused.status, 402, resource); assert.match(refused.body.message, /Free plan/);
      }
      assert.equal((await t.call('boss', 'POST', `${ws}/ai/agents`, { name: 'New', description: '', instructions: 'Help.', tools: [] })).status, 402);
      assert.equal((await t.call('boss', 'POST', `${ws}/members/invitations`, { email: `late-${t.run}@integration.test`, role: 'MEMBER' })).status, 402);
      assert.deepEqual(await counts(), before, 'refused creations created nothing');
      assert.equal((await t.call('mate0', 'GET', `${ws}/projects`)).status, 200, 'existing members keep their access');
      assert.equal((await t.call('mate0', 'POST', `${ws}/tasks`, { title: 'Still working' })).status, 201, 'work that is not a plan limit continues');
    });
  }

  test('a failed payment that the provider is still retrying (past due) keeps the paid plan and its access', async () => {
    await t.plan(W.id, 'PRO', { status: 'PAST_DUE' });
    const billing = (await t.call('boss', 'GET', `${ws}/billing`)).body;
    assert.equal(billing.plan.key, 'PRO');
    assert.equal((await t.call('boss', 'POST', `${ws}/ai/agents`, { name: 'During retry', description: '', instructions: 'Help.', tools: [] })).status, 201);
  });

  test('going back to a paid plan makes everything creatable again and loses nothing', async () => {
    const before = await counts();
    await t.plan(W.id, 'BUSINESS', { status: 'ACTIVE' });
    assert.equal((await t.call('boss', 'POST', `${ws}/projects`, { name: 'Back again' })).status, 201);
    assert.equal((await counts()).projects, before.projects + 1);
  });

  test('downgrading from Business to Plus with more storage than the new quota keeps the files and refuses only new uploads', async () => {
    const me = await t.prisma.user.findFirstOrThrow({ where: { email: { contains: `boss-${t.run}` } } });
    await t.prisma.storedFile.createMany({ data: Array.from({ length: 6 }, (_, i) => ({ workspaceId: W.id, createdById: me.id, name: `big-${i}.bin`, mimeType: 'application/octet-stream', sizeBytes: 1_000_000_000, checksum: 'b'.repeat(64), storageKey: `${W.id}/big-${i}` })) });
    await t.plan(W.id, 'PLUS', { status: 'ACTIVE' });
    const files = await t.prisma.storedFile.count({ where: { workspaceId: W.id } });
    const list = await t.call('boss', 'GET', `${ws}/files`);
    assert.equal(list.status, 200);
    const refused = await t.upload('boss', W.id, Buffer.alloc(100, 1), 'name=new.bin');
    assert.equal(refused.status, 402); assert.match(refused.body.message, /Plus plan/);
    assert.equal(await t.prisma.storedFile.count({ where: { workspaceId: W.id } }), files, 'nothing was purged');
  });
});
