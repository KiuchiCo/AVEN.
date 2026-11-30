-- CreateTable
CREATE TABLE "document_suggestions" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "documentId" UUID NOT NULL,
    "blockId" VARCHAR(64) NOT NULL,
    "kind" VARCHAR(24) NOT NULL,
    "original" TEXT NOT NULL,
    "replacement" TEXT NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "origin" VARCHAR(8) NOT NULL,
    "status" VARCHAR(8) NOT NULL DEFAULT 'OPEN',
    "baseUpdatedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdById" UUID NOT NULL,
    "decidedById" UUID,
    "decidedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_suggestions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "scenarios" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "changes" JSONB NOT NULL DEFAULT '[]',
    "status" VARCHAR(10) NOT NULL DEFAULT 'DRAFT',
    "baseline" JSONB NOT NULL DEFAULT '{}',
    "appliedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "scenarios_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "learning_packs" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "visibility" VARCHAR(10) NOT NULL DEFAULT 'PERSONAL',
    "sources" JSONB NOT NULL,
    "objectives" JSONB NOT NULL DEFAULT '[]',
    "summary" TEXT NOT NULL DEFAULT '',
    "origin" VARCHAR(8) NOT NULL DEFAULT 'RULE',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "learning_packs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "learning_items" (
    "id" UUID NOT NULL,
    "packId" UUID NOT NULL,
    "kind" VARCHAR(10) NOT NULL,
    "prompt" VARCHAR(1000) NOT NULL,
    "answer" VARCHAR(2000) NOT NULL,
    "choices" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "objectiveId" VARCHAR(40),
    "citation" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "learning_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "learning_card_states" (
    "itemId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "packId" UUID NOT NULL,
    "easiness" DOUBLE PRECISION NOT NULL DEFAULT 2.5,
    "interval" INTEGER NOT NULL DEFAULT 0,
    "repetitions" INTEGER NOT NULL DEFAULT 0,
    "lapses" INTEGER NOT NULL DEFAULT 0,
    "dueAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastReviewedAt" TIMESTAMPTZ(3),
    "lastGrade" INTEGER,

    CONSTRAINT "learning_card_states_pkey" PRIMARY KEY ("itemId","userId")
);

-- CreateTable
CREATE TABLE "learning_reviews" (
    "id" UUID NOT NULL,
    "itemId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "grade" INTEGER NOT NULL,
    "correct" BOOLEAN NOT NULL,
    "mode" VARCHAR(6) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "learning_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "document_suggestions_documentId_status_idx" ON "document_suggestions"("documentId", "status");

-- CreateIndex
CREATE INDEX "scenarios_workspaceId_projectId_updatedAt_idx" ON "scenarios"("workspaceId", "projectId", "updatedAt");

-- CreateIndex
CREATE INDEX "learning_packs_workspaceId_createdById_idx" ON "learning_packs"("workspaceId", "createdById");

-- CreateIndex
CREATE INDEX "learning_items_packId_idx" ON "learning_items"("packId");

-- CreateIndex
CREATE INDEX "learning_card_states_workspaceId_userId_dueAt_idx" ON "learning_card_states"("workspaceId", "userId", "dueAt");

-- CreateIndex
CREATE INDEX "learning_reviews_userId_itemId_createdAt_idx" ON "learning_reviews"("userId", "itemId", "createdAt");

-- AddForeignKey
ALTER TABLE "document_suggestions" ADD CONSTRAINT "document_suggestions_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_suggestions" ADD CONSTRAINT "document_suggestions_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scenarios" ADD CONSTRAINT "scenarios_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scenarios" ADD CONSTRAINT "scenarios_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_packs" ADD CONSTRAINT "learning_packs_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_items" ADD CONSTRAINT "learning_items_packId_fkey" FOREIGN KEY ("packId") REFERENCES "learning_packs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_card_states" ADD CONSTRAINT "learning_card_states_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "learning_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_card_states" ADD CONSTRAINT "learning_card_states_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_reviews" ADD CONSTRAINT "learning_reviews_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "learning_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

