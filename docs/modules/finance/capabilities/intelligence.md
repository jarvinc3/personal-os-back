# Capacidad de Finance para Intelligence (AI-9)

`FinanceAiCapabilities` implementa el contrato neutral `AiCapabilityProvider` dentro de Finance. Intelligence registra y ejecuta el provider; el runtime no importa `FinanceFacade`.

Las treinta acciones se declaran con `defineAiAction` y `financeActionInput`: el esquema zod de cada entrada genera el JSON de la herramienta y su validación. Cada una lleva su título en español; las de lectura no declaran reversibilidad ni confirmación porque nunca confirman, y cada escritura declara si es reversible y quién confirma. El detalle del marco está en [actions.md](../../intelligence/capabilities/actions.md#definición-única-de-una-acción).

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

## Lote 2 — Planificación (#638)

Metas de ahorro, préstamos y cobros: leer para responder cómo va la planificación, y escribir lo reversible o lo que el owner confirmó que siempre confirma. La tabla completa de cada herramienta está en [finance-tools.md](../contracts/finance-tools.md#lote-2--planificación-638).

| Capacidad                           | Efecto | Confirmación                         | Deshacer                                   |
| ----------------------------------- | ------ | ------------------------------------ | ------------------------------------------ |
| `finance_savings_goal_list`         | READ   | —                                    | —                                          |
| `finance_savings_goal_create`       | WRITE  | `USER_PREFERENCE`                    | Papelera                                   |
| `finance_savings_goal_update`       | WRITE  | `USER_PREFERENCE`                    | Devuelve los valores anteriores            |
| `finance_savings_goal_allocate`     | WRITE  | `USER_PREFERENCE`                    | Elimina la asignación y recalcula el saldo |
| `finance_loan_list`                 | READ   | —                                    | —                                          |
| `finance_loan_schedule`             | READ   | —                                    | —                                          |
| `finance_loan_prepayment_preview`   | READ   | —                                    | —                                          |
| `finance_loan_pay_installment`      | WRITE  | `ALWAYS` (mueve saldo, sin deshacer) | No tiene                                   |
| `finance_loan_prepay`               | WRITE  | `ALWAYS` (mueve saldo, sin deshacer) | No tiene                                   |
| `finance_receivable_list`           | READ   | —                                    | —                                          |
| `finance_receivable_get`            | READ   | —                                    | —                                          |
| `finance_receivable_payment_record` | WRITE  | `ALWAYS` (decisión del 9 dic 2026)   | No tiene                                   |
| `finance_transaction_link`          | WRITE  | `USER_PREFERENCE`                    | `DELETE` del mismo vínculo                 |

- **Apartar o retirar es reversible**, como dice el reporte de paridad: no mueve dinero real cuando la cuenta es la de la meta y se deshace eliminando la asignación. La decisión de #633 de tratarlo como irreversible no prevaleció; el owner puede cambiarlo con una línea en `finance-ai-confirmation.ts`.
- **Unir a un cobro aplica un pago**, pero el reporte lo clasifica reversible porque se deshace con el `DELETE`; así queda implementado y anotado en el PR por si el owner prefiere confirmación obligatoria.
- **Pagar la cuota, prepagar y registrar el pago de un cobro** siempre confirman y no tienen deshacer. El historial los publica como no deshacibles con su motivo. Una acción con origen en un correo también queda pendiente aunque sea reversible.
- **El prepago incluye la vista previa**: el agente llama la lectura, copia sus números en `expected*` y la confirmación verifica que sigan siendo válidos antes de aplicar. Si no, responde `LOAN_PREPAYMENT_CHANGED`.

`FinanceFacade` suma `getSavingsGoal`, `getSavingsGoalContribution`, `removeSavingsGoalContribution`, `deleteSavingsGoal`, `listReceivables`, `getReceivable`, `listReceivablePayments`, `getLoan` y `previewLoanPrepayment`, que las capacidades necesitan y no estaban en su superficie pública.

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

Del lote 1 y del lote 2 solo queda fuera lo que los issues dejaron para los lotes siguientes: suscripciones, comercios y consultas (lote 3), configuración (lote 4), y las acciones masivas o destructivas, entre ellas reversar o borrar entidades desde el agente (lote 5). Esas rutas siguen existiendo solo como REST y no cambian.

La tanda 2 (#713) suma las altas y ediciones del catálogo y de la planificación: cuentas, tarjetas y sus saldos o límites, categorías, instituciones, comercios, presupuestos, préstamos, cobros, recurrentes, suscripciones, transferencias y pagos de tarjeta. Las herramientas viven en `finance-catalog-account-writes.ts`, `finance-catalog-card-writes.ts`, `finance-catalog-extra-writes.ts`, `finance-merchant-update-writes.ts`, `finance-budget-update.ts`, `finance-planning-mutations.ts`, `finance-recurring-writes.ts`, `finance-subscription-mutations.ts` y `finance-movement-update-writes.ts`. Las que mueven saldo confirman siempre y avisan que no se puede deshacer; las reversibles siguen `ai.confirmBeforeActions` y declaran su inversa. El número completo de cuenta no se expone al modelo y `GET /users/me/data/branches` sigue fuera de alcance.

**Código y pruebas:** `packages/finance/src/ai/` — `finance-ai-capabilities.ts` registra todo; `finance-transaction-read.ts`, `finance-catalog-read.ts`, `finance-spending-by-category.ts`, `finance-savings-goal-read.ts`, `finance-loan-read.ts` y `finance-receivable-read.ts` son las lecturas; `finance-transaction-create.ts`, `finance-transaction-update.ts`, `finance-transaction-confirm.ts`, `finance-movement-writes.ts`, `finance-balance-adjust.ts`, `finance-category-create.ts`, `finance-budget-create.ts`, `finance-savings-goal-create.ts`, `finance-savings-goal-update.ts`, `finance-savings-goal-allocate.ts` y `finance-transaction-link.ts` son las escrituras con su inversa; `finance-loan-pay-installment.ts`, `finance-loan-prepay.ts` y `finance-receivable-payment.ts` son las irreversibles. La paridad con las rutas REST se prueba en `apps/api/src/architecture/finance-ai-parity.architecture.spec.ts` y las pruebas de la tanda 2 en `finance-create-edit-writes.spec.ts`.
