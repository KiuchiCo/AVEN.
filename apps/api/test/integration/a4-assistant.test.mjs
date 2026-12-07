import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

// The assistant's tools, citations and error paths, driven through the service with a stub model (no provider, no network).
const usage = { type: 'usage', inputTokens: 400, outputTokens: 40 };

describe('assistant: permission-aware tools, citations and error paths (stub model)', { skip, timeout: 90_000 }, () => {
  let t; let W; let ws; let ai; let LlmError; let who; const calls = [];
  const identity = (name) => ({ issuer: 'https://integration.test', subject: `${name}-${t.run}` });
  before(async () => {
    t = await boot({ AI_PROVIDER: 'anthropic' });
    for (const name of ['lead', 'mgr', 'gst']) await t.user(name);
    W = await t.workspace('lead'); ws = `/workspaces/${W.id}`; await t.plan(W.id, 'PRO');
    await t.member(W.id, 'mgr', 'MANAGER'); await t.member(W.id, 'gst', 'GUEST');
    const { AiService } = await import('../../dist/ai/ai.service.js'); ({ LlmError } = await import('../../dist/ai/llm.js'));
    ai = t.get(AiService); who = { lead: identity('lead'), mgr: identity('mgr'), gst: identity('gst') };
    await t.call('lead', 'POST', `${ws}/projects`, { name: 'Visible plan' });
    const secret = (await t.call('lead', 'POST', `${ws}/projects`, { name: 'Secret roadmap', visibility: 'TEAM' })).body;
    await t.call('lead', 'POST', `${ws}/tasks`, { title: 'Secret roadmap task', projectId: secret.id });
    await t.call('lead', 'POST', `${ws}/tasks`, { title: 'Roadmap public task' });
  });
  after(async () => { if (t) ai.provider = null; await t?.close(); });
  /** Sends one message and returns what the member would see. */
  const say = async (name, text, signal = new AbortController().signal) => {
    const conversation = await ai.create(who[name], W.id, {});
    const go = await ai.prepare(who[name], W.id, conversation.id, { text });
    const events = [];
    try { await go((event) => events.push(event), signal); return { events, conversation, error: null }; } catch (error) { return { events, conversation, error }; }
  };
  const answer = (events) => events.filter((e) => e.type === 'delta').map((e) => e.text).join('');

  test('search results and citations only ever contain what the asker may see', async () => {
    let round = 0; calls.length = 0;
    ai.provider = { name: 's', model: 'm', async *stream(request) {
      calls.push(request);
      const result = request.messages.at(-1).content.find((b) => b.type === 'tool_result');
      if (!result) { yield { type: 'tool_use', id: 'q1', name: 'search_workspace', input: { query: 'roadmap' } }; yield usage; return; }
      round += 1; yield { type: 'text', text: `Found: ${JSON.parse(result.content).map((r) => r.title).join(', ')}` }; yield usage;
    } };
    const manager = await say('mgr', 'what do we have on the roadmap?');
    assert.equal(manager.error, null);
    const seenByModel = JSON.stringify(calls.map((c) => c.messages));
    assert.ok(seenByModel.includes('Roadmap public task'), 'visible work is found');
    assert.ok(!seenByModel.includes('Secret roadmap'), 'a team-only project is invisible to the model asked by an outsider');
    assert.ok(!JSON.stringify(manager.events).includes('Secret roadmap'));
    const lead = await say('lead', 'what do we have on the roadmap?');
    assert.ok(JSON.stringify(lead.events).includes('Secret roadmap'), 'the project’s owner sees it');
    assert.ok(lead.events.some((e) => e.type === 'citations' && e.sources.some((s) => /roadmap/i.test(s.title))), 'sources named in the answer are cited');
    assert.ok(round >= 2);
  });

  test('a provider error is told plainly, costs nothing, and the run is recorded as failed', async () => {
    const before = await t.prisma.aiUsage.aggregate({ where: { workspaceId: W.id, status: 'SETTLED' }, _sum: { credits: true } });
    for (const kind of ['rate_limit', 'overloaded', 'network', 'auth', 'request']) {
      ai.provider = { name: 's', model: 'm', async *stream() { throw new LlmError(`provider ${kind}`, kind); } };
      const result = await say('lead', `hello ${kind}`);
      assert.ok(result.error instanceof LlmError, kind); assert.equal(result.error.kind, kind);
      assert.ok(!answer(result.events));
    }
    const after = await t.prisma.aiUsage.aggregate({ where: { workspaceId: W.id, status: 'SETTLED' }, _sum: { credits: true } });
    assert.equal(after._sum.credits ?? 0, before._sum.credits ?? 0, 'no credit for answers that never came');
    assert.equal(await t.prisma.aiUsage.count({ where: { workspaceId: W.id, status: 'RESERVED' } }), 0, 'no hold left behind');
    const failed = await t.prisma.agentRun.count({ where: { workspaceId: W.id, kind: 'CHAT', status: 'FAILED' } });
    assert.ok(failed >= 5);
  });

  test('an empty answer is stored and said plainly instead of being blank; a message is never lost', async () => {
    ai.provider = { name: 's', model: 'm', async *stream() { yield usage; } };
    const result = await say('lead', 'say nothing');
    assert.equal(result.error, null);
    const messages = await t.prisma.aiMessage.findMany({ where: { conversationId: result.conversation.id }, orderBy: { createdAt: 'asc' } });
    assert.deepEqual(messages.map((m) => m.role), ['user', 'assistant']);
    assert.equal(messages[1].content[0].text, '(No answer was returned.)');
    assert.ok(result.events.some((e) => e.type === 'done'));
  });

  test('a stopped or timed-out answer keeps and charges what was written, and the run is cancelled', async () => {
    const controller = new AbortController();
    ai.provider = { name: 's', model: 'm', async *stream(request) {
      yield { type: 'text', text: 'Part one of the answer. '.repeat(20) };
      controller.abort();
      if (request.signal.aborted) throw new LlmError('aborted', 'unknown');
      await new Promise((_, reject) => request.signal.addEventListener('abort', () => reject(new LlmError('aborted', 'unknown')), { once: true }));
    } };
    const result = await say('lead', 'a long answer please', controller.signal);
    assert.equal(result.error, null, 'a cancelled answer is not an error');
    const stored = await t.prisma.aiMessage.findFirst({ where: { conversationId: result.conversation.id, role: 'assistant' } });
    assert.match(stored.content[0].text, /Part one/);
    const run = await t.prisma.agentRun.findFirst({ where: { workspaceId: W.id, kind: 'CHAT', title: { startsWith: 'a long answer' } } });
    assert.equal(run.status, 'CANCELLED'); assert.ok(run.creditsUsed >= 1);
  });

  test('guests get no change tools; workspace policy removes read and change tools from what the model is offered', async () => {
    const offered = [];
    ai.provider = { name: 's', model: 'm', async *stream(request) { offered.push(request.tools.map((tool) => tool.name)); yield { type: 'text', text: 'ok' }; yield usage; } };
    await say('gst', 'hi');
    assert.ok(offered.at(-1).length > 0 && !offered.at(-1).some((name) => ['create_task', 'update_task', 'create_document', 'create_event'].includes(name)));
    await say('lead', 'hi'); assert.ok(offered.at(-1).includes('create_task'));
    assert.equal((await t.call('lead', 'PUT', `${ws}/ai-policy`, { allowProposals: false })).status, 200);
    try { await say('lead', 'hi again'); assert.ok(!offered.at(-1).includes('create_task'), 'proposals switched off'); } finally { await t.call('lead', 'PUT', `${ws}/ai-policy`, { allowProposals: true }); }
    assert.equal((await t.call('lead', 'PUT', `${ws}/ai-policy`, { allowRead: false })).status, 200);
    try { await say('lead', 'hi once more'); assert.ok(!offered.at(-1).includes('search_workspace') && !offered.at(-1).includes('list_tasks'), 'reading switched off'); } finally { await t.call('lead', 'PUT', `${ws}/ai-policy`, { allowRead: true }); }
  });

  test('history: a person who lost access to a project no longer sees its titles in old citations or old proposals, and nobody reads another person’s conversation', async () => {
    const secret = await t.prisma.project.findFirstOrThrow({ where: { workspaceId: W.id, name: 'Secret roadmap' }, select: { id: true } });
    const task = await t.prisma.task.findFirstOrThrow({ where: { projectId: secret.id }, select: { id: true } });
    const conversation = await ai.create(who.mgr, W.id, {});
    const seen = { id: 'x1', type: 'text', text: 'Earlier you could open Secret roadmap.' };
    await t.prisma.aiMessage.create({ data: { conversationId: conversation.id, role: 'assistant', kind: 'text', content: [seen],
      citations: [{ type: 'project', id: secret.id, title: 'Secret roadmap', href: `/workspace/projects/${secret.id}` }, { type: 'task', id: task.id, title: 'Secret roadmap task', href: `/workspace/tasks/${task.id}` }],
      pendingActions: [{ id: 'p1', tool: 'update_task', summary: 'Update “Secret roadmap task”', input: { taskId: task.id }, status: 'pending' }] } });
    const read = await ai.get(who.mgr, W.id, conversation.id);
    const text = JSON.stringify(read);
    assert.ok(!text.includes('Secret roadmap task') && !text.includes(`/workspace/projects/${secret.id}`), 'no hidden title or link in the history');
    const owner = JSON.stringify(await ai.get(who.lead, W.id, (await ai.create(who.lead, W.id, {})).id));
    assert.ok(!owner.includes('Secret'), 'sanity: another conversation is empty');
    await assert.rejects(ai.get(who.lead, W.id, conversation.id), (e) => e.getStatus?.() === 404, 'not even the workspace owner reads another member’s conversation');
    await assert.rejects(ai.remove(who.lead, W.id, conversation.id), (e) => e.getStatus?.() === 404);
  });

  test('no provider: 503 before anything is stored; empty credits: 402 before the model is called', async () => {
    ai.provider = null;
    const none = await say('lead', 'hello').catch((e) => ({ error: e }));
    assert.equal(none.error?.getStatus?.(), 503);
    let called = 0;
    ai.provider = { name: 's', model: 'm', async *stream() { called += 1; yield usage; } };
    await t.prisma.subscription.update({ where: { workspaceId: W.id }, data: { limitsOverride: { aiCredits: 0 } } });
    try { const result = await say('lead', 'hello').catch((e) => ({ error: e })); assert.equal(result.error?.getStatus?.(), 402); assert.equal(called, 0); }
    finally { await t.prisma.subscription.update({ where: { workspaceId: W.id }, data: { limitsOverride: null } }); }
  });
});
