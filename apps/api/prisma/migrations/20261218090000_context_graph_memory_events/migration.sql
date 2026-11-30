-- AlterTable
ALTER TABLE "ai_usage" ADD COLUMN     "purpose" VARCHAR(24) NOT NULL DEFAULT 'chat';

-- AlterTable
ALTER TABLE "workspace_ai_policies" ADD COLUMN     "allowMemory" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "maxCreditsPerRun" INTEGER NOT NULL DEFAULT 40,
ADD COLUMN     "memberMonthlyCredits" INTEGER;

-- CreateTable
CREATE TABLE "graph_links" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "fromType" VARCHAR(16) NOT NULL,
    "fromId" UUID NOT NULL,
    "toType" VARCHAR(16) NOT NULL,
    "toId" UUID NOT NULL,
    "relation" VARCHAR(24) NOT NULL,
    "note" VARCHAR(240),
    "origin" VARCHAR(16) NOT NULL DEFAULT 'PERSON',
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removedAt" TIMESTAMPTZ(3),
    "removedById" UUID,

    CONSTRAINT "graph_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "memory_items" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "scope" VARCHAR(12) NOT NULL,
    "ownerId" UUID,
    "projectId" UUID,
    "agentKey" VARCHAR(64),
    "kind" VARCHAR(16) NOT NULL,
    "subject" VARCHAR(120) NOT NULL,
    "content" VARCHAR(2000) NOT NULL,
    "status" VARCHAR(12) NOT NULL,
    "sensitive" BOOLEAN NOT NULL DEFAULT false,
    "consentAt" TIMESTAMPTZ(3),
    "sourceType" VARCHAR(24) NOT NULL,
    "sourceId" UUID,
    "sourceLabel" VARCHAR(200),
    "reason" VARCHAR(300),
    "fingerprint" VARCHAR(64) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "expiresAt" TIMESTAMPTZ(3),
    "lastUsedAt" TIMESTAMPTZ(3),
    "useCount" INTEGER NOT NULL DEFAULT 0,
    "createdById" UUID,
    "reviewedById" UUID,
    "reviewedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "memory_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "memory_versions" (
    "id" UUID NOT NULL,
    "memoryId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "subject" VARCHAR(120) NOT NULL,
    "content" VARCHAR(2000) NOT NULL,
    "status" VARCHAR(12) NOT NULL,
    "changedById" UUID,
    "note" VARCHAR(200),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "memory_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_events" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "type" VARCHAR(40) NOT NULL,
    "entityType" VARCHAR(16) NOT NULL,
    "entityId" UUID NOT NULL,
    "actorId" UUID,
    "data" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "system_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "graph_links_workspaceId_fromType_fromId_idx" ON "graph_links"("workspaceId", "fromType", "fromId");

-- CreateIndex
CREATE INDEX "graph_links_workspaceId_toType_toId_idx" ON "graph_links"("workspaceId", "toType", "toId");

-- CreateIndex
CREATE INDEX "memory_items_workspaceId_status_scope_idx" ON "memory_items"("workspaceId", "status", "scope");

-- CreateIndex
CREATE INDEX "memory_items_workspaceId_subject_idx" ON "memory_items"("workspaceId", "subject");

-- CreateIndex
CREATE INDEX "memory_items_ownerId_idx" ON "memory_items"("ownerId");

-- CreateIndex
CREATE INDEX "memory_items_projectId_idx" ON "memory_items"("projectId");

-- CreateIndex
CREATE UNIQUE INDEX "memory_items_workspaceId_fingerprint_key" ON "memory_items"("workspaceId", "fingerprint");

-- CreateIndex
CREATE UNIQUE INDEX "memory_versions_memoryId_version_key" ON "memory_versions"("memoryId", "version");

-- CreateIndex
CREATE INDEX "system_events_workspaceId_createdAt_idx" ON "system_events"("workspaceId", "createdAt");

-- CreateIndex
CREATE INDEX "system_events_workspaceId_entityType_entityId_createdAt_idx" ON "system_events"("workspaceId", "entityType", "entityId", "createdAt");

-- CreateIndex
CREATE INDEX "system_events_createdAt_idx" ON "system_events"("createdAt");

-- AddForeignKey
ALTER TABLE "graph_links" ADD CONSTRAINT "graph_links_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memory_items" ADD CONSTRAINT "memory_items_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memory_items" ADD CONSTRAINT "memory_items_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memory_items" ADD CONSTRAINT "memory_items_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memory_versions" ADD CONSTRAINT "memory_versions_memoryId_fkey" FOREIGN KEY ("memoryId") REFERENCES "memory_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "system_events" ADD CONSTRAINT "system_events_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- One live link per pair of objects and relation; removed links stay for the history.
CREATE UNIQUE INDEX "graph_links_live_key" ON "graph_links"("workspaceId", "fromType", "fromId", "toType", "toId", "relation") WHERE "removedAt" IS NULL;
