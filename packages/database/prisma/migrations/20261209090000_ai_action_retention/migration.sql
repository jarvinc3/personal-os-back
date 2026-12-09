-- AlterTable
ALTER TABLE "ai_actions" ADD COLUMN "redacted_at" TIMESTAMPTZ(6);

-- CreateIndex
CREATE INDEX "ai_actions_redacted_created_idx" ON "ai_actions"("redacted_at", "created_at");
