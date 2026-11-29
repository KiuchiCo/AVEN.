-- AlterTable
-- Where the navigation dock sits (bottom, left or right). Null means the default, bottom. Nullable with no default: a metadata-only change.
ALTER TABLE "users" ADD COLUMN     "dockPosition" VARCHAR(8);
