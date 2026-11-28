-- CreateTable
CREATE TABLE "capture_items" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "channel" VARCHAR(16) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "content" TEXT NOT NULL,
    "projectId" UUID,
    "submitterId" UUID,
    "submitterName" VARCHAR(120),
    "submitterEmail" VARCHAR(320),
    "suggestion" JSONB NOT NULL,
    "status" VARCHAR(16) NOT NULL DEFAULT 'NEW',
    "assigneeId" UUID,
    "routedType" VARCHAR(16),
    "routedId" UUID,
    "history" JSONB NOT NULL DEFAULT '[]',
    "idempotencyKey" VARCHAR(64),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "capture_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "capture_items_workspaceId_status_createdAt_idx" ON "capture_items"("workspaceId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "capture_items_workspaceId_projectId_idx" ON "capture_items"("workspaceId", "projectId");

-- CreateIndex
CREATE UNIQUE INDEX "capture_items_workspaceId_idempotencyKey_key" ON "capture_items"("workspaceId", "idempotencyKey");

-- AddForeignKey
ALTER TABLE "capture_items" ADD CONSTRAINT "capture_items_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
