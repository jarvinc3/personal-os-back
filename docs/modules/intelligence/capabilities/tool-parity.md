# Paridad de herramientas del agente con la web

Informe del issue #619. Compara, módulo por módulo, lo que el usuario puede hacer en la web con lo que el agente puede hacer hoy, y agrupa las brechas en lotes para que el owner elija qué se implementa. **Este documento no implementa nada**: las capacidades faltantes se abren como issues aparte.

- Capacidades registradas: `packages/intelligence/src/capabilities/ai-capability.registry.ts` y el proveedor `packages/finance/src/ai/finance-ai-capabilities.ts`.
- Acciones de la web: rutas de `personal-os-web/app/` y `src/shared/constants/api-endpoints.ts`.
- Método: cada fila se contrastó con la ruta o el endpoint real y con el método de `FinanceFacade` que ya lo resuelve. Sin esa evidencia, la fila no entra.

## Estado del alcance de herramientas

El alcance lo calcula `resolveToolScope` (`packages/intelligence/src/capabilities/ai-tool-scope.ts`):

| Vista del chat                | Herramientas que recibe el modelo                                                                                                          |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Dentro de un módulo activo    | Todas las capacidades de ese módulo, lecturas y escrituras                                                                                 |
| Chat general                  | Lecturas de los módulos activos; las escrituras llegan al pedirlas con `request_write_tools` y siguen cargadas el resto de la conversación |
| Módulo inactivo o inexistente | Nada suyo: sus escrituras no se cargan y el pedido responde un motivo en español                                                           |

Hoy solo Finanzas declara capacidades, así que el alcance se nota únicamente ahí. La concesión de escrituras de un módulo dura el resto de la conversación (decisión del owner, 9 dic 2026): el mensaje siguiente ya las recibe y no gasta una ronda en volver a pedirlas.

## Finanzas — lo que el agente ya hace

| Acción                                        | Tipo         | Reversibilidad | Capacidad                     |
| --------------------------------------------- | ------------ | -------------- | ----------------------------- |
| Resumen de ingresos, gastos y flujo de un mes | READ         | —              | `finance_monthly_summary`     |
| Presupuestos del mes con gasto y porcentaje   | READ         | —              | `finance_budget_overview`     |
| Cambiar el tope de un presupuesto             | WRITE        | REVERSIBLE     | `finance_budget_update_limit` |
| Movimientos del día a día                     | READ y WRITE | REVERSIBLE     | lote 1, ver abajo             |
| Planificación: metas, préstamos y cobros      | READ y WRITE | Mixta          | lote 2, ver abajo             |

