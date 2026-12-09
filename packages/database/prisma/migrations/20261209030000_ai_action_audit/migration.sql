-- AlterTable
ALTER TABLE "ai_actions"
  ADD COLUMN "conversation_id" TEXT,
  ADD COLUMN "action_version" INTEGER,
  ADD COLUMN "undo_payload" JSONB,
  ADD COLUMN "confirmed_at" TIMESTAMPTZ(6),
  ADD COLUMN "cancelled_at" TIMESTAMPTZ(6),
  ADD COLUMN "undone_at" TIMESTAMPTZ(6);

-- CreateIndex
CREATE INDEX "ai_actions_user_conversation_created_idx"
  ON "ai_actions"("user_id", "conversation_id", "created_at");

-- AddForeignKey
ALTER TABLE "ai_actions"
  ADD CONSTRAINT "ai_actions_conversation_id_fkey"
  FOREIGN KEY ("conversation_id") REFERENCES "ai_conversations"("id")
  ON DELETE SET NULL ON UPDATE NO ACTION;
