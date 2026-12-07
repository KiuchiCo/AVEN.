import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

// The router, the credit ledger and Opus escalation, against the real app and database. Every model is a stub: no provider is called.
const usage = { type: 'usage', inputTokens: 1500, outputTokens: 200 };
const said = (request) => JSON.stringify(request.messages.at(-1));

describe('AI router: tiers, reservations and escalation on the one credit ledger', { skip }, () => {
  let t; let W; let ws; let budget; let AiService; let TeamRunner; let LlmError; let expertSystem; let builtInTeams;
  const U = {};
  before(async () => {
    t = await boot({ AI_PROVIDER: 'anthropic' });
    for (const name of ['own', 'adm', 'mem']) U[name] = await t.user(name);
    W = await t.workspace('own'); ws = `/workspaces/${W.id}`;
    await t.member(W.id, 'adm', 'ADMINISTRATOR'); await t.member(W.id, 'mem', 'MEMBER');
    await t.plan(W.id, 'PRO');
    ({ AiService } = await import('../../dist/ai/ai.service.js')); ({ TeamRunner } = await import('../../dist/mission/team-runner.service.js'));
    ({ LlmError } = await import('../../dist/ai/llm.js')); ({ expertSystem } = await import('../../dist/ai/router.js'));
    ({ builtInTeams } = await import('../../dist/mission/agent-team-rules.js'));
    budget = t.get((await import('../../dist/systems/ai-budget.service.js')).AiBudgetService);
  });
  after(async () => { if (t) { t.get(AiService).provider = null; t.get(TeamRunner).provider = null; await t.close(); } });
  // Runs are created already claimed and driven with execute(): tick() would claim queued runs belonging to other test files.
  const teamRun = async (request, limits) => {
    const team = builtInTeams.find((item) => item.key === 'builtin:research-brief');
    return t.prisma.agentRun.create({ data: { workspaceId: W.id, userId: U.own.id, kind: 'TEAM', title: 'Research brief', request, plan: { roles: team.roles, steps: [], findings: [] }, status: 'PLANNING', startedAt: new Date(), lockedAt: new Date(), timeoutSeconds: 120, ...limits } });
  };
  const meter = (extra = {}) => ({ workspaceId: W.id, userId: U.own.id, purpose: 'chat', tier: 'standard', ...extra });
  const drain = async (iterable) => { for await (const _ of iterable) void _; };

  test('quality is part of the AI policy: only owners and administrators change it, and only to known values', async () => {
    assert.equal((await t.call('own', 'GET', `${ws}/ai-policy`)).body.quality, 'BALANCED');
    assert.equal((await t.call('mem', 'PUT', `${ws}/ai-policy`, { quality: 'ECONOMY' })).status, 403);
    assert.equal((await t.call('adm', 'PUT', `${ws}/ai-policy`, { quality: 'CHEAPEST' })).status, 400);
    assert.equal((await t.call('adm', 'PUT', `${ws}/ai-policy`, { quality: 'MANUAL', manualTier: 'expert' })).status, 400, 'the expert cannot be pinned');
    const set = await t.call('adm', 'PUT', `${ws}/ai-policy`, { quality: 'MANUAL', manualTier: 'fast' });
    assert.equal(set.status, 200); assert.deepEqual([set.body.quality, set.body.manualTier], ['MANUAL', 'fast']);
    assert.equal((await t.call('own', 'PUT', `${ws}/ai-policy`, { quality: 'BALANCED', manualTier: null })).body.quality, 'BALANCED');
  });

  test('a call reserves first, settles once with the tier’s weight, and costs nothing if nothing came back', async () => {
    const seen = [];
    const stub = { name: 'stub', model: 'stub-1', async *stream(request) { seen.push(request.model); yield { type: 'text', text: 'ok' }; yield usage; } };
    const expert = meter({ tier: 'expert' });
    await drain(budget.metered(stub, { system: 's', messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }], tools: [], maxTokens: 100 }, expert));
    assert.deepEqual(seen, ['claude-opus-5-5'], 'the provider is asked for the tier’s model');
    assert.equal(expert.credits, 4, '1,700 tokens at weight 2');
    const row = await t.prisma.aiUsage.findFirst({ where: { workspaceId: W.id, tier: 'expert' }, orderBy: { createdAt: 'desc' } });
    assert.deepEqual([row.status, row.credits, row.model, row.inputTokens, row.outputTokens], ['SETTLED', 4, 'claude-opus-5-5', 1500, 200]);
    assert.equal(await budget.settle(row.id, 'expert', 99_000, 99_000), 4, 'settling again changes nothing');
    assert.equal((await t.prisma.aiUsage.findUnique({ where: { id: row.id } })).credits, 4);

    const refused = { name: 'stub', model: 'stub-1', async *stream() { throw new LlmError('rejected', 'request'); } };
    const free = meter({ tier: 'fast', reason: 'refused-test' });
    await assert.rejects(drain(budget.metered(refused, { system: 's', messages: [], tools: [], maxTokens: 100 }, free)), LlmError);
    const released = await t.prisma.aiUsage.findUnique({ where: { id: free.id } });
    assert.deepEqual([released.status, released.credits, free.credits, released.failure, released.reason], ['RELEASED', 0, 0, 'request', 'fallback:request']);
    assert.equal(await budget.settle(released.id, 'fast', 5000, 5000), 0, 'a released hold cannot be charged later');

    const silent = { name: 'stub', model: 'stub-1', async *stream() { yield { type: 'text', text: 'x'.repeat(4000) }; } };
    const estimated = meter();
    await drain(budget.metered(silent, { system: 's', messages: [], tools: [], maxTokens: 100 }, estimated));
    assert.ok(estimated.credits >= 1, 'a provider that reports no usage is charged from the text');

    const stale = await t.prisma.aiUsage.create({ data: { workspaceId: W.id, userId: U.own.id, model: 'm', inputTokens: 0, outputTokens: 0, credits: 30, status: 'RESERVED', createdAt: new Date(Date.now() - 11 * 60_000) } });
    assert.ok(await budget.releaseStale() >= 1);
    assert.deepEqual(await t.prisma.aiUsage.findUnique({ where: { id: stale.id }, select: { status: true, credits: true } }), { status: 'RELEASED', credits: 0 });
  });

  test('calls running at once cannot spend past the allowance', async () => {
    const { id: userId } = await t.user('tight'); const tight = await t.workspace('tight', 'Tight');
    await t.plan(tight.id, 'PRO', { limitsOverride: { aiCredits: 6 } });
    const results = await Promise.allSettled(Array.from({ length: 12 }, () => budget.reserve({ workspaceId: tight.id, userId, purpose: 'chat', tier: 'standard' }, 'm', 1)));
    assert.equal(results.filter((result) => result.status === 'fulfilled').length, 6);
    assert.ok(results.filter((result) => result.status === 'rejected').every((result) => result.reason.getStatus() === 402));
    assert.equal((await t.prisma.aiUsage.aggregate({ where: { workspaceId: tight.id }, _sum: { credits: true } }))._sum.credits, 6);
  });

  test('credits count in the billing month; Business pools 5,000 per paid seat', async () => {
    const { id: userId } = await t.user('cyc'); const cyc = await t.workspace('cyc', 'Cycle');
    const now = new Date();
    const periodEnd = new Date(Date.UTC(now.getUTCFullYear() + 1, now.getUTCMonth(), 15, 12));
    await t.plan(cyc.id, 'BUSINESS', { seats: 3, currentPeriodEnd: periodEnd });
    const window = await t.get((await import('../../dist/billing/entitlements.service.js')).EntitlementsService).creditWindow(cyc.id);
    await t.prisma.aiUsage.create({ data: { workspaceId: cyc.id, userId, model: 'm', inputTokens: 0, outputTokens: 0, credits: 70, createdAt: new Date(window.start.getTime() - 1000) } });
    await t.prisma.aiUsage.create({ data: { workspaceId: cyc.id, userId, model: 'm', inputTokens: 0, outputTokens: 0, credits: 5, createdAt: new Date(window.start.getTime() + 1000) } });
    await t.member(cyc.id, 'own', 'MEMBER');
    const status = (await t.call('own', 'GET', `/workspaces/${cyc.id}/ai/status`)).body;
    assert.equal(status.creditsLimit, 15_000);
    assert.equal(status.creditsUsed, 5, 'last billing month’s use is not counted');
    assert.equal(new Date(status.resetsAt).getTime(), window.end.getTime());
    assert.deepEqual([window.start.getUTCDate(), window.start.getUTCHours()], [15, 12], 'the cycle’s day, not the calendar month');
    assert.equal(status.rollover, 0, 'rollover is off');
  });

  test('a team step that keeps failing its check consults Opus once, without tools, and its advice goes into the next attempt', async () => {
    const calls = []; let guided = 0;
    const stub = { name: 'stub', model: 'stub-1', async *stream(request) {
      const prompt = said(request);
      calls.push({ model: request.model, tools: request.tools.length, system: request.system, prompt });
      if (request.system === expertSystem) { yield { type: 'text', text: '1. Answer with the venue notes you found.' }; yield usage; return; }
      if (prompt.includes('Reply with ONLY a JSON list')) { yield { type: 'text', text: '[{"role":"Researcher","instruction":"Look up the venue notes"}]' }; yield usage; return; }
      if (prompt.includes('Look up the venue notes')) {
        if (prompt.includes('Guidance from a senior reviewer') && prompt.includes('Answer with the venue notes')) { guided += 1; yield { type: 'text', text: 'Venue notes: booked for May.' }; }
        yield usage; return; // without the advice: an empty answer
      }
      yield { type: 'text', text: 'Brief: the venue is booked for May.' }; yield usage;
    } };
    t.get(AiService).provider = stub; t.get(TeamRunner).provider = stub;
    const run = await teamRun('Confidential: what do we know about the venue?', { maxRetries: 1, maxSteps: 10, creditBudget: 200 });
    await t.get(TeamRunner).execute(run.id);
    const detail = (await t.call('own', 'GET', `${ws}/mission/runs/${run.id}`)).body;
    assert.equal(detail.status, 'COMPLETED', JSON.stringify(detail.steps.map((step) => step.summary)));
    assert.equal(guided, 1);
    const expert = calls.filter((call) => call.system === expertSystem);
    assert.equal(expert.length, 1); assert.deepEqual([expert[0].model, expert[0].tools], ['claude-opus-5-5', 0]);
    assert.ok(calls.filter((call) => call.system !== expertSystem).every((call) => call.model !== 'claude-opus-5-5'), 'Opus never does the work');
    const rows = await t.prisma.aiUsage.findMany({ where: { runId: run.id } });
    const consult = rows.find((row) => row.tier === 'expert');
    assert.equal(consult.escalation, 'after-3:empty-answer', 'three attempts, even though the team allows one retry'); assert.equal(consult.status, 'SETTLED');
    const attempts = calls.filter((call) => call.prompt.includes('Look up the venue notes') && call.system !== expertSystem && !call.prompt.includes('Reply with ONLY'));
    assert.ok(!attempts[0].prompt.includes('previous attempt') && attempts[1].prompt.includes('previous attempt failed') && attempts[1].prompt.includes('empty-answer'), 'each retry is told what failed');
    assert.match(expert[0].prompt, /Failed attempts[\s\S]*empty-answer[\s\S]*empty-answer[\s\S]*empty-answer/, 'the expert gets every attempt');
    assert.ok(rows.every((row) => row.status === 'SETTLED' && row.attempt >= 1));
    const note = detail.steps.find((step) => step.status === 'ESCALATED');
    assert.ok(note && /expert model was consulted/.test(note.summary));
    assert.ok(!JSON.stringify(rows).includes('Confidential') && !note.summary.includes('Confidential'), 'no prompt text in the ledger or the log');
    assert.equal(detail.creditsUsed, rows.reduce((sum, row) => sum + row.credits, 0), 'the run’s credits match the ledger');
    const mission = (await t.call('own', 'GET', `${ws}/mission`)).body;
    assert.ok(mission.credits.escalations >= 1 && mission.credits.byTier.some((row) => row.tier === 'expert'));
  });

  test('provider outages are retried but never escalate; the Opus cap holds when nothing helps', async () => {
    const calls = [];
    const down = { name: 'stub', model: 'stub-1', async *stream(request) {
      calls.push(request.system);
      if (said(request).includes('Reply with ONLY a JSON list')) { yield { type: 'text', text: '[{"role":"Researcher","instruction":"Look up the venue notes"}]' }; yield usage; return; }
      throw new LlmError('The AI provider is overloaded. Try again shortly.', 'overloaded');
    } };
    t.get(AiService).provider = down; t.get(TeamRunner).provider = down;
    const run = await teamRun('Venue?', { maxRetries: 4, maxSteps: 10, creditBudget: 200 });
    await t.get(TeamRunner).execute(run.id);
    assert.equal((await t.prisma.agentRun.findUnique({ where: { id: run.id } })).status, 'FAILED');
    assert.equal(calls.filter((system) => system === expertSystem).length, 0);
    assert.equal(await t.prisma.aiUsage.count({ where: { runId: run.id, tier: 'expert' } }), 0);

    const empty = { name: 'stub', model: 'stub-1', async *stream(request) {
      if (said(request).includes('Reply with ONLY a JSON list')) { yield { type: 'text', text: '[{"role":"Researcher","instruction":"Look up the venue notes"}]' }; yield usage; return; }
      if (request.system === expertSystem) { yield { type: 'text', text: 'Try again.' }; yield usage; return; }
      if (said(request).includes('Look up the venue notes')) { yield usage; return; }
      yield { type: 'text', text: 'Brief.' }; yield usage;
    } };
    t.get(AiService).provider = empty; t.get(TeamRunner).provider = empty;
    // The built-in team's own limits (one retry): the follow-up consultation still happens.
    const stubborn = await teamRun('Venue again?', { maxRetries: 1, maxSteps: 4, creditBudget: 25 });
    await t.get(TeamRunner).execute(stubborn.id);
    assert.equal(await t.prisma.aiUsage.count({ where: { runId: stubborn.id, tier: 'expert' } }), 2, 'AI_EXPERT_CALLS_PER_RUN');
    const reasons = (await t.prisma.aiUsage.findMany({ where: { runId: stubborn.id, escalation: { not: null } }, orderBy: { createdAt: 'asc' } })).map((row) => row.escalation);
    assert.deepEqual(reasons, ['after-3:empty-answer', 'advice-failed:empty-answer']);
    const gaveUp = await t.prisma.agentRun.findUnique({ where: { id: stubborn.id } });
    assert.equal(gaveUp.status, 'FAILED', 'a step is never marked successful when its check fails'); assert.match(gaveUp.error, /empty-answer/);
  });

  const request = { system: 's', messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }], tools: [], maxTokens: 100 };
  const space = async (name) => {
    const user = await t.user(name); const workspace = await t.workspace(name, name);
    return { id: workspace.id, userId: user.id, name, meter: (extra = {}) => ({ workspaceId: workspace.id, userId: user.id, purpose: 'chat', tier: 'standard', ...extra }), status: async () => (await t.call(name, 'GET', `/workspaces/${workspace.id}/ai/status`)).body };
  };
  const spend = (at, credits, createdAt = new Date()) => t.prisma.aiUsage.create({ data: { workspaceId: at.id, userId: at.userId, model: 'm', inputTokens: 0, outputTokens: 0, credits, createdAt } });

  test('each plan gets the approved allowance, and upgrades, seats, failed payments and cancellation follow the subscription', async () => {
    const w = await space('plans');
    const limit = async () => (await w.status()).creditsLimit;
    assert.equal(await limit(), 200, 'Free');
    await spend(w, 150);
    await t.plan(w.id, 'PLUS'); assert.equal(await limit(), 2000);
    await t.plan(w.id, 'PRO'); assert.equal(await limit(), 10_000);
    await t.plan(w.id, 'BUSINESS', { seats: 1 }); assert.equal(await limit(), 5000);
    await t.plan(w.id, 'BUSINESS', { seats: 10 }); assert.equal(await limit(), 50_000);
    await t.user('visitor'); await t.member(w.id, 'visitor', 'GUEST'); assert.equal(await limit(), 50_000, 'guests add nothing');
    await t.plan(w.id, 'BUSINESS', { seats: 2 }); assert.equal(await limit(), 10_000, 'removing seats');
    await t.plan(w.id, 'ENTERPRISE', { limitsOverride: { aiCredits: 123_456 } }); assert.equal(await limit(), 123_456);
    await t.plan(w.id, 'PRO', { status: 'PAST_DUE', limitsOverride: undefined }); assert.ok((await limit()) > 200, 'a failed payment keeps the paid allowance while the provider retries');
    await t.plan(w.id, 'PRO', {}); await t.prisma.subscription.update({ where: { workspaceId: w.id }, data: { status: 'CANCELED' } });
    assert.equal(await limit(), 200, 'cancelled or expired');
    assert.ok((await t.prisma.aiUsage.count({ where: { workspaceId: w.id } })) >= 1, 'history is kept through every change');
  });

  test('rollover is off until configured, and then carries only last month’s unused share', async () => {
    const w = await space('roll');
    const now = new Date();
    await spend(w, 50, new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 15)));
    assert.deepEqual([(await w.status()).creditsLimit, (await w.status()).rollover], [200, 0]);
    process.env.AI_CREDIT_ROLLOVER_PERCENT = '50';
    try { assert.deepEqual([(await w.status()).creditsLimit, (await w.status()).rollover], [275, 75]); } finally { delete process.env.AI_CREDIT_ROLLOVER_PERCENT; }
  });

  test('a balance never goes below zero, an empty one blocks the model call, and one workspace never spends another’s', async () => {
    const w = await space('broke'); const other = await space('other');
    await spend(w, 198);
    const big = { name: 'stub', model: 'm', async *stream() { yield { type: 'text', text: 'x' }; yield { type: 'usage', inputTokens: 50_000, outputTokens: 0 }; } };
    const meter = w.meter();
    await drain(budget.metered(big, request, meter));
    assert.equal(meter.credits, 2, 'only what was left is charged');
    assert.equal((await w.status()).creditsUsed, 200);
    let called = false;
    const spy = { name: 'stub', model: 'm', async *stream() { called = true; yield usage; } };
    await assert.rejects(drain(budget.metered(spy, request, w.meter())), (error) => error.getStatus() === 402);
    assert.equal(called, false);
    assert.equal((await other.status()).creditsUsed, 0);
    assert.equal((await t.call('other', 'GET', `/workspaces/${w.id}/ai/status`)).status, 404, 'another workspace does not exist for you');
  });

  test('a fast or expert model that fails falls back once; outages, rate limits and bad keys do not charge', async () => {
    const w = await space('fall');
    const flaky = (kind) => ({ name: 'stub', model: 'm', models: [], async *stream(req) { this.models.push(req.model); if (req.model.includes('haiku')) throw new LlmError('x', kind); yield { type: 'text', text: 'ok' }; yield usage; } });
    for (const kind of ['overloaded', 'rate_limit', 'network']) {
      const stub = flaky(kind); const meter = w.meter({ tier: 'fast' });
      await drain(budget.metered(stub, request, meter));
      assert.deepEqual(stub.models, ['claude-haiku-5-5', 'claude-sonnet-5-5'], kind);
      const row = await t.prisma.aiUsage.findUnique({ where: { id: meter.id } });
      assert.deepEqual([row.tier, row.status, row.reason], ['standard', 'SETTLED', `fallback:${kind}`]);
    }
    const badKey = flaky('auth'); const meter = w.meter({ tier: 'fast' });
    await assert.rejects(drain(budget.metered(badKey, request, meter)), LlmError);
    assert.equal(badKey.models.length, 1, 'a rejected key is not retried');
    for (const kind of ['overloaded', 'rate_limit', 'network']) {
      const down = { name: 'stub', model: 'm', async *stream() { throw new LlmError('down', kind); } };
      for (const tier of ['standard', 'expert']) {
        const failed = w.meter({ tier });
        await assert.rejects(drain(budget.metered(down, request, failed)), LlmError);
        assert.equal(failed.credits, 0, `${tier} ${kind}`);
      }
    }
  });

  test('Mission Control figures: calls, failures, tokens, time and a list-price estimate per model', async () => {
    const w = await space('figures');
    await t.plan(w.id, 'PRO');
    const ok = { name: 'stub', model: 'm', async *stream() { yield { type: 'text', text: 'ok' }; yield { type: 'usage', inputTokens: 1_000_000, outputTokens: 0 }; } };
    const bad = { name: 'stub', model: 'm', async *stream() { throw new LlmError('x', 'overloaded'); } };
    await drain(budget.metered(ok, request, w.meter()));
    await assert.rejects(drain(budget.metered(bad, request, w.meter())), LlmError);
    const summary = await budget.summary(w.id);
    const standard = summary.byTier.find((row) => row.tier === 'standard');
    assert.deepEqual([standard.calls, standard.failed, standard.inputTokens, standard.credits, standard.estimatedCostUsd, standard.model], [2, 1, 1_000_000, 1000, 2, 'claude-sonnet-5-5']);
    assert.ok(standard.averageMs >= 0);
    assert.ok(!JSON.stringify(summary).includes('hi"'), 'no prompt text');
  });
});
