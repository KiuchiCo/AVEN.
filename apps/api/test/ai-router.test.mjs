import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { HttpException } from '@nestjs/common';
import { AnthropicProvider } from '../dist/ai/anthropic.js';
import { LlmError } from '../dist/ai/llm.js';
import { allTools, creditsFor, creditWindow } from '../dist/ai/ai-rules.js';
import { asksForExpert, classify, escalationDue, expertPrompt, failureCode, routeTier, VerificationError, withFailure, withGuidance } from '../dist/ai/router.js';
import { readApiEnvironment } from '../dist/config/api-environment.js';

const base = { DATABASE_URL: 'postgresql://u:p@localhost:5432/d' };

test('the routing examples from the specification, decided without a model call', () => {
  const balanced = (text, purpose = 'chat') => routeTier({ purpose, text, quality: 'BALANCED' }).tier;
  assert.equal(balanced('Rewrite this email so it sounds friendlier: ' + 'Hello team, the date moved. '.repeat(100)), 'fast');
  assert.equal(balanced('Summarise this document: ' + 'The venue is booked. '.repeat(300)), 'fast');
  assert.equal(balanced('Explain what a milestone is'), 'fast');
  assert.equal(balanced('Create a task for Ana to book the venue'), 'fast');
  assert.equal(balanced('anything', 'writing'), 'fast');
  assert.equal(balanced('Analyse the launch project'), 'standard');
  assert.equal(balanced('Build a workflow for new clients'), 'standard');
  assert.equal(balanced('Debug our API'), 'standard');
  assert.equal(balanced('Design a database architecture'), 'standard');
  assert.equal(classify('Analyse why the launch slipped, compare it with the last release and plan the next steps for the team. '.repeat(6)), 'complex');
  assert.equal(classify('a?', 9), 'normal', 'a long conversation counts');
});

test('Economy, Balanced, Highest and Manual choose differently, and none of them routes to the expert', () => {
  const simple = 'What is due today';
  const complex = 'Analyse why the launch slipped, compare it with the last release and plan the next steps. '.repeat(6);
  assert.equal(routeTier({ purpose: 'chat', text: 'Analyse the launch project', quality: 'ECONOMY' }).tier, 'fast');
  assert.equal(routeTier({ purpose: 'chat', text: complex, quality: 'ECONOMY' }).tier, 'standard');
  assert.equal(routeTier({ purpose: 'writing', text: simple, quality: 'HIGHEST' }).tier, 'standard');
  for (const purpose of ['agent-team', 'learning']) assert.equal(routeTier({ purpose, text: simple, quality: 'BALANCED' }).tier, 'standard', purpose);
  assert.equal(routeTier({ purpose: 'chat', text: complex, quality: 'MANUAL', manualTier: 'fast' }).tier, 'fast');
  assert.equal(routeTier({ purpose: 'chat', text: simple, quality: 'MANUAL', manualTier: 'expert' }).tier, 'standard', 'manual cannot pin the expert');
  for (const quality of ['ECONOMY', 'BALANCED', 'HIGHEST']) for (const text of [simple, complex]) assert.notEqual(routeTier({ purpose: 'chat', text, quality }).tier, 'expert');
});

test('only failures of the model’s work count towards escalation', () => {
  assert.equal(failureCode(new VerificationError('x', 'empty-answer')), 'empty-answer');
  assert.equal(failureCode(new LlmError('bad', 'request')), 'provider-request');
  assert.equal(failureCode(new LlmError('?', 'unknown')), 'provider-unknown');
  for (const kind of ['auth', 'rate_limit', 'overloaded', 'network']) assert.equal(failureCode(new LlmError('down', kind)), null, kind);
  assert.equal(failureCode(new HttpException('out of credits', 402)), null, 'running out of credits never escalates');
  assert.equal(failureCode(new Error('boom')), null);
});

