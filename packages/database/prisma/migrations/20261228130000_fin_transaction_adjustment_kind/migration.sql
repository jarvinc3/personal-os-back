-- Investment balance adjustments can record a return or a loss.
CREATE TYPE "fin_transaction_adjustment_kind" AS ENUM ('RETURN', 'LOSS');

ALTER TABLE "fin_transactions" ADD COLUMN "adjustment_kind" "fin_transaction_adjustment_kind";