El lote 1 está implementado (#637), el lote 2 (#638), el lote 3 (#639) y el lote 4 (#640). El contrato de cada herramienta, sus parámetros y su forma de deshacer viven en [herramientas de Finanzas](../../finance/contracts/finance-tools.md); lo que sigue es la brecha del lote 5.

## Orden de las brechas

Sin datos de uso por acción en la base, el orden es una **estimación**. Se apoya en dos hechos verificables:

1. Lo que el owner pidió el 8 dic 2026: registrar movimientos, categorizar, transferir y presupuestos primero.
2. El orden del menú de Finanzas de la web (`src/modules/finance/shared/constants/nav.ts`): Movimientos, Planificación, Suscripciones, Productos; y las rutas primarias del módulo (`finance-gate.tsx`): raíz, resumen, estadísticas, productos, movimientos y planificación.

Por eso van primero los movimientos, después la planificación y las consultas, luego la configuración y al final lo masivo o destructivo.

## Lote 1 — Movimientos del día a día

**Implementado en #637.** El lote que más valor entrega: es lo que se hace todos los días. Las lecturas van primero porque una escritura necesita los ids de cuenta, tarjeta y categoría.

Jarvin confirmó el 9 dic 2026 que registrar un gasto o ingreso, transferir y pagar la tarjeta siguen `ai.confirmBeforeActions` —son reversibles— y que ajustar el saldo siempre confirma. El nivel de las tres acciones que mueven saldo vive en una sola constante (`REVERSIBLE_WRITE_CONFIRMATION`).

| Acción                                   | Tipo  | Reversibilidad | Web                                               | Capacidad declarada                         | Observaciones                                                                                 |
| ---------------------------------------- | ----- | -------------- | ------------------------------------------------- | ------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Listar y buscar movimientos              | READ  | —              | `GET /api/finance/transactions`                   | `finance_transaction_list`                  | `listTransactions` con sus filtros; 20 por página y 50 como máximo                            |
| Ver un movimiento                        | READ  | —              | `GET /api/finance/transactions/:id`               | `finance_transaction_get`                   | Un id ajeno responde `TRANSACTION_NOT_FOUND`                                                  |
| Listar cuentas y tarjetas                | READ  | —              | `GET /api/finance/accounts`, `/cards`             | `finance_account_list`, `finance_card_list` | Sin estos ids el agente no puede elegir origen ni destino                                     |
| Listar categorías                        | READ  | —              | `GET /api/finance/categories`                     | `finance_category_list`                     | Con tipo `EXPENSE` o `INCOME`                                                                 |
| Gasto por categoría del mes              | READ  | —              | `GET /api/finance/analytics/spending-by-category` | `finance_spending_by_category`              | Responde «¿en qué se me fue?» con la parte de cada categoría                                  |
| Registrar un gasto o ingreso             | WRITE | REVERSIBLE     | `POST /api/finance/transactions`                  | `finance_transaction_create`                | `createTransaction` con `source=AI`; se deshace con la reversión del movimiento               |
| Categorizar o completar un movimiento    | WRITE | REVERSIBLE     | `PATCH /api/finance/transactions/:id`             | `finance_transaction_update`                | `updateTransaction`: categoría, comercio, descripción y notas                                 |
| Confirmar un movimiento pendiente        | WRITE | REVERSIBLE     | `POST /api/finance/transactions/:id/confirm`      | `finance_transaction_confirm`               | `confirmTransaction`; se deshace con `unconfirm`                                              |
| Transferir entre cuentas                 | WRITE | REVERSIBLE     | `POST /api/finance/transfers`                     | `finance_transfer_create`                   | `createTransferTransaction`; se deshace con la reversión de sus dos patas                     |
| Pagar la tarjeta desde una cuenta        | WRITE | REVERSIBLE     | `POST /api/finance/card-payments`                 | `finance_card_payment_create`               | `createCardPayment`; mueve saldo, no es gasto, y se deshace con la reversión de sus dos patas |
| Ajustar el saldo de una cuenta o tarjeta | WRITE | REVERSIBLE     | `POST /api/finance/balance-adjustments`           | `finance_balance_adjust`                    | `adjustBalance`; mueve saldo, así que confirma siempre                                        |
| Crear una categoría                      | WRITE | REVERSIBLE     | `POST /api/finance/categories`                    | `finance_category_create`                   | Se deshace desde la papelera                                                                  |
| Crear un presupuesto del mes             | WRITE | REVERSIBLE     | `POST /api/finance/budgets`                       | `finance_budget_create`                     | `createBudget`; con el cambio de tope ya implementado, cierra el bloque «presupuestos»        |

## Lote 2 — Planificación

**Implementado en #638.** La decisión de Jarvin del 9 dic 2026 deja el pago de un cobro como irreversible: siempre confirma y no tiene deshacer. Apartar o retirar de una meta y unir un movimiento siguen la clasificación del reporte y son reversibles; si el owner prefiere otra cosa, se cambia el nivel de la acción sin tocar el resto.

| Acción                                        | Tipo  | Reversibilidad | Web                                                | Capacidad declarada                 | Observaciones                                                                                                                     |
| --------------------------------------------- | ----- | -------------- | -------------------------------------------------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Listar metas de ahorro                        | READ  | —              | `GET /api/finance/savings-goals`                   | `finance_savings_goal_list`         | `listSavingsGoals`; 20 por defecto y 50 como máximo                                                                               |
| Crear una meta de ahorro                      | WRITE | REVERSIBLE     | `POST /api/finance/savings-goals`                  | `finance_savings_goal_create`       | `createSavingsGoal`; se deshace en la papelera                                                                                    |
| Editar una meta de ahorro                     | WRITE | REVERSIBLE     | `PATCH /api/finance/savings-goals/:id`             | `finance_savings_goal_update`       | Devuelve los valores anteriores si nadie los cambió                                                                               |
| Apartar o retirar dinero de una meta          | WRITE | REVERSIBLE     | `POST /api/finance/savings-goals/:id/allocations`  | `finance_savings_goal_allocate`     | No mueve dinero real; se deshace eliminando la asignación. #633 decía irreversible, se aplicó el reporte                          |
| Listar préstamos                              | READ  | —              | `GET /api/finance/loans`                           | `finance_loan_list`                 | `listLoans`; 20 por defecto y 50 como máximo                                                                                      |
| Ver el plan de cuotas de un préstamo          | READ  | —              | `GET /api/finance/loans/:id/schedule`              | `finance_loan_schedule`             | `getLoanSchedule`; 24 cuotas por defecto y 60 como máximo, con el total aparte                                                    |
| Pagar la próxima cuota del préstamo           | WRITE | IRREVERSIBLE   | `POST /api/finance/loans/:id/pay-next-installment` | `finance_loan_pay_installment`      | Mueve saldo y reparte capital e interés; siempre confirma y no tiene deshacer                                                     |
| Prepagar capital de un préstamo               | WRITE | IRREVERSIBLE   | `POST /api/finance/loans/:id/prepayments`          | `finance_loan_prepay`               | La propuesta copia `finance_loan_prepayment_preview`; la confirmación rechaza con `LOAN_PREPAYMENT_CHANGED` si el préstamo cambió |
| Listar cobros                                 | READ  | —              | `GET /api/finance/receivables`                     | `finance_receivable_list`           | La fachada ahora expone `listReceivables`                                                                                         |
| Ver un cobro y sus pagos                      | READ  | —              | `GET /api/finance/receivables/:id`                 | `finance_receivable_get`            | Compone el cobro con sus últimos 20 pagos                                                                                         |
| Registrar el pago de un cobro                 | WRITE | IRREVERSIBLE   | `POST /api/finance/receivables/:id/payments`       | `finance_receivable_payment_record` | Decidido por el owner el 9 dic 2026: siempre pide confirmación y no tiene deshacer                                                |
| Unir un movimiento con su cuota, cobro o meta | WRITE | REVERSIBLE     | `POST /api/finance/transactions/:id/link`          | `finance_transaction_link`          | Aplica el efecto de dominio; se deshace con `DELETE` de la misma ruta                                                             |

## Lote 3 — Suscripciones, comercios y consultas

**Implementado en #639.** Es el lote con más lecturas: casi todo lo que agrega son consultas que antes solo existían en la web. Jarvin decidió el 10 dic 2026 que descartar las alertas de suscripciones es reversible pero sin deshacer propio en el historial, porque las alertas descartadas se vuelven a generar con el próximo cobro; y que registrar el pago de una suscripción es irreversible, así que siempre confirma.

| Acción                               | Tipo  | Reversibilidad | Web                                                           | Capacidad declarada                   | Observaciones                                                                                      |
| ------------------------------------ | ----- | -------------- | ------------------------------------------------------------- | ------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Listar suscripciones                 | READ  | —              | `GET /api/finance/subscriptions`                              | `finance_subscription_list`           | `listSubscriptions`; 20 por defecto y 50 como máximo                                               |
| Resumen y desglose de suscripciones  | READ  | —              | `GET /api/finance/subscriptions/summary`, `/breakdown`        | `finance_subscription_summary`        | `getSubscriptionsSummary` y `getSubscriptionsBreakdown` en una sola lectura                        |
| Ver próximos cobros                  | READ  | —              | `GET /api/finance/subscriptions/upcoming`                     | `finance_subscription_upcoming`       | Suma `GET /api/finance/recurring/upcoming` y no repite el mismo cobro; 40 filas                    |
| Ver alertas de suscripciones         | READ  | —              | `GET /api/finance/subscriptions/alerts`                       | `finance_subscription_alert_list`     | `getSubscriptionAlerts`; 20 alertas                                                                |
| Descartar alertas de suscripciones   | WRITE | REVERSIBLE     | `POST /api/finance/subscriptions/alerts/dismiss-all`          | `finance_subscription_alert_dismiss`  | Sigue `ai.confirmBeforeActions` y no ofrece deshacer: vuelven con el próximo cobro                 |
| Pausar una suscripción               | WRITE | REVERSIBLE     | `POST /api/finance/subscriptions/:id/pause`                   | `finance_subscription_pause`          | Se reanuda con `resume`, también desde el historial                                                |
| Reanudar una suscripción             | WRITE | REVERSIBLE     | `POST /api/finance/subscriptions/:id/resume`                  | `finance_subscription_resume`         | Se deshace pausándola                                                                              |
| Registrar el pago de una suscripción | WRITE | IRREVERSIBLE   | `POST /api/finance/subscriptions/:id/payments`                | `finance_subscription_payment_record` | `confirmSubscriptionPayment`; mueve saldo, siempre confirma y no tiene deshacer                    |
| Listar comercios                     | READ  | —              | `GET /api/finance/merchants`                                  | `finance_merchant_list`               | `listMerchants`; 20 por defecto y 50 como máximo                                                   |
| Crear un comercio                    | WRITE | REVERSIBLE     | `POST /api/finance/merchants`                                 | `finance_merchant_create`             | No se deshace: no hay ruta para borrar un comercio; su papelera es otro issue                      |
| Descartar un duplicado de comercio   | WRITE | REVERSIBLE     | `POST /api/finance/merchants/:id/duplicates/:otherId/dismiss` | `finance_merchant_duplicate_dismiss`  | Se revierte con `DELETE` de la misma ruta                                                          |
| Gasto en el tiempo                   | READ  | —              | `GET /api/finance/analytics/spending-over-time`               | `finance_spending_over_time`          | `getSpendingOverTime`, por día, semana o mes; 60 puntos                                            |
| Resumen semanal                      | READ  | —              | `GET /api/finance/analytics/weekly-summary`                   | `finance_weekly_summary`              | Cuatro listas acotadas a 5                                                                         |
| Patrimonio y balance                 | READ  | —              | `GET /api/finance/balance-sheet`                              | `finance_balance_sheet`               | Devuelve `INCOMPLETE` con `issues[]` cuando falta un dato; sin instituciones ni líneas de producto |
| Cargos bancarios por mes             | READ  | —              | `GET /api/finance/bank-charges`                               | `finance_bank_charge_list`            | `getBankCharges`; 12 grupos                                                                        |
| Estados de cuenta de la tarjeta      | READ  | —              | `GET /api/finance/cards/:id/statements`                       | `finance_card_statement_list`         | `getCardStatements`; 6 estados por defecto y 12 como máximo                                        |
| Ver un estado de cuenta              | READ  | —              | `GET /api/finance/cards/:id/statements/:statementId`          | `finance_card_statement_get`          | 20 movimientos y 10 pagos, con el total de cada lista aparte                                       |
| Instituciones y sus productos        | READ  | —              | `GET /api/finance/institutions`                               | `finance_institution_list`            | En la web son las cards de Productos; los productos salen de las listas de cuentas y tarjetas      |
| Listar comercios recurrentes         | READ  | —              | `GET /api/finance/recurring`                                  | `finance_recurring_list`              | `listRecurringPatterns`; 20 por defecto y 50 como máximo                                           |

El tope de filas y los campos que se mandan al modelo de las tres lecturas pesadas están en [datos enviados al modelo](../datos-enviados-al-modelo.md#lecturas-de-finanzas-desde-el-chat-639).

## Lote 4 — Configuración

**Implementado en #640.** Es el lote que toca los ajustes que gobiernan al propio agente, así que Jarvin fijó el 9 dic 2026 dos exclusiones y un nivel: los ajustes de IA —incluido `ai.confirmBeforeActions`— y el consentimiento del correo quedan fuera del alcance del agente; y cambiar la moneda base siempre pide confirmación.

| Acción                            | Tipo  | Reversibilidad | Web                                              | Capacidad declarada                       | Observaciones                                                                           |
| --------------------------------- | ----- | -------------- | ------------------------------------------------ | ----------------------------------------- | --------------------------------------------------------------------------------------- |
| Ver y editar el perfil            | WRITE | REVERSIBLE     | `PATCH /api/users/me`                            | `user_profile_update`                     | Nombre, avatar, zona e idioma; devuelve los valores anteriores al deshacer              |
| Elegir el inicio de semana        | WRITE | REVERSIBLE     | `PATCH /api/users/me`                            | `user_week_start_update`                  | `preferences.regional.weekStartsOn` en 0, 1 o 6                                         |
| Activar o apagar un módulo        | WRITE | REVERSIBLE     | `PATCH /api/users/me/modules/:slug`              | `user_module_toggle`                      | Mismo interruptor que decide el alcance de herramientas                                 |
| Ajustes de un módulo              | WRITE | REVERSIBLE     | `PATCH /api/users/me/modules/:slug`              | `user_module_settings_update`             | El esquema lo valida cada descriptor; la moneda base no pasa por aquí                   |
| Elegir la moneda base             | WRITE | REVERSIBLE     | `POST /api/finance/base-currency`                | `finance_base_currency_update`            | `ALWAYS`: siempre confirma y se deshace volviendo a la moneda anterior                  |
| Ver los tipos de cambio           | READ  | —              | `GET /api/finance/exchange-rates`                | `finance_exchange_rate_list`              | Hasta 20 monedas por lectura; una moneda sin cotización devuelve `null`                 |
| Preferencias de notificaciones    | WRITE | REVERSIBLE     | `PATCH /api/users/me`                            | `notification_preferences_update`         | Canales y horario de silencio; las alertas por módulo van por su módulo                 |
| Avisos de Finanzas                | WRITE | REVERSIBLE     | `PATCH /api/users/me/modules/finance`            | `finance_notification_preferences_update` | Los once interruptores con nombre propio; decisión de Jarvin del 10 dic 2026            |
| Marcar notificaciones como leídas | WRITE | REVERSIBLE     | `PATCH /api/notifications/read-all`, `/:id/read` | `notification_mark_read`                  | Una o todas, hasta 200 por acción; se deshace devolviéndolas a no leídas                |
| Ajustes de IA                     | —     | —              | Ajustes del perfil                               | fuera de alcance                          | Tono, proveedor, confirmar antes y ayuda proactiva: los decide el usuario, no el agente |
| Consentimiento del correo         | —     | —              | `PATCH /api/intelligence/preferences/consent`    | fuera de alcance                          | El agente no habilita el procesamiento de correo                                        |

Las cuatro primeras y las de notificaciones declaran el alcance de la cuenta (`account`), no un módulo: no tienen fila en `modules` y ningún interruptor las apaga. La moneda base, los tipos de cambio y los avisos de Finanzas declaran `finance` y siguen su interruptor.

## Lote 5 — Acciones masivas o destructivas

Van al final a propósito: ninguna es frecuente y varias no se pueden deshacer.

| Acción                                              | Tipo  | Reversibilidad | Web                                                                | Agente hoy | Observaciones                                                                      |
| --------------------------------------------------- | ----- | -------------- | ------------------------------------------------------------------ | ---------- | ---------------------------------------------------------------------------------- |
| Importar un estado de cuenta y aplicarlo            | WRITE | IRREVERSIBLE   | `POST /api/finance/cards/:id/statements/import`, luego `.../apply` | falta      | Crea movimientos en lote; «masiva» por definición                                  |
| Fusionar comercios                                  | WRITE | IRREVERSIBLE   | `POST /api/finance/merchants/:id/merge`                            | falta      | No hay separación posterior                                                        |
| Unir movimientos duplicados                         | WRITE | IRREVERSIBLE   | `POST /api/finance/transactions/:id/merge`                         | falta      | No hay separación posterior; marcar «no duplicado» es otra acción y no la revierte |
| Reversar un movimiento                              | WRITE | IRREVERSIBLE   | `POST /api/finance/transactions/:id/reverse`                       | falta      | Deshace saldo y presupuesto; ya es irreversible por dominio                        |
| Reversar una transferencia                          | WRITE | IRREVERSIBLE   | `POST /api/finance/transfers/:id/reverse`                          | falta      |                                                                                    |
| Desvincular un movimiento de su cuota, cobro o meta | WRITE | REVERSIBLE     | `DELETE /api/finance/transactions/:id/link`                        | falta      | La acción inversa, unir, va en el lote 2                                           |
| Borrar una entidad de Finanzas                      | WRITE | REVERSIBLE     | `DELETE` de cada recurso                                           | falta      | Cae en la papelera; restaurar es `POST .../restore`                                |
| Restaurar desde la papelera                         | WRITE | REVERSIBLE     | `GET /api/finance/recycle-bin`, `POST .../restore`                 | falta      |                                                                                    |
| Cancelar una suscripción                            | WRITE | IRREVERSIBLE   | `POST /api/finance/subscriptions/:id/cancel`                       | falta      | `pause` y `resume` no cubren la cancelación                                        |
| Castigar un cobro                                   | WRITE | IRREVERSIBLE   | `POST /api/finance/receivables/:id/write-off`                      | falta      | Perdona la deuda                                                                   |
| Conciliar un producto con ajustes                   | WRITE | IRREVERSIBLE   | `POST /api/finance/reconciliations`                                | falta      | La vista previa es lectura; aplicarla crea los ajustes                             |
| Borrar el conocimiento de IA                        | WRITE | IRREVERSIBLE   | `DELETE /api/intelligence/knowledge/me`                            | falta      | Tiene exportación previa en `GET .../export`                                       |
| Desconectar el correo o resetear el corpus          | WRITE | IRREVERSIBLE   | `POST /api/intelligence/email/reset`                               | falta      |                                                                                    |
| Vaciar datos de la cuenta                           | WRITE | IRREVERSIBLE   | `POST /api/users/me/data/wipe`                                     | falta      | Por ramas (`users/me/data/branches`); nunca en una tanda con otras escrituras      |

## Otros módulos

| Módulo         | Acciones en la web                                 | Capacidades del agente      | Brecha                                                                                                                                   |
| -------------- | -------------------------------------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Agenda         | Rutas `/agenda` y hoja en Ajustes                  | Ninguna                     | El back no tiene módulo Nest de agenda: `agenda` es solo un slug de `user_modules`. No hay nada que reflejar hasta que existan endpoints |
| Proyectos      | Rutas `/projects` y hoja en Ajustes                | Ninguna                     | Igual que agenda                                                                                                                         |
| Salud          | Rutas `/health` y hoja en Ajustes                  | Ninguna                     | Igual que agenda                                                                                                                         |
| Keep Awake     | Ruta `/keep-awake`                                 | Ninguna                     | Es client-only (`keepAwake` no es módulo con datos); no hay acción de servidor que ofrecer                                               |
| Notificaciones | Lista, marcar leídas, tokens push                  | Ninguna                     | Las preferencias y marcar leídas van en el lote 4. Los tokens push son del dispositivo: no son acción del agente                         |
| Inteligencia   | Chat, memorias, conocimiento, propuestas de correo | Chat y `remember_user_data` | Aprobar o descartar propuestas de producto de correo son brechas; el resto ya lo hace el chat                                            |

## Lo que no es una brecha

Se deja fuera a propósito, y no se propone como lote:

- **Apariencia** (`/settings/appearance`): se resuelve en el cliente, sin datos del back.
- **Roles de IA** (`/intelligence/admin/roles`): administración del owner, no una acción del chat.
- **Tokens push**: pertenecen a un dispositivo concreto, no a una intención que el usuario dicte.
- **Compartir un cobro por enlace** (`/finance/receivable-shares`): acción pública sobre un recurso compartido, fuera de lo que el dueño hace conversando.
- **Reintentar o cancelar un turno**: ya es parte del chat.

## Decisiones para el owner

1. **Qué lotes se implementan.** Se recomienda empezar por el lote 1 completo: sin las lecturas de cuentas, tarjetas y categorías, registrar un movimiento desde el chat exige adivinar ids.
2. **`request_write_tools` (decidido el 9 dic 2026).** La concesión de escrituras de un módulo dura toda la conversación, no solo el turno. Siguen igual la confirmación por acción según los niveles de #618 y la regla de #625 de que toda acción con origen en un correo siempre confirma.
3. **Reversibilidad de los cobros (decidido el 9 dic 2026).** Registrar el pago de un cobro desde el agente es **irreversible**: siempre pide confirmación y no tiene deshacer. No se agrega el deshacer. Sigue en el lote 2, pendiente de aprobación.

## Evidencia

- `packages/intelligence/src/capabilities/ai-tool-scope.ts` y `.spec.ts`
- `packages/intelligence/src/capabilities/ai-write-tool-grants.ts` y `.spec.ts`
- `packages/intelligence/src/conversations/application/ai.orchestrator.ts`
- `packages/finance/src/ai/finance-ai-capabilities.ts`
- `packages/finance/src/finance.facade.ts`
- `personal-os-web/src/shared/constants/api-endpoints.ts`
- `personal-os-web/src/modules/finance/shared/constants/nav.ts`