test('Sonnet gets three attempts before the expert (two on Highest), or asks for it, and never past the cap', () => {
  const due = (failures, extra = {}) => escalationDue({ failures, threshold: 3, quality: 'BALANCED', expertUsed: 0, expertCap: 2, ...extra });
  assert.equal(due([]), null);
  assert.equal(due(['a']), null);
  assert.equal(due(['a', 'a']), null, 'two attempts are not enough');
  assert.equal(due(['a', 'b', 'c']), 'after-3:c');
  assert.equal(due(['a'], { quality: 'HIGHEST' }), null);
  assert.equal(due(['a', 'b'], { quality: 'HIGHEST' }), 'after-2:b');
  assert.equal(due(['model-asked']), 'model-asked', 'early escalation');
  assert.equal(due(['a'], { guided: true, expertUsed: 1 }), 'advice-failed:a', 'a follow-up as soon as the advised attempt fails');
  assert.equal(due(['a'], { guided: true, expertUsed: 2 }), null);
  assert.equal(due(['a', 'b', 'c'], { expertUsed: 2 }), null);
  assert.equal(due(['model-asked'], { expertCap: 0 }), null, 'a cap of 0 turns escalation off');
  assert.equal(escalationDue({ failures: ['a', 'b', 'c', 'd', 'e'], threshold: 5, quality: 'BALANCED', expertUsed: 0, expertCap: 1 }), 'after-5:e', 'the threshold is configurable');
  assert.ok(asksForExpert('I tried.\nESCALATE: the data model cannot express this'));
  assert.ok(!asksForExpert('We should not escalate: it is fine'));
  assert.match(withFailure('Do X', 'empty-answer'), /previous attempt failed[\s\S]*empty-answer[\s\S]*different approach/);
  assert.match(expertPrompt('Plan the launch', ['empty-answer: nothing came back']), /Plan the launch[\s\S]*1\. empty-answer/);
  assert.match(withGuidance('Do X', '1. Do it this way'), /^Do X\n\nGuidance from a senior reviewer[\s\S]*1\. Do it this way$/);
});

test('credits are model-aware: the tier’s weight multiplies the rate, today’s Standard rate is unchanged', () => {
  assert.deepEqual([creditsFor(500, 501), creditsFor(12_000, 3_000), creditsFor(12_000, 3_000, 1)], [2, 15, 15]);
  assert.equal(creditsFor(12_000, 3_000, 2), 30);
  assert.equal(creditsFor(12_000, 3_000, 0.25), 4);
  assert.equal(creditsFor(10, 10, 0.05), 1, 'at least one credit a call');
  assert.equal(creditsFor(1000, 0, 1), 1, 'no rounding noise');
});

test('model identifiers come from one place: tiers on Anthropic, one model on Gemini unless set', () => {
  const anthropic = readApiEnvironment({ ...base, AI_PROVIDER: 'anthropic' }).aiRouting;
  assert.deepEqual(anthropic.models, { fast: 'claude-haiku-5-5', standard: 'claude-sonnet-5-5', expert: 'claude-opus-5-5' });
  assert.deepEqual(anthropic.weights, { fast: 1, standard: 1, expert: 2 });
  assert.deepEqual([anthropic.escalateAfter, anthropic.expertCallsPerRun, anthropic.rolloverPercent], [3, 2, 0], 'rollover is off by default');
  const gemini = readApiEnvironment({ ...base }).aiRouting;
  assert.deepEqual(gemini.models, { fast: 'gemini-flash-lite-latest', standard: 'gemini-flash-lite-latest', expert: 'gemini-flash-lite-latest' });
  const custom = readApiEnvironment({ ...base, AI_PROVIDER: 'anthropic', AI_MODEL_FAST: 'claude-haiku-x', AI_MODEL_EXPERT: 'claude-opus-x', AI_CREDIT_WEIGHT_FAST: '0.25', AI_ESCALATE_AFTER: '5', AI_EXPERT_CALLS_PER_RUN: '0', AI_CREDIT_ROLLOVER_PERCENT: '50' }).aiRouting;
  assert.deepEqual([custom.models.fast, custom.models.expert, custom.weights.fast, custom.escalateAfter, custom.expertCallsPerRun, custom.rolloverPercent], ['claude-haiku-x', 'claude-opus-x', 0.25, 5, 0, 50]);
  for (const [name, value] of [['AI_MODEL_FAST', 'bad model!'], ['AI_CREDIT_WEIGHT_EXPERT', '0'], ['AI_ESCALATE_AFTER', '2.5'], ['AI_CREDIT_ROLLOVER_PERCENT', '101'], ['AI_EXPERT_CALLS_PER_RUN', '9']]) {
    assert.throws(() => readApiEnvironment({ ...base, [name]: value }), new RegExp(name), name);
  }
});

