-- A single dedicated goal per account (1:1). EARMARK goals are not affected.
CREATE UNIQUE INDEX "fin_savings_goals_dedicated_account_key"
  ON "fin_savings_goals" ("account_id")
  WHERE "mode" = 'DEDICATED' AND "account_id" IS NOT NULL;

-- Existing dedicated goals now report the balance of their linked account.
UPDATE "fin_savings_goals" AS goal
SET "current_amount" = account."balance",
    "is_completed" = account."balance" >= goal."target_amount",
    "completed_at" = CASE
      WHEN account."balance" >= goal."target_amount"
        THEN COALESCE(goal."completed_at", NOW())
      ELSE NULL
    END,
    "updated_at" = NOW()
FROM "fin_accounts" AS account
WHERE goal."account_id" = account."id"
  AND goal."mode" = 'DEDICATED';
