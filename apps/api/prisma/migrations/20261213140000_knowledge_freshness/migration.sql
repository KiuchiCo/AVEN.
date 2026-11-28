-- AlterTable
ALTER TABLE "knowledge_items" ADD COLUMN     "reviewEveryDays" INTEGER,
ADD COLUMN     "reviewedAt" TIMESTAMPTZ(3),
ADD COLUMN     "reviewedById" UUID,
ADD COLUMN     "stewardId" UUID,
ADD COLUMN     "supersededById" UUID;
