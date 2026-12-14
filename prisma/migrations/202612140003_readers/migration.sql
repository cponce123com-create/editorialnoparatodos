-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'READER';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "backup" TEXT,
ADD COLUMN     "notify" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "resetDigest" TEXT,
ADD COLUMN     "resetUntil" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Response" ADD COLUMN     "readerId" TEXT;

-- CreateTable
CREATE TABLE "ReaderItem" (
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "target" TEXT NOT NULL,
    "key" TEXT NOT NULL DEFAULT '',
    "value" TEXT NOT NULL DEFAULT '',
    "updated" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReaderItem_pkey" PRIMARY KEY ("userId","kind","target","key")
);

-- CreateTable
CREATE TABLE "Alert" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "workId" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "seen" BOOLEAN NOT NULL DEFAULT false,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Alert_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReaderItem_kind_target_idx" ON "ReaderItem"("kind", "target");

-- CreateIndex
CREATE INDEX "Alert_userId_created_idx" ON "Alert"("userId", "created");

-- AddForeignKey
ALTER TABLE "ReaderItem" ADD CONSTRAINT "ReaderItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Alert" ADD CONSTRAINT "Alert_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
