import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sameOrigin } from '../app/api/same-origin.ts';

// Request() forbids setting Host, so the helper is exercised with a plain object that has the same headers interface.
const req = (headers) => ({ headers: new Headers(headers) });
test('only a request from this site passes', () => {
  assert.equal(sameOrigin(req({ origin: 'https://aven.example', host: 'aven.example' })), true);
  assert.equal(sameOrigin(req({ origin: 'https://evil.example', host: 'aven.example' })), false, 'another site');
  assert.equal(sameOrigin(req({ host: 'aven.example' })), false, 'no origin header');
  assert.equal(sameOrigin(req({ origin: 'null', host: 'aven.example' })), false, 'a sandboxed page sends "null" and must not crash');
});
