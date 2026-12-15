-- CreateTable
CREATE TABLE "DailyRead" (
    "workId" TEXT NOT NULL,
    "visitor" TEXT NOT NULL,
    "day" TEXT NOT NULL,

    CONSTRAINT "DailyRead_pkey" PRIMARY KEY ("workId","visitor","day")
);

-- AddForeignKey
ALTER TABLE "DailyRead" ADD CONSTRAINT "DailyRead_workId_fkey" FOREIGN KEY ("workId") REFERENCES "Work"("id") ON DELETE CASCADE ON UPDATE CASCADE;
