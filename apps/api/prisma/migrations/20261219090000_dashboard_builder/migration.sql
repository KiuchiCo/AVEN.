-- Additive: version for safe concurrent saves, gridVersion to upgrade older layouts on read, position for switcher order.
ALTER TABLE "dashboards" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN "gridVersion" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN "position" INTEGER NOT NULL DEFAULT 0;
