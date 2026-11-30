-- CreateTable
CREATE TABLE "marketplace_listings" (
    "id" UUID NOT NULL,
    "kind" VARCHAR(12) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "summary" VARCHAR(300) NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "creatorWorkspaceId" UUID NOT NULL,
    "creatorUserId" UUID NOT NULL,
    "creatorName" VARCHAR(120) NOT NULL,
    "visibility" VARCHAR(10) NOT NULL,
    "status" VARCHAR(10) NOT NULL,
    "moderationNote" VARCHAR(500),
    "moderatedById" UUID,
    "moderatedAt" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "requirements" JSONB NOT NULL DEFAULT '{}',
    "payload" JSONB NOT NULL,
    "installs" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "marketplace_listings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "marketplace_versions" (
    "id" UUID NOT NULL,
    "listingId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "payload" JSONB NOT NULL,
    "changelog" VARCHAR(500) NOT NULL DEFAULT '',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "marketplace_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "marketplace_installs" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "listingKey" VARCHAR(80) NOT NULL,
    "version" INTEGER NOT NULL,
    "kind" VARCHAR(12) NOT NULL,
    "installedById" UUID NOT NULL,
    "created" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "marketplace_installs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "marketplace_listings_status_visibility_updatedAt_idx" ON "marketplace_listings"("status", "visibility", "updatedAt");

-- CreateIndex
CREATE INDEX "marketplace_listings_creatorWorkspaceId_idx" ON "marketplace_listings"("creatorWorkspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "marketplace_versions_listingId_version_key" ON "marketplace_versions"("listingId", "version");

-- CreateIndex
CREATE INDEX "marketplace_installs_workspaceId_createdAt_idx" ON "marketplace_installs"("workspaceId", "createdAt");

-- AddForeignKey
ALTER TABLE "marketplace_listings" ADD CONSTRAINT "marketplace_listings_creatorWorkspaceId_fkey" FOREIGN KEY ("creatorWorkspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marketplace_versions" ADD CONSTRAINT "marketplace_versions_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "marketplace_listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marketplace_installs" ADD CONSTRAINT "marketplace_installs_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

