-- AlterTable
ALTER TABLE "User" ADD COLUMN     "craft" TEXT NOT NULL DEFAULT 'AUTHOR';

-- CreateTable
CREATE TABLE "Edition" (
    "excerpt" TEXT NOT NULL DEFAULT '',
    "earlier" JSONB NOT NULL DEFAULT '[]',
    "workId" TEXT NOT NULL,
    "stage" TEXT NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "manuscript" TEXT NOT NULL,
    "authorName" TEXT NOT NULL,
    "biography" TEXT NOT NULL DEFAULT '',
    "collection" TEXT NOT NULL DEFAULT 'originales',
    "credits" TEXT NOT NULL DEFAULT '',
    "rights" TEXT NOT NULL DEFAULT '',
    "dedication" TEXT NOT NULL DEFAULT '',
    "art" BYTEA,
    "editorId" TEXT,
    "copyId" TEXT,
    "designId" TEXT,
    "history" JSONB NOT NULL DEFAULT '[]',
    "updated" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Edition_pkey" PRIMARY KEY ("workId")
);

-- CreateTable
CREATE TABLE "OpenCall" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "rules" TEXT NOT NULL,
    "deadline" TIMESTAMP(3) NOT NULL,
    "closed" BOOLEAN NOT NULL DEFAULT false,
    "result" TEXT,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OpenCall_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Submission" (
    "id" TEXT NOT NULL,
    "callId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "byline" TEXT NOT NULL,
    "manuscript" TEXT NOT NULL,
    "selected" BOOLEAN NOT NULL DEFAULT false,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Submission_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Edition_stage_idx" ON "Edition"("stage");

-- CreateIndex
CREATE UNIQUE INDEX "Submission_callId_userId_key" ON "Submission"("callId", "userId");

-- AddForeignKey
ALTER TABLE "Edition" ADD CONSTRAINT "Edition_workId_fkey" FOREIGN KEY ("workId") REFERENCES "Work"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Submission" ADD CONSTRAINT "Submission_callId_fkey" FOREIGN KEY ("callId") REFERENCES "OpenCall"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
