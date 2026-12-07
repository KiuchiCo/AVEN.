-- AI router: tiers and reservations (settled or released exactly once) on the one credit ledger, and the workspace's model quality setting.
ALTER TABLE "ai_usage" ADD COLUMN "status" VARCHAR(10) NOT NULL DEFAULT 'SETTLED',
  ADD COLUMN "tier" VARCHAR(10),
  ADD COLUMN "runId" UUID,
  ADD COLUMN "attempt" INTEGER,
  ADD COLUMN "escalation" VARCHAR(60);
CREATE INDEX "ai_usage_status_createdAt_idx" ON "ai_usage"("status", "createdAt");

ALTER TABLE "workspace_ai_policies" ADD COLUMN "quality" VARCHAR(10) NOT NULL DEFAULT 'BALANCED',
  ADD COLUMN "manualTier" VARCHAR(10);

-- What happened on each model call, for Mission Control: why the router chose the tier, how long it took and why it failed. No prompt text.
ALTER TABLE "ai_usage" ADD COLUMN "reason" VARCHAR(40),
  ADD COLUMN "durationMs" INTEGER,
  ADD COLUMN "failure" VARCHAR(40);

-- Every chat message and every agent attempt reads the ledger by conversation or run.
CREATE INDEX "ai_usage_conversationId_idx" ON "ai_usage"("conversationId");
CREATE INDEX "ai_usage_runId_idx" ON "ai_usage"("runId");
