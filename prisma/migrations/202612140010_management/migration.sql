-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "authorSnapshot" TEXT,
ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "deliveredAt" TIMESTAMP(3),
ADD COLUMN     "paidAt" TIMESTAMP(3),
ADD COLUMN     "paymentRef" TEXT,
ADD COLUMN     "rateBps" INTEGER,
ADD COLUMN     "settlementRef" TEXT,
ADD COLUMN     "titleSnapshot" TEXT;

-- CreateTable
CREATE TABLE "Agreement" (
    "workId" TEXT NOT NULL,
    "rateBps" INTEGER NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "Agreement_pkey" PRIMARY KEY ("workId")
);

-- CreateTable
CREATE TABLE "FrontPage" (
    "revision" INTEGER NOT NULL,
    "settings" JSONB NOT NULL,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FrontPage_pkey" PRIMARY KEY ("revision")
);

-- CreateIndex
CREATE UNIQUE INDEX "Order_paymentRef_key" ON "Order"("paymentRef");

-- CreateIndex
CREATE INDEX "Order_status_created_idx" ON "Order"("status", "created");

-- CreateIndex
CREATE INDEX "Order_workId_created_idx" ON "Order"("workId", "created");

ALTER TABLE "Agreement" ADD CONSTRAINT "rate_range" CHECK ("rateBps" BETWEEN 0 AND 10000);
ALTER TABLE "Order" ADD CONSTRAINT "order_rate_range" CHECK ("rateBps" BETWEEN 0 AND 10000);
