CREATE TABLE "experience_profiles" (
  "userId" UUID NOT NULL PRIMARY KEY,
  "data" JSONB NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL
);

CREATE TABLE "experience_content" (
  "key" VARCHAR(80) NOT NULL PRIMARY KEY,
  "slot" VARCHAR(80) NOT NULL,
  "draft" JSONB,
  "approved" JSONB,
  "published" JSONB,
  "publishedVersion" INTEGER NOT NULL DEFAULT 0,
  "disabled" BOOLEAN NOT NULL DEFAULT false,
  "updatedBy" VARCHAR(255) NOT NULL,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL
);

CREATE TABLE "experience_content_versions" (
  "contentKey" VARCHAR(80) NOT NULL,
  "version" INTEGER NOT NULL,
  "body" JSONB NOT NULL,
  "publishedBy" VARCHAR(255) NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "experience_content_versions_pkey" PRIMARY KEY ("contentKey", "version")
);

CREATE TABLE "experience_registry_entries" (
  "kind" VARCHAR(12) NOT NULL,
  "key" VARCHAR(40) NOT NULL,
  "data" JSONB NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  CONSTRAINT "experience_registry_entries_pkey" PRIMARY KEY ("kind", "key")
);

CREATE TABLE "experience_events" (
  "id" UUID NOT NULL PRIMARY KEY,
  "name" VARCHAR(40) NOT NULL,
  "audience" VARCHAR(40),
  "page" VARCHAR(80),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "experience_events_createdAt_name_idx" ON "experience_events"("createdAt", "name");
