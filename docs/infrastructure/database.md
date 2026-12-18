# Base de datos (Prisma)

- Schema: [`packages/database/prisma/schema.prisma`](../../packages/database/prisma/schema.prisma)
- Client runtime: `packages/database/src/prisma.service.ts` + adapter `pg` (`pg-pool.config.ts`)
- Migraciones: `packages/database/prisma/migrations/`

## Convenciones

- Tablas de dominio finance: prefijo `fin_*`. Core: `users`, `modules`, `user_modules`, `notifications`, `push_tokens`, `ai_*`, outbox.
- PKs: UUID text. Timestamps UTC `created_at` / `updated_at` en entidades mutables.
- Soft-delete típico: `is_active` (instituciones, cuentas, etc.).
- RLS en tablas finance de usuario (Supabase). La fuente ejecutable es el schema/migraciones, no este documento.

## Modelos (inventario)

El schema es la fuente de verdad; este resumen nombra las familias principales. Hay 77 modelos y decenas de enums.

- **Users y acceso:** `User`, `Module`, `UserModule`, `UserRole`, `UserAiSettings`, `AuthDeletionOutbox`, `IdempotencyKey`.
- **Notificaciones:** `Notification`, `PushToken`.
- **Intelligence de correo y evidencia:** `AiEmailConnection`, `AiEmailMessage`, `AiEmailMessageContent`, `AiEmailClassification`, `AiEmailTokenBudget`, `AiEmailDailyCost`, `AiEmailClassificationMinute`, `AiProviderMinute`, `AiDataset`, `AiDatasetItem`, `AiAnalysisRun`, `AiKnowledge`, `AiKnowledgeObservation`, `AiHumanVerification`, `AiConsentEvent`, `AiSignal`, `AiSignalEvidence`, `AiEmailProductProposal`, `AiEmailProductProposalEvidence`, `AiEmailSampleImport`.
- **Agente:** `AiConversation`, `AiConversationMessage`, `AiInference`, `AiAction`, `AiMemory`, `AiViewSuggestion`, `AiViewSuggestionBudget`, `AiViewSuggestionMinute`, `AiProactiveSuggestion`, `AiProactiveDiscard`.
- **Finance:** catálogo y ledger (`FinInstitution`, `FinAccount`, `FinCard`, `FinCardBalance`, `FinInstrumentEvent`, `FinCategory`, `FinTransaction`), planificación y gestión (`FinBudget`, `FinBudgetCategory`, `FinBudgetAlert`, `FinSavingsGoal`, `FinSavingsGoalContribution`, `FinLoan`, `FinLoanInstallment`, `FinLoanPrepayment`, `FinReceivable`, `FinReceivablePayment`), comercios y recurrentes (`FinMerchant`, `FinMerchantAlias`, `FinMerchantDuplicateDismissal`, `FinRecurringPattern`), suscripciones (`FinSubscription`, `FinSubscriptionPayment`, `FinSubscriptionAlertDismissal`), tarjetas y conciliación (`FinCardStatement`, `FinStatementImport`, `FinStatementImportLine`, `FinReconciliation`, `FinReconciliationAdjustment`, `FinBalanceDrift`), cobros compartidos (`FinReceivableShare`, `FinReceivableShareItem`), señales (`FinSignalImport`, `FinSignalImportResolution`), borrado (`FinDeletionJournal`) y FX (`FinExchangeRate`).
- **Plataforma:** `DomainEventOutbox`, `ProcessedDomainEvent`.

## Migraciones

La base actual tiene una sola baseline, `20261101090003_ai0_baseline`, seguida de las migraciones incrementales. El historial anterior al reset está preservado por checksum en [`docs/archive/migrations-pre-ai0/`](../archive/migrations-pre-ai0/); no se concatena ni se modifica. Los artefactos del reset están en [`docs/refactors/archive/reset/ai-0-artifacts/`](../refactors/archive/reset/ai-0-artifacts/).

## Operación

| Comando                                      | Uso                                        |
| -------------------------------------------- | ------------------------------------------ |
| `pnpm db:generate`                           | Genera el cliente Prisma                   |
| `pnpm db:migrate`                            | Migraciones en desarrollo (Infisical)      |
| `pnpm db:migrate:deploy`                     | Aplica pendientes (CI y Railway)           |
| `pnpm db:migrate:status` / `db:migrate:diff` | Estado y drift                             |
| `pnpm db:validate`                           | Valida el schema                           |
| `pnpm db:encrypt-account-numbers`            | Cifra cuentas planas (una vez por entorno) |

No usar `migrate reset` ni `db push` contra un entorno con datos. El resto de scripts de datos está en [operations/scripts.md](../operations/scripts.md).

## Migraciones en Railway

El repo declara [`railway.json`](../../railway.json) con el pre-deploy del servicio back:

```json
{ "deploy": { "preDeployCommand": "pnpm db:migrate:deploy" } }
```

- Antes de arrancar la versión nueva, Railway aplica las migraciones pendientes con `prisma migrate deploy` y el `DATABASE_URL` del entorno. Si una migración falla, el deploy se cancela y la versión anterior sigue sirviendo.
- DEV lo corre en cada deploy de `develop`. Producción lo corre al mergear a `master`: ese release requiere el OK de Jarvin antes del merge.
- El archivo solo agrega el pre-deploy; no fija el build ni el comando de arranque, que siguen configurados en el servicio.
- El CLI de Prisma es dependencia de producción (`dependencies`) porque la imagen de ejecución no instala `devDependencies`.

Nunca `prisma migrate reset` ni `prisma db push` contra un entorno con datos; el pre-deploy solo ejecuta `migrate deploy`.

## Scripts de datos

`pnpm db:encrypt-account-numbers` cifra los `fin_accounts.account_number` que sigan en texto plano con `DATA_ENCRYPTION_KEY` y completa `account_number_last4` / `account_number_hash`. Es idempotente (no recifra lo ya cifrado, solo completa columnas faltantes) y se corre una vez por entorno después de `pnpm db:migrate:deploy`; sin `DATA_ENCRYPTION_KEY` falla al arrancar.

## Migraciones y fechas

El nombre de la carpeta de una migración Prisma (`YYYYMMDDHHMMSS_slug`) es su única clave de orden: Prisma aplica las pendientes en orden lexicográfico. Debe ordenar después de la última carpeta existente en `packages/database/prisma/migrations/`; antes de crearla, inspecciona esa lista y usa el siguiente timestamp libre si la fecha real no ordena al final. Registra la fecha real en el SQL cuando el timestamp se ajuste.

Una migración aplicada no se renombra ni se edita: cambiar el nombre de carpeta la vuelve nueva para `_prisma_migrations` y editar el SQL cambia el checksum. Si hay que corregir algo ya aplicado, se crea otra migración.
