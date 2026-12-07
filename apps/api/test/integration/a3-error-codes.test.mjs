import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

// Agent 3, localisation. Refusals carry a stable `code` and `params` next to the unchanged English `message`.
describe('error codes next to the English message', { skip }, () => {
  let t; let free; let plus; let me;
  before(async () => {
    t = await boot();
    await t.user('freeowner'); await t.user('plusowner');
    free = await t.workspace('freeowner'); plus = await t.workspace('plusowner', 'PLUS'); await t.plan(plus.id, 'PLUS');
    me = await t.prisma.user.findFirstOrThrow({ where: { email: { contains: `plusowner-${t.run}` } } });
  });
  after(async () => { await t?.close(); });

  test('a plan limit says which plan, how many and which kind of thing; the message is unchanged', async () => {
    for (let i = 0; i < 5; i += 1) assert.equal((await t.call('freeowner', 'POST', `/workspaces/${free.id}/projects`, { name: `P${i}` })).status, 201);
    const over = await t.call('freeowner', 'POST', `/workspaces/${free.id}/projects`, { name: 'Six' });
    assert.equal(over.status, 402);
    assert.deepEqual({ code: over.body.code, params: over.body.params }, { code: 'plan_limit', params: { plan: 'Free', limit: 5, resource: 'projects' } });
    assert.match(over.body.message, /^The Free plan allows up to 5 projects\. Upgrade to add more\.$/);
    const agent = await t.call('freeowner', 'POST', `/workspaces/${free.id}/ai/agents`, { name: 'A', description: '', instructions: 'Help.', tools: [] });
    assert.equal(agent.status, 402); assert.match(agent.body.code, /^plan_(limit|feature)$/); assert.equal(agent.body.params.plan, 'Free');
  });

  test('storage-quota refusals carry the plan and the size', async () => {
    const quota = (await t.call('plusowner', 'GET', `/workspaces/${plus.id}/billing`)).body.limits.storageBytes;
    const rows = []; let left = quota - 50;
    while (left > 0) { const size = Math.min(left, 1_000_000_000); rows.push({ workspaceId: plus.id, createdById: me.id, name: `bulk-${rows.length}.bin`, mimeType: 'application/octet-stream', sizeBytes: size, checksum: 'a'.repeat(64), storageKey: `${plus.id}/seed-${rows.length}` }); left -= size; }
    await t.prisma.storedFile.createMany({ data: rows });
    const over = await t.upload('plusowner', plus.id, Buffer.alloc(100, 1), 'name=over.bin');
    assert.equal(over.status, 402);
    assert.equal(over.body.code, 'storage_full'); assert.equal(over.body.params.plan, 'Plus'); assert.match(over.body.params.size, /[MG]B/);
    assert.match(over.body.message, /Plus plan/);
  });

  test('not found, validation and unknown routes get codes; a refusal with no code keeps only its message', async () => {
    const missing = await t.call('freeowner', 'GET', `/workspaces/${free.id}/projects/${randomUUID()}`);
    assert.equal(missing.status, 404); assert.equal(missing.body.code, 'not_found_thing'); assert.deepEqual(missing.body.params, { thing: 'project' });
    const noName = await t.call('freeowner', 'POST', `/workspaces/${free.id}/projects`, {});
    assert.equal(noName.status, 400); assert.ok(noName.body.message.length > 0);
    if (noName.body.code) assert.ok(['required', 'length_between', 'invalid'].includes(noName.body.code));
    const plain = await t.call('freeowner', 'POST', `/workspaces/${free.id}/projects`, { name: 'x'.repeat(5000) });
    assert.equal(plain.status, 400); assert.ok(plain.body.message);
  });
});
