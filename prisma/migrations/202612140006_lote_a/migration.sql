-- AlterTable
ALTER TABLE "User" ADD COLUMN     "publicShelf" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Work" ADD COLUMN     "episode" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "scheduled" TIMESTAMP(3),
ADD COLUMN     "season" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "seriesId" TEXT;

-- AlterTable
ALTER TABLE "Response" ADD COLUMN     "parentId" TEXT,
ADD COLUMN     "review" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "spoiler" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "Series" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,

    CONSTRAINT "Series_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Revision" (
    "id" TEXT NOT NULL,
    "workId" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Revision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EditorialNote" (
    "id" TEXT NOT NULL,
    "workId" TEXT NOT NULL,
    "quote" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "done" BOOLEAN NOT NULL DEFAULT false,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EditorialNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Preview" (
    "workId" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,
    "snapshot" JSONB NOT NULL,

    CONSTRAINT "Preview_pkey" PRIMARY KEY ("workId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Series_authorId_title_key" ON "Series"("authorId", "title");

-- CreateIndex
CREATE INDEX "Revision_workId_created_idx" ON "Revision"("workId", "created");

-- CreateIndex
CREATE INDEX "EditorialNote_workId_idx" ON "EditorialNote"("workId");

-- CreateIndex
CREATE UNIQUE INDEX "Preview_hash_key" ON "Preview"("hash");

-- CreateIndex
CREATE INDEX "Work_scheduled_idx" ON "Work"("scheduled");

-- CreateIndex
CREATE UNIQUE INDEX "Work_seriesId_season_episode_key" ON "Work"("seriesId", "season", "episode");

-- AddForeignKey
ALTER TABLE "Work" ADD CONSTRAINT "Work_seriesId_fkey" FOREIGN KEY ("seriesId") REFERENCES "Series"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Response" ADD CONSTRAINT "Response_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Response"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Series" ADD CONSTRAINT "Series_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Revision" ADD CONSTRAINT "Revision_workId_fkey" FOREIGN KEY ("workId") REFERENCES "Work"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EditorialNote" ADD CONSTRAINT "EditorialNote_workId_fkey" FOREIGN KEY ("workId") REFERENCES "Work"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Preview" ADD CONSTRAINT "Preview_workId_fkey" FOREIGN KEY ("workId") REFERENCES "Work"("id") ON DELETE CASCADE ON UPDATE CASCADE;
