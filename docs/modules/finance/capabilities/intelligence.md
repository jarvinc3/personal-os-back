# Capacidad de Finance para Intelligence (AI-9)

`FinanceAiCapabilities` implementa el contrato neutral `AiCapabilityProvider` dentro de Finance. Intelligence registra y ejecuta el provider; el runtime no importa `FinanceFacade`.

Las diecisiete acciones se declaran con `defineAiAction` y `financeActionInput`: el esquema zod de cada entrada genera el JSON de la herramienta y su validación. Cada una lleva su título en español; las de lectura no declaran reversibilidad ni confirmación porque nunca confirman, y cada escritura declara si es reversible y quién confirma. El detalle del marco está en [actions.md](../../intelligence/capabilities/actions.md#definición-única-de-una-acción).

## Lote 1 — Movimientos del día a día (#637)

Lo que se hace todos los días: leer movimientos, cuentas, tarjetas y categorías para tener los ids, y escribir las operaciones con su forma de deshacer. Todas delegan en `FinanceFacade` y ninguna pide ids al modelo: las lecturas los devuelven.

| Capacidad                      | Efecto | Confirmación                                    | Deshacer                        |
| ------------------------------ | ------ | ----------------------------------------------- | ------------------------------- |
| `finance_transaction_list`     | READ   | —                                               | —                               |
| `finance_transaction_get`      | READ   | —                                               | —                               |
| `finance_account_list`         | READ   | —                                               | —                               |
| `finance_card_list`            | READ   | —                                               | —                               |
| `finance_category_list`        | READ   | —                                               | —                               |
| `finance_spending_by_category` | READ   | —                                               | —                               |
| `finance_transaction_create`   | WRITE  | `USER_PREFERENCE`                               | Reversión del movimiento        |
| `finance_transaction_update`   | WRITE  | `USER_PREFERENCE`                               | Devuelve los valores anteriores |
| `finance_transaction_confirm`  | WRITE  | `USER_PREFERENCE`                               | `unconfirm`                     |
| `finance_transfer_create`      | WRITE  | `USER_PREFERENCE`                               | Reversión de las dos patas      |
| `finance_card_payment_create`  | WRITE  | `USER_PREFERENCE`                               | Reversión de las dos patas      |
| `finance_balance_adjust`       | WRITE  | `ALWAYS` (mueve saldo, decisión del 9 dic 2026) | Vuelve al saldo anterior        |
| `finance_category_create`      | WRITE  | `USER_PREFERENCE`                               | Papelera                        |
| `finance_budget_create`        | WRITE  | `USER_PREFERENCE`                               | Papelera                        |

Jarvin confirmó el 9 dic 2026 que registrar un gasto o ingreso, transferir y pagar la tarjeta siguen `ai.confirmBeforeActions` porque son reversibles. Ajustar el saldo siempre confirma. El nivel de las tres acciones que mueven saldo vive en una sola constante, `REVERSIBLE_WRITE_CONFIRMATION` (`packages/finance/src/ai/finance-ai-confirmation.ts`): cambiarla cambia las tres juntas.

Deshacer nunca borra: registrar un gasto, transferir y pagar la tarjeta se deshacen con la reversión del dominio, que deja los movimientos originales y devuelve el saldo; crear una categoría o un presupuesto se deshace mandándolos a la papelera. Cada inversa comprueba antes que el registro siga como lo dejó la acción y responde `UNDO_TARGET_CHANGED` o `UNDO_TARGET_MISSING` si no.

Las lecturas devuelven resultados acotados: la lista de movimientos va paginada con 20 por defecto y 50 como máximo, y cada movimiento viaja con lo que el modelo necesita para decidir, no con el contrato HTTP completo.

Un id de cuenta, tarjeta, categoría o movimiento de otra cuenta responde `ACCOUNT_OR_CARD_NOT_FOUND`, `CATEGORY_NOT_FOUND` o `TRANSACTION_NOT_FOUND` antes de tocar el dominio.

## `finance_monthly_summary`

- Efecto: `READ`.
- Entrada: `month` en formato `AAAA-MM`.
- Resultado: `baseCurrency`, `income`, `expenses` y `cashFlow`, todos los montos como cadenas decimales.
- Fuente: `AnalyticsService.getAnalyticsSummary`, que agrega solo movimientos `CONFIRMED` y aplica las reglas financieras vigentes para transferencias.
- Intervalo: límites del mes local convertidos a UTC con la zona horaria guardada en `users.timezone`.
- Disponibilidad: requiere que el módulo `finance` esté habilitado para el usuario; si está apagado, responde `CAPABILITY_UNAVAILABLE`.

No acepta `userId` en argumentos. Finance deriva el usuario de `AiExecutionContext` autenticado. No se escriben movimientos ni otros datos de dominio.

## `finance_budget_overview`

- Efecto: `READ`.
- Entrada: `month` opcional en formato `AAAA-MM`; sin él usa el mes actual de `users.timezone`.
- Resultado: `month`, `baseCurrency` y `budgets[]` con `budgetId`, `categoryName`, `currency`, `spentAmount`, `limitAmount`, `effectiveLimit`, `percentUsed`, `isOverLimit`, `alertThresholdPct`, `periodStart` y `periodEnd`, ordenados de mayor a menor uso.
- Fuente: `FinanceFacade.listBudgets` (gasto calculado de los movimientos del periodo) y la moneda base del usuario. `effectiveLimit` incluye el arrastre.
- Montos como cadenas con dos decimales; `percentUsed` es un número (razón, no dinero).
- Sin presupuestos devuelve `budgets: []`.

## `finance_budget_update_limit`

- Efecto: `WRITE` con `actionPolicy: CONFIRM_REQUIRED`. Nunca se ejecuta dentro del turno: lo propone el agente y lo confirma el usuario.
- Entrada validada: `budgetId`, `categoryName`, `currency`, `spentAmount`, `currentLimit`, `proposedLimit`, `periodStart`, `periodEnd` y `reason`. `proposedLimit` debe ser mayor que cero y distinto de `currentLimit`.
- Al confirmar, vuelve a leer el presupuesto por `FinanceFacade.getBudget` y rechaza con `BUDGET_NOT_FOUND`, `BUDGET_CURRENCY_MISMATCH` (la moneda propuesta no es la base) o `BUDGET_LIMIT_CHANGED` (el tope vigente ya no es el que mostró la tarjeta). Solo entonces llama a `FinanceFacade.updateBudget` con `{ amountLimit }`.
- Resultado: `budgetId`, `categoryName`, `currency`, `previousLimit`, `limitAmount`, `spentAmount`, `percentUsed`, `periodStart` y `periodEnd`.

El detalle de la propuesta y de la tarjeta que pinta el cliente está en [budget-chat.md](../../intelligence/capabilities/budget-chat.md).

## Qué queda fuera de la definición única

Del lote 1 solo queda fuera lo que el issue dejó para los lotes siguientes: metas de ahorro, préstamos, cobros y unir movimientos con su cuota, cobro o meta (lote 2), y las acciones masivas o destructivas, entre ellas reversar o borrar entidades desde el agente (lote 5). Esas rutas siguen existiendo solo como REST y no cambian.

**Código y pruebas:** `packages/finance/src/ai/` — `finance-ai-capabilities.ts` registra todo; `finance-transaction-read.ts`, `finance-catalog-read.ts` y `finance-spending-by-category.ts` son las lecturas; `finance-transaction-create.ts`, `finance-transaction-update.ts`, `finance-transaction-confirm.ts`, `finance-movement-writes.ts`, `finance-balance-adjust.ts`, `finance-category-create.ts` y `finance-budget-create.ts` son las escrituras con su inversa. La paridad con las rutas REST se prueba en `apps/api/src/architecture/finance-ai-parity.architecture.spec.ts`.
