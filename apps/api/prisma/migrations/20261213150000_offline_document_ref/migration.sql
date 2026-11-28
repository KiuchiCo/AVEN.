-- AlterTable
ALTER TABLE "documents" ADD COLUMN     "clientRef" VARCHAR(80);

-- CreateIndex
CREATE UNIQUE INDEX "documents_workspaceId_createdById_clientRef_key" ON "documents"("workspaceId", "createdById", "clientRef");
