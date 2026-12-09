-- AlterTable
-- Lo que una acción masiva o destructiva va a afectar, calculado al proponerla.
-- Las filas anteriores quedan en nulo y siguen siendo válidas.
ALTER TABLE "ai_actions" ADD COLUMN "preview" JSONB;
