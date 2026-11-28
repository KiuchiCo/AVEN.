import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

const enquiry = { name: 'Mayu Tanaka', email: 'mayu@example.com', topic: 'sales', message: 'Could you tell me more about the Business plan?' };

describe('the public website endpoints', { skip }, () => {
  let t; let service; const sent = [];
  before(async () => {
    service = createServer((req, res) => { let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => { sent.push(JSON.parse(b)); res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"id":"email_1"}'); }); });
    await new Promise((resolve) => service.listen(0, '127.0.0.1', resolve));
    t = await boot({ EMAIL_API_KEY: 're_test_key', EMAIL_FROM: 'AVEN <hello@aven.test>', EMAIL_BASE_URL: `http://127.0.0.1:${service.address().port}`, CONTACT_INBOX: 'team@aven.test' });
  });
  after(async () => { await t?.close(); service?.close(); delete process.env.CONTACT_INBOX; });

  test('the price list needs no sign-in and matches the catalogue the app bills by', async () => {
    const { status, body } = await t.call(null, 'GET', '/plans');
    assert.equal(status, 200);
    assert.deepEqual(body.plans.map((plan) => plan.key), ['FREE', 'PLUS', 'PRO', 'BUSINESS', 'ENTERPRISE']);
    const { EntitlementsService } = await import('../../dist/billing/entitlements.service.js');
    const plans = Object.values(t.get(EntitlementsService).catalog());
    assert.deepEqual(body.plans.map((plan) => [plan.key, plan.priceCents, plan.perSeat]), plans.map((plan) => [plan.key, plan.priceCents, plan.perSeat]));
    assert.ok(body.plans.every((plan) => !('purchasable' in plan)), 'says nothing about whether payments are configured');
  });

  test('an enquiry is delivered to the inbox only, with the sender in the body', async () => {
    const response = await t.call(null, 'POST', '/contact', enquiry);
    assert.equal(response.status, 202);
    assert.equal(sent.length, 1);
    assert.deepEqual(sent[0].to, ['team@aven.test']); assert.equal(sent[0].subject, 'Website enquiry: Plans and pricing'); assert.match(sent[0].text, /mayu@example.com/);
  });

  test('bad input is refused and the hidden spam field sends nothing', async () => {
    assert.equal((await t.call(null, 'POST', '/contact', { ...enquiry, email: 'nope' })).status, 400);
    const before = sent.length;
    assert.equal((await t.call(null, 'POST', '/contact', { ...enquiry, website: 'http://spam.example' })).status, 202);
    assert.equal(sent.length, before);
  });

  test('the form is limited to a few messages per address', async () => {
    const statuses = [];
    for (let i = 0; i < 4; i += 1) statuses.push((await t.call(null, 'POST', '/contact', enquiry)).status);
    assert.ok(statuses.includes(429), `got ${statuses.join(', ')}`);
  });
});
