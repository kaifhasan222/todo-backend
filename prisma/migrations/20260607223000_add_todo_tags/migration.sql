-- AlterTable
ALTER TABLE "todos"
ADD COLUMN "tags" TEXT[] NOT NULL DEFAULT '{}';
