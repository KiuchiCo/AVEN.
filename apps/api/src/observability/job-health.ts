import { metrics } from './metrics.js';

type Job = { intervalMs: number; lastRun?: number; lastFailure?: number; failures: number; parked?: boolean };
const jobs = new Map<string, Job>();

/** A runner that is actually scheduled in this process (called where its timer starts, so disabled runners never appear). */
export function registerJob(name: string, intervalMs: number) { if (!jobs.has(name)) jobs.set(name, { intervalMs, failures: 0 }); }
/** A run finished (success or failure; failures are counted separately by markJobFailure). */
export function markJobRun(name: string) { const job = jobs.get(name); if (job) { job.lastRun = Date.now(); metrics.set('background_job_last_run_timestamp_seconds', job.lastRun / 1000, { job: name }); } }
export function markJobFailure(name: string) { const job = jobs.get(name); if (job) { job.failures += 1; job.lastFailure = Date.now(); } }

/** Set by the lease helper: the job has failed several times in a row and is being retried slowly. */
export function markJobParked(name: string, parked: boolean) { const job = jobs.get(name); if (job) job.parked = parked; }

/** No secrets and no tenant data: names, ages and counts only. A job is late when it has not finished in three of its own intervals. */
export function jobSummary(now = Date.now()) {
  return [...jobs].map(([name, job]) => {
    const never = job.lastRun === undefined;
    return {
      name, intervalSeconds: Math.round(job.intervalMs / 1000),
      lastRunSecondsAgo: never ? null : Math.max(0, Math.round((now - job.lastRun!) / 1000)),
      failures: job.failures,
      lastFailureSecondsAgo: job.lastFailure === undefined ? null : Math.max(0, Math.round((now - job.lastFailure) / 1000)),
      failed: job.parked === true,
      late: !never && now - job.lastRun! > job.intervalMs * 3,
    };
  });
}

/** Refreshes the lag gauge; call before rendering metrics. */
export function refreshJobMetrics(now = Date.now()) {
  for (const job of jobSummary(now)) if (job.lastRunSecondsAgo !== null) metrics.set('background_job_lag_seconds', job.lastRunSecondsAgo, { job: job.name });
}
export function resetJobs() { jobs.clear(); }

metrics.describe('background_job_last_run_timestamp_seconds', 'Unix time the job last finished a run, by job.');
metrics.describe('background_job_lag_seconds', 'Seconds since the job last finished a run, by job (read when /metrics is scraped).');
