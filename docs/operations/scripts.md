# Scripts

Fuente: `package.json`.

| Comando                                 | Descripción                                                                                            |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `pnpm build:packages`                   | Compila los paquetes `@personal-os/*` en orden topológico                                              |
| `pnpm build`                            | Genera Prisma, compila paquetes y Nest, y sube sourcemaps a Sentry si hay token                        |
| `pnpm start`                            | Compila los paquetes y arranca Nest, sin CLI de Infisical                                              |
| `pnpm start:dev`                        | Hot reload; compila paquetes e inyecta secretos de Infisical (`local`, `/back`)                        |
| `pnpm start:debug`                      | `start:dev` con el inspector de Node activado                                                          |
| `pnpm start:prod`                       | `node dist/main` (Railway usa `startCommand`: `pnpm start:prod`)                                       |
| `pnpm format` / `pnpm format:check`     | Prettier sobre TypeScript, configs y Markdown                                                          |
| `pnpm lint` / `pnpm lint:fix`           | ESLint type-aware; requiere los paquetes compilados                                                    |
| `pnpm lint:money`                       | Guard de decimales de dinero (`scripts/finance/check-money-decimals.mjs`), en CI                       |
| `pnpm test` / `pnpm test:watch`         | Unitarios con Jest (`*.spec.ts` junto al unit)                                                         |
| `pnpm test:cov`                         | Unitarios con cobertura                                                                                |
| `pnpm test:e2e`                         | E2E con Prisma simulado y proveedores de auth de prueba                                                |
| `pnpm test:integration`                 | Integración contra PostgreSQL local (`TEST_DATABASE_URL`); compila paquetes antes                      |
| `pnpm testing:build-run`                | Genera, exporta o revisa rondas de pruebas manuales (`docs/testing/README.md`)                         |
| `pnpm audit:prod`                       | Auditoría de dependencias de producción                                                                |
| `pnpm env:pull`                         | Escribe un `.env` local desde Infisical (`local`, `/back`)                                             |
| `pnpm db:migrate`                       | Migraciones Prisma en desarrollo, con `DATABASE_URL` de Infisical                                      |
| `pnpm db:migrate:status`                | Estado de migraciones, con `DATABASE_URL` de Infisical                                                 |
| `pnpm db:migrate:deploy`                | Aplica pendientes (CI y Railway; no usa la CLI)                                                        |
| `pnpm db:migrate:diff`                  | Drift schema vs datasource                                                                             |
| `pnpm db:migrate:diff:check`            | Falla si hay drift entre la base y el schema (CI)                                                      |
| `pnpm db:migrate:resolve:applied`       | Marca una migración como aplicada                                                                      |
| `pnpm db:migrate:reset`                 | Reset de desarrollo con Infisical; nunca contra datos reales                                           |
| `pnpm db:pull` / `pnpm db:push`         | Introspección / sincronización de schema en desarrollo con Infisical                                   |
| `pnpm db:validate` / `pnpm db:generate` | Valida el schema / genera el cliente Prisma                                                            |
| `pnpm db:studio`                        | Prisma Studio, con `DATABASE_URL` de Infisical                                                         |
| `pnpm db:seed`                          | Seed, con secretos de Infisical                                                                        |
| `pnpm db:backfill-logos`                | Rellena logos de instituciones desde Logo.dev                                                          |
| `pnpm db:backfill-loan-schedule`        | Regenera cronogramas de préstamos existentes                                                           |
| `pnpm db:backfill-goal-allocations`     | Rellena asignaciones de metas                                                                          |
| `pnpm db:backfill-budget-spent`         | Rellena el gasto acumulado de presupuestos                                                             |
| `pnpm db:backfill-week-starts-on`       | Copia `weekStartsOn` de config de módulos al perfil                                                    |
| `pnpm db:encrypt-account-numbers`       | Cifra números de cuenta planos y completa `account_number_last4` / `account_number_hash` (idempotente) |
| `pnpm db:dedupe-existing`               | Ejecuta el dedupe de movimientos existentes                                                            |
| `pnpm smoke:finance`                    | Smoke HTTP de endpoints clave de finanzas contra `SMOKE_BASE_URL` con `SMOKE_ACCESS_TOKEN`             |
| `pnpm ai:diagnostic`                    | Diagnóstico de inferencia de IA con Infisical (`scripts/ai/inference-diagnostic.ts`)                   |
| `pnpm ai:eval`                          | Evaluación del agente contra un proveedor real (`scripts/ai/evaluate-agent.ts`)                        |
| `pnpm ai:eval:banks`                    | Evaluación de correos bancarios anonimizados (`scripts/ai/evaluate-bank-emails.ts`)                    |
| `pnpm sentry:sourcemaps`                | Sube los source maps de `dist` si existe `SENTRY_AUTH_TOKEN`; sin token no hace nada                   |

El evaluador del agente se ejecuta con `pnpm ai:eval`; el workflow `.github/workflows/ai-evaluation.yml` lo invoca en la corrida nocturna.
