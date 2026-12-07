-- Measured on 50,000 tasks in one workspace (EXPLAIN ANALYZE): "recently updated" lists and "my tasks by due date" scanned and sorted the whole set.
-- Additive only: two indexes, no data change. The planner now walks the index and stops after the page.
CREATE INDEX "tasks_workspaceId_updatedAt_idx" ON "tasks"("workspaceId", "updatedAt");
CREATE INDEX "tasks_assigneeId_dueAt_idx" ON "tasks"("assigneeId", "dueAt");
