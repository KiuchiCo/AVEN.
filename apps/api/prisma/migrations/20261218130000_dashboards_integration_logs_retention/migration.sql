-- CreateTable
CREATE TABLE "dashboards" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "ownerId" UUID,
    "scope" VARCHAR(10) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "preset" VARCHAR(24),
    "layout" JSONB NOT NULL,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "dashboards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dashboard_homes" (
    "workspaceId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "dashboardId" UUID NOT NULL,

    CONSTRAINT "dashboard_homes_pkey" PRIMARY KEY ("workspaceId","userId")
);

-- CreateTable
CREATE TABLE "integration_logs" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "provider" VARCHAR(24) NOT NULL,
    "connectionId" UUID,
    "kind" VARCHAR(12) NOT NULL,
    "status" VARCHAR(8) NOT NULL,
    "message" VARCHAR(300) NOT NULL,
    "details" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "integration_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workspace_retention" (
    "workspaceId" UUID NOT NULL,
    "systemEventsDays" INTEGER NOT NULL DEFAULT 90,
    "agentRunsDays" INTEGER NOT NULL DEFAULT 180,
    "commandRunsDays" INTEGER NOT NULL DEFAULT 90,
    "pulseDigestsDays" INTEGER NOT NULL DEFAULT 90,
    "integrationLogDays" INTEGER NOT NULL DEFAULT 90,
    "updatedById" UUID,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "workspace_retention_pkey" PRIMARY KEY ("workspaceId")
);

-- CreateIndex
CREATE INDEX "dashboards_workspaceId_ownerId_idx" ON "dashboards"("workspaceId", "ownerId");

-- CreateIndex
CREATE INDEX "integration_logs_workspaceId_createdAt_idx" ON "integration_logs"("workspaceId", "createdAt");

-- CreateIndex
CREATE INDEX "integration_logs_connectionId_createdAt_idx" ON "integration_logs"("connectionId", "createdAt");

-- AddForeignKey
ALTER TABLE "dashboards" ADD CONSTRAINT "dashboards_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dashboards" ADD CONSTRAINT "dashboards_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dashboard_homes" ADD CONSTRAINT "dashboard_homes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dashboard_homes" ADD CONSTRAINT "dashboard_homes_dashboardId_fkey" FOREIGN KEY ("dashboardId") REFERENCES "dashboards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integration_logs" ADD CONSTRAINT "integration_logs_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_retention" ADD CONSTRAINT "workspace_retention_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

