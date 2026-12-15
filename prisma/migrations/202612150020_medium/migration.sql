-- CreateTable
CREATE TABLE "ImportJob" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "archive" TEXT NOT NULL,
    "selection" JSONB NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "updated" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ImportJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImportItem" (
    "ownerId" TEXT NOT NULL,
    "archive" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "originalUrl" TEXT NOT NULL,
    "originalDate" TIMESTAMP(3),
    "warnings" TEXT[],
    "workId" TEXT NOT NULL,

    CONSTRAINT "ImportItem_pkey" PRIMARY KEY ("ownerId","source")
);

-- CreateTable
CREATE TABLE "ImportAsset" (
    "ownerId" TEXT NOT NULL,
    "digest" TEXT NOT NULL,
    "url" TEXT NOT NULL,

    CONSTRAINT "ImportAsset_pkey" PRIMARY KEY ("ownerId","digest")
);

-- CreateIndex
CREATE UNIQUE INDEX "ImportJob_ownerId_archive_key" ON "ImportJob"("ownerId", "archive");

-- CreateIndex
CREATE UNIQUE INDEX "ImportItem_workId_key" ON "ImportItem"("workId");

-- CreateIndex
CREATE INDEX "ImportItem_ownerId_archive_idx" ON "ImportItem"("ownerId", "archive");

-- CreateIndex
CREATE INDEX "ImportItem_ownerId_importedAt_idx" ON "ImportItem"("ownerId", "importedAt");

-- AddForeignKey
ALTER TABLE "ImportJob" ADD CONSTRAINT "ImportJob_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportItem" ADD CONSTRAINT "ImportItem_ownerId_archive_fkey" FOREIGN KEY ("ownerId", "archive") REFERENCES "ImportJob"("ownerId", "archive") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportItem" ADD CONSTRAINT "ImportItem_workId_fkey" FOREIGN KEY ("workId") REFERENCES "Work"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportAsset" ADD CONSTRAINT "ImportAsset_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
