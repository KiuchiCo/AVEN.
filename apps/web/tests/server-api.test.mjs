import assert from 'node:assert/strict';
import { test } from 'node:test';
import { serverApiBase, visitorAddress, visitorHeader } from '../app/server-api.ts';

test('the web server passes on the visitor address the proxy wrote, and nothing that is not an address', () => {
  assert.equal(visitorAddress('203.0.113.5'), '203.0.113.5');
  assert.equal(visitorAddress('6.6.6.6, 203.0.113.5'), '203.0.113.5', 'what the client put in front is ignored; the proxy appended the real address last');
  assert.equal(visitorAddress('2001:db8::1'), '2001:db8::1');
  for (const junk of [null, undefined, '', 'unknown', '<script>', '1.2.3', '10.0.0.1, ', '203.0.113.5, nonsense']) assert.equal(visitorAddress(junk), null, String(junk));
  assert.deepEqual(visitorHeader('203.0.113.5'), { 'X-Forwarded-For': '203.0.113.5' });
  assert.deepEqual(visitorHeader('nonsense'), {});
});

test('server calls use the private API address when one is set, the public one otherwise', () => {
  const saved = { internal: process.env.API_INTERNAL_URL, public: process.env.NEXT_PUBLIC_API_BASE_URL };
  try {
    process.env.NEXT_PUBLIC_API_BASE_URL = 'https://api.example.com/api/v1/'; delete process.env.API_INTERNAL_URL;
    assert.equal(serverApiBase(), 'https://api.example.com/api/v1');
    process.env.API_INTERNAL_URL = 'http://api:4000/api/v1';
    assert.equal(serverApiBase(), 'http://api:4000/api/v1');
  } finally {
    if (saved.internal === undefined) delete process.env.API_INTERNAL_URL; else process.env.API_INTERNAL_URL = saved.internal;
    if (saved.public === undefined) delete process.env.NEXT_PUBLIC_API_BASE_URL; else process.env.NEXT_PUBLIC_API_BASE_URL = saved.public;
  }
});
