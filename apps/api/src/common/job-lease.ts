import { randomUUID } from 'node:crypto';
import { markJobParked } from '../observability/job-health.js';
import { metrics } from '../observability/metrics.js';
import { scrub } from '../observability/scrub.js';

type Db = { $queryRaw: (query: TemplateStringsArray, ...values: unknown[]) => Promise<unknown> };

/** Failures in a row before a job is recorded as FAILED (visible in readiness). It keeps retrying, slowly: a parked job that never retried would need a person to restart it. */
export const FAILED_AFTER = 5;
/** The longest wait between retries of a failing job. */
export const MAX_BACKOFF_MS = 15 * 60_000;

/** Retry delay after `failures` failures in a row: none for the first two (the next tick tries again, as before), then doubling the job's interval, capped. */
export function backoffMs(failures: number, intervalMs: number) {
  return failures < 3 ? 0 : Math.min(intervalMs * 2 ** (failures - 2), MAX_BACKOFF_MS);
}

/**
 * Makes a timer-driven job run on one API instance at a time. Each instance's timer still fires, but only the one that wins the job's row in `job_leases` runs it:
 *  - the lease (`leaseUntil`) stops two instances running it at once, and expires by itself if the holder crashes;
 *  - `nextRunAt` (90% of the interval after the last start) stops the instances taking turns and running it twice per interval;
 *  - failures are counted, retries back off (bounded), and after FAILED_AFTER in a row the job is marked FAILED with a short scrubbed reason.
 * Not bound to a database (unit tests, or before start-up finishes) it just runs the job, which is exactly the single-instance behaviour.
 */
export class JobLeases {
  private db?: Db;
  readonly owner = randomUUID();
  bind(db: Db) { this.db = db; }

  /** Runs `job` if this instance wins the lease. Returns false when another instance holds it or it is not due; rethrows the job's own error after recording it. */
  /**
   * `spacingMs` is how long after this start the job may be started again (default 90% of the interval). A start-up tick that fires before the first interval tick
   * passes 90% of the time that is left until that tick, so the interval tick right after a restart is not skipped.
   */
  async run(name: string, intervalMs: number, job: () => Promise<unknown>, leaseMs = 10 * 60_000, spacingMs = Math.floor(intervalMs * 0.9)): Promise<boolean> {
    const db = this.db;
    if (!db) { await job(); return true; }
    const claimed = await db.$queryRaw`
      INSERT INTO job_leases (name, "leaseOwner", "leaseUntil", "nextRunAt", "lastStartedAt", "updatedAt")
      VALUES (${name}, ${this.owner}, now() + ${leaseMs}::float8 * interval '1 millisecond', now() + ${spacingMs}::float8 * interval '1 millisecond', now(), now())
      ON CONFLICT (name) DO UPDATE SET "leaseOwner" = ${this.owner}, "leaseUntil" = now() + ${leaseMs}::float8 * interval '1 millisecond',
        "nextRunAt" = now() + ${spacingMs}::float8 * interval '1 millisecond', "lastStartedAt" = now(), "updatedAt" = now()
      WHERE job_leases."leaseUntil" < now() AND job_leases."nextRunAt" <= now()
      RETURNING name` as unknown[];
    if (!claimed.length) { metrics.inc('background_job_lease_skipped_total', { job: name }); return false; }
    try {
      await job();
      await db.$queryRaw`UPDATE job_leases SET "leaseOwner" = NULL, "leaseUntil" = now(), "lastFinishedAt" = now(), "consecutiveFailures" = 0, "lastError" = NULL, "failedAt" = NULL, "updatedAt" = now()
        WHERE name = ${name} AND "leaseOwner" = ${this.owner} RETURNING name`;
      markJobParked(name, false);
      return true;
    } catch (error) {
      const reason = scrub(error instanceof Error ? error.message : String(error), 200);
      const rows = await db.$queryRaw`UPDATE job_leases SET "leaseOwner" = NULL, "leaseUntil" = now(), "lastFinishedAt" = now(), "consecutiveFailures" = "consecutiveFailures" + 1,
        "lastError" = ${reason}, "failedAt" = CASE WHEN "consecutiveFailures" + 1 >= ${FAILED_AFTER}::int THEN COALESCE("failedAt", now()) ELSE "failedAt" END,
        "nextRunAt" = now() + (CASE WHEN "consecutiveFailures" + 1 < 3 THEN 0 ELSE LEAST(${intervalMs}::float8 * power(2, "consecutiveFailures" - 1), ${MAX_BACKOFF_MS}::float8) END) * interval '1 millisecond',
        "updatedAt" = now()
        WHERE name = ${name} AND "leaseOwner" = ${this.owner} RETURNING "consecutiveFailures"` as { consecutiveFailures: number }[];
      markJobParked(name, (rows[0]?.consecutiveFailures ?? 0) >= FAILED_AFTER);
      throw error;
    }
  }
}

export const jobLeases = new JobLeases();
metrics.describe('background_job_lease_skipped_total', 'Timer ticks skipped because another API instance holds the job or it is not due yet, by job.');
