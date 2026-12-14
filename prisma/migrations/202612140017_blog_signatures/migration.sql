ALTER TABLE "Work" ADD COLUMN "penName" TEXT NOT NULL DEFAULT '', ADD COLUMN "signatureId" TEXT NOT NULL DEFAULT '';
CREATE INDEX "Work_signatureId_state_idx" ON "Work"("signatureId", "state");
ALTER TABLE "Response" ADD COLUMN "email" TEXT;
