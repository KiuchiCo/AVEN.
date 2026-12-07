import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

const SECRET = 'whsec_states';

// Agent 3: what a failing or ended subscription does, driven by signed Stripe test-mode webhook events (no live Stripe).
describe('failed payment, cancellation at period end, and cancellation', { skip }, () => {
  let t; let W; let ws; let seq = 0; let ts = Math.floor(Date.now() / 1000);
  const hook = async (event) => { const body = JSON.stringify(event); const stamp = Math.floor(Date.now() / 1000); const r = await fetch(`${t.base}/billing/webhook`, { method: 'POST', body, headers: { 'stripe-signature': `t=${stamp},v1=${createHmac('sha256', SECRET).update(`${stamp}.${body}`).digest('hex')}`, 'content-type': 'application/json' } }); return r.status; };
  const event = (type, object) => { ts += 10; return { id: `evt_${++seq}_${t.run}`, created: ts, type, data: { object } }; };
  const sub = (type, fields = {}) => event(type, { object: 'subscription', id: `sub_${t.run}`, customer: `cus_${t.run}`, status: 'active', metadata: { workspaceId: W.id, plan: 'PRO' }, cancel_at_period_end: false, current_period_end: Math.floor(Date.now() / 1000) + 86400 * 30, items: { data: [{ price: { id: 'price_pro' }, quantity: 1 }] }, ...fields });
  const row = () => t.prisma.subscription.findUniqueOrThrow({ where: { workspaceId: W.id } });
  const agent = (name) => t.call('own', 'POST', `${ws}/ai/agents`, { name, description: '', instructions: 'Help.', tools: [] });
  before(async () => {
    t = await boot({ STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: SECRET, STRIPE_PRICE_PRO: 'price_pro' });
    await t.user('own'); W = await t.workspace('own'); ws = `/workspaces/${W.id}`;
    await t.plan(W.id, 'PRO', { providerSubscriptionId: `sub_${t.run}`, providerCustomerId: `cus_${t.run}`, provider: 'stripe' });
    for (let i = 0; i < 2; i += 1) assert.equal((await agent(`Agent ${i}`)).status, 201);
  });
  after(async () => { await t?.close(); });

  test('a failed payment the provider is retrying (past due) keeps the plan, and the failed invoice is recorded as not paid', async () => {
    assert.equal(await hook(sub('customer.subscription.updated', { status: 'past_due' })), 200);
    assert.equal((await row()).status, 'PAST_DUE');
    assert.equal((await t.call('own', 'GET', `${ws}/billing`)).body.plan.key, 'PRO');
    assert.equal(await hook(event('invoice.payment_failed', { id: `in_f_${t.run}`, object: 'invoice', customer: `cus_${t.run}`, number: 'AVEN-F1', status: 'open', total: 1999, currency: 'aud', created: ts })), 200);
    const invoices = (await t.call('own', 'GET', `${ws}/billing`)).body.invoices;
    assert.ok(invoices.length && invoices.every((invoice) => invoice.status !== 'paid'), 'a failed payment is never shown as paid');
    assert.equal((await agent('During retry')).status, 201, 'access continues while the provider retries');
  });

  test('a payment that then succeeds restores ACTIVE without any manual step', async () => {
    assert.equal(await hook(sub('customer.subscription.updated', { status: 'active' })), 200);
    assert.equal((await row()).status, 'ACTIVE');
  });

  test('cancelling at the end of the period keeps everything until then and says so', async () => {
    assert.equal(await hook(sub('customer.subscription.updated', { cancel_at_period_end: true })), 200);
    const state = await row();
    assert.equal(state.cancelAtPeriodEnd, true); assert.equal(state.status, 'ACTIVE');
    assert.equal((await t.call('own', 'GET', `${ws}/billing`)).body.plan.key, 'PRO', 'the plan is still paid for');
    assert.equal((await agent('Still allowed')).status, 201);
  });

  test('when payment is finally given up on (unpaid), the workspace is on Free: data is kept, new agents are refused, no fake success', async () => {
    const agents = await t.prisma.aiAgent.count({ where: { workspaceId: W.id } });
    assert.equal(await hook(sub('customer.subscription.updated', { status: 'unpaid' })), 200);
    assert.equal((await row()).status, 'UNPAID');
    assert.equal((await t.call('own', 'GET', `${ws}/billing`)).body.plan.key, 'FREE');
    assert.equal(await t.prisma.aiAgent.count({ where: { workspaceId: W.id } }), agents, 'nothing was deleted');
    const refused = await agent('After unpaid'); assert.equal(refused.status, 402); assert.match(refused.body.message, /Free/);
    assert.equal((await t.call('own', 'GET', `${ws}/ai/agents`)).status, 200, 'existing agents stay readable');
  });

  test('cancellation ends the subscription: Free plan, data kept; the invoice after it does not revive it', async () => {
    const agents = await t.prisma.aiAgent.count({ where: { workspaceId: W.id } });
    assert.equal(await hook(sub('customer.subscription.deleted', { status: 'canceled' })), 200);
    assert.equal((await row()).status, 'CANCELED');
    assert.equal(await hook(event('invoice.paid', { id: `in_p_${t.run}`, object: 'invoice', customer: `cus_${t.run}`, number: 'AVEN-P9', status: 'paid', total: 1999, currency: 'aud', created: ts })), 200);
    assert.equal((await t.call('own', 'GET', `${ws}/billing`)).body.plan.key, 'FREE', 'an invoice alone never restores a plan');
    assert.equal(await t.prisma.aiAgent.count({ where: { workspaceId: W.id } }), agents);
    assert.equal((await agent('After cancel')).status, 402);
  });
});
