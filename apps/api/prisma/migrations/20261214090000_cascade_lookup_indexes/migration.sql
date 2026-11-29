-- Cascade deletes look up children by the parent id alone (no workspaceId), which the workspace-first indexes cannot serve.
-- Measured on the seeded benchmark database: 6–33 ms per deleted task or document before, well under 1 ms after.
CREATE INDEX "task_comments_taskId_idx" ON "task_comments"("taskId");
CREATE INDEX "task_checklist_items_taskId_idx" ON "task_checklist_items"("taskId");
CREATE INDEX "document_versions_documentId_idx" ON "document_versions"("documentId");
CREATE INDEX "document_comments_documentId_idx" ON "document_comments"("documentId");
