# Herramientas de Finanzas para el agente

Las capacidades de Finanzas viven en `packages/finance/src/ai/` y se registran una sola vez con `defineAiAction`. El módulo se entrega a `apps/api` por `AI_CAPABILITY_PROVIDERS`.

Reglas que valen para todas:

- Solo responden si `user_modules` tiene la fila de `finance` con `isEnabled: true`; si no, el registry responde `CAPABILITY_UNAVAILABLE` y el turno sigue sin esa herramienta.
- El agente recibe todas las capacidades de Finanzas cuando el chat está en una vista del módulo (`/finance/...`). En el chat general recibe solo las lecturas y pide las escrituras con `request_write_tools({ moduleSlug: "finance" })`, que quedan cargadas el resto de la conversación. Detalle en [alcance de herramientas por módulo](../../intelligence/capabilities/tools.md#alcance-de-herramientas-por-módulo-619).
- Una escritura reversible sigue `ai.confirmBeforeActions`: con `true` —y siempre que la preferencia no se pueda leer— queda como propuesta y el usuario la confirma en `POST /api/intelligence/actions/:actionId/confirm`; con `false` se aplica dentro del turno y queda en el historial con su botón de deshacer. Ajustar saldo y toda escritura irreversible confirman siempre.
- Los importes viajan como string decimal, igual que en el resto de las respuestas de Finanzas.

## Capacidades registradas

### `finance_monthly_summary` — READ

Ingresos, gastos y flujo neto confirmados de un mes, en la moneda base del usuario.

| Parámetro | Tipo   | Requerido | Descripción                    |
| --------- | ------ | --------- | ------------------------------ |
| `month`   | string | sí        | Mes local en formato `AAAA-MM` |

Devuelve `{ month, baseCurrency, income, expenses, cashFlow }`. Delega en `AnalyticsService.getAnalyticsSummary` con el rango del mes local del usuario.

### `finance_budget_overview` — READ

Presupuestos del mes con gasto, tope vigente, tope efectivo, porcentaje usado y si está sobre el tope, ordenados de mayor a menor uso. Un presupuesto entra si su periodo se cruza con el mes pedido.

| Parámetro | Tipo   | Requerido | Descripción                                              |
| --------- | ------ | --------- | -------------------------------------------------------- |
| `month`   | string | no        | Mes local `AAAA-MM`; si falta, el mes actual del usuario |

Devuelve `{ month, baseCurrency, budgets[] }`. Delega en `FinanceFacade.getBaseCurrency` y `listBudgets`. Es la lectura que el modelo debe usar antes de proponer un cambio de tope.

### `finance_budget_update_limit` — WRITE, `CONFIRM_REQUIRED`

Cambia el tope de un presupuesto existente. Declara `reversibility: REVERSIBLE` y `confirmation: USER_PREFERENCE`: la confirma el usuario salvo que tenga `ai.confirmBeforeActions` apagado, y el registro la rechaza si llega una cantidad que no coincide con la que se mostró.

| Parámetro       | Tipo   | Requerido | Descripción                          |
| --------------- | ------ | --------- | ------------------------------------ |
| `budgetId`      | uuid   | sí        | Presupuesto a cambiar                |
| `categoryName`  | string | sí        | Nombre de la categoría, legible      |
| `currency`      | string | sí        | ISO 4217 del presupuesto             |
| `spentAmount`   | string | sí        | Gasto actual, string decimal         |
| `currentLimit`  | string | sí        | Tope actual, string decimal          |
| `proposedLimit` | string | sí        | Tope propuesto, string decimal       |
| `periodStart`   | string | sí        | Primer día del periodo, `AAAA-MM-DD` |
| `periodEnd`     | string | sí        | Último día del periodo, `AAAA-MM-DD` |
| `reason`        | string | sí        | Motivo en una frase                  |

Delega en `FinanceFacade.updateBudget`.

Declara su inversa: `POST /api/intelligence/actions/:actionId/undo` vuelve al tope anterior (`previousLimit`) si el presupuesto sigue con el tope que dejó la acción. Si alguien lo cambió después, responde `UNDO_TARGET_CHANGED` y no lo pisa; si ya no existe, `UNDO_TARGET_MISSING`. El historial comprueba una página entera con una sola lectura: `FinanceFacade.lookupBudgetLimits` trae el tope de los presupuestos afectados por id, sin el gasto del periodo, y la comparación se hace en memoria (`#636`). Reglas de la ventana y de la idempotencia en [actions.md](../../intelligence/capabilities/actions.md#deshacer-una-acción-aplicada-ai-13).

## Lote 1 — Movimientos del día a día (#637)

Lecturas primero: una escritura necesita el id de la cuenta, la tarjeta y la categoría, y estos las devuelven.

| Capacidad                      | Efecto | Entrada                                                                                                 | Salida                                                                                     |
| ------------------------------ | ------ | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `finance_transaction_list`     | READ   | `month`, `dateFrom`, `dateTo`, `accountId`, `cardId`, `categoryId`, `type`, `status`, `search`, `limit` | `month`, `items[]`, `nextCursor`, `hasMore`                                                |
| `finance_transaction_get`      | READ   | `transactionId`                                                                                         | un movimiento                                                                              |
| `finance_account_list`         | READ   | `includeInactive`                                                                                       | `accounts[]` con id, nombre, institución, moneda, saldo y saldo libre                      |
| `finance_card_list`            | READ   | `includeInactive`                                                                                       | `cards[]` con id, nombre, red, últimos cuatro y saldo por moneda con crédito disponible    |
| `finance_category_list`        | READ   | `type`                                                                                                  | `categories[]` con id, nombre, tipo, padre y si es del sistema                             |
| `finance_spending_by_category` | READ   | `month`                                                                                                 | `month`, `baseCurrency`, `total` y `categories[]` con su parte del gasto, de mayor a menor |

La lista de movimientos va paginada: 20 por defecto y 50 como máximo. Cada movimiento lleva `transactionId`, fecha, tipo, importe, moneda, estado, comercio, descripción, categoría (id y nombre), cuenta, tarjeta y destino cuando es una transferencia. `limit` fuera de rango se rechaza.

### Escrituras reversibles

| Capacidad                     | Entrada                                                                                                                   | Deshacer                        |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| `finance_transaction_create`  | `type`, `amount`, `currency`, `accountId` o `cardId`, `transactionDate`, `merchant`, `description`, `notes`, `categoryId` | Reversión del movimiento        |
| `finance_transaction_update`  | `transactionId` y al menos uno de `categoryId`, `merchant`, `description`, `notes`                                        | Devuelve los valores anteriores |
| `finance_transaction_confirm` | `transactionId` (tiene que estar `PENDING`)                                                                               | `unconfirm`                     |
| `finance_transfer_create`     | `fromAccountId`, `toAccountId`, `amount`, `currency`, `transactionDate`, `description`, `notes`                           | Reversión de las dos patas      |
| `finance_card_payment_create` | `fromAccountId`, `cardId`, `amount`, `currency`, `transactionDate`, `description`                                         | Reversión de las dos patas      |
| `finance_category_create`     | `name`, `type`, `parentId`, `icon`, `color`                                                                               | Papelera                        |
| `finance_budget_create`       | `categoryId`, `amountLimit`, `month` o `periodStart`/`periodEnd`, `alertThresholdPct`, `name`                             | Papelera                        |

Registrar un gasto o ingreso, transferir y pagar la tarjeta usan `source: AI` y siguen `ai.confirmBeforeActions`. Deshacer nunca borra: usa la reversión del dominio, que deja los movimientos originales y devuelve el saldo. Crear una categoría o un presupuesto se deshace mandándolo a la papelera.

Cada inversa comprueba antes que el registro siga como lo dejó la acción y responde `UNDO_TARGET_CHANGED` o `UNDO_TARGET_MISSING` cuando no. Un id ajeno responde `TRANSACTION_NOT_FOUND`, `ACCOUNT_OR_CARD_NOT_FOUND` o `CATEGORY_NOT_FOUND` antes de tocar el dominio.

### `finance_balance_adjust` — WRITE, `ALWAYS`

Deja el saldo de una cuenta o tarjeta en el importe indicado con un movimiento de ajuste. Mueve saldo, así que pide confirmación aunque el dueño tenga `ai.confirmBeforeActions` apagado (decisión del 9 dic 2026, #618). Entrada: `accountId` o `cardId` (exactamente uno), `currency` (obligatoria en tarjeta), `balance` y `description` opcional. Devuelve `previousBalance`, `balance`, `adjusted` y el movimiento creado. Se deshace dejando el saldo anterior si nadie lo cambió después.

## Lote 2 — Planificación (#638)

Metas de ahorro, préstamos y cobros. Las lecturas permiten responder cuánto falta para una meta, cómo va un préstamo o quién debe, y dan los ids que las escrituras necesitan. La vista previa del prepago es una lectura porque la propuesta de prepago copia sus números.

| Capacidad                         | Efecto | Entrada                            | Salida                                                                                                                |
| --------------------------------- | ------ | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `finance_savings_goal_list`       | READ   | `limit`                            | `items[]` y `hasMore`; cada meta con objetivo, apartado, lo que falta, moneda, fecha, cuenta, modo y si está completa |
| `finance_loan_list`               | READ   | `limit`                            | `items[]` y `hasMore`; cada préstamo con saldo, cuota, cuotas pagadas, próxima fecha, institución y cuenta            |
| `finance_loan_schedule`           | READ   | `loanId`, `limit` (24 por defecto) | `loanId`, moneda, cuotas totales y pagadas, `installments[]` con vencimiento, capital, interés y estado, y `hasMore`  |
| `finance_loan_prepayment_preview` | READ   | `loanId`, `amount`, `mode`         | `newBalance`, `totalInstallments`, `installmentAmount`, `interestRemaining` y `newEndDate`, sin guardar nada          |
| `finance_receivable_list`         | READ   | `limit`                            | `items[]` y `hasMore`; cada cobro con lo debido, lo cobrado, lo pendiente y su estado                                 |
| `finance_receivable_get`          | READ   | `receivableId`                     | el cobro y sus últimos 20 `payments[]`                                                                                |

Los importes viajan como string con dos decimales. El plan de cuotas se acota a 60 como máximo para no inflar el contexto; el total de cuotas va aparte, así que el modelo sabe cuántas faltan aunque no las vea todas. Un id ajeno responde `SAVINGS_GOAL_NOT_FOUND`, `LOAN_NOT_FOUND`, `RECEIVABLE_NOT_FOUND` o `TRANSACTION_NOT_FOUND`.

### Escrituras reversibles

| Capacidad                       | Entrada                                                                                                                                        | Deshacer                                    |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| `finance_savings_goal_create`   | `name`, `targetAmount`, `accountId`, `description`, `mode`, `currency`, `targetDate`, `currentAmount`, `spendReducesProgress`                  | Papelera                                    |
| `finance_savings_goal_update`   | `savingsGoalId` y al menos uno de `name`, `description`, `targetAmount`, `targetDate`, `accountId`, `mode`, `currency`, `spendReducesProgress` | Devuelve los valores anteriores             |
| `finance_savings_goal_allocate` | `savingsGoalId`, `kind` (`CONTRIBUTION` o `WITHDRAWAL`), `amount`, `date`, `notes`, `fromAccountId`, `toAccountId`                             | Elimina la asignación y recalcula el saldo  |
| `finance_transaction_link`      | `transactionId` y `kind`; `loanId` + `installmentId`, `receivableId` o `goalId` según el tipo                                                  | `DELETE /api/finance/transactions/:id/link` |

- **Apartar o retirar no mueve dinero real**: marca saldo como apartado y se deshace eliminando la asignación, como dice el reporte de paridad. Solo cuando el aporte sale de otra cuenta, o el retiro va a otra, el dominio crea la transferencia y el borrado de la asignación la elimina. En una meta `DEDICATED` la asignación manual se rechaza con `409 GOAL_DEDICATED_USES_ACCOUNT_BALANCE`; el progreso sigue el saldo de la cuenta.
- **Editar la meta no toca el saldo**: en `EARMARK` el saldo apartado solo cambia con aportes y retiros; en `DEDICATED` el progreso se recalcula con el saldo de la cuenta al cambiar objetivo o cuenta. La inversa devuelve cada campo al valor anterior si nadie lo cambió después.
- **Metas dedicadas con las mismas reglas que REST**: `finance_savings_goal_create` acepta `mode: DEDICATED` solo en una cuenta `INVESTMENT` o `SAVINGS` sin otras metas (`DEDICATED_ACCOUNT_TYPE_NOT_ALLOWED`, `ACCOUNT_HAS_EARMARK_GOALS`, `ACCOUNT_HAS_DEDICATED_GOAL`); `finance_savings_goal_update` no cambia el modo (`GOAL_MODE_NOT_CHANGEABLE`); `finance_savings_goal_delete` desactiva el vínculo sin borrar la cuenta.
- **Unir un movimiento aplica el efecto de dominio** de su cuota, cobro o meta y no crea otro movimiento. Sigue siendo reversible porque se deshace con el `DELETE`, que devuelve la cuota, el cobro o la meta a su estado anterior. Si el owner prefiere que unir a un cobro confirme siempre, se cambia su nivel en la definición, sin tocar el resto.

### Escrituras irreversibles

Siempre confirman, aunque `ai.confirmBeforeActions` sea `false`, y no tienen deshacer: el historial las publica como no deshacibles.

| Capacidad                           | Entrada                                                                                               | Al confirmar                                                                                                                        |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `finance_loan_pay_installment`      | `loanId`, `amount`, `accountId`, `excessAsPrepayment`                                                 | Paga la cuota impaga más antigua, mueve saldo y reparte capital e interés                                                           |
| `finance_loan_prepay`               | `loanId`, `amount`, `accountId`, `mode`, `date`, `penaltyAmount` y los `expected*` de la vista previa | Rechaza con `LOAN_PREPAYMENT_CHANGED` si el préstamo ya no coincide con la vista previa; después aplica y reconstruye el calendario |
| `finance_receivable_payment_record` | `receivableId`, `amount`, `accountId`, `paidAt`, `notes`, `excessHandling`, `targetReceivableId`      | Acredita el dinero en la cuenta y actualiza el cobro                                                                                |

- **Prepago con vista previa**: el agente llama primero `finance_loan_prepayment_preview` y copia `newBalance`, `totalInstallments`, `installmentAmount`, `interestRemaining` y `newEndDate` en `expected*`. La propuesta los muestra y la confirmación los vuelve a calcular; si cambió el préstamo, no se aplica.
- **Pago de un cobro**: si el importe supera lo pendiente y falta `excessHandling`, la capacidad rechaza con `RECEIVABLE_EXCESS_UNRESOLVED` y dice cuánto sobra para que el agente pregunte. Jarvin decidió el 9 dic 2026 que registrar el pago es irreversible y no lleva deshacer.

Otros rechazos de dominio nuevos: `SAVINGS_GOAL_WITHDRAWAL_EXCEEDS_AVAILABLE`, `TRANSACTION_LINKED`, `TRANSACTION_LINK_INVALID` y `TRANSACTION_LINK_TARGET_NOT_FOUND`.

## Lote 3 — Suscripciones, comercios y consultas (#639)

La mayoría de las capacidades de este lote son lecturas: responden consultas que antes solo se veían en la web. Cada una acota cuántas filas devuelve y qué campos manda al modelo, según la minimización de datos de #627.

| Capacidad                         | Efecto | Entrada                                              | Salida                                                                                    |
| --------------------------------- | ------ | ---------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `finance_subscription_list`       | READ   | `status`, `currency`, `frequency`, `search`, `limit` | `subscriptions[]` y `hasMore`; 20 por defecto y 50 como máximo                            |
| `finance_subscription_summary`    | READ   | `by` (`category`, `instrument`, `currency`)          | costo mensual y anual, gasto real del mes y del anterior, tendencia y `breakdown.items[]` |
| `finance_subscription_upcoming`   | READ   | `days`, `from`, `to`                                 | `from`, `to`, `items[]` y `hasMore`; 40 cobros y sin repetir el mismo                     |
| `finance_subscription_alert_list` | READ   | —                                                    | `alerts[]` y `hasMore`; 20 alertas                                                        |
| `finance_recurring_list`          | READ   | `status`, `limit`                                    | `patterns[]` y `hasMore`; 20 por defecto y 50 como máximo                                 |
| `finance_merchant_list`           | READ   | `search`, `limit`                                    | `merchants[]` y `hasMore`; 20 por defecto y 50 como máximo                                |
| `finance_spending_over_time`      | READ   | `from`, `to`, `groupBy`                              | `from`, `to`, `groupBy`, `points[]`, `totalPoints` y `hasMore`; 60 puntos                 |
| `finance_weekly_summary`          | READ   | `weekStart`                                          | el parte de la semana con sus cuatro listas acotadas a 5                                  |
| `finance_balance_sheet`           | READ   | —                                                    | totales, situación y desglose por moneda, sin instituciones ni líneas de producto         |
| `finance_bank_charge_list`        | READ   | `month`, `from`, `to`, `groupBy`                     | `total`, `count`, `groups[]` y `hasMore`; 12 grupos                                       |
| `finance_card_statement_list`     | READ   | `cardId`, `limit`                                    | `statements[]` y `hasMore`; 6 por defecto y 12 como máximo                                |
| `finance_card_statement_get`      | READ   | `cardId`, `statementId`                              | `statement`, `movements[]` (20), `payments[]` (10), `movementCount` y `paymentCount`      |
| `finance_institution_list`        | READ   | `limit`                                              | `institutions[]` y `hasMore`; 20 por defecto y 50 como máximo                             |

- **Próximos cobros sin duplicados:** un patrón recurrente cuyo nombre coincide con una suscripción no se repite; se queda el de suscripciones, que ya trae el método de pago.
- **Patrimonio `INCOMPLETE`:** `status` e `issues[]` viajan siempre. Con `INCOMPLETE`, `netWorth` y `totalLiabilities` van en `null` y el agente dice qué falta en vez de dar un total definitivo. Las líneas de cada producto y el producto completo no se envían: para eso están las lecturas del producto.
- **Estados de cuenta:** el estado nunca lleva `minimumSource`. El detalle acota movimientos y pagos y manda el total de cada lista aparte, así el modelo sabe cuántos quedaron fuera.
- **Gasto en el tiempo:** si hay más de 60 puntos se mandan los 60 más recientes y `totalPoints` dice cuántos eran. Sin rango se usan los últimos seis meses; por defecto agrupa por mes.
- Los importes viajan como string con dos decimales. Un id ajeno responde `SUBSCRIPTION_NOT_FOUND`, `MERCHANT_NOT_FOUND`, `CARD_STATEMENT_NOT_FOUND` o `ACCOUNT_OR_CARD_NOT_FOUND` antes de tocar nada.

### Escrituras reversibles

| Capacidad                            | Entrada                                   | Deshacer                                 |
| ------------------------------------ | ----------------------------------------- | ---------------------------------------- |
| `finance_subscription_pause`         | `subscriptionId`                          | Reanudar la suscripción                  |
| `finance_subscription_resume`        | `subscriptionId`                          | Pausar la suscripción                    |
| `finance_merchant_duplicate_dismiss` | `merchantId`, `otherMerchantId`           | `DELETE` de la misma ruta                |
| `finance_subscription_alert_dismiss` | —                                         | No se deshace desde el historial         |
| `finance_merchant_create`            | `name`, `categoryId`, `domain`, `aliases` | `DELETE` de la misma ruta, a la papelera |

- **Descartar las alertas** es reversible por dominio —vuelven a generarse con el próximo cobro— y sigue `ai.confirmBeforeActions`, pero deshacer no devuelve el estado anterior, así que el historial no ofrece el botón (decisión de Jarvin del 10 dic 2026).
- **Crear un comercio** se deshace mandándolo a la papelera, que guarda el comercio con sus alias y sus pares descartados. Los movimientos que lo apuntaban conservan el nombre como texto y, como sus patrones recurrentes, vuelven a enlazarse cuando se restaura; la acción sigue `ai.confirmBeforeActions`. Un comercio que ya no está responde `UNDO_TARGET_MISSING` (#649).
- **Descartar un duplicado** se deshace con el `DELETE` de la misma ruta y el par vuelve a aparecer como duplicado posible. La comprobación previa lee los pares descartados del usuario en una sola lectura.

### Escritura irreversible

| Capacidad                             | Entrada                                          | Al confirmar                                 |
| ------------------------------------- | ------------------------------------------------ | -------------------------------------------- |
| `finance_subscription_payment_record` | `subscriptionId`, `amount`, `currency`, `paidAt` | Registra el pago y adelanta el próximo cobro |

Mueve dinero, así que siempre pide confirmación aunque `ai.confirmBeforeActions` sea `false`, y no declara deshacer (decisión de Jarvin del 10 dic 2026). Sin `amount` usa el importe de la suscripción; sin `paidAt`, hoy.

Otros rechazos de dominio nuevos: `SUBSCRIPTION_NOT_FOUND`, `MERCHANT_NOT_FOUND`, `MERCHANT_DUPLICATE_NOT_FOUND` y `CARD_STATEMENT_NOT_FOUND`.

## Lote 4 — Ajustes de Finanzas (#640)

Tres capacidades del lote de configuración, fuera del grupo de dinero: dos ajustes del módulo y una lectura de apoyo. La moneda base y los avisos declaran `finance`, así que siguen el interruptor del módulo; el resto de los ajustes del lote declara el alcance de la cuenta.

| Capacidad                                 | Efecto | Entrada                            | Salida                                                                          |
| ----------------------------------------- | ------ | ---------------------------------- | ------------------------------------------------------------------------------- |
| `finance_exchange_rate_list`              | READ   | `quotes` (1 a 20), `base` opcional | `baseCurrency`, `date` y `rates[]` con la tasa; `null` cuando no hay cotización |
| `finance_base_currency_update`            | WRITE  | `baseCurrency`                     | `baseCurrency`, `previousBaseCurrency`, `rebasedTransactions`, `rebasedBudgets` |
| `finance_notification_preferences_update` | WRITE  | los once avisos como booleanos     | los once avisos y los valores anteriores de los que se tocaron                  |

- **La moneda base siempre confirma.** Mueve todos los totales del módulo y reconvierte los montos base guardados, así que declara `reversibility: REVERSIBLE` con `confirmation: ALWAYS`: queda pendiente de confirmación aunque `ai.confirmBeforeActions` sea `false`, también cuando el origen es un correo. Decisión de Jarvin del 9 dic 2026.
- **Se deshace volviendo a la moneda anterior**, y esa vuelta también reconvierte. Deshacer se bloquea con `UNDO_TARGET_CHANGED` si la moneda base ya no es la que dejó la acción.
- **Los ajustes de un módulo no cambian la moneda base.** `user_module_settings_update` rechaza un patch de Finanzas con `baseCurrency` y responde `MODULE_SETTINGS_REQUIRES_DEDICATED_ACTION`: guardarla por el patch dejaría los montos base sin reconvertir.
- **Los avisos van por nombre.** `finance_notification_preferences_update` nombra los once interruptores de `config.notifications` (`budgetAlerts`, `aiSuggestions`, `transactionDetected`, `monthlyReport`, `weeklySummary`, `cardDueDate`, `unusualExpense`, `recurringAlerts`, `subscriptionReminders`, `priceIncreaseAlerts`, `balanceIntegrity`), los mezcla con el descriptor del módulo y se deshace devolviendo los valores anteriores. Decisión de Jarvin del 10 dic 2026, aun cuando la vía genérica de ajustes también puede tocarlos.
- **Los tipos de cambio son de lectura:** no piden confirmación y nunca inventan una tasa; una moneda sin cotización llega con `rate: null`.

## Lote 5 — Acciones masivas o destructivas (#641)

Todas las acciones de este lote declaran `confirmation: ALWAYS`: quedan pendientes de confirmación aunque `ai.confirmBeforeActions` sea `false`, también las reversibles. La decisión es de Jarvin del 9 dic 2026, porque ninguna es frecuente y varias no se pueden deshacer.

**Vista previa de lo afectado.** Cada acción del lote declara `preview` (`AiActionPreviewHandler`): el módulo devuelve `summary`, `total`, hasta diez `examples` y los `warnings` que el usuario debe leer. El back la calcula al proponer, la guarda en `ai_actions.preview` y la recalcula al confirmar. Si cambió, la acción no se aplica: la propuesta sigue pendiente con los números nuevos y la confirmación responde `PREVIEW_CHANGED`. Si la vista previa ya no se puede calcular (la entidad desapareció), la propuesta se cierra como `FAILED` con el código del rechazo. El contrato de la acción y su ciclo están en [acciones del agente](../../intelligence/capabilities/actions.md).

**Borrar y restaurar** usan las mismas operaciones que la ruta REST, sin reglas nuevas de cascada: `DeletionLifecycleService` despacha al `delete` y al `restore` de cada dominio, y `DeletionImpactService` cuenta lo que el borrado se llevaría para la vista previa.

| Capacidad                     | Efecto | Entrada                          | Salida                                |
| ----------------------------- | ------ | -------------------------------- | ------------------------------------- |
| `finance_account_delete`      | WRITE  | `accountId`                      | `kind`, `id`, `name`, `total`         |
| `finance_card_delete`         | WRITE  | `cardId`                         | igual                                 |
| `finance_institution_delete`  | WRITE  | `institutionId`                  | igual                                 |
| `finance_loan_delete`         | WRITE  | `loanId`                         | igual                                 |
| `finance_transaction_delete`  | WRITE  | `transactionId`                  | igual                                 |
| `finance_recycle_bin_list`    | READ   | `limit` (1 a 50, 20 por defecto) | `archived[]`, `deleted[]` y `hasMore` |
| `finance_recycle_bin_restore` | WRITE  | `kind`, `id`                     | `kind`, `id`, `label`, `restored`     |

- **La vista previa cuenta los dependientes reales:** una cuenta con sus tarjetas de débito y sus movimientos, una institución con sus cuentas, tarjetas y préstamos, un préstamo con sus cuotas. El ejemplo de la tarjeta es «Se borra Ahorro con 2 tarjetas y 142 movimientos; todo queda en la papelera».
- **`finance_recycle_bin_restore` cubre los once tipos del diario de borrados** (`account`, `card`, `institution`, `loan`, `merchant`, `transaction`, `category`, `budget`, `savingsGoal`, `receivable`, `reconciliation`): acepta lo que `finance_recycle_bin_list` publica y rechaza con `DELETION_TARGET_NOT_IN_TRASH` lo que no está en la papelera. Se deshace borrando otra vez.
- **Borrar una entidad y su deshacer** se comprueban con la entrada pendiente del diario: si el registro ya no está en la papelera, el historial responde `UNDO_TARGET_MISSING`.
- **Los archivados** (`isActive: false`) se listan pero no se restauran desde esta acción: en la web se reactivan con un `PATCH` de la entidad, no con el `restore` del diario.
- **Solo los movimientos sueltos se borran.** Una pata de transferencia o un pago de tarjeta responde `TRANSACTION_NOT_DELETABLE`: el `DELETE` de la ruta se llevaría la operación completa y el usuario no pidió eso (decisión de Jarvin del 9 dic 2026, «movimientos sueltos»).

**Reversiones, fusiones y vínculos.**

| Capacidad                     | Efecto | Entrada                                | Salida                                       |
| ----------------------------- | ------ | -------------------------------------- | -------------------------------------------- |
| `finance_transaction_reverse` | WRITE  | `transactionId`                        | `transactionId`, `status`                    |
| `finance_transfer_reverse`    | WRITE  | `transactionId` (una de las dos patas) | `transactionId`, `status`                    |
| `finance_transaction_merge`   | WRITE  | `transactionId` (duplicado), `intoId`  | `duplicateId`, `keptId`                      |
| `finance_transaction_unlink`  | WRITE  | `transactionId`                        | `transactionId`, `unlinked`, `kind`, `label` |

- **Reversar un movimiento sigue las reglas de la ruta:** solo un movimiento `CONFIRMED` y suelto; una pata de transferencia responde `TRANSACTION_NOT_REVERSIBLE`. La vista previa dice que el saldo y el presupuesto vuelven atrás.
- **Reversar una transferencia** se pide por el id de cualquiera de sus patas y revierte las dos; un movimiento sin transferencia responde `TRANSFER_NOT_REVERSIBLE`.
- **Unir duplicados** borra el duplicado por el diario de borrados y conserva el otro. `transactionId` e `intoId` no pueden ser el mismo movimiento; la vista previa muestra los dos y sus importes.
- **Desvincular** aplica el `DELETE /transactions/:id/link` del dominio y devuelve el movimiento intacto; se rechaza con `TRANSACTION_NOT_LINKED` cuando no tiene vínculo. Declara `undoOffered: false`: la inversa es `finance_transaction_link`, del lote 2, que se propone como otra acción y necesita los datos del vínculo que este `DELETE` no publica.

**Estados de cuenta, comercios, suscripciones, cobros y conciliación.**

| Capacidad                        | Efecto | Entrada                                                       | Salida                                                                      |
| -------------------------------- | ------ | ------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `finance_statement_import_apply` | WRITE  | `importId`, `adjust` opcional                                 | `importId`, `status`, `created`, `matched`, `adjust`                        |
| `finance_merchant_merge`         | WRITE  | `merchantId`, `targetId`                                      | `merchantId`, `targetId`, `targetName`, `movements`                         |
| `finance_subscription_cancel`    | WRITE  | `subscriptionId`                                              | `subscriptionId`, `name`, `status`, `amount`, `currency`, `nextBillingDate` |
| `finance_receivable_write_off`   | WRITE  | `receivableId`, `amount` opcional, `reason` opcional          | `receivableId`, `debtorName`, `writtenOffAmount`, `reason`                  |
| `finance_reconciliation_preview` | READ   | `accountId` o `cardId`, `realBalance`, `currency`, `asOfDate` | saldo de la app, saldo real, diferencia y ajustes sugeridos                 |
| `finance_reconciliation_apply`   | WRITE  | lo anterior más `adjustments[]` y `note`                      | `reconciliationId`, `currency`, `difference`, `adjustments`                 |

- **Aplicar un estado de cuenta** no sube archivos: el PDF se procesa en la web y el agente aplica una importación en estado `READY`. La vista previa lista los movimientos que se crearían; si la importación ya se aplicó, se descartó o falló, responde `STATEMENT_IMPORT_NOT_APPLICABLE`.
- **Fusionar comercios** mueve los movimientos y los patrones del origen al destino y borra el origen; la vista previa dice cuántos movimientos pasan. Los dos comercios tienen que ser distintos.
- **Castigar un cobro** perdona por defecto la deuda pendiente. La capacidad rechaza con `RECEIVABLE_WRITE_OFF_INVALID` un cobro sin deuda o un importe mayor que lo que falta por cobrar, aunque la ruta REST no lo compruebe: el agente no perdona dinero que nadie prestó.
- **Conciliar** aplica la misma lectura que la web (`previewReconciliation`) y crea el cierre con sus ajustes; un movimiento con signo se envía como texto (`-200.00`). La vista previa arma el resumen con el producto y la diferencia.

## Tanda 2 — Crear y editar el catálogo y la planificación (#713)

Veintidós escrituras nuevas con la misma validación y los mismos servicios que la ruta REST. Ninguna borra nada. Las reversibles siguen `ai.confirmBeforeActions`; las que mueven saldo siempre confirman, declaran `IRREVERSIBLE` y su vista previa avisa que no se puede deshacer y muestra el antes y el después. Todas publican `preview`, porque con la confirmación encendida pueden quedar pendientes.

| Capacidad                            | Nivel           | Entrada principal                                                                                     | Deshacer                           |
| ------------------------------------ | --------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------- |
| `finance_account_create`             | USER_PREFERENCE | `name`, `type`, `institutionId`, `accountNumberLast4`, `currency`, `color`, `isDefaultForInstitution` | Manda la cuenta a la papelera      |
| `finance_account_update`             | USER_PREFERENCE | `accountId` y los campos editables de la cuenta, más `isActive`                                       | Devuelve los valores anteriores    |
| `finance_card_create`                | USER_PREFERENCE | `institutionId`, `name`, `type`, `lastFour`, `accountId`, `network`, días de corte y pago, `color`    | Manda la tarjeta a la papelera     |
| `finance_card_update`                | USER_PREFERENCE | `cardId` y los campos editables de la tarjeta, más `isActive`                                         | Devuelve los valores anteriores    |
| `finance_card_balance_update`        | ALWAYS          | `cardId`, `currency`, `balance`, `creditLimit`                                                        | No se deshace                      |
| `finance_card_credit_limit_update`   | USER_PREFERENCE | `cardId`, `currency`, `creditLimit`                                                                   | Devuelve el límite anterior        |
| `finance_category_update`            | USER_PREFERENCE | `categoryId`, `name`, `icon`, `color`, `parentId`, `type`                                             | Devuelve los valores anteriores    |
| `finance_institution_create`         | USER_PREFERENCE | `name`, `color`, `country`, `type`, `shortName`, `sortOrder`, `domain`                                | Manda la institución a la papelera |
| `finance_institution_update`         | USER_PREFERENCE | `institutionId` y los campos editables de la institución, más `isActive`                              | Devuelve los valores anteriores    |
| `finance_merchant_update`            | USER_PREFERENCE | `merchantId`, `name`, `categoryId`, `aliases`, `domain`                                               | Devuelve los valores anteriores    |
| `finance_merchant_duplicate_restore` | USER_PREFERENCE | `merchantId`, `otherMerchantId`                                                                       | Descarta el par otra vez           |
| `finance_budget_update`              | USER_PREFERENCE | `budgetId` y los campos de `PATCH /finance/budgets/:id`, tope incluido                                | Devuelve los valores anteriores    |
| `finance_loan_create`                | ALWAYS          | los campos de `POST /finance/loans`, con `disbursementAccountId` opcional                             | No se deshace                      |
| `finance_loan_update`                | USER_PREFERENCE | `loanId` y los campos de `PATCH /finance/loans/:id`, más `isActive`                                   | Devuelve los valores anteriores    |
| `finance_receivable_create`          | USER_PREFERENCE | los campos de `POST /finance/receivables`                                                             | Manda el cobro a la papelera       |
| `finance_receivable_update`          | USER_PREFERENCE | `receivableId` y los campos de `PATCH /finance/receivables/:id`                                       | Devuelve los valores anteriores    |
| `finance_recurring_create`           | USER_PREFERENCE | los campos de `POST /finance/recurring`                                                               | Descarta el patrón                 |
| `finance_recurring_update`           | USER_PREFERENCE | `patternId` y los campos de `PATCH /finance/recurring/:id`                                            | Devuelve los valores anteriores    |
| `finance_subscription_create`        | USER_PREFERENCE | los campos de `POST /finance/subscriptions`                                                           | Cancela la suscripción             |
| `finance_subscription_update`        | USER_PREFERENCE | `subscriptionId` y los campos de `PATCH /finance/subscriptions/:id`                                   | Devuelve los valores anteriores    |
| `finance_transfer_update`            | ALWAYS          | `transferId` y los campos de `PATCH /finance/transfers/:id` de una transferencia `PENDING`            | No se deshace                      |
| `finance_card_payment_update`        | ALWAYS          | `paymentId` y los campos de `PATCH /finance/card-payments/:id` de un pago `PENDING`                   | No se deshace                      |

- **Las que mueven saldo siempre confirman.** `finance_card_balance_update`, `finance_loan_create`, `finance_transfer_update` y `finance_card_payment_update` declaran `confirmation: ALWAYS` e `IRREVERSIBLE`; su vista previa empieza el aviso con «Esta acción no se puede deshacer» y muestra los saldos o los montos antes y después. `finance_card_balance_update` reemplaza el saldo guardado de una tarjeta; editar una transferencia o un pago de tarjeta reemplaza sus dos movimientos pendientes; crear un préstamo con `disbursementAccountId` acredita el capital en la cuenta.
- **Las reversibles se deshacen con la operación del dominio.** Editar devuelve cada campo tocado al valor anterior solo si nadie lo cambió después (`UNDO_TARGET_CHANGED`) y el registro sigue existiendo (`UNDO_TARGET_MISSING`). Crear una cuenta, tarjeta, institución o cobro se deshace mandándolo a la papelera; crear un recurrente lo descarta; crear una suscripción la cancela. Deshacer un descarte de duplicado lo vuelve a descartar.
- **El número completo de cuenta no viaja al modelo.** `POST` y `PATCH` de cuentas aceptan `accountNumberLast4`; es opcional en cuentas `INVESTMENT` y de instituciones `digital_wallet`, y `null` en `PATCH` quita el número cuando la cuenta lo permite. El número completo sigue siendo un dato de la web, según la minimización de #627.
- **Mismo esquema y mismos servicios.** Cada herramienta valida con el mismo esquema zod que publica al modelo y llama a `FinanceFacade`; un id ajeno responde como no encontrado con el código de la entidad (`ACCOUNT_OR_CARD_NOT_FOUND`, `INSTITUTION_NOT_FOUND`, `CATEGORY_NOT_FOUND`, `MERCHANT_NOT_FOUND`, `BUDGET_NOT_FOUND`, `LOAN_NOT_FOUND`, `RECEIVABLE_NOT_FOUND`, `SUBSCRIPTION_NOT_FOUND`, `RECURRING_NOT_FOUND`, `TRANSFER_NOT_FOUND`, `MERCHANT_DUPLICATE_NOT_FOUND`).
- **Editar un presupuesto es completo:** `finance_budget_update` cambia todos los campos que acepta el `PATCH` (nombre, categorías, periodo, tope, umbral, subcategorías, arrastre y repetición); `finance_budget_update_limit` sigue siendo el atajo para el tope con su vista previa y su deshacer.

## Tanda 3 — Cobertura del agente (#714)

La tanda completa los endpoints que faltaban para borrar, confirmar y devolver a
pendiente pagos de tarjeta, transferencias y movimientos, y para gestionar
borrados y aportes de metas, cobros, presupuestos, categorías y comercios. Las
dieciséis capacidades nuevas declaran `confirmation: ALWAYS`: las reversibles
tienen inversa o restauran desde la papelera, y las irreversibles o que mueven
saldos avisan antes de confirmar. Todas publican `preview`; la vista previa se
recalcula al confirmar y responde `PREVIEW_CHANGED` si cambió lo afectado.

| Capacidad                                | Método y ruta REST                                                                                    | Entrada                                                    | Efecto y deshacer                                                                                                                                        |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `finance_card_payment_confirm`           | `POST /api/finance/card-payments/:id/confirm`                                                         | `transactionId` de una pata                                | Confirma las patas pendientes; deshacer con `finance_card_payment_unconfirm`.                                                                            |
| `finance_card_payment_unconfirm`         | `POST /api/finance/card-payments/:id/unconfirm`                                                       | `transactionId` de una pata                                | Devuelve las patas a pendiente; deshacer con `finance_card_payment_confirm`.                                                                             |
| `finance_card_payment_delete`            | `DELETE /api/finance/card-payments/:id`                                                               | `transactionId` de una pata                                | Borra las dos patas por el `DELETE` de la ruta REST; deshacer restaurando la operación de la papelera.                                                   |
| `finance_transaction_unconfirm`          | `POST /api/finance/transactions/:id/unconfirm`                                                        | `transactionId`                                            | Devuelve un movimiento confirmado a pendiente; deshacer con `confirmTransaction`.                                                                        |
| `finance_transaction_not_duplicate`      | `POST /api/finance/transactions/:id/not-duplicate`                                                    | `transactionId`                                            | Quita la marca de posible duplicado; irreversible, sin deshacer.                                                                                         |
| `finance_transfer_confirm`               | `POST /api/finance/transfers/:id/confirm`                                                             | `transactionId` de una pata                                | Confirma las patas pendientes; deshacer con `finance_transfer_unconfirm`.                                                                                |
| `finance_transfer_unconfirm`             | `POST /api/finance/transfers/:id/unconfirm`                                                           | `transactionId` de una pata                                | Devuelve las patas a pendiente; deshacer con `finance_transfer_confirm`.                                                                                 |
| `finance_transfer_delete`                | `DELETE /api/finance/transfers/:id`                                                                   | `transactionId` de una pata                                | Borra las dos patas por el `DELETE` de la ruta REST; deshacer restaurando la operación de la papelera. Reversar sigue siendo `finance_transfer_reverse`. |
| `finance_card_balance_delete`            | `DELETE /api/finance/cards/:id/balances/:currency`                                                    | `cardId`, `currency`                                       | Borra una moneda guardada de la tarjeta; irreversible, sin deshacer.                                                                                     |
| `finance_category_delete`                | `DELETE /api/finance/categories/:id`                                                                  | `categoryId`                                               | Manda la categoría y sus hijas a la papelera; deshacer con `restore`.                                                                                    |
| `finance_budget_delete`                  | `DELETE /api/finance/budgets/:id`                                                                     | `budgetId`                                                 | Manda el presupuesto a la papelera; deshacer con `restore`.                                                                                              |
| `finance_merchant_delete`                | `DELETE /api/finance/merchants/:id`                                                                   | `merchantId`                                               | Manda el comercio a la papelera; deshacer con `restore`.                                                                                                 |
| `finance_receivable_delete`              | `DELETE /api/finance/receivables/:id`                                                                 | `receivableId`                                             | Manda el cobro y sus pagos a la papelera; deshacer con `restore`.                                                                                        |
| `finance_receivable_credit_apply`        | `POST /api/finance/receivables/:id/credit`                                                            | `receivableId`, `targetReceivableId`, `amount`?, `paidAt`? | Aplica el saldo a favor de un cobro a otro abierto; irreversible, sin deshacer.                                                                          |
| `finance_savings_goal_delete`            | `DELETE /api/finance/savings-goals/:id`                                                               | `savingsGoalId`                                            | Manda la meta y sus aportes a la papelera; deshacer con `restore`.                                                                                       |
| `finance_savings_goal_allocation_delete` | `DELETE /api/finance/savings-goals/:id/allocations/:allocationId` y `.../contributions/:allocationId` | `savingsGoalId`, `allocationId`                            | Quita la asignación y recalcula el saldo de la meta; irreversible, sin deshacer.                                                                         |
| `finance_savings_goal_allocate`          | `POST /api/finance/savings-goals/:id/allocations` y `.../contributions`                               | los de la asignación existente                             | Cubre también el alias deprecado de aportes; sigue `ai.confirmBeforeActions`.                                                                            |

- **Vista previa de movimientos y saldos:** confirmar, devolver a pendiente o
  borrar una transferencia o un pago muestra las dos patas con su importe y
  fecha, y el saldo de la cuenta o tarjeta de origen y destino antes y después.
  Devolver a pendiente un movimiento muestra también el avance del presupuesto
  que cambia. La vista previa de `finance_savings_goal_allocation_delete` muestra
  el saldo de la meta antes y después y, si la asignación creó un movimiento, el
  movimiento y los saldos afectados.
- **Borrados con dependientes:** los borrados de categoría, presupuesto,
  comercio, cobro y meta muestran cuántos registros dependen de la entidad
  (categorías hijas, presupuestos, alertas, movimientos, pagos, aportes, alias o
  patrones) y usan la misma papelera y restauración que la ruta REST; no agregan
  reglas de cascada.
- **Avisos irreversibles:** las cuatro acciones irreversibles —
  `finance_transaction_not_duplicate`, `finance_card_balance_delete`,
  `finance_receivable_credit_apply` y
  `finance_savings_goal_allocation_delete` — incluyen en `warnings` el aviso que
  empieza por «Esta acción no se puede deshacer». Las reversibles que mueven
  saldos avisan que el cambio se puede revertir con la acción inversa.
- **Propiedad y validación:** todas llaman a los mismos casos de uso o la misma
  `FinanceFacade` que la ruta REST, reciben el usuario del contexto y responden
  no encontrado para un id ajeno o inexistente.
- **Fuera del agente:** `GET /api/users/me/data/branches` sigue fuera de
  alcance porque forma parte del vaciado de datos de la cuenta, igual que
  `POST /api/users/me/data/wipe` y el reset del correo; compartir un cobro por
  enlace sigue siendo una exclusión documentada.

## Tanda 1 de cobertura — detalle y lecturas básicas (#712)

Las dieciocho lecturas de esta tanda cubren los diecinueve endpoints de la tabla: las contribuciones comparten herramienta con las asignaciones. Todas son `READ`: no declaran política de acción, no piden confirmación y nunca crean una acción pendiente. Usan los mismos servicios y validaciones que su ruta REST, reciben el usuario del `AiExecutionContext` —nunca de los argumentos del modelo— y un id ajeno o inexistente responde como no encontrado con el código de su dominio. Las páginas llevan 20 filas por defecto y 50 como máximo, con cursor opaco.

| Endpoint REST                                  | Capacidad                          | Entrada                             | Salida                                                                                        |
| ---------------------------------------------- | ---------------------------------- | ----------------------------------- | --------------------------------------------------------------------------------------------- |
| `GET /finance/accounts/:id`                    | `finance_account_get`              | `accountId`                         | detalle de la cuenta con saldos, lo apartado, institución y número parcial                    |
| `GET /finance/accounts/:id/history`            | `finance_account_history`          | `accountId`, `limit`, `cursor`      | página de eventos y ajustes con `historyId`, `kind`, `at`, `amount`, `currency` y `payload`   |
| `GET /finance/cards/:id`                       | `finance_card_get`                 | `cardId`                            | detalle de la tarjeta con red, últimos cuatro, fechas del ciclo, cuenta y saldos              |
| `GET /finance/cards/:id/history`               | `finance_card_history`             | `cardId`, `limit`, `cursor`         | página de eventos y ajustes de la tarjeta                                                     |
| `GET /finance/budgets/:id`                     | `finance_budget_get`               | `budgetId`                          | detalle del presupuesto con tope, gasto, tope efectivo, porcentaje, categorías y periodo      |
| `GET /finance/budgets/:id/transactions`        | `finance_budget_transactions`      | `budgetId`, `limit`, `cursor`       | página de movimientos confirmados del presupuesto, con su categoría                           |
| `GET /finance/currencies`                      | `finance_currency_list`            | —                                   | `currencies[]` con las monedas ISO que conoce Finanzas                                        |
| `POST /finance/entities/lookup`                | `finance_entity_lookup`            | `refs[]` (1 a 50 de `{ type, id }`) | `items[]` con la misma representación pública que el REST, en el mismo orden, o `null`        |
| `POST /finance/quick-entry/parse`              | `finance_quick_entry_parse`        | `text` (2 a 280 caracteres)         | `draft`, `confidence` y `missing`; no guarda ningún movimiento                                |
| `GET /finance/merchants/suggest`               | `finance_merchant_suggest`         | `merchant` opcional (hasta 160)     | `suggestion` con el comercio sugerido o `null`                                                |
| `GET /finance/merchants/:id`                   | `finance_merchant_get`             | `merchantId`                        | detalle del comercio con nombre normalizado, alias, categoría, dominio y gasto del mes        |
| `GET /finance/merchants/:id/duplicates`        | `finance_merchant_duplicates`      | `merchantId`                        | `duplicates[]` con el otro comercio, su gasto, movimientos y motivo                           |
| `GET /finance/loans/:id`                       | `finance_loan_get`                 | `loanId`                            | detalle del préstamo con saldo, cuota, cuotas pagadas, tasa, seguro y cuenta                  |
| `GET /finance/loans/:id/installments`          | `finance_loan_installments`        | `loanId`, `limit`, `cursor`         | `installments[]` paginados, más el total y las pagadas                                        |
| `GET /finance/savings-goals/:id`               | `finance_savings_goal_get`         | `savingsGoalId`                     | detalle de la meta con objetivo, apartado, pendiente, cuenta y completado                     |
| `GET /finance/savings-goals/:id/allocations`   | `finance_savings_goal_allocations` | `savingsGoalId`, `limit`, `cursor`  | `allocations[]` paginadas con importe, tipo y movimiento                                      |
| `GET /finance/savings-goals/:id/contributions` | `finance_savings_goal_allocations` | la misma                            | es el alias deprecado de las asignaciones: devuelve lo mismo                                  |
| `GET /finance/subscriptions/:id`               | `finance_subscription_get`         | `subscriptionId`                    | detalle de la suscripción con ciclo, próximo cobro, estado, método, categoría y equivalencias |
| `GET /finance/subscriptions/:id/payments`      | `finance_subscription_payments`    | `subscriptionId`, `limit`, `cursor` | `payments[]` paginados con fuente y movimiento vinculado                                      |

- **Lecturas sin confirmación:** ninguna de estas herramientas declara `actionPolicy`, `reversibility` ni `confirmation`. Si el usuario quiere registrar el borrador de `finance_quick_entry_parse`, se usa `finance_transaction_create` con su confirmación habitual.
- **Un id ajeno o inexistente:** responde `ACCOUNT_OR_CARD_NOT_FOUND` (cuentas y tarjetas), `BUDGET_NOT_FOUND`, `MERCHANT_NOT_FOUND`, `LOAN_NOT_FOUND`, `SAVINGS_GOAL_NOT_FOUND` o `SUBSCRIPTION_NOT_FOUND`, igual que la ruta REST. `finance_entity_lookup` devuelve `null` en la posición de la referencia ajena, como el REST.
- **Paginación acotada:** los historiales, movimientos del presupuesto, cuotas, asignaciones y pagos aceptan `limit` de 1 a 50 y `cursor`; el `nextCursor` de la página viaja en la salida para pedir la siguiente. La lista de cuotas del plan completo sigue en `finance_loan_schedule`.
- **Divisas y sugerencia:** `finance_currency_list` devuelve las monedas que ya resolvía la ruta y `finance_merchant_suggest` puede devolver `suggestion: null` cuando ningún comercio del usuario coincide.
- **Fuera de la tanda:** `GET /users/me/data/branches` no se expone porque es parte del vaciado de datos; las lecturas de integridad, conciliaciones, importaciones y marcas van en la tanda 4.

## Tanda 4 — Importaciones, conciliaciones, integridad y logos (#715)

Cobertura completa de los endpoints de importaciones, conciliaciones, integridad, marcas y logos. Las lecturas no piden confirmación. Las escrituras destructivas declaran `confirmation: ALWAYS` y su vista previa incluye el aviso «Esta acción no se puede deshacer»; las reversibles siguen `ai.confirmBeforeActions`; las que la regla de la tanda marca siempre confirman.

**Archivos.** El chat no recibe adjuntos. `finance_card_statement_import` y `finance_account_statement_import` validan el destino con las mismas comprobaciones de propiedad que la ruta REST y responden `STATEMENT_IMPORT_REQUIRES_WEB_UPLOAD`: el agente pide al usuario subir el PDF desde la web y luego usa `finance_statement_import_get`. Los logos de institución, comercio y suscripción reciben el dominio de la marca devuelto por `brand_search`; para un archivo propio, el agente dirige al usuario a subirlo desde la web.

### Lecturas

| Capacidad                       | Entrada                                                     | Salida                                                                                          |
| ------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `finance_statement_import_get`  | `importId`                                                  | estado, destino, encabezado, diferencia, conteos, hasta 50 líneas, `lineCount` y `hasMoreLines` |
| `finance_import_review_list`    | —                                                           | `items[]` con id, señal, mensaje de origen, motivo de revisión y candidato del movimiento       |
| `finance_reconciliation_status` | `month` (`AAAA-MM`)                                         | `month`, hasta 100 `items[]` con saldo y si está conciliado, `reconciledCount` y `pendingCount` |
| `finance_reconciliation_list`   | `accountId` o `cardId` (exactamente uno), `cursor`, `limit` | `items[]`, `nextCursor` y `hasMore`; 20 por defecto y 50 como máximo                            |
| `finance_reconciliation_get`    | `reconciliationId`                                          | saldos de la app y real, diferencia, nota, fecha y `adjustments[]` con su movimiento            |
| `finance_integrity_check`       | `accountId` o `cardId` opcional (no ambos)                  | `drifts[]` con saldo guardado, esperado, diferencia y fechas                                    |
| `brand_search`                  | `query` (2 a 80 caracteres)                                 | hasta 10 `brands[]` con `name` y `domain`                                                       |

Un id ajeno responde como no encontrado: `STATEMENT_IMPORT_NOT_FOUND`, `IMPORT_REVIEW_NOT_FOUND`, `RECONCILIATION_NOT_FOUND` o `ACCOUNT_OR_CARD_NOT_FOUND` para integridad.

### Escrituras reversibles

| Capacidad                              | Entrada                                                                                   | Confirmación | Deshacer                                               |
| -------------------------------------- | ----------------------------------------------------------------------------------------- | ------------ | ------------------------------------------------------ |
| `finance_card_statement_import`        | `cardId`                                                                                  | preferencia  | — (no puede subir archivos desde el chat)              |
| `finance_account_statement_import`     | `accountId`                                                                               | preferencia  | — (no puede subir archivos desde el chat)              |
| `finance_statement_import_line_update` | `importId`, `lineId`, `decision` (`MATCH`, `CREATE` o `IGNORE`), `transactionId` opcional | `ALWAYS`     | Devuelve la decisión y el movimiento anteriores        |
| `finance_card_statement_update`        | `cardId`, `statementId` y al menos uno de `minimumPayment`, `closingBalance`, `dueDate`   | `ALWAYS`     | No ofrece deshacer; el DTO no permite borrar `dueDate` |
| `finance_institution_logo_set`         | `institutionId`, `domain`                                                                 | preferencia  | Vuelve al dominio anterior                             |
| `finance_merchant_logo_set`            | `merchantId`, `domain`                                                                    | preferencia  | Vuelve al dominio anterior                             |
| `finance_subscription_logo_set`        | `subscriptionId`, `domain`                                                                | preferencia  | Vuelve al dominio anterior                             |

- **Cambiar una línea** exige que un `MATCH` con `transactionId` apunte a un movimiento propio (`TRANSACTION_NOT_FOUND` si no); con una importación que no está `READY` responde `STATEMENT_IMPORT_NOT_APPLICABLE` y una línea inexistente `STATEMENT_IMPORT_LINE_NOT_FOUND`.
- **Editar un estado de cuenta** convierte los importes a número para el DTO de la ruta; sin campos, o con una tarjeta o un estado de cuenta ajenos, se rechaza con `CAPABILITY_INVALID_ARGUMENTS`, `ACCOUNT_OR_CARD_NOT_FOUND` o `CARD_STATEMENT_NOT_FOUND`. La vista previa muestra antes y después de cada campo.
- **Logos:** el dominio se normaliza y se valida; un dominio inválido es `CAPABILITY_INVALID_ARGUMENTS`. La institución, el comercio o la suscripción ajenos responden `INSTITUTION_NOT_FOUND`, `MERCHANT_NOT_FOUND` o `SUBSCRIPTION_NOT_FOUND`. El historial no deshace un logo si el dominio cambió después (`UNDO_TARGET_CHANGED`).

### Escrituras destructivas o siempre confirmadas

| Capacidad                          | Entrada                                                                                                               | Vista previa                                                                                            |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `finance_statement_import_discard` | `importId`                                                                                                            | Lista las líneas que se pierden, con importe y fecha; avisa que no se puede deshacer                    |
| `finance_import_review_resolve`    | `importId`, `action` (`SET_DATE`, `SET_DESTINATION`, `LINK_REVERSAL`, `CONFIRM_CARD_PAYMENT` o `DISCARD`) y sus datos | Movimiento que se crea, enlaza o descarta; para `LINK_REVERSAL` muestra el original; aviso irreversible |
| `finance_reconciliation_delete`    | `reconciliationId`                                                                                                    | Ajustes que se deshacen y saldos antes y después; avisa que no se puede deshacer                        |
| `finance_integrity_recalculate`    | `accountId` o `cardId` (con `currency` obligatoria en tarjeta)                                                        | Cada saldo desviado con guardado y recalculado; avisa que no se puede deshacer                          |
| `finance_merchant_logo_delete`     | `merchantId`                                                                                                          | Logo propio que se quita; avisa que no se puede deshacer                                                |

- **Resolver una revisión** valida el destino (`accountId`/`cardId`) o el movimiento original con las mismas comprobaciones de propiedad; un import que ya salió de revisión o sigue sin resolverse responde `IMPORT_REVIEW_NOT_RESOLVABLE`.
- **Recalcular integridad** mueve el saldo; con una tarjeta exige moneda y un destino ajeno responde `ACCOUNT_OR_CARD_NOT_FOUND`.
- **Borrar una conciliación** solo aplica a la última del producto; si no lo es responde `RECONCILIATION_NOT_LATEST`. Un id ajeno es `RECONCILIATION_NOT_FOUND`.
- **Quitar el logo propio** borra el archivo del almacenamiento y no se puede deshacer; un comercio ajeno responde `MERCHANT_NOT_FOUND`.

Códigos de dominio nuevos: `STATEMENT_IMPORT_LINE_NOT_FOUND`, `STATEMENT_IMPORT_REQUIRES_WEB_UPLOAD`, `IMPORT_REVIEW_NOT_FOUND`, `IMPORT_REVIEW_NOT_RESOLVABLE`, `RECONCILIATION_NOT_FOUND` y `RECONCILIATION_NOT_LATEST`.

## Lo que el agente todavía no puede hacer

El lote 5 y las tandas 1 (#712), 2 (#713) y 3 (#714) de cobertura dejan el detalle, las lecturas básicas, las altas y ediciones del catálogo y la planificación, y las acciones de borrar, confirmar y devolver a pendiente al alcance del agente. Siguen fuera a propósito: vaciar los datos de la cuenta y resetear el correo no son capacidades del agente, `GET /users/me/data/branches` no se expone y compartir un cobro por enlace queda fuera de `tool-parity.md`. La tabla completa, con el tipo, la reversibilidad y cada capacidad declarada, está en [paridad de herramientas](../../intelligence/capabilities/tool-parity.md).

## Related

- REST: [http.md](./http.md)
- Façade: [rest-vs-facade.md](./rest-vs-facade.md) · `packages/finance/src/finance.facade.ts`
- Registro y alcance: [tools.md](../../intelligence/capabilities/tools.md)
