import assert from 'node:assert/strict';
import test from 'node:test';
import { hasForbiddenText, TextGuardInterceptor } from '../dist/common/text-guard.interceptor.js';

test('NUL, other control characters and lone surrogates are refused, anywhere in the data', () => {
  for (const bad of ['a\u0000b', 'a\u0007b', 'a\u001fb', 'a\ud800b', 'a\udc00b', 'x\ud83dy']) assert.equal(hasForbiddenText({ title: bad }), true, JSON.stringify(bad));
  assert.equal(hasForbiddenText({ a: [{ b: 'deep\u0000' }] }), true, 'nested');
  assert.equal(hasForbiddenText({ ['k\u0000']: 'v' }), true, 'keys');
  assert.equal(hasForbiddenText(['ok', 'a\u0000']), true, 'arrays');
});

test('ordinary text passes: tabs, new lines, emoji pairs, other scripts, bidi marks, quotes and HTML', () => {
  for (const good of ['a\tb\nc\r\nd', '😀 emoji', '日本語 ñ ü', 'שלום ‮ x', `O'Brien "q" <b>x</b> ' OR 1=1 --`, '']) assert.equal(hasForbiddenText({ t: good }), false, JSON.stringify(good));
  assert.equal(hasForbiddenText(undefined), false); assert.equal(hasForbiddenText(null), false); assert.equal(hasForbiddenText(123), false);
});

test('the interceptor answers 400 with the standard message, and leaves raw bodies and webhooks alone', () => {
  const run = (request) => { const guard = new TextGuardInterceptor(); let passed = false; guard.intercept({ getType: () => 'http', switchToHttp: () => ({ getRequest: () => request }) }, { handle: () => { passed = true; return 'next'; } }); return passed; };
  assert.equal(run({ body: { title: 'fine' }, query: {}, originalUrl: '/api/v1/x' }), true);
  assert.throws(() => run({ body: { title: 'a\u0000b' }, query: {}, originalUrl: '/api/v1/x' }), (e) => e.getStatus() === 400 && e.message === 'Text contains characters that are not allowed.');
  assert.throws(() => run({ body: {}, query: { q: 'a\u0007' }, originalUrl: '/api/v1/x' }), /not allowed/);
  assert.equal(run({ body: Buffer.from('raw\u0000'), query: {}, originalUrl: '/api/v1/files/upload' }), true, 'a raw upload is not inspected');
  assert.equal(run({ body: { x: 'a\u0000' }, query: {}, originalUrl: '/api/v1/billing/webhook' }), true);
});
