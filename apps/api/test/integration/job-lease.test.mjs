import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';
import { JobLeases, backoffMs, FAILED_AFTER } from '../../dist/common/job-lease.js';

// Two API instances share one database. Each has its own JobLeases (its own owner id), exactly like two processes.
describe('background jobs run on one instance at a time', { skip }, () => {
  let t; const jobs = []; const unique = (label) => { const name = `test-${label}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`; jobs.push(name); return name; };
  const instance = () => { const leases = new JobLeases(); leases.bind(t.prisma); return leases; };
  const row = (name) => t.prisma.jobLease.findUnique({ where: { name } });
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  before(async () => { t = await boot(); });
  after(async () => { await t.prisma.jobLease.deleteMany({ where: { name: { in: jobs } } }); await t?.close(); });

  test('two instances ticking at once run the job exactly once', async () => {
    const name = unique('once'); const a = instance(); const b = instance(); let runs = 0;
    const job = async () => { runs += 1; await sleep(150); };
    const results = await Promise.all([a.run(name, 60_000, job), b.run(name, 60_000, job)]);
    assert.equal(runs, 1);
    assert.deepEqual(results.sort(), [false, true]);
  });

  test('the other instance cannot run it again until the interval has passed, even after it finished', async () => {
    const name = unique('interval'); const a = instance(); const b = instance(); let runs = 0;
    assert.equal(await a.run(name, 60_000, async () => { runs += 1; }), true);
    assert.equal(await b.run(name, 60_000, async () => { runs += 1; }), false);
    assert.equal(await a.run(name, 60_000, async () => { runs += 1; }), false);
    assert.equal(runs, 1);
    await t.prisma.jobLease.update({ where: { name }, data: { nextRunAt: new Date(Date.now() - 1000) } }); // time passes
    assert.equal(await b.run(name, 60_000, async () => { runs += 1; }), true);
    assert.equal(runs, 2);
  });

  test('a crashed holder does not block the job for ever: its lease expires', async () => {
    const name = unique('crash'); const a = instance(); const b = instance();
    void a.run(name, 100, () => new Promise(() => undefined), 200); // never finishes, as if the process died holding it
    await sleep(100);
    assert.equal(await b.run(name, 100, async () => undefined), false, 'still held');
    await sleep(300);
    assert.equal(await b.run(name, 100, async () => undefined), true, 'lease expired, another instance takes over');
  });

  test('failures are recorded, retried with a bounded backoff, then marked FAILED, and a success clears it', async () => {
    const name = unique('fail'); const a = instance(); const boom = async () => { throw new Error('upstream said no: Bearer abcdefghijklmnop1234567890'); };
    for (let i = 1; i <= FAILED_AFTER; i += 1) {
      await assert.rejects(a.run(name, 1000, boom), /upstream said no/); // the caller still sees the job's own error
      const state = await row(name);
      assert.equal(state.consecutiveFailures, i);
      assert.ok(!state.lastError.includes('abcdefghijklmnop1234567890'), 'the stored reason is scrubbed');
      assert.equal(state.failedAt !== null, i >= FAILED_AFTER);
      const wait = state.nextRunAt.getTime() - state.lastFinishedAt.getTime();
      assert.ok(wait <= 15 * 60_000 + 1000, 'backoff is bounded');
      if (i < 3) assert.ok(wait <= 900, 'the first failures retry on the next tick'); else assert.ok(wait >= backoffMs(i, 1000) - 50);
      await t.prisma.jobLease.update({ where: { name }, data: { nextRunAt: new Date(Date.now() - 1000) } });
    }
    assert.equal(await a.run(name, 1000, async () => undefined), true);
    const healed = await row(name);
    assert.equal(healed.consecutiveFailures, 0); assert.equal(healed.failedAt, null); assert.equal(healed.lastError, null);
  });

  test('a start-up tick does not make the first interval tick after a restart skip', async () => {
    const name = unique('startup'); const a = instance(); const noted = unique('startup-old'); let runs = 0;
    // Interval 1000 ms, start-up tick 300 ms in, so the interval tick comes 700 ms later: spacing = 90% of the 700 ms left.
    assert.equal(await a.run(name, 1000, async () => { runs += 1; }, undefined, Math.floor(0.9 * 700)), true);
    await sleep(720);
    assert.equal(await a.run(name, 1000, async () => { runs += 1; }), true, 'the interval tick runs');
    // The old behaviour (spacing 90% of the whole interval) skipped it; kept as a reference so the reason for the option stays visible.
    assert.equal(await a.run(noted, 1000, async () => undefined), true);
    await sleep(720);
    assert.equal(await a.run(noted, 1000, async () => undefined), false);
    assert.equal(runs, 2);
    // And a second instance still cannot run it twice inside the spacing.
    const b = instance(); assert.equal(await b.run(name, 1000, async () => { runs += 1; }), false); assert.equal(runs, 2);
  });

  test('backoffMs: nothing for the first two failures, then doubling, capped at 15 minutes', () => {
    assert.deepEqual([1, 2].map((n) => backoffMs(n, 60_000)), [0, 0]);
    assert.deepEqual([3, 4, 5].map((n) => backoffMs(n, 60_000)), [120_000, 240_000, 480_000]);
    assert.equal(backoffMs(20, 60_000), 15 * 60_000);
  });

  test('without a database it simply runs the job (one instance, tests)', async () => {
    let runs = 0; const loose = new JobLeases();
    assert.equal(await loose.run('x', 1000, async () => { runs += 1; }), true); assert.equal(runs, 1);
  });
});
