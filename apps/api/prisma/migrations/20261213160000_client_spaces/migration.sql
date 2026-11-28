
-- CreateTable
CREATE TABLE "client_spaces" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "intro" VARCHAR(2000) NOT NULL DEFAULT '',
    "createdById" UUID NOT NULL,
    "revokedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "client_spaces_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "client_space_items" (
    "id" UUID NOT NULL,
    "spaceId" UUID NOT NULL,
    "itemType" VARCHAR(16) NOT NULL,
    "itemId" UUID NOT NULL,
    "addedById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "client_space_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "client_space_members" (
    "id" UUID NOT NULL,
    "spaceId" UUID NOT NULL,
    "email" VARCHAR(320) NOT NULL,
    "userId" UUID,
    "tokenHash" VARCHAR(64) NOT NULL,
    "invitedById" UUID NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "acceptedAt" TIMESTAMPTZ(3),
    "revokedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "client_space_members_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "client_spaces_workspaceId_projectId_idx" ON "client_spaces"("workspaceId", "projectId");

-- CreateIndex
CREATE UNIQUE INDEX "client_space_items_spaceId_itemType_itemId_key" ON "client_space_items"("spaceId", "itemType", "itemId");

-- CreateIndex
CREATE UNIQUE INDEX "client_space_members_tokenHash_key" ON "client_space_members"("tokenHash");

-- CreateIndex
CREATE INDEX "client_space_members_spaceId_idx" ON "client_space_members"("spaceId");

-- CreateIndex
CREATE INDEX "client_space_members_userId_idx" ON "client_space_members"("userId");

-- AddForeignKey
ALTER TABLE "client_spaces" ADD CONSTRAINT "client_spaces_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_spaces" ADD CONSTRAINT "client_spaces_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_space_items" ADD CONSTRAINT "client_space_items_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "client_spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_space_members" ADD CONSTRAINT "client_space_members_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "client_spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

