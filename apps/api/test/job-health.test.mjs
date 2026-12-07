import assert from 'node:assert/strict';
import test from 'node:test';
import { jobSummary, markJobFailure, markJobRun, refreshJobMetrics, registerJob, resetJobs } from '../dist/observability/job-health.js';
import { reportJobFailure } from '../dist/observability/error-reporter.js';
import { metrics } from '../dist/observability/metrics.js';

test('job health: a registered runner reports its last run, failures and lateness, and nothing else', () => {
  resetJobs();
  registerJob('demo', 10_000);
  markJobRun('unregistered'); // a runner that never started is ignored, not invented
  assert.deepEqual(jobSummary().map((j) => j.name), ['demo']);
  assert.equal(jobSummary()[0].lastRunSecondsAgo, null);
  assert.equal(jobSummary()[0].late, false); // never ran yet is "waiting", not "late"
  markJobRun('demo');
  reportJobFailure('demo', new Error('boom')); // the shared failure reporter feeds the same ledger
  const [job] = jobSummary();
  assert.equal(job.failures, 1);
  assert.equal(job.late, false);
  assert.equal(jobSummary(Date.now() + 31_000)[0].late, true); // more than three intervals without a finished run
  refreshJobMetrics(Date.now() + 31_000);
  assert.match(metrics.render(), /background_job_lag_seconds\{job="demo"\} 3[01]/);
  assert.ok(!JSON.stringify(jobSummary()).includes('boom')); // no error text leaves through the summary
  markJobFailure('demo'); resetJobs();
});
