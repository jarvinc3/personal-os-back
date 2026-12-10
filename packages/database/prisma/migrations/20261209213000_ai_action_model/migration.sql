-- AlterTable
-- Proveedor y modelo de la llamada que propuso cada acción del agente (#657).
-- Las acciones anteriores quedan en nulo y se publican como un modelo no registrado.
ALTER TABLE "ai_actions" ADD COLUMN "provider" TEXT,
ADD COLUMN "model" TEXT;
