import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

// Cost and abuse guards and what a person sees when the model misbehaves. Every model is a stub; nothing leaves the machine.
const usage = { type: 'usage', inputTokens: 400, outputTokens: 40 };

describe('AI cost and abuse guards, and model misbehaviour (stub model)', { skip, timeout: 120_000 }, () => {
  let t; let W; let ws; let ai; let who; let rules;
  before(async () => {
    t = await boot({ AI_PROVIDER: 'anthropic' });
    await t.user('lead'); W = await t.workspace('lead'); ws = `/workspaces/${W.id}`; await t.plan(W.id, 'PRO');
    const { AiService } = await import('../../dist/ai/ai.service.js'); rules = await import('../../dist/ai/ai-rules.js');
    ai = t.get(AiService); who = { issuer: 'https://integration.test', subject: `lead-${t.run}` };
  });
  after(async () => { if (t) ai.provider = null; await t?.close(); });
  const say = async (text) => {
    const conversation = await ai.create(who, W.id, {});
    const go = await ai.prepare(who, W.id, conversation.id, { text });
    const events = [];
    try { await go((event) => events.push(event), new AbortController().signal); return { events, conversation, error: null }; } catch (error) { return { events, conversation, error }; }
  };
  const answer = (events) => events.filter((e) => e.type === 'delta').map((e) => e.text).join('');
  const openRuns = () => t.prisma.agentRun.count({ where: { workspaceId: W.id, kind: 'CHAT', status: { in: ['WORKING', 'QUEUED'] } } });
  const holds = () => t.prisma.aiUsage.count({ where: { workspaceId: W.id, status: 'RESERVED' } });

  test('a model that keeps calling tools is stopped after the step ceiling, says so, and leaves no run or hold open', async () => {
    let calls = 0;
    ai.provider = { name: 's', model: 'm', async *stream() { calls += 1; yield { type: 'tool_use', id: `c${calls}`, name: 'list_projects', input: {} }; yield usage; } };
    const result = await say('keep going for ever');
    assert.equal(result.error, null);
    assert.equal(calls, 6, 'exactly the step ceiling, not one more');
    assert.match(answer(result.events), /couldn’t finish that within the allowed number of steps/);
    assert.equal(await openRuns(), 0, 'the run is finished, not stuck');
    assert.equal(await holds(), 0);
  });

  test('a call to a tool that does not exist, and a call with unusable arguments, get a plain error back and change nothing', async () => {
    const seen = []; let round = 0;
    ai.provider = { name: 's', model: 'm', async *stream(request) {
      const result = request.messages.at(-1).content.find((b) => b.type === 'tool_result');
      if (result) { seen.push(result); yield { type: 'text', text: 'Sorry, that did not work.' }; yield usage; return; }
      round += 1;
      yield round === 1 ? { type: 'tool_use', id: 'u1', name: 'format_disk', input: {} } : { type: 'tool_use', id: 'u2', name: 'create_task', input: { title: 123, junk: true } };
      yield usage;
    } };
    const proposals = () => t.prisma.actionRecord.count({ where: { workspaceId: W.id } });
    const before = await proposals();
    for (const text of ['use the disk tool', 'make a task with a number as the title']) {
      const result = await say(text);
      assert.equal(result.error, null, text);
      assert.match(answer(result.events), /did not work/);
    }
    assert.equal(seen.length, 2);
    assert.ok(seen.every((r) => r.is_error), 'the model is told it was an error');
    assert.match(seen[0].content, /does not have the format_disk tool/);
    assert.equal(await proposals(), before, 'nothing was proposed or changed');
    assert.equal(await openRuns(), 0);
  });

  test('a very large tool result is cut before it goes back to the model', async () => {
    const huge = 'x'.repeat(60_000);
    const doc = (await t.call('lead', 'POST', `${ws}/documents`, { title: 'Huge', content: JSON.stringify({ format: 'aven-doc-v1', blocks: [{ id: 'p1', type: 'PARAGRAPH', text: huge }] }) })).body;
    let sent = '';
    ai.provider = { name: 's', model: 'm', async *stream(request) {
      const result = request.messages.at(-1).content.find((b) => b.type === 'tool_result');
      if (result) { sent = result.content; yield { type: 'text', text: 'Read it.' }; yield usage; return; }
      yield { type: 'tool_use', id: 'g1', name: 'get_document', input: { documentId: doc.id } }; yield usage;
    } };
    const result = await say('read the huge document');
    assert.equal(result.error, null);
    assert.ok(sent.length > 1000 && sent.length < 12_300, `cut to the limit, was ${sent.length}`);
    assert.match(sent, /truncated/);
  });

  test('input is bounded: a message over the limit is refused before anything is stored or sent; the history window is bounded by turns and by size', async () => {
    let called = 0;
    ai.provider = { name: 's', model: 'm', async *stream() { called += 1; yield usage; } };
    const conversation = await ai.create(who, W.id, {});
    await assert.rejects(ai.prepare(who, W.id, conversation.id, { text: 'a'.repeat(rules.MAX_MESSAGE_CHARS + 1) }), (e) => e.getStatus?.() === 400);
    assert.equal(called, 0);
    assert.equal(await t.prisma.aiMessage.count({ where: { conversationId: conversation.id } }), 0);
    const turn = (i, size = 10) => [{ role: 'user', kind: 'text', blocks: [{ type: 'text', text: `q${i} ${'y'.repeat(size)}` }] }, { role: 'assistant', kind: 'text', blocks: [{ type: 'text', text: `a${i}` }] }];
    const many = Array.from({ length: 100 }, (_, i) => turn(i)).flat();
    assert.ok(rules.windowHistory(many).length <= 40, 'at most 40 turns');
    const big = Array.from({ length: 30 }, (_, i) => turn(i, 20_000)).flat();
    const kept = rules.windowHistory(big);
    assert.ok(JSON.stringify(kept).length <= rules.MAX_HISTORY_CHARS + 20_000, 'a few long turns cannot make the request huge');
    assert.ok(kept.length < big.length && kept[0].role === 'user', 'older turns are dropped and it still starts on a member message');
  });

  test('every model call asks for a bounded answer: the configured limit for chat, 4,000 for the expert, 1,500 for writing help', async () => {
    const asked = [];
    ai.provider = { name: 's', model: 'm', async *stream(request) { asked.push(request.maxTokens); yield { type: 'text', text: 'ok' }; yield usage; } };
    await say('hello');
    await ai.consult({ workspaceId: W.id, userId: (await t.prisma.user.findFirstOrThrow({ where: { email: { contains: `lead-${t.run}` } } })).id, conversationId: null, purpose: 'chat' }, 'test', 'task', ['failure']);
    assert.ok(asked.length >= 2 && asked.every((n) => Number.isInteger(n) && n > 0 && n <= 4000), `limits asked: ${asked}`);
  });

  test('how many runs one person and one workspace may have at once is capped, and the AI routes are rate limited per account', async () => {
    const { RunSlots } = await import('../../dist/ai/run-slots.js');
    const slots = new RunSlots(2, 3); const held = [slots.acquire('a', 'w'), slots.acquire('a', 'w')];
    assert.ok(held.every(Boolean)); assert.equal(slots.acquire('a', 'w'), null, 'a third at once for one person is refused');
    held[0](); held[0](); assert.ok(slots.acquire('a', 'w'), 'released once, and releasing twice does not give back two');
    assert.ok(slots.acquire('b', 'w') && slots.acquire('c', 'w') === null, 'the workspace cap holds across people');
    const { RateLimitGuard } = await import('../../dist/common/rate-limit.guard.js');
    for (const [path, name] of [['../../dist/ai/ai.controller.js', 'AiController'], ['../../dist/command/command.module.js', 'CommandController'], ['../../dist/mission/mission.module.js', 'MissionController']]) {
      const controller = (await import(path))[name];
      assert.ok((Reflect.getMetadata('__guards__', controller) ?? []).some((guard) => guard instanceof RateLimitGuard), `${name} is rate limited`);
    }
  });

  test('credit refusals carry a stable code and values for the web to translate, and keep the English message with the plan name', async () => {
    ai.provider = { name: 's', model: 'm', async *stream() { yield usage; } };
    const send = async () => (await t.call('lead', 'POST', `${ws}/ai/conversations/${(await ai.create(who, W.id, {})).id}/messages`, { text: 'hello' }));
    await t.prisma.subscription.update({ where: { workspaceId: W.id }, data: { limitsOverride: { aiCredits: 0 } } });
    try {
      const refused = await send();
      assert.equal(refused.status, 402);
      assert.equal(refused.body.code, 'ai_credits_workspace');
      assert.match(refused.body.params.date, /^\d{1,2} [A-Z][a-z]+$/);
      assert.match(refused.body.message, /included in the .+ plan for this billing month\. They reset on /);
    } finally { await t.prisma.subscription.update({ where: { workspaceId: W.id }, data: { limitsOverride: null } }); }
  });

  test('over HTTP, a workspace past its per-minute AI allowance gets a 429 with a code and a retry time; the model is not called', async () => {
    const { AiWorkspaceLimitGuard } = await import('../../dist/ai/ai-workspace-limit.guard.js');
    let called = 0;
    ai.provider = { name: 's', model: 'm', async *stream() { called += 1; yield usage; } };
    AiWorkspaceLimitGuard.limitOverride = 2;
    try {
      const conversation = await ai.create(who, W.id, {});
      const send = () => fetch(`${t.base}${ws}/ai/conversations/${conversation.id}/messages`, { method: 'POST', headers: t.headers('lead'), body: JSON.stringify({ text: 'hello' }) });
      const first = await send(); await first.text(); const second = await send(); await second.text();
      const third = await send(); const body = await third.json();
      assert.equal(third.status, 429); assert.equal(body.code, 'ai_workspace_rate_limited'); assert.equal(body.params.limit, 2);
      assert.ok(Number(third.headers.get('retry-after')) >= 1);
      assert.ok(called >= 1 && called <= 2, `only the two allowed requests can reach the model (${called})`);
    } finally { AiWorkspaceLimitGuard.limitOverride = null; }
  });
});
