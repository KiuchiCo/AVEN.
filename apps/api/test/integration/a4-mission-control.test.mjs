import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

// Mission Control: every legal and illegal control action per state, and the limits and recovery paths of a team run. Stub models only.
const usage = { type: 'usage', inputTokens: 1000, outputTokens: 100 };
const said = (request) => JSON.stringify(request.messages.at(-1));

describe('Mission Control state transitions', { skip }, () => {
  let t; let W; let ws; let TeamRunner; let AiService; let LlmError; let builtInTeams; let runner;
  before(async () => {
    t = await boot({ AI_PROVIDER: 'anthropic' });
    for (const name of ['own', 'adm', 'mem', 'oth', 'gst']) await t.user(name);
    W = await t.workspace('own'); ws = `/workspaces/${W.id}`;
    await t.plan(W.id, 'PRO');
    await t.member(W.id, 'adm', 'ADMINISTRATOR'); await t.member(W.id, 'mem', 'MEMBER'); await t.member(W.id, 'oth', 'MEMBER'); await t.member(W.id, 'gst', 'GUEST');
    ({ TeamRunner } = await import('../../dist/mission/team-runner.service.js')); ({ AiService } = await import('../../dist/ai/ai.service.js'));
    ({ LlmError } = await import('../../dist/ai/llm.js')); ({ builtInTeams } = await import('../../dist/mission/agent-team-rules.js'));
    runner = t.get(TeamRunner);
  });
  const good = { name: 's', model: 'm', async *stream(request) {
    if (said(request).includes('Reply with ONLY a JSON list')) { yield { type: 'text', text: '[{"role":"Researcher","instruction":"Look up the venue notes"}]' }; yield usage; return; }
    yield { type: 'text', text: 'An answer.' }; yield usage;
  } };
  const use = (provider) => { t.get(AiService).provider = provider; runner.provider = provider; };
  // Queued runs would be claimed by other test files that share this database.
  after(async () => { if (t) { use(null); await t.prisma.agentRun.deleteMany({ where: { workspaceId: W.id, status: { in: ['QUEUED', 'PLANNING', 'WORKING', 'PAUSED'] } } }); } await t?.close(); });
  const seed = async (who, extra = {}) => {
    const user = await t.prisma.user.findFirstOrThrow({ where: { displayName: who, email: { contains: t.run } } });
    const team = builtInTeams.find((item) => item.key === 'builtin:research-brief');
    return t.prisma.agentRun.create({ data: { workspaceId: W.id, userId: user.id, kind: 'TEAM', title: 'Run', request: 'Venue?', plan: { roles: team.roles, steps: [], findings: [] }, status: 'QUEUED', timeoutSeconds: 120, maxRetries: 1, maxSteps: 10, creditBudget: 200, ...extra } });
  };
  const act = (who, run, action) => t.call(who, 'POST', `${ws}/mission/runs/${run.id}/${action}`);
  const state = (run) => t.prisma.agentRun.findUniqueOrThrow({ where: { id: run.id } });
  const drive = async (run) => { await t.prisma.agentRun.update({ where: { id: run.id }, data: { status: 'PLANNING', lockedAt: new Date(), startedAt: new Date() } }); await runner.execute(run.id); return state(run); };

  test('pause, resume and cancel: legal in the right states, 409 in every other one', async () => {
    const legal = { pause: ['QUEUED', 'PLANNING', 'WORKING'], resume: ['PAUSED'], cancel: ['QUEUED', 'PLANNING', 'WORKING', 'WAITING_APPROVAL', 'WAITING_INPUT', 'PAUSED'] };
    const all = ['QUEUED', 'PLANNING', 'WORKING', 'WAITING_APPROVAL', 'WAITING_INPUT', 'PAUSED', 'COMPLETED', 'FAILED', 'CANCELLED'];
    for (const status of all) for (const action of ['pause', 'resume', 'cancel']) {
      const run = await seed('mem', { status });
      const res = await act('mem', run, action);
      assert.equal(res.status === 201 || res.status === 200, legal[action].includes(status), `${action} from ${status}: ${res.status} ${JSON.stringify(res.body).slice(0, 120)}`);
      if (!legal[action].includes(status)) assert.equal(res.status, 409, `${action} from ${status}`);
    }
  });

  test('what each legal action does to the run', async () => {
    const queued = await seed('mem'); await act('mem', queued, 'pause');
    assert.equal((await state(queued)).status, 'PAUSED');
    await act('mem', queued, 'resume'); const resumed = await state(queued);
    assert.deepEqual([resumed.status, resumed.pausedAt], ['QUEUED', null]);
    await act('mem', queued, 'cancel'); const cancelled = await state(queued);
    assert.deepEqual([cancelled.status, cancelled.finishedAt !== null], ['CANCELLED', true]);
    const working = await seed('mem', { status: 'WORKING' }); await act('mem', working, 'pause');
    const paused = await state(working); assert.deepEqual([paused.status, paused.pausedAt !== null], ['WORKING', true], 'a running run stops at its next safe point');
    const waiting = await seed('mem', { status: 'WAITING_APPROVAL' }); await act('mem', waiting, 'cancel');
    assert.equal((await state(waiting)).status, 'CANCELLED', 'cancelling a run that waits for approval cancels it');
    const chat = await seed('mem', { kind: 'CHAT', status: 'WORKING' });
    assert.equal((await act('mem', chat, 'pause')).status, 409, 'only team runs pause');
    assert.equal((await act('mem', chat, 'cancel')).status, 201); assert.equal((await state(chat)).status, 'CANCELLED');
  });

  test('who may control a run: its starter and administrators; not another member, not a guest; other workspaces see nothing', async () => {
    const run = await seed('mem');
    assert.equal((await act('oth', run, 'pause')).status, 404, 'another member cannot even see it');
    assert.equal((await act('gst', run, 'pause')).status, 403);
    assert.equal((await act('adm', run, 'pause')).status, 201, 'administrators see and control the workspace’s runs');
    const stranger = await t.user('stranger');
    assert.equal((await act('stranger', run, 'cancel')).status, 404);
    assert.equal((await t.call('oth', 'GET', `${ws}/mission/runs/${run.id}`)).status, 404);
    assert.equal((await t.call('mem', 'GET', `${ws}/mission/runs/${run.id}`)).status, 200);
    void stranger;
  });

  test('the runner honours a pause, a resume and a cancel at the next safe point', async () => {
    use(good);
    const paused = await seed('mem', { pausedAt: new Date() });
    assert.equal((await drive(paused)).status, 'PAUSED');
    await act('mem', paused, 'resume');
    assert.equal((await state(paused)).status, 'QUEUED');
    const done = await drive(paused);
    assert.deepEqual([done.status, done.result?.length > 0], ['COMPLETED', true]);
    const cancelled = await drive(await seed('mem', { cancelRequested: true }));
    assert.equal(cancelled.status, 'CANCELLED');
  });

  test('limits end the run as failed, with the reason: steps, credits, time', async () => {
    use(good);
    const steps = await drive(await seed('mem', { maxSteps: 2 }));
    assert.equal(steps.status, 'FAILED'); assert.match(steps.error, /limit of 2 steps/);
    const credits = await drive(await seed('mem', { creditBudget: 1 }));
    assert.equal(credits.status, 'FAILED'); assert.match(credits.error, /credit budget of 1|limit of 1 credits/);
    const late = await drive(await seed('mem', { deadlineAt: new Date(Date.now() - 1000) }));
    assert.equal(late.status, 'FAILED'); assert.match(late.error, /time limit/);
  });

  test('a provider outage on one attempt is retried and the run completes; a persistent one fails the run', async () => {
    let failures = 1;
    use({ name: 's', model: 'm', async *stream(request) {
      if (said(request).includes('Reply with ONLY a JSON list')) { yield { type: 'text', text: '[{"role":"Researcher","instruction":"Look up the venue notes"}]' }; yield usage; return; }
      if (failures > 0 && said(request).includes('Look up the venue notes')) { failures -= 1; throw new LlmError('overloaded', 'overloaded'); }
      yield { type: 'text', text: 'Recovered.' }; yield usage;
    } });
    const ok = await drive(await seed('mem', { maxRetries: 2 }));
    assert.equal(ok.status, 'COMPLETED', ok.error);
    assert.ok(ok.retries >= 1);
    use({ name: 's', model: 'm', async *stream() { throw new LlmError('down', 'network'); } });
    const bad = await drive(await seed('mem', { maxRetries: 1 }));
    assert.equal(bad.status, 'FAILED'); assert.ok(bad.error);
    const held = await t.prisma.aiUsage.count({ where: { runId: bad.id, status: 'RESERVED' } });
    assert.equal(held, 0, 'no credit hold is left behind by a failed run');
  });

  test('starting a run is refused up front: unknown team 404, no provider 503, no credits 402, guests 403, free plan 402/403', async () => {
    use(good);
    assert.equal((await t.call('mem', 'POST', `${ws}/mission/teams/nope/runs`, { request: 'x' })).status, 404);
    assert.equal((await t.call('gst', 'POST', `${ws}/mission/teams/builtin:research-brief/runs`, { request: 'x' })).status, 403);
    use(null);
    assert.equal((await t.call('mem', 'POST', `${ws}/mission/teams/builtin:research-brief/runs`, { request: 'x' })).status, 503);
    use(good);
    await t.prisma.subscription.update({ where: { workspaceId: W.id }, data: { limitsOverride: { aiCredits: 0 } } });
    try { assert.equal((await t.call('mem', 'POST', `${ws}/mission/teams/builtin:research-brief/runs`, { request: 'x' })).status, 402); }
    finally { await t.prisma.subscription.update({ where: { workspaceId: W.id }, data: { limitsOverride: null } }); }
    const ok = await t.call('mem', 'POST', `${ws}/mission/teams/builtin:research-brief/runs`, { request: 'Where is the venue?' });
    assert.equal(ok.status, 201, JSON.stringify(ok.body)); assert.equal(ok.body.status, 'QUEUED');
    const free = await t.workspace('own', 'Free'); const fws = `/workspaces/${free.id}`;
    assert.ok([402, 403].includes((await t.call('own', 'POST', `${fws}/mission/teams/builtin:research-brief/runs`, { request: 'x' })).status));
  });
});
