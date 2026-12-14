-- AlterTable
ALTER TABLE "User" ADD COLUMN     "googleSub" TEXT;

-- AlterTable
ALTER TABLE "Work" ADD COLUMN     "articleHtml" TEXT,
ADD COLUMN     "coverAlt" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "coverCaption" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "coverCredit" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "GoogleAttempt" (
    "hash" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,
    "session" TEXT,

    CONSTRAINT "GoogleAttempt_pkey" PRIMARY KEY ("hash")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_googleSub_key" ON "User"("googleSub");
