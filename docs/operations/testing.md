# Testing

| Tipo | Cómo            | Alcance                                                  |
| ---- | --------------- | -------------------------------------------------------- |
| Unit | `pnpm test`     | Specs junto al unit (`*.spec.ts`)                        |
| E2E  | `pnpm test:e2e` | `test/*.e2e-spec.ts` — Prisma mock / auth test providers |

## Pruebas manuales AI-0 a AI-11

Los 104 casos manuales de Finanzas e Inteligencia y el flujo para guardar rondas están en [docs/testing/README.md](../testing/README.md). Esta herramienta no ejecuta pruebas ni sustituye la CI.

## Integración con PostgreSQL real

`pnpm test:integration` exige `TEST_DATABASE_URL` explícita hacia PostgreSQL
local (`localhost`, `127.0.0.1` o `::1`), con las migraciones aplicadas. No usa
la URL implícita de `.env`. CI la proporciona sobre su servicio PostgreSQL.
Supabase usa PostgreSQL; esta suite verifica atomicidad SQL y recuperación,
no reemplaza las pruebas de Auth/Storage/RLS específicas de Supabase.

La suite crea un schema aleatorio `outbox_test_*`, copia tablas/índices y enums
necesarios y lo elimina al terminar. Nunca modifica filas de `public`. Necesita
paquetes compilados porque mata procesos hijos que ejecutan las clases reales
del relay/guard. El comando compila los paquetes antes de correr Jest.

Cubre rollback de recibo+efecto, entregas concurrentes, leases activos/vencidos,
fencing de workers viejos y caídas antes/después del commit. Jest se ejecuta con
`--experimental-vm-modules` por los imports dinámicos del motor Prisma 7.

Auth e2e: `test/helpers/auth-test.providers.ts` (HS256 overrides). **Nunca** `NODE_ENV=test` sobre el path de auth de production.

## Aislamiento entre usuarios

Seis suites `test/integration/user-isolation-*.integration-spec.ts` prueban que
un usuario B no alcanza los datos de un usuario A. Levantan la aplicación real
(overrides de auth HS256 y de servicios externos, igual que E2E) contra
`TEST_DATABASE_URL` con un Prisma real: un mock no puede detectar un filtro
`userId` ausente. El throttle se sustituye por uno que no bloquea porque la
matriz hace muchas peticiones por segundo.

A crea cada recurso por HTTP y B intenta listar, leer, editar y borrar por ID. Se
exige que B reciba una negativa sin datos (400, 403, 404 o 409) o una lista sin
el ID de A, y que el recurso de A siga intacto. Cubre catálogo de finanzas
(cuentas, tarjetas, categorías, instituciones), movimientos (transacciones,
transferencias, pagos de tarjeta), planificación (presupuestos, metas,
préstamos, cobros), comercios, suscripciones, conciliaciones, la papelera,
referencias cruzadas al crear (usar la cuenta, la institución o la categoría de
A), inteligencia (conversaciones, sugerencias de vista, propuestas de correo,
consentimiento), notificaciones y ajustes (`/users/me` y módulos).

Los usuarios de prueba se crean con Prisma y se borran al terminar; sus correos
llevan el sufijo `@user-isolation.integration.test`. Quedan fuera los recursos
sin endpoint por ID (las suscripciones no tienen `DELETE` y se cancelan), los que
exigen un proveedor externo (mensajes del agente, importación de estados de
cuenta) y los que solo admiten rol admin.

Finance HTTP smoke: `pnpm smoke:finance` recorre con `GET` los endpoints clave de finanzas contra `SMOKE_BASE_URL` (default `http://localhost:3100`) con un `SMOKE_ACCESS_TOKEN`. Sustituye la corrida histórica `prisma/scripts/smoke-finance-http.ts` (REV-BACK-005/011). Sustituto automatizado sin API levantada: `pnpm test:e2e --testPathPatterns=finance`.

## Requisito por cambio

Para cambios de código o comportamiento, los E2E son obligatorios, no solo al tocar pruebas. Antes de dar el cambio por terminado, corre:

1. `pnpm format:check`
2. `pnpm lint`
3. `pnpm test`
4. `pnpm test:e2e`

En un PR que solo cambia Markdown o archivos de `docs/`, CI sigue corriendo `checks` —build, lint, formato y pruebas unitarias—, pero omite `backend`, que contiene E2E e integración PostgreSQL. Por la excepción acordada, no se requieren E2E ni integración para esos PRs; no los marques como ejecutados si no corrieron. Si el PR incluye código, aplica la lista completa.

Un cambio de contrato HTTP o de datos que no actualice su E2E deja el CI en rojo.
