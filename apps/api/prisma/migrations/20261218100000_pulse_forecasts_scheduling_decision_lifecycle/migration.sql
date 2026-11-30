-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "DecisionStatus" ADD VALUE 'DRAFT';
ALTER TYPE "DecisionStatus" ADD VALUE 'UNDER_REVIEW';
ALTER TYPE "DecisionStatus" ADD VALUE 'APPROVED';
ALTER TYPE "DecisionStatus" ADD VALUE 'REVERSED';
ALTER TYPE "DecisionStatus" ADD VALUE 'ARCHIVED';

-- AlterTable
ALTER TABLE "decisions" ADD COLUMN     "approvedAt" TIMESTAMPTZ(3),
ADD COLUMN     "approvedById" UUID,
ADD COLUMN     "options" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "outcome" TEXT,
ADD COLUMN     "outcomeAt" TIMESTAMPTZ(3),
ADD COLUMN     "outcomeStatus" VARCHAR(16),
ADD COLUMN     "risks" JSONB NOT NULL DEFAULT '[]';

-- CreateTable
CREATE TABLE "pulse_preferences" (
    "workspaceId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "frequency" VARCHAR(8) NOT NULL DEFAULT 'DAILY',
    "categories" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pulse_preferences_pkey" PRIMARY KEY ("workspaceId","userId")
);

-- CreateTable
CREATE TABLE "pulse_feedback" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "insightKey" VARCHAR(160) NOT NULL,
    "state" VARCHAR(12),
    "rating" VARCHAR(12),
    "evidence" VARCHAR(64) NOT NULL,
    "until" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pulse_feedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pulse_digests" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "scope" VARCHAR(12) NOT NULL,
    "scopeId" VARCHAR(36) NOT NULL DEFAULT '',
    "period" VARCHAR(8) NOT NULL,
    "day" DATE NOT NULL,
    "total" INTEGER NOT NULL,
    "high" INTEGER NOT NULL,
    "insights" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pulse_digests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_risk_snapshots" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "day" DATE NOT NULL,
    "score" INTEGER NOT NULL,
    "level" VARCHAR(8) NOT NULL,
    "factors" JSONB NOT NULL,
    "forecast" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "project_risk_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_estimates" (
    "taskId" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "minutes" INTEGER NOT NULL,
    "setById" UUID NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "task_estimates_pkey" PRIMARY KEY ("taskId")
);

-- CreateTable
CREATE TABLE "work_preferences" (
    "workspaceId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "timeZone" VARCHAR(64) NOT NULL DEFAULT 'UTC',
    "dayStart" VARCHAR(5) NOT NULL DEFAULT '09:00',
    "dayEnd" VARCHAR(5) NOT NULL DEFAULT '17:00',
    "workDays" INTEGER[] DEFAULT ARRAY[1, 2, 3, 4, 5]::INTEGER[],
    "focusBlockMinutes" INTEGER NOT NULL DEFAULT 90,
    "protectFocus" BOOLEAN NOT NULL DEFAULT true,
    "defaultTaskMinutes" INTEGER NOT NULL DEFAULT 60,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "work_preferences_pkey" PRIMARY KEY ("workspaceId","userId")
);

-- CreateTable
CREATE TABLE "schedule_plans" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "strategy" VARCHAR(16) NOT NULL,
    "horizonStart" TIMESTAMPTZ(3) NOT NULL,
    "horizonEnd" TIMESTAMPTZ(3) NOT NULL,
    "status" VARCHAR(12) NOT NULL DEFAULT 'DRAFT',
    "blocks" JSONB NOT NULL,
    "unscheduled" JSONB NOT NULL DEFAULT '[]',
    "stats" JSONB NOT NULL DEFAULT '{}',
    "acceptedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "schedule_plans_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "pulse_feedback_workspaceId_userId_insightKey_key" ON "pulse_feedback"("workspaceId", "userId", "insightKey");

-- CreateIndex
CREATE INDEX "pulse_digests_workspaceId_userId_day_idx" ON "pulse_digests"("workspaceId", "userId", "day");

-- CreateIndex
CREATE UNIQUE INDEX "pulse_digests_workspaceId_userId_scope_scopeId_period_day_key" ON "pulse_digests"("workspaceId", "userId", "scope", "scopeId", "period", "day");

-- CreateIndex
CREATE INDEX "project_risk_snapshots_workspaceId_day_idx" ON "project_risk_snapshots"("workspaceId", "day");

-- CreateIndex
CREATE UNIQUE INDEX "project_risk_snapshots_projectId_day_key" ON "project_risk_snapshots"("projectId", "day");

-- CreateIndex
CREATE INDEX "task_estimates_workspaceId_idx" ON "task_estimates"("workspaceId");

-- CreateIndex
CREATE INDEX "schedule_plans_workspaceId_userId_createdAt_idx" ON "schedule_plans"("workspaceId", "userId", "createdAt");

-- AddForeignKey
ALTER TABLE "pulse_preferences" ADD CONSTRAINT "pulse_preferences_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pulse_feedback" ADD CONSTRAINT "pulse_feedback_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pulse_digests" ADD CONSTRAINT "pulse_digests_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_risk_snapshots" ADD CONSTRAINT "project_risk_snapshots_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_risk_snapshots" ADD CONSTRAINT "project_risk_snapshots_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_estimates" ADD CONSTRAINT "task_estimates_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_estimates" ADD CONSTRAINT "task_estimates_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_preferences" ADD CONSTRAINT "work_preferences_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "schedule_plans" ADD CONSTRAINT "schedule_plans_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

