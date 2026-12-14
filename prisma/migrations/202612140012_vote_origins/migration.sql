-- CreateTable
CREATE TABLE "VoteOrigin" (
    "day" TEXT NOT NULL,
    "ipHash" TEXT NOT NULL,
    "workId" TEXT NOT NULL,
    "visitor" TEXT NOT NULL,

    CONSTRAINT "VoteOrigin_pkey" PRIMARY KEY ("day","ipHash","workId","visitor")
);
