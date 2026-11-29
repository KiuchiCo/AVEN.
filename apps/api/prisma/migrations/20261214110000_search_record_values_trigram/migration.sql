-- Workspace search matches database records by any text in their values (values::text ILIKE '%term%'). Before, the API read
-- the newest 3,000 records and searched them in memory, so older records were never found; now the match runs here over all of
-- them, served by this trigram index. Prisma cannot declare an expression index; it leaves this one alone (checked with
-- `prisma migrate diff`), and the DatabaseRecord model in schema.prisma notes that it exists.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS "database_records_values_trgm_idx" ON "database_records" USING GIN (("values"::text) gin_trgm_ops);

-- Newest-first across the workspace's databases: a common word (matching most records) walks this index and stops after the
-- first 12 matches. Measured on 50,000 records: 111 ms (sorting every match) became 3.8 ms; rare words still use the trigram index.
CREATE INDEX IF NOT EXISTS "database_records_workspaceId_updatedAt_id_idx" ON "database_records"("workspaceId", "updatedAt" DESC, "id" DESC);
