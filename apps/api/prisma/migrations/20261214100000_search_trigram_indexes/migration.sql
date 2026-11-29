-- Workspace search matches text anywhere in a title, description or document (ILIKE '%term%'), which a B-tree index cannot answer.
-- Trigram GIN indexes can: on the seeded benchmark a rare word in documents went from a 28 ms scan of every document to an index lookup.
-- Only the columns search reads on the large tables; knowledge, events and projects stay as they are (their scans measured under 2 ms).
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS "tasks_title_trgm_idx" ON "tasks" USING GIN ("title" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "tasks_description_trgm_idx" ON "tasks" USING GIN ("description" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "documents_title_trgm_idx" ON "documents" USING GIN ("title" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "documents_content_trgm_idx" ON "documents" USING GIN ("content" gin_trgm_ops);
