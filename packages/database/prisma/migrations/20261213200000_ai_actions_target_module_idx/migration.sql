-- CreateIndex
CREATE INDEX "ai_actions_user_module_created_idx" ON "ai_actions"("user_id", "target_module", "created_at");
