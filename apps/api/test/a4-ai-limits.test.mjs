import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HttpException } from '@nestjs/common';
import { readApiEnvironment } from '../dist/config/api-environment.js';
import { AiWorkspaceLimitGuard } from '../dist/ai/ai-workspace-limit.guard.js';

const databaseUrl = 'postgresql://aven:local-only@localhost:5432/aven?schema=public';

test('output limits per tier default to today’s values, and each can be set on its own', () => {
  const defaults = readApiEnvironment({ DATABASE_URL: databaseUrl }).aiRouting;
  assert.deepEqual(defaults.maxOutputTokens, { fast: 2048, standard: 2048, expert: 4000 }, 'no behaviour change by default');
  assert.equal(defaults.workspacePerMinute, 600);
  const base = readApiEnvironment({ DATABASE_URL: databaseUrl, AI_MAX_OUTPUT_TOKENS: '1000' }).aiRouting.maxOutputTokens;
  assert.deepEqual(base, { fast: 1000, standard: 1000, expert: 4000 }, 'the general setting still sets fast and standard');
  const tuned = readApiEnvironment({ DATABASE_URL: databaseUrl, AI_MAX_OUTPUT_TOKENS_FAST: '512', AI_MAX_OUTPUT_TOKENS_STANDARD: '3000', AI_MAX_OUTPUT_TOKENS_EXPERT: '6000', AI_WORKSPACE_REQUESTS_PER_MINUTE: '50' }).aiRouting;
  assert.deepEqual(tuned.maxOutputTokens, { fast: 512, standard: 3000, expert: 6000 });
  assert.equal(tuned.workspacePerMinute, 50);
  assert.throws(() => readApiEnvironment({ DATABASE_URL: databaseUrl, AI_MAX_OUTPUT_TOKENS_FAST: 'lots' }), /AI_MAX_OUTPUT_TOKENS_FAST/);
});

test('the per-workspace AI limit counts all members of one workspace together, refuses with a clear message and code, and resets each minute', async () => {
  const guard = new AiWorkspaceLimitGuard(); let clock = 1_000_000;
  AiWorkspaceLimitGuard.limitOverride = 3; AiWorkspaceLimitGuard.now = () => clock;
  const headers = {};
  const context = (workspaceId) => ({ switchToHttp: () => ({ getRequest: () => ({ params: { workspaceId } }), getResponse: () => ({ setHeader: (name, value) => { headers[name] = value; } }) }) });
  try {
    for (let i = 0; i < 3; i += 1) assert.equal(await guard.canActivate(context('w1')), true);
    await assert.rejects(guard.canActivate(context('w1')), (error) => {
      assert.ok(error instanceof HttpException); assert.equal(error.getStatus(), 429);
      const body = error.getResponse(); assert.equal(body.code, 'ai_workspace_rate_limited'); assert.equal(body.params.limit, 3);
      assert.match(body.message, /This workspace has made a lot of AI requests in the last minute/); return true;
    });
    assert.ok(Number(headers['Retry-After']) >= 1, 'the response says when to retry');
    assert.equal(await guard.canActivate(context('w2')), true, 'another workspace is not affected');
    clock += 60_001;
    assert.equal(await guard.canActivate(context('w1')), true, 'a new minute starts again');
  } finally { AiWorkspaceLimitGuard.limitOverride = null; AiWorkspaceLimitGuard.now = Date.now; }
});
