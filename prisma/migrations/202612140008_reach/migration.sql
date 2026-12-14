-- AlterTable
ALTER TABLE "User" ADD COLUMN     "country" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "links" JSONB NOT NULL DEFAULT '[]';

-- AlterTable
ALTER TABLE "Work" ADD COLUMN     "launch" TIMESTAMP(3),
ADD COLUMN     "mood" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "tags" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "campaign" TEXT,
ADD COLUMN     "preorder" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "Campaign" (
    "id" TEXT NOT NULL,
    "workId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Campaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Activity" (
    "workId" TEXT NOT NULL,
    "visit" TEXT NOT NULL,
    "visitor" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "campaign" TEXT,
    "progress" INTEGER NOT NULL DEFAULT 0,
    "seconds" INTEGER NOT NULL DEFAULT 0,
    "reading" BOOLEAN NOT NULL DEFAULT false,
    "shares" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Activity_pkey" PRIMARY KEY ("workId","visit")
);

-- CreateTable
CREATE TABLE "Audience" (
    "authorId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "gained" INTEGER NOT NULL DEFAULT 0,
    "lost" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Audience_pkey" PRIMARY KEY ("authorId","day")
);

-- CreateIndex
CREATE UNIQUE INDEX "Campaign_workId_label_key" ON "Campaign"("workId", "label");

-- CreateIndex
CREATE INDEX "Activity_day_workId_idx" ON "Activity"("day", "workId");

-- AddForeignKey
ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_workId_fkey" FOREIGN KEY ("workId") REFERENCES "Work"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Activity" ADD CONSTRAINT "Activity_workId_fkey" FOREIGN KEY ("workId") REFERENCES "Work"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Only free, published text is indexed.
CREATE INDEX "Work_free_text" ON "Work" USING GIN(to_tsvector('spanish', "content")) WHERE "state" = 'PUBLISHED' AND "cents" = 0;