test('the credit month follows the billing cycle, clamps to short months, and is the calendar month without one', () => {
  const at = (iso) => new Date(iso);
  assert.deepEqual(creditWindow(null, at('2026-12-15T10:00:00Z')), { start: at('2026-12-01T00:00:00Z'), end: at('2027-01-01T00:00:00Z') });
  const cycle = at('2027-03-15T09:30:00Z');
  assert.deepEqual(creditWindow(cycle, at('2026-12-20T00:00:00Z')), { start: at('2026-12-15T09:30:00Z'), end: at('2027-01-15T09:30:00Z') });
  assert.deepEqual(creditWindow(cycle, at('2026-12-15T09:29:59Z')), { start: at('2026-11-15T09:30:00Z'), end: at('2026-12-15T09:30:00Z') });
  assert.deepEqual(creditWindow(cycle, at('2026-12-15T09:30:00Z')).start, at('2026-12-15T09:30:00Z'), 'the boundary belongs to the new month');
  const endOfMonth = at('2027-01-31T00:00:00Z');
  assert.deepEqual(creditWindow(endOfMonth, at('2027-02-10T00:00:00Z')), { start: at('2027-01-31T00:00:00Z'), end: at('2027-02-28T00:00:00Z') });
  assert.deepEqual(creditWindow(endOfMonth, at('2027-03-01T00:00:00Z')), { start: at('2027-02-28T00:00:00Z'), end: at('2027-03-31T00:00:00Z') });
  assert.deepEqual(creditWindow(endOfMonth, at('2028-02-29T12:00:00Z')).start, at('2028-02-29T00:00:00Z'), 'leap years');
  // A yearly plan's period ends a year away; its credits still reset every month on that day.
  const yearly = at('2027-08-05T00:00:00Z');
  assert.deepEqual(creditWindow(yearly, at('2026-12-31T00:00:00Z')), { start: at('2026-12-05T00:00:00Z'), end: at('2027-01-05T00:00:00Z') });
  // Asking twice gives the same window: the reset is the window moving on, so there is nothing to repeat.
  assert.deepEqual(creditWindow(cycle, at('2026-12-20T00:00:00Z')), creditWindow(cycle, at('2026-12-20T00:00:00Z')));
});

test('nothing the model can call touches credits, budgets, billing or the AI policy', () => {
  for (const tool of allTools) assert.doesNotMatch(`${tool.name} ${tool.description}`, /credit|budget|billing|allowance|ai.policy|quality|usage/i, tool.name);
});

test('the Anthropic provider calls the model the router chose, and its own model otherwise', async () => {
  const bodies = [];
  const server = createServer((req, res) => { let body = ''; req.on('data', (chunk) => { body += chunk; }); req.on('end', () => { bodies.push(JSON.parse(body)); res.writeHead(200, { 'content-type': 'text/event-stream' }); res.end('event: message_stop\ndata: {"type":"message_stop"}\n\n'); }); });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const provider = new AnthropicProvider({ apiKey: 'k', model: 'claude-sonnet-5-5', baseUrl: `http://127.0.0.1:${server.address().port}` });
    const request = { system: 's', messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }], tools: [], maxTokens: 10 };
    for await (const _ of provider.stream({ ...request, model: 'claude-opus-5-5' })) void _;
    for await (const _ of provider.stream(request)) void _;
    assert.deepEqual(bodies.map((body) => body.model), ['claude-opus-5-5', 'claude-sonnet-5-5']);
  } finally { server.closeAllConnections?.(); await new Promise((resolve) => server.close(resolve)); }
});
