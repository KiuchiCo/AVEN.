-- CreateTable
CREATE TABLE "workspace_ai_policies" (
    "workspaceId" UUID NOT NULL,
    "allowRead" BOOLEAN NOT NULL DEFAULT true,
    "allowProposals" BOOLEAN NOT NULL DEFAULT true,
    "allowWebhookSteps" BOOLEAN NOT NULL DEFAULT true,
    "allowAiSteps" BOOLEAN NOT NULL DEFAULT true,
    "updatedById" UUID,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "workspace_ai_policies_pkey" PRIMARY KEY ("workspaceId")
);

-- CreateTable
CREATE TABLE "action_records" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "source" VARCHAR(16) NOT NULL,
    "initiator" VARCHAR(120) NOT NULL,
    "proposedById" UUID NOT NULL,
    "conversationId" UUID,
    "tool" VARCHAR(32) NOT NULL,
    "summary" VARCHAR(300) NOT NULL,
    "targetType" VARCHAR(16),
    "targetId" UUID,
    "before" JSONB,
    "after" JSONB NOT NULL,
    "status" VARCHAR(16) NOT NULL,
    "reversible" BOOLEAN NOT NULL DEFAULT false,
    "decidedById" UUID,
    "decidedAt" TIMESTAMPTZ(3),
    "appliedAt" TIMESTAMPTZ(3),
    "undoneAt" TIMESTAMPTZ(3),
    "error" VARCHAR(300),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "action_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "action_records_workspaceId_status_createdAt_idx" ON "action_records"("workspaceId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "action_records_workspaceId_proposedById_idx" ON "action_records"("workspaceId", "proposedById");

-- AddForeignKey
ALTER TABLE "workspace_ai_policies" ADD CONSTRAINT "workspace_ai_policies_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "action_records" ADD CONSTRAINT "action_records_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
