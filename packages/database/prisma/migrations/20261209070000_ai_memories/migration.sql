-- CreateTable
CREATE TABLE "ai_memories" (
  "id" TEXT NOT NULL DEFAULT (extensions.uuid_generate_v4())::text,
  "user_id" TEXT NOT NULL,
  "module_slug" TEXT,
  "content" TEXT NOT NULL,
  "conversation_id" TEXT,
  "confirmed" BOOLEAN NOT NULL DEFAULT false,
  "last_used_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ai_memories_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_memories_user_confirmed_idx" ON "ai_memories"("user_id", "confirmed");

-- CreateIndex
CREATE INDEX "ai_memories_user_module_idx" ON "ai_memories"("user_id", "module_slug");

-- CreateIndex
CREATE INDEX "ai_memories_conversation_idx" ON "ai_memories"("conversation_id");

-- AddForeignKey
ALTER TABLE "ai_memories"
  ADD CONSTRAINT "ai_memories_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id")
  ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "ai_memories"
  ADD CONSTRAINT "ai_memories_conversation_id_fkey"
  FOREIGN KEY ("conversation_id") REFERENCES "ai_conversations"("id")
  ON DELETE SET NULL ON UPDATE NO ACTION;

ALTER TABLE "ai_memories" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "ai_memories" FROM PUBLIC;
DO $$
DECLARE api_role TEXT;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF to_regrole(api_role) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON TABLE ai_memories FROM %I', api_role);
    END IF;
  END LOOP;
END;
$$;
