-- CreateEnum
CREATE TYPE "DecisionKind" AS ENUM ('DECISION', 'COMMITMENT');

-- CreateEnum
CREATE TYPE "DecisionStatus" AS ENUM ('PROPOSED', 'ACTIVE', 'SUPERSEDED', 'RETIRED');

-- CreateEnum
CREATE TYPE "DecisionRelation" AS ENUM ('DECIDES', 'DEPENDS_ON', 'IMPLEMENTED_BY', 'SUPERSEDES', 'EVIDENCE_FOR');

-- CreateEnum
CREATE TYPE "LinkedObjectType" AS ENUM ('TASK', 'PROJECT', 'DOCUMENT', 'EVENT', 'DECISION');

-- CreateEnum
CREATE TYPE "ImpactState" AS ENUM ('OPEN', 'ACCEPTED', 'DISMISSED', 'DEFERRED');

-- CreateTable
CREATE TABLE "decisions" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "kind" "DecisionKind" NOT NULL DEFAULT 'DECISION',
    "title" VARCHAR(200) NOT NULL,
    "details" TEXT NOT NULL DEFAULT '',
    "rationale" TEXT,
    "status" "DecisionStatus" NOT NULL DEFAULT 'ACTIVE',
    "ownerId" UUID,
    "decidedBy" VARCHAR(120),
    "decidedOn" DATE,
    "reviewOn" DATE,
    "sourceType" VARCHAR(32),
    "sourceId" UUID,
    "sourceLabel" VARCHAR(200),
    "supersededById" UUID,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "decisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "decision_links" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "decisionId" UUID NOT NULL,
    "targetType" "LinkedObjectType" NOT NULL,
    "targetId" UUID NOT NULL,
    "relation" "DecisionRelation" NOT NULL,
    "note" VARCHAR(240),
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "decision_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "decision_revisions" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "decisionId" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "changes" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "decision_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "decision_impacts" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "decisionId" UUID NOT NULL,
    "revisionId" UUID,
    "targetType" "LinkedObjectType" NOT NULL,
    "targetId" UUID NOT NULL,
    "basis" VARCHAR(16) NOT NULL,
    "reason" VARCHAR(400) NOT NULL,
    "fingerprint" VARCHAR(64) NOT NULL,
    "state" "ImpactState" NOT NULL DEFAULT 'OPEN',
    "resolvedById" UUID,
    "resolvedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "decision_impacts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "decisions_workspaceId_status_updatedAt_idx" ON "decisions"("workspaceId", "status", "updatedAt");

-- CreateIndex
CREATE INDEX "decisions_workspaceId_sourceType_sourceId_idx" ON "decisions"("workspaceId", "sourceType", "sourceId");

-- CreateIndex
CREATE INDEX "decision_links_workspaceId_targetType_targetId_idx" ON "decision_links"("workspaceId", "targetType", "targetId");

-- CreateIndex
CREATE UNIQUE INDEX "decision_links_decisionId_targetType_targetId_relation_key" ON "decision_links"("decisionId", "targetType", "targetId", "relation");

-- CreateIndex
CREATE INDEX "decision_revisions_decisionId_createdAt_idx" ON "decision_revisions"("decisionId", "createdAt");

-- CreateIndex
CREATE INDEX "decision_impacts_workspaceId_state_idx" ON "decision_impacts"("workspaceId", "state");

-- CreateIndex
CREATE UNIQUE INDEX "decision_impacts_decisionId_targetType_targetId_fingerprint_key" ON "decision_impacts"("decisionId", "targetType", "targetId", "fingerprint");

-- AddForeignKey
ALTER TABLE "decisions" ADD CONSTRAINT "decisions_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "decisions" ADD CONSTRAINT "decisions_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "decisions" ADD CONSTRAINT "decisions_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "decisions" ADD CONSTRAINT "decisions_supersededById_fkey" FOREIGN KEY ("supersededById") REFERENCES "decisions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "decision_links" ADD CONSTRAINT "decision_links_decisionId_fkey" FOREIGN KEY ("decisionId") REFERENCES "decisions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "decision_revisions" ADD CONSTRAINT "decision_revisions_decisionId_fkey" FOREIGN KEY ("decisionId") REFERENCES "decisions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "decision_revisions" ADD CONSTRAINT "decision_revisions_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "decision_impacts" ADD CONSTRAINT "decision_impacts_decisionId_fkey" FOREIGN KEY ("decisionId") REFERENCES "decisions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

