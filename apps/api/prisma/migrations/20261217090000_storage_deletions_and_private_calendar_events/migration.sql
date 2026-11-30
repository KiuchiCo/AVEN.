-- Stored objects still to be removed from file storage after their database records were deleted (retried until they are gone).
CREATE TABLE "storage_deletions" (
    "id" UUID NOT NULL,
    "storageKey" VARCHAR(255) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" VARCHAR(300),
    "nextAttemptAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "storage_deletions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "storage_deletions_storageKey_key" ON "storage_deletions"("storageKey");
CREATE INDEX "storage_deletions_nextAttemptAt_idx" ON "storage_deletions"("nextAttemptAt");

-- Calendar privacy: imported events are visible only to the person who connected the calendar, unless they share it.
ALTER TABLE "calendar_connections" ADD COLUMN "shareEvents" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "calendar_events" ADD COLUMN "privateToId" UUID,
                              ADD COLUMN "sourceConnectionId" UUID,
                              ADD COLUMN "providerPrivate" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "calendar_events_workspaceId_privateToId_idx" ON "calendar_events"("workspaceId", "privateToId");
CREATE INDEX "calendar_events_sourceConnectionId_idx" ON "calendar_events"("sourceConnectionId");
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_privateToId_fkey" FOREIGN KEY ("privateToId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_sourceConnectionId_fkey" FOREIGN KEY ("sourceConnectionId") REFERENCES "calendar_connections"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Existing imported events: an import creates the event and its link in one transaction, so the two were created within moments of each other.
-- Events made in AVEN and later sent to a calendar get their link only when they are sent, which is never in the same instant. Those stay visible to everyone.
UPDATE "calendar_events" e
SET "sourceConnectionId" = l."connectionId", "privateToId" = c."connectedById"
FROM "external_event_links" l
JOIN "calendar_connections" c ON c."id" = l."connectionId"
WHERE l."eventId" = e."id"
  AND e."type" = 'OTHER'
  AND abs(extract(epoch FROM (l."createdAt" - e."createdAt"))) < 0.2;
