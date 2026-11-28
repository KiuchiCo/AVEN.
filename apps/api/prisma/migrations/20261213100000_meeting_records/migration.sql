-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "sourceId" UUID,
ADD COLUMN     "sourceType" VARCHAR(32);

-- CreateTable
CREATE TABLE "meeting_records" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "eventId" UUID,
    "projectId" UUID,
    "title" VARCHAR(200) NOT NULL,
    "occurredOn" DATE,
    "agenda" JSONB NOT NULL DEFAULT '[]',
    "notes" TEXT NOT NULL DEFAULT '',
    "notesKind" VARCHAR(16) NOT NULL DEFAULT 'NOTES',
    "summary" TEXT,
    "proposals" JSONB NOT NULL DEFAULT '[]',
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

CONSTRAINT "meeting_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "meeting_records_workspaceId_updatedAt_idx" ON "meeting_records"("workspaceId", "updatedAt");

-- CreateIndex
CREATE INDEX "meeting_records_workspaceId_eventId_idx" ON "meeting_records"("workspaceId", "eventId");

-- AddForeignKey
ALTER TABLE "meeting_records" ADD CONSTRAINT "meeting_records_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
