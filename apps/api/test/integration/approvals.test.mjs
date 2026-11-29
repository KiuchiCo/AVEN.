import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

// A Gemini-format model stub: each prompt keyword makes it propose one change.
const frame = (chunk) => `data: ${JSON.stringify(chunk)}\r\n\r\n`;
const say = (text) => frame({ candidates: [{ content: { role: 'model', parts: [{ text }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } });
const call = (name, args) => frame({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { id: name, name, args } }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } });

describe('AI action policies, approvals and undo', { skip }, () => {
  let t; let W; let ws; let model; let target; const seen = [];
  before(async () => {
    model = createServer((req, res) => { let raw = ''; req.on('data', (c) => { raw += c; }); req.on('end', () => {
      const body = JSON.parse(raw); seen.push(body);
      const last = body.contents.at(-1).parts;
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      if (last.some((part) => part.functionResponse)) return res.end(say('Proposed.'));
      const text = last.find((part) => part.text)?.text ?? '';
      if (/new task/.test(text)) return res.end(call('create_task', { title: 'Order banners', priority: 'HIGH' }));
      if (/raise it/.test(text)) return res.end(call('update_task', { taskId: target.id, priority: 'URGENT', dueAt: '2031-03-01T12:00:00.000Z' }));
      return res.end(say('Hello.'));
    }); });
    await new Promise((resolve) => model.listen(0, '127.0.0.1', resolve));
    t = await boot({ GOOGLE_AI_API_KEY: 'g-test', AI_BASE_URL: `http://127.0.0.1:${model.address().port}` });
    for (const name of ['owner', 'member', 'guest', 'outsider']) await t.user(name);
    W = await t.workspace('owner'); ws = `/workspaces/${W.id}`;
    await t.plan(W.id, 'ENTERPRISE', { limitsOverride: { aiCredits: 1000 } });
    await t.member(W.id, 'member', 'MEMBER'); await t.member(W.id, 'guest', 'GUEST'); await t.workspace('outsider', 'Other');
    target = (await t.call('member', 'POST', `${ws}/tasks`, { title: 'Print the programme', priority: 'LOW' })).body;
  });
  after(async () => { await t?.close(); await new Promise((resolve) => model.close(resolve)); });

  async function propose(who, text) {
    const id = (await t.call(who, 'POST', `${ws}/ai/conversations`, {})).body.id;
    const response = await fetch(`${t.base}${ws}/ai/conversations/${id}/messages`, { method: 'POST', headers: t.headers(who), body: JSON.stringify({ text }) });
    const raw = await response.text();
    const action = raw.split('\n\n').filter((line) => line.startsWith('data: ')).map((line) => JSON.parse(line.slice(6))).find((event) => event.type === 'action')?.action;
    return { conversationId: id, action };
  }
  const decide = (who, p, body) => t.call(who, 'POST', `${ws}/ai/conversations/${p.conversationId}/actions/${p.action.id}`, body);

  test('a proposal is recorded with its exact before and after; approving with edits applies the edited change and records who approved it', async () => {
    const p = await propose('member', 'raise it please');
    const record = await t.prisma.actionRecord.findUniqueOrThrow({ where: { id: p.action.id } });
    assert.equal(record.status, 'PROPOSED'); assert.deepEqual(record.before, { priority: 'LOW', dueAt: null }); assert.deepEqual(record.after, { priority: 'URGENT', dueAt: '2031-03-01T12:00:00.000Z' });
    assert.equal((await t.call('member', 'GET', `${ws}/approvals?status=pending`)).body[0].id, p.action.id);
    assert.equal((await decide('member', p, { decision: 'confirm', input: { taskId: 'x' } })).status, 400, 'the target cannot be swapped');
    assert.equal((await decide('member', p, { decision: 'confirm', input: { priority: 'HIGH' } })).status, 201);
    const task = await t.prisma.task.findUniqueOrThrow({ where: { id: target.id } });
    assert.deepEqual([task.priority, task.dueAt?.toISOString()], ['HIGH', '2031-03-01T12:00:00.000Z']);
    const applied = await t.prisma.actionRecord.findUniqueOrThrow({ where: { id: p.action.id } });
    assert.equal(applied.status, 'APPLIED'); assert.deepEqual(applied.after, { priority: 'HIGH', dueAt: '2031-03-01T12:00:00.000Z' }); assert.ok(applied.decidedById);
    assert.ok(await t.prisma.workspaceActivity.findFirst({ where: { workspaceId: W.id, entityType: 'AI_ACTION', entityId: p.action.id } }));
  });

  test('undo reverses exactly that change, once, and refuses when someone edited it since', async () => {
    const [done] = (await t.call('member', 'GET', `${ws}/approvals`)).body; assert.equal(done.canUndo, true);
    assert.equal((await t.call('guest', 'POST', `${ws}/approvals/${done.id}/undo`)).status, 403);
    assert.equal((await t.call('member', 'POST', `${ws}/approvals/${done.id}/undo`)).status, 201);
    const task = await t.prisma.task.findUniqueOrThrow({ where: { id: target.id } });
    assert.deepEqual([task.priority, task.dueAt], ['LOW', null]);
    assert.equal((await t.call('member', 'POST', `${ws}/approvals/${done.id}/undo`)).status, 409, 'undone once');
    const made = await propose('member', 'a new task please');
    assert.equal((await decide('member', made, { decision: 'confirm' })).status, 201);
    const created = await t.prisma.actionRecord.findUniqueOrThrow({ where: { id: made.action.id } });
    await new Promise((resolve) => setTimeout(resolve, 5_200));
    await t.call('member', 'PATCH', `${ws}/tasks/${created.targetId}`, { title: 'Order banners and flags' });
    assert.equal((await t.call('member', 'POST', `${ws}/approvals/${made.action.id}/undo`)).status, 409, 'a task edited after it was created is never deleted by undo');
    assert.ok(await t.prisma.task.findUnique({ where: { id: created.targetId } }));
  });

  test('a proposal for a task that changed after it was proposed cannot be applied', async () => {
    const p = await propose('member', 'raise it again');
    await t.call('owner', 'PATCH', `${ws}/tasks/${target.id}`, { priority: 'MEDIUM' });
    const response = await decide('member', p, { decision: 'confirm' });
    assert.equal(response.status, 409); assert.match(response.body.message, /changed after this was proposed/);
    assert.equal((await t.prisma.task.findUniqueOrThrow({ where: { id: target.id } })).priority, 'MEDIUM');
    assert.equal((await decide('member', p, { decision: 'decline' })).status, 201);
    assert.equal((await t.prisma.actionRecord.findUniqueOrThrow({ where: { id: p.action.id } })).status, 'REJECTED');
  });

  test('defer keeps a proposal waiting; only its own person can defer or approve it', async () => {
    const p = await propose('member', 'a new task please');
    assert.equal((await t.call('owner', 'POST', `${ws}/approvals/${p.action.id}/defer`)).status, 403);
    assert.equal((await t.call('member', 'POST', `${ws}/approvals/${p.action.id}/defer`)).status, 201);
    const pending = (await t.call('member', 'GET', `${ws}/approvals?status=pending`)).body;
    assert.equal(pending.find((row) => row.id === p.action.id).status, 'DEFERRED');
    assert.equal((await decide('owner', p, { decision: 'confirm' })).status, 404, 'the owner cannot approve someone else’s proposal');
    assert.ok((await t.call('owner', 'GET', `${ws}/approvals?status=pending`)).body.some((row) => row.id === p.action.id), 'but owners see it');
    assert.ok(!(await t.call('guest', 'GET', `${ws}/approvals?status=pending`)).body.length, 'guests see only their own');
    assert.equal((await t.call('outsider', 'GET', `${ws}/approvals`)).status, 404);
  });

  test('the policy is owner/admin only, narrows the tools the model gets, and is re-checked at approval', async () => {
    assert.equal((await t.call('member', 'PUT', `${ws}/ai-policy`, { allowProposals: false })).status, 403);
    assert.equal((await t.call('owner', 'PUT', `${ws}/ai-policy`, { allowProposals: 'no' })).status, 400);
    const waiting = await propose('member', 'a new task please');
    const policy = (await t.call('owner', 'PUT', `${ws}/ai-policy`, { allowProposals: false })).body;
    assert.equal(policy.allowProposals, false); assert.equal(policy.canEdit, true);
    assert.equal((await decide('member', waiting, { decision: 'confirm' })).status, 403, 'a waiting proposal cannot be applied once the policy forbids it');
    seen.length = 0;
    const blocked = await propose('member', 'a new task please');
    assert.ok(!blocked.action, 'no proposal was made');
    const offered = seen[0].tools?.[0]?.functionDeclarations?.map((tool) => tool.name) ?? [];
    assert.ok(!offered.includes('create_task') && offered.includes('list_tasks'), `tools offered: ${offered}`);
    await t.call('owner', 'PUT', `${ws}/ai-policy`, { allowRead: false, allowProposals: true });
    assert.equal((await t.call('member', 'POST', `${ws}/ai/assist`, { action: 'summarize', text: 'Board minutes: we agreed the budget.' })).status, 403, 'the writing assistant obeys the same switch');
    seen.length = 0; await propose('member', 'hello');
    const readless = seen[0].tools?.[0]?.functionDeclarations?.map((tool) => tool.name) ?? [];
    assert.ok(!readless.includes('list_tasks') && readless.includes('create_task'), `tools offered: ${readless}`);
    assert.ok(await t.prisma.workspaceActivity.findFirst({ where: { workspaceId: W.id, message: { contains: 'AI action policy' } } }));
    await t.call('owner', 'PUT', `${ws}/ai-policy`, { allowRead: true });
  });
});
