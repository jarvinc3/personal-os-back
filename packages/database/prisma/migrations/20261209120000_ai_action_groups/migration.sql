-- AlterTable
ALTER TABLE "ai_actions" ADD COLUMN "group_id" TEXT;

-- CreateIndex
CREATE INDEX "ai_actions_user_group_created_idx"
  ON "ai_actions"("user_id", "group_id", "created_at");
