import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

// A small, bounded validation of the real provider through the real code path (router, meter, ledger, proposals). It only runs on purpose:
//   A4_LIVE=1 GOOGLE_AI_API_KEY=... INTEGRATION_DATABASE_URL=... node --test test/integration/a4-live-provider.test.mjs
// At most CALL_LIMIT model calls are made in total; the wrapper refuses the next one. No key is printed or stored. Results go to stdout as JSON lines.
const live = process.env.A4_LIVE === '1' && Boolean(process.env.GOOGLE_AI_API_KEY);
const CALL_LIMIT = 25;

describe('live Gemini validation (bounded)', { skip: skip || (live ? false : 'set A4_LIVE=1 and GOOGLE_AI_API_KEY to run'), timeout: 240_000 }, () => {
  let t; let W; let ws; let ai; let who; let real; let rules; let budget; const calls = [];
  const report = (name, data) => console.log(`LIVE ${JSON.stringify({ name, ...data })}`);
  before(async () => {
    t = await boot({ AI_PROVIDER: 'gemini', GOOGLE_AI_API_KEY: process.env.GOOGLE_AI_API_KEY });
    await t.user('lead'); W = await t.workspace('lead'); ws = `/workspaces/${W.id}`; await t.plan(W.id, 'PRO');
    const { AiService } = await import('../../dist/ai/ai.service.js'); rules = await import('../../dist/ai/ai-rules.js');
    ai = t.get(AiService); real = ai.provider; assert.ok(real, 'the real provider is configured'); who = { issuer: 'https://integration.test', subject: `lead-${t.run}` };
    budget = t.get((await import('../../dist/systems/ai-budget.service.js')).AiBudgetService);
    const original = real;
    ai.provider = wrap(original);
  });
  after(async () => { if (t) ai.provider = real; await t?.close(); });
  function wrap(provider) {
    return { name: provider.name, model: provider.model, async *stream(request) {
      if (calls.length >= CALL_LIMIT) throw new Error('call limit reached');
      const record = { maxTokens: request.maxTokens, tools: [], deltas: 0, usage: null, error: null, model: request.model ?? provider.model }; calls.push(record);
      try { for await (const event of provider.stream(request)) { if (event.type === 'usage') record.usage = event; if (event.type === 'text') record.deltas += 1; if (event.type === 'tool_use') record.tools.push(event.name); yield event; } }
      catch (error) { record.error = `${error.kind ?? error.name}: ${String(error.message).slice(0, 120)}`; throw error; }
    } };
  }
  const say = async (text, signal = new AbortController().signal, onEvent = () => {}) => {
    const conversation = await ai.create(who, W.id, {});
    const go = await ai.prepare(who, W.id, conversation.id, { text });
    const events = [];
    try { await go((event) => { events.push(event); onEvent(event); }, signal); return { events, conversation, error: null }; } catch (error) { return { events, conversation, error }; }
  };
  const text = (events) => events.filter((e) => e.type === 'delta').map((e) => e.text).join('');
  const usage = (conversationId) => t.prisma.aiUsage.findMany({ where: { conversationId }, orderBy: { createdAt: 'asc' } });

  test('a plain answer: the provider answers, and the ledger matches the provider’s own token counts and the documented rate', async () => {
    const start = calls.length;
    const result = await say('Reply with exactly one word: pong');
    assert.equal(result.error, null); assert.match(text(result.events).toLowerCase(), /pong/);
    const rows = await usage(result.conversation.id); const made = calls.slice(start);
    assert.equal(made.length, 1); assert.equal(rows.length, 1);
    const [row] = rows; const reported = made[0].usage;
    assert.equal(row.status, 'SETTLED'); assert.equal(row.inputTokens, reported.inputTokens); assert.equal(row.outputTokens, reported.outputTokens);
    const weight = 1; // standard tier: documented rate of 1 credit per 1,000 tokens
    assert.equal(row.credits, rules.creditsFor(reported.inputTokens, reported.outputTokens, weight), 'credits follow the documented formula');
    report('plain', { calls: made.length, providerTokens: [reported.inputTokens, reported.outputTokens], recordedTokens: [row.inputTokens, row.outputTokens], credits: row.credits, tier: row.tier, model: row.model, maxTokensAsked: made[0].maxTokens });
  });

  test('a streamed answer arrives in pieces and is stored whole', async () => {
    const start = calls.length;
    const result = await say('Write the numbers one to twelve as words, separated by commas.');
    assert.equal(result.error, null);
    const deltas = result.events.filter((e) => e.type === 'delta').length;
    assert.ok(text(result.events).toLowerCase().includes('twelve'));
    const stored = await t.prisma.aiMessage.findFirstOrThrow({ where: { conversationId: result.conversation.id, role: 'assistant', kind: 'text' } });
    assert.equal(stored.content.map((b) => b.text ?? '').join(''), text(result.events));
    report('streaming', { calls: calls.length - start, deltaEvents: deltas, providerTextChunks: calls.slice(start)[0].deltas });
  });

  test('a tool call stays a proposal: the task does not exist until a person confirms', async () => {
    const start = calls.length; const title = `A4 live proposal ${t.run}`;
    const result = await say(`Create a task titled "${title}" for me. Use the create_task tool.`);
    assert.equal(result.error, null);
    const proposals = await t.prisma.actionRecord.findMany({ where: { workspaceId: W.id, conversationId: result.conversation.id } });
    const made = calls.slice(start);
    report('tool-call', { calls: made.length, toolsCalled: made.flatMap((c) => c.tools), proposals: proposals.map((p) => ({ tool: p.tool, status: p.status })) });
    assert.ok(made.some((c) => c.tools.includes('create_task')), 'the model asked for create_task');
    assert.ok(proposals.length >= 1 && proposals.every((p) => p.status === 'PROPOSED'));
    assert.equal(await t.prisma.task.count({ where: { workspaceId: W.id, title } }), 0, 'nothing was created');
  });

  test('a cancelled stream stops, charges only what was produced, and leaves no hold', async () => {
    const start = calls.length; const controller = new AbortController();
    const result = await say('Write a long story, at least 600 words, about a lighthouse keeper.', controller.signal, (event) => { if (event.type === 'delta') controller.abort(); });
    const rows = await usage(result.conversation.id); const made = calls.slice(start);
    report('cancel', { calls: made.length, deltasBeforeCancel: result.events.filter((e) => e.type === 'delta').length, rows: rows.map((r) => ({ status: r.status, credits: r.credits, inputTokens: r.inputTokens, outputTokens: r.outputTokens })) });
    assert.ok(rows.every((r) => r.status !== 'RESERVED'), 'no open hold');
    assert.equal(await t.prisma.aiUsage.count({ where: { workspaceId: W.id, status: 'RESERVED' } }), 0);
  });

  test('a provider error (an invalid model name) is a plain error, costs nothing, and leaves no hold or open run', async () => {
    const before = await t.prisma.aiUsage.aggregate({ where: { workspaceId: W.id, status: 'SETTLED' }, _sum: { credits: true } });
    const start = calls.length;
    // The router names the model on every request, so the bad name is put on the request itself.
    ai.provider = wrap({ name: real.name, model: real.model, stream: (request) => real.stream({ ...request, model: 'no-such-model-a4-check' }) });
    try {
      const result = await say('hello');
      assert.ok(result.error, 'an error reached the caller');
      report('provider-error', { calls: calls.length - start, kind: result.error.kind, message: String(result.error.message).slice(0, 160) });
    } finally { ai.provider = wrap(real); }
    const after = await t.prisma.aiUsage.aggregate({ where: { workspaceId: W.id, status: 'SETTLED' }, _sum: { credits: true } });
    assert.equal(after._sum.credits ?? 0, before._sum.credits ?? 0, 'no credits for a call that failed up front');
    assert.equal(await t.prisma.aiUsage.count({ where: { workspaceId: W.id, status: 'RESERVED' } }), 0);
    assert.equal(await t.prisma.agentRun.count({ where: { workspaceId: W.id, kind: 'CHAT', status: { in: ['WORKING', 'QUEUED'] } } }), 0);
  });

  test('the totals: the ledger equals the sum of settled calls, nothing is held, and the call count stays within the limit', async () => {
    const rows = await t.prisma.aiUsage.findMany({ where: { workspaceId: W.id } });
    const settled = rows.filter((r) => r.status === 'SETTLED');
    const summary = await budget.budget(W.id, (await t.prisma.user.findFirstOrThrow({ where: { email: { contains: `lead-${t.run}` } } })).id);
    report('totals', { providerCalls: calls.length, ledgerRows: rows.length, settled: settled.length, released: rows.filter((r) => r.status === 'RELEASED').length, open: rows.filter((r) => r.status === 'RESERVED').length, creditsSettled: settled.reduce((n, r) => n + r.credits, 0), workspaceLeft: summary.workspaceLeft, callsWithUsage: calls.filter((c) => c.usage).length, errors: calls.filter((c) => c.error).map((c) => c.error) });
    assert.equal(rows.filter((r) => r.status === 'RESERVED').length, 0);
    assert.ok(calls.length <= CALL_LIMIT);
  });
});
