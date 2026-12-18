# Finance — overview

## Propósito

Finanzas personales: consolidar cuentas/tarjetas/efectivo; registrar y categorizar movimientos; presupuestos y metas; préstamos y cobros; importar movimientos desde señales financieras. Datos por usuario; RLS en Supabase/Postgres.

## Consumidores

- REST `/api/finance/*` (controllers por capability)
- Web (`personal-os-web`), el único cliente activo; `personal-os-app` está fuera de servicio
- Capacidades de IA con `moduleSlug=finance`, publicadas por Finance y consumidas por el agente de Intelligence (lecturas, escrituras, evaluación, ajustes y propuestas de producto)

`FinanceModule` exporta `FinanceFacade`, `FinanceAiCapabilities`, `FinanceSettingsAiCapabilities`, `FinanceEmailProductProposalCatalog` y el consumidor de señales, entre otros símbolos del barrel. El runtime AI usa el provider contractual de Finance y no importa la facade. Barrel: `packages/finance/src/index.ts`. Fuera de finance no importar `ledger/`, `catalog/`, etc. La infraestructura de eventos ya no vive en Finance: los productores dependen de los ports de `@personal-os/contracts` y los módulos importan `DomainEventsModule` de `@personal-os/core`.

## Arquitectura

Composition root puro. Capabilities: `analytics`, `balance-sheet`, `catalog`, `entities`, `fx`, `integrity`, `ledger`, `merchants`, `planning`, `quick-entry`, `receivable-shares`, `reconciliation`, `recurring`, `signals`, `statements`, `subscriptions`, `notifications`, `settings`, `ai` y `shared`.

Use-cases para writes con reglas distintas (ledger, importación de señales, FX amounts). Fat services para CRUD/read (catalog, planning, analytics). Ports cuando hay ≥2 adapters o contrato cross-capability (los del ledger por tema: `LEDGER_QUERY_REPOSITORY`, `LEDGER_WRITE_REPOSITORY`, `LEDGER_STATUS_REPOSITORY`, `LEDGER_REVERSAL_REPOSITORY`, `LEDGER_DELETION_REPOSITORY`, `LEDGER_IMPORT_REPOSITORY`; `BUDGET_THRESHOLD_PORT`, FX).

Ledger mutators: una `prisma.$transaction` (fila + balances + `amountSpent` + outbox + threshold). Side effects (notif, IA, WS) **después** del commit vía outbox.

## Fuera de alcance (hoy)

- Open banking APIs
- Reconciliación automática contra cores bancarios
- Suscripciones como módulo de producto separado: viven dentro de Finanzas (`/finance/subscriptions` y ajustes de Finanzas)

## Auth de módulo

Rutas autenticadas `/api/finance/*` requieren `user_modules.finance.isEnabled`. Missing o false → **403** `Finance module is disabled`.
