import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

/**
 * Agent 2: security configuration of the API as running code: request size limits, upload names and types, and the rate limits of the routes that can be
 * brute-forced or are expensive. (CORS and the production environment rules are unit tests in test/api-environment.test.mjs; the outbound-address guard is test/webhook.test.mjs.)
 */
describe('api security configuration', { skip }, () => {
  let t; let W;
  const ws = () => `/workspaces/${W.id}`;
  before(async () => {
    t = await boot({ STRIPE_WEBHOOK_SECRET: 'whsec_a2_config' });
    await t.user('own'); await t.user('lim1'); await t.user('lim2'); await t.user('lim3');
    W = await t.workspace('own');
  });
  after(async () => { await t?.close(); });

  test('request size: a body over 4 MB is refused with 413 and nothing is stored', async () => {
    const big = JSON.stringify({ title: 'x', description: 'a'.repeat(5 * 1024 * 1024) });
    const response = await fetch(`${t.base}${ws()}/tasks`, { method: 'POST', headers: t.headers('own'), body: big });
    assert.equal(response.status, 413);
    assert.equal(await t.prisma.task.count({ where: { workspaceId: W.id } }), 0);
    const ok = await t.call('own', 'POST', `${ws()}/tasks`, { title: 'fits', description: 'a'.repeat(4000) });
    assert.ok(ok.status < 300, 'a normal body still works');
  });

  test('uploads: traversal and hostile names never reach the file system, the type comes from the bytes, an oversized body is refused', async () => {
    const names = ['../../etc/passwd', '..\\..\\windows\\system.ini', '/etc/shadow', 'a/../../b.txt', 'nul\u0000.txt', '%2e%2e%2fsecret.txt', 'con.txt', `${'x'.repeat(400)}.txt`];
    let stored = 0;
    for (const name of names) {
      const r = await t.upload('own', W.id, Buffer.from('plain text body'), `name=${encodeURIComponent(name)}`, 'text/plain');
      if (r.status >= 300) { assert.ok([400, 413, 415].includes(r.status), `${name}: ${r.status}`); continue; }
      stored += 1;
      const row = await t.prisma.storedFile.findUnique({ where: { id: r.body.id } });
      assert.ok(!/[\\/\0]|\.\./.test(row.name), `stored name is clean: ${JSON.stringify(row.name)}`);
      assert.ok(/^[A-Za-z0-9_\-./]+$/.test(row.storageKey) && !row.storageKey.includes('..'), `the storage key is generated, not taken from the name: ${row.storageKey}`);
    }
    // an executable posing as text, and a page posing as an image: the bytes decide
    const exe = await t.upload('own', W.id, Buffer.concat([Buffer.from('MZ'), Buffer.alloc(200)]), 'name=notes.txt', 'text/plain');
    const page = await t.upload('own', W.id, Buffer.from('<html><script>alert(1)</script></html>'), 'name=pic.png', 'image/png');
    for (const r of [exe, page]) { assert.ok(r.status >= 400 || r.body.mimeType === 'application/octet-stream', `the claimed type is not believed: ${r.body?.mimeType}`); }
    const download = page.status < 300 ? await fetch(`${t.base}${ws()}/files/${page.body.id}/download`, { headers: t.headers('own') }) : null;
    if (download) { assert.match(download.headers.get('content-disposition') ?? '', /attachment/, 'a page is never shown inline'); assert.equal(download.headers.get('x-content-type-options'), 'nosniff'); }
    console.log(`# stored types: exe-as-text -> ${exe.body?.mimeType}, page-as-image -> ${page.body?.mimeType}`);
    console.log(`# upload names tried ${names.length}, accepted after cleaning ${stored}, executable-as-text status ${exe.status}, page-as-image status ${page.status}`);
    const huge = await fetch(`${t.base}${ws()}/files/upload?name=huge.bin`, { method: 'POST', headers: { 'x-test-user': t.headers('own')['x-test-user'], 'content-type': 'application/octet-stream', 'x-file-mime': 'application/octet-stream', 'content-length': String(2 * 1024 ** 4) }, body: Buffer.alloc(10) }).catch(() => null);
    if (huge) assert.ok(huge.status >= 400, `a declared 2 TB upload is refused (${huge.status})`);
  });

  const hammer = async (who, method, path, body, times) => { const seen = {}; for (let i = 0; i < times; i += 1) { const r = await t.call(who, method, path, body); seen[r.status] = (seen[r.status] ?? 0) + 1; } return seen; };

  test('rate limits bite on the routes that matter: account export (10/min), account deletion (5/min), each person counted on their own', async () => {
    const exportSeen = await hammer('lim1', 'GET', '/session/export', undefined, 14);
    const deleteSeen = await hammer('lim2', 'POST', '/session/delete-account', { confirmEmail: 'wrong@example.com' }, 8);
    console.log(`# account export x14: ${JSON.stringify(exportSeen)}; deletion attempts x8: ${JSON.stringify(deleteSeen)}`);
    assert.ok((exportSeen[429] ?? 0) >= 4, 'export is cut off after 10');
    assert.ok((deleteSeen[429] ?? 0) >= 3, 'deletion attempts are cut off after 5');
    assert.notEqual((await t.call('lim3', 'GET', '/session/export')).status, 429, 'another person is not affected');
  });

  test('guessing secrets is slowed: invitation tokens (30/min per client) and share tokens (120/min per client) answer 429 after the allowance', async () => {
    const inv = {}; for (let i = 0; i < 40; i += 1) { const r = await fetch(`${t.base}/invitations/${'a'.repeat(43)}`); inv[r.status] = (inv[r.status] ?? 0) + 1; }
    const sh = {}; for (let i = 0; i < 130; i += 1) { const r = await fetch(`${t.base}/shared/documents/${'b'.repeat(43)}`); sh[r.status] = (sh[r.status] ?? 0) + 1; }
    console.log(`# invitation guesses x40: ${JSON.stringify(inv)}; share-link guesses x130: ${JSON.stringify(sh)}`);
    assert.ok((inv[429] ?? 0) >= 9, 'invitation guessing is limited'); assert.ok((sh[429] ?? 0) >= 9, 'share guessing is limited');
    assert.ok(!(inv[200] || sh[200]), 'a made-up token is never accepted');
  });

  test('the public API refuses missing, malformed and unknown keys the same way, without saying which part was wrong', async () => {
    const answers = [];
    for (const header of [undefined, 'Bearer', 'Bearer x', `Bearer aven_${'0'.repeat(40)}`, 'Basic abc', `Bearer aven_${'0'.repeat(40)}' OR '1'='1`]) {
      const r = await fetch(`${t.base}/public/workspace`, { headers: header ? { authorization: header } : {} });
      answers.push([r.status, (await r.json().catch(() => ({}))).message]);
    }
    assert.ok(answers.every(([status]) => status === 401), JSON.stringify(answers));
    assert.ok(!answers.some(([, message]) => /hash|database|sql|prisma/i.test(String(message))));
  });

  test('Stripe webhook: unsigned, wrongly signed and replayed (old timestamp) calls are refused; Clerk-style bodies without a signature are refused', async () => {
    const body = JSON.stringify({ id: 'evt_cfg', type: 'customer.subscription.updated', data: { object: {} } });
    const post = async (headers) => (await fetch(`${t.base}/billing/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body })).status;
    const sign = (ts, secret) => `t=${ts},v1=${createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex')}`;
    const now = Math.floor(Date.now() / 1000);
    assert.equal(await post({}), 400, 'no signature');
    assert.equal(await post({ 'stripe-signature': sign(now, 'whsec_wrong') }), 400, 'wrong secret');
    assert.equal(await post({ 'stripe-signature': sign(now - 3600, 'whsec_a2_config') }), 400, 'a replay from an hour ago');
    assert.equal(await post({ 'stripe-signature': `t=${now},v1=${'0'.repeat(64)}` }), 400, 'forged digest');
    assert.equal((await fetch(`${t.base}/billing/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', 'svix-id': 'x', 'svix-signature': 'v1,bad' }, body })).status, 400, 'a different provider’s headers');
  });
});
