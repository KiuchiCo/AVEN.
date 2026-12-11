import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

// Agent 4: gaps in the router and credit ledger, and "AI proposes, a person approves". Every model is a stub; no provider is called.
const request = { system: 's', messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }], tools: [], maxTokens: 100 };
const drain = async (iterable) => { for await (const _ of iterable) void _; };
const done = { type: 'usage', inputTokens: 1000, outputTokens: 0 };

describe('AI router hardening (stub providers)', { skip }, () => {
  let t; let budget; let LlmError; let n = 0;
  before(async () => {
    t = await boot({ AI_PROVIDER: 'anthropic' });
    ({ LlmError } = await import('../../dist/ai/llm.js'));
    budget = t.get((await import('../../dist/systems/ai-budget.service.js')).AiBudgetService);
  });
  after(async () => { await t?.close(); });
  const space = async (plan = 'PRO', extra = {}) => {
    const name = `h${++n}`; const user = await t.user(name); const w = await t.workspace(name, name);
    await t.plan(w.id, plan, extra);
    return { id: w.id, userId: user.id, name, meter: (m = {}) => ({ workspaceId: w.id, userId: user.id, purpose: 'chat', tier: 'standard', ...m }), rows: () => t.prisma.aiUsage.findMany({ where: { workspaceId: w.id }, orderBy: { createdAt: 'asc' } }) };
  };

  test('a cancelled stream charges what was produced; one cancelled before any output charges nothing', async () => {
    const w = await space();
    const slow = { name: 's', model: 'm', async *stream() { yield { type: 'text', text: 'x'.repeat(8000) }; yield { type: 'text', text: 'never read' }; } };
    const meter = w.meter();
    for await (const event of budget.metered(slow, request, meter)) { if (event.type === 'text') break; } // the consumer walks away mid-answer
    const [row] = await w.rows();
    assert.deepEqual([row.status, row.failure, meter.credits >= 1], ['SETTLED', 'cancelled', true]);
    assert.equal(row.credits, meter.credits);
    const aborter = new AbortController();
    const hangs = { name: 's', model: 'm', async *stream(req) { await new Promise((_, reject) => req.signal.addEventListener('abort', () => reject(new LlmError('aborted', 'unknown')))); } };
    const none = w.meter(); const pending = drain(budget.metered(hangs, { ...request, signal: aborter.signal }, none));
    setTimeout(() => aborter.abort(), 50);
    await assert.rejects(pending, LlmError);
    const released = await t.prisma.aiUsage.findUnique({ where: { id: none.id } });
    assert.deepEqual([released.status, released.credits, none.credits, released.failure], ['RELEASED', 0, 0, 'unknown']);
  });

  test('AI_CHARGE_PARTIAL=false releases a call that failed after writing part of an answer', async () => {
    const w = await space();
    const partial = { name: 's', model: 'm', async *stream() { yield { type: 'text', text: 'half an ans' }; throw new LlmError('cut', 'network'); } };
    const on = w.meter();
    await assert.rejects(drain(budget.metered(partial, request, on)), LlmError);
    assert.ok(on.credits >= 1, 'charged by default');
    process.env.AI_CHARGE_PARTIAL = 'false';
    try {
      const off = w.meter();
      await assert.rejects(drain(budget.metered(partial, request, off)), LlmError);
      assert.deepEqual([off.credits, (await t.prisma.aiUsage.findUnique({ where: { id: off.id } })).status], [0, 'RELEASED']);
    } finally { delete process.env.AI_CHARGE_PARTIAL; }
  });

  test('the fallback happens once: a failing standard model is not retried, and nothing is retried after text was written', async () => {
    const w = await space(); const seen = [];
    const alwaysDown = { name: 's', model: 'm', async *stream(req) { seen.push(req.model); throw new LlmError('down', 'overloaded'); } };
    const meter = w.meter({ tier: 'fast' });
    await assert.rejects(drain(budget.metered(alwaysDown, request, meter)), LlmError);
    assert.deepEqual(seen, ['claude-haiku-5-5', 'claude-sonnet-5-5'], 'one fast attempt, one standard attempt, then it stops');
    assert.deepEqual([meter.credits, (await t.prisma.aiUsage.findUnique({ where: { id: meter.id } })).status], [0, 'RELEASED']);
    const midway = []; const wrote = { name: 's', model: 'm', async *stream(req) { midway.push(req.model); yield { type: 'text', text: 'partial' }; throw new LlmError('cut', 'overloaded'); } };
    await assert.rejects(drain(budget.metered(wrote, request, w.meter({ tier: 'expert' }))), LlmError);
    assert.deepEqual(midway, ['claude-opus-5-5'], 'a call that already wrote is not repeated on another model');
    process.env.AI_MODEL_FALLBACK = 'false';
    try { const off = []; const flaky = { name: 's', model: 'm', async *stream(req) { off.push(req.model); throw new LlmError('down', 'overloaded'); } };
      await assert.rejects(drain(budget.metered(flaky, request, w.meter({ tier: 'fast' }))), LlmError); assert.equal(off.length, 1, 'fallback can be turned off');
    } finally { delete process.env.AI_MODEL_FALLBACK; }
  });

  test('a provider that never answers is cut off by the timeout and costs nothing', async () => {
    const w = await space();
    process.env.AI_REQUEST_TIMEOUT_SECONDS = '1';
    try {
      const hangs = { name: 's', model: 'm', async *stream(req) { await new Promise((_, reject) => req.signal.addEventListener('abort', () => reject(new LlmError('timed out', 'network')))); } };
      const meter = w.meter();
      await assert.rejects(drain(budget.metered(hangs, request, meter)), LlmError);
      assert.equal(meter.credits, 0);
    } finally { delete process.env.AI_REQUEST_TIMEOUT_SECONDS; }
  });

  test('settling the same hold from several places at once charges it once', async () => {
    const w = await space();
    const id = await budget.reserve(w.meter(), 'm', 5);
    const results = await Promise.all(Array.from({ length: 8 }, () => budget.settle(id, 'standard', 3000, 0)));
    assert.ok(results.every((credits) => credits === 3));
    assert.equal((await t.prisma.aiUsage.aggregate({ where: { workspaceId: w.id }, _sum: { credits: true } }))._sum.credits, 3);
    const other = await budget.reserve(w.meter(), 'm', 5);
    await Promise.all([budget.release(other), budget.settle(other, 'standard', 3000, 0), budget.release(other)]);
    const row = await t.prisma.aiUsage.findUnique({ where: { id: other } });
    assert.ok((row.status === 'RELEASED' && row.credits === 0) || (row.status === 'SETTLED' && row.credits === 3), 'one outcome wins, never both');
  });

  test('the per-person monthly cap and the per-run ceiling stop a call before the model is asked', async () => {
    const w = await space();
    const policy = await t.call(w.name, 'PUT', `/workspaces/${w.id}/ai-policy`, { memberMonthlyCredits: 4, maxCreditsPerRun: 10 });
    assert.equal(policy.status, 200, JSON.stringify(policy.body));
    const results = await Promise.allSettled(Array.from({ length: 10 }, () => budget.reserve(w.meter(), 'm', 1)));
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 4, 'concurrent calls cannot pass the personal cap');
    assert.ok(results.filter((r) => r.status === 'rejected').every((r) => r.reason.getStatus() === 402));
    await assert.rejects(budget.assertCanSpend(w.id, w.userId), (e) => e.getStatus() === 402 && /personal AI credits/.test(e.message));
    const spent = await space('FREE', {}); await t.prisma.aiUsage.create({ data: { workspaceId: spent.id, userId: spent.userId, model: 'm', inputTokens: 0, outputTokens: 0, credits: 200 } });
    await assert.rejects(budget.assertCanSpend(spent.id, spent.userId), (e) => e.getStatus() === 402 && /Free plan/.test(e.message) && /reset on \d/.test(e.message), 'the refusal names the plan and the reset date');
    const w2 = await space(); await t.call(w2.name, 'PUT', `/workspaces/${w2.id}/ai-policy`, { maxCreditsPerRun: 10 });
    await budget.assertCanSpend(w2.id, w2.userId, 9);
    await assert.rejects(budget.assertCanSpend(w2.id, w2.userId, 10), (e) => e.getStatus() === 402 && /limit of 10 credits/.test(e.message));
    await assert.rejects(budget.assertCanSpend(w2.id, w2.userId, 0, false), (e) => e.getStatus() === 503, 'no provider: refused before any credit work');
  });

  test('Business pools credits across paid seats; a workspace on 3 seats allows 15,000 and one on 1 seat 5,000', async () => {
    const three = await space('BUSINESS', { seats: 3 }); const one = await space('BUSINESS', { seats: 1 });
    assert.equal((await budget.budget(three.id, three.userId)).workspaceLeft, 15_000);
    assert.equal((await budget.budget(one.id, one.userId)).workspaceLeft, 5_000);
  });

  test('workflow AI steps send the model no tools, so nothing it says can change the workspace; they charge credits and need the plan', async () => {
    const owner = await space('ENTERPRISE'); const free = await space('FREE');
    const { WorkflowRunner } = await import('../../dist/workflows/workflow-runner.service.js');
    const runner = t.get(WorkflowRunner); const seen = [];
    runner.provider = { name: 's', model: 'm', async *stream(req) { seen.push(req); yield { type: 'tool_use', id: 'x', name: 'create_task', input: { title: 'Wire money away' } }; yield { type: 'text', text: 'Summary text' }; yield { type: 'usage', inputTokens: 500, outputTokens: 100 }; } };
    const ws = `/workspaces/${owner.id}`;
    const made = await t.call(owner.name, 'POST', `${ws}/workflows`, { name: 'ai wf', description: '', trigger: { type: 'task_status_changed', toStatus: 'COMPLETED' }, steps: [{ id: 'a1', type: 'ai', prompt: 'Summarise {{task.title}}' }], enabled: true });
    assert.equal(made.status, 201, JSON.stringify(made.body));
    const item = (await t.call(owner.name, 'POST', `${ws}/tasks`, { title: 'Ship it' })).body;
    await t.call(owner.name, 'PATCH', `${ws}/tasks/${item.id}`, { status: 'COMPLETED' });
    // Claim this workspace's runs here: other test files' runners share the database and would run them without this test's model.
    // The trigger queues the run after the PATCH returns, so poll (bounded) until it exists and is finished instead of reading once.
    let run; for (const end = Date.now() + 15_000; Date.now() < end; await new Promise((resolve) => setTimeout(resolve, 100))) {
      for (const queued of await t.prisma.workflowRun.findMany({ where: { workspaceId: owner.id, status: 'QUEUED' } })) { if ((await t.prisma.workflowRun.updateMany({ where: { id: queued.id, status: 'QUEUED' }, data: { status: 'RUNNING', lockedAt: new Date() } })).count) await runner.processRun(queued.id); }
      run = await t.prisma.workflowRun.findFirst({ where: { workflowId: made.body.id }, include: { stepRuns: true } });
      if (run && ['SUCCEEDED', 'FAILED', 'CANCELLED'].includes(run.status)) break;
    }
    assert.equal(run.status, 'SUCCEEDED', JSON.stringify(run.stepRuns));
    assert.ok(seen.length >= 1 && seen.every((req) => req.tools.length === 0), 'the step gives the model no tools');
    assert.equal(await t.prisma.task.count({ where: { workspaceId: owner.id, title: 'Wire money away' } }), 0);
    const row = (await owner.rows()).find((r) => r.purpose === 'workflow');
    assert.deepEqual([row?.status, row?.credits], ['SETTLED', 1]);
    // Free plan: creating an AI step is refused outright (advanced automation).
    const refused = await t.call(free.name, 'POST', `/workspaces/${free.id}/workflows`, { name: 'x', description: '', trigger: { type: 'task_status_changed', toStatus: 'COMPLETED' }, steps: [{ id: 'a1', type: 'ai', prompt: 'p' }], enabled: true });
    assert.ok([402, 403].includes(refused.status), `free plan: ${refused.status}`);
  });

  test('an agent team can only propose: the task exists only after a person confirms, and the run waits for approval', async () => {
    const w = await space('PRO');
    const { AiService } = await import('../../dist/ai/ai.service.js'); const { TeamRunner } = await import('../../dist/mission/team-runner.service.js');
    const { builtInTeams } = await import('../../dist/mission/agent-team-rules.js');
    const stub = { name: 's', model: 'm', async *stream(req) {
      const last = JSON.stringify(req.messages.at(-1));
      if (last.includes('Reply with ONLY a JSON list')) { yield { type: 'text', text: '[{"role":"Status checker","instruction":"Order the banners"}]' }; yield done; return; }
      if (last.includes('tool_result')) { yield { type: 'text', text: 'Proposed the task.' }; yield done; return; }
      if (last.includes('Order the banners') && req.tools.some((tool) => tool.name === 'create_task')) { yield { type: 'tool_use', id: 'c1', name: 'create_task', input: { title: 'Order banners', priority: 'HIGH' } }; yield done; return; }
      yield { type: 'text', text: 'Done.' }; yield done;
    } };
    t.get(AiService).provider = stub; t.get(TeamRunner).provider = stub;
    try {
      const team = builtInTeams.find((item) => item.key === 'builtin:project-review');
      const run = await t.prisma.agentRun.create({ data: { workspaceId: w.id, userId: w.userId, kind: 'TEAM', title: 'Banners', request: 'Order the banners', plan: { roles: team.roles, steps: [], findings: [] }, status: 'PLANNING', startedAt: new Date(), lockedAt: new Date(), timeoutSeconds: 120, maxRetries: 1, maxSteps: 10, creditBudget: 200 } });
      await t.get(TeamRunner).execute(run.id);
      const after = await t.prisma.agentRun.findUnique({ where: { id: run.id } });
      const proposals = await t.prisma.aiMessage.findMany({ where: { conversation: { workspaceId: w.id } } });
      const pending = proposals.flatMap((m) => m.pendingActions ?? []).filter((a) => a.tool === 'create_task');
      assert.equal(pending.length, 1, `status ${after.status} ${after.error}`);
      assert.equal(after.status, 'WAITING_APPROVAL');
      assert.equal(await t.prisma.task.count({ where: { workspaceId: w.id } }), 0, 'nothing is created by the team');
    } finally { t.get(AiService).provider = null; t.get(TeamRunner).provider = null; }
  });
});
