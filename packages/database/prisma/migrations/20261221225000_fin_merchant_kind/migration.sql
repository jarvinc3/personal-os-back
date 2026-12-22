-- CreateEnum
CREATE TYPE "fin_merchant_kind" AS ENUM ('MERCHANT', 'ORIGIN');

-- AlterTable
ALTER TABLE "fin_merchants" ADD COLUMN "kind" "fin_merchant_kind" NOT NULL DEFAULT 'MERCHANT';

-- Backfill: merchants with only CREDIT movements become ORIGIN.
-- A merchant with no movements or any non-CREDIT movement stays MERCHANT.
UPDATE "fin_merchants" AS merchant
SET "kind" = 'ORIGIN'
WHERE EXISTS (
    SELECT 1
    FROM "fin_transactions" AS movement
    WHERE movement."merchant_id" = merchant."id"
      AND movement."type" = 'CREDIT'
  )
  AND NOT EXISTS (
    SELECT 1
    FROM "fin_transactions" AS movement
    WHERE movement."merchant_id" = merchant."id"
      AND movement."type" <> 'CREDIT'
  );

-- AlterTable
ALTER TABLE "fin_merchant_aliases" ADD COLUMN "kind" "fin_merchant_kind" NOT NULL DEFAULT 'MERCHANT';

-- Backfill aliases from their merchant kind.
UPDATE "fin_merchant_aliases" AS alias
SET "kind" = merchant."kind"
FROM "fin_merchants" AS merchant
WHERE merchant."id" = alias."merchant_id";

-- DropIndex
DROP INDEX "fin_merchants_user_normalized_key_uq";

-- DropIndex
DROP INDEX "fin_merchant_aliases_user_key_uq";

-- CreateIndex
CREATE UNIQUE INDEX "fin_merchants_user_normalized_key_kind_uq" ON "fin_merchants"("user_id", "normalized_key", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "fin_merchant_aliases_user_key_kind_uq" ON "fin_merchant_aliases"("user_id", "normalized_key", "kind");
