-- One row per background job, shared by every API instance: who holds the job right now, when it may run next, and how it has been failing.
-- Additive only (a new table). Used by common/job-lease.ts so two instances never run the same timer-driven job twice.
CREATE TABLE "job_leases" (
    "name" VARCHAR(64) NOT NULL,
    "leaseOwner" VARCHAR(64),
    "leaseUntil" TIMESTAMPTZ(3) NOT NULL,
    "nextRunAt" TIMESTAMPTZ(3) NOT NULL,
    "lastStartedAt" TIMESTAMPTZ(3),
    "lastFinishedAt" TIMESTAMPTZ(3),
    "consecutiveFailures" INTEGER NOT NULL DEFAULT 0,
    "lastError" VARCHAR(200),
    "failedAt" TIMESTAMPTZ(3),
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "job_leases_pkey" PRIMARY KEY ("name")
);
