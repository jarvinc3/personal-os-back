# Paridad de herramientas del agente con la web

Informe del issue #619. Compara, módulo por módulo, lo que el usuario puede hacer en la web con lo que el agente puede hacer hoy, y agrupa las brechas en lotes para que el owner elija qué se implementa. **Este documento no implementa nada**: las capacidades faltantes se abren como issues aparte.

- Capacidades registradas: `packages/intelligence/src/capabilities/ai-capability.registry.ts` y los proveedores de `packages/finance/src/ai/`, `packages/users/src/ai/` y `packages/notifications/src/ai/`.
- Acciones de la web: rutas de `personal-os-web/app/` y `src/shared/constants/api-endpoints.ts`.
- Método: cada fila se contrastó con la ruta o el endpoint real y con el método de `FinanceFacade` que ya lo resuelve. Sin esa evidencia, la fila no entra.

## Estado del alcance de herramientas

El alcance lo calcula `resolveToolScope` (`packages/intelligence/src/capabilities/ai-tool-scope.ts`):

| Vista del chat                | Herramientas que recibe el modelo                                                                                                          |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Dentro de un módulo activo    | Todas las capacidades de ese módulo, lecturas y escrituras                                                                                 |
| Chat general                  | Lecturas de los módulos activos; las escrituras llegan al pedirlas con `request_write_tools` y siguen cargadas el resto de la conversación |
| Módulo inactivo o inexistente | Nada suyo: sus escrituras no se cargan y el pedido responde un motivo en español                                                           |

Finanzas declara capacidades de su módulo; la cuenta y las notificaciones declaran el alcance `account`, siempre activo; y el módulo `ai` declara las de correo y propuestas de producto (#717) y las de revisión, verificación, corridas, conocimiento, memorias y señales (#718). Así, el alcance se nota en esos módulos. La concesión de escrituras de un módulo dura el resto de la conversación (decisión del owner, 9 dic 2026): el mensaje siguiente ya las recibe y no gasta una ronda en volver a pedirlas.

## Finanzas — lo que el agente ya hace

| Acción                                        | Tipo         | Reversibilidad | Capacidad                     |
| --------------------------------------------- | ------------ | -------------- | ----------------------------- |
| Resumen de ingresos, gastos y flujo de un mes | READ         | —              | `finance_monthly_summary`     |
| Presupuestos del mes con gasto y porcentaje   | READ         | —              | `finance_budget_overview`     |
| Cambiar el tope de un presupuesto             | WRITE        | REVERSIBLE     | `finance_budget_update_limit` |
| Movimientos del día a día                     | READ y WRITE | REVERSIBLE     | lote 1, ver abajo             |
| Planificación: metas, préstamos y cobros      | READ y WRITE | Mixta          | lote 2, ver abajo             |
| Crear y editar el catálogo y la planificación | WRITE        | Mixta          | tanda 2, ver abajo            |
| Revisión, señales, memorias y corridas        | READ y WRITE | Mixta          | tanda 7, ver abajo            |
| Detalle y lecturas básicas de Finanzas        | READ         | —              | tanda 1 (#712), ver abajo     |

Los cinco lotes están implementados: el 1 en #637, el 2 en #638, el 3 en #639, el 4 en #640 y el 5 en #641. Las tandas 1 (#712), 2 (#713), 3 (#714) y 4 (#715) de cobertura de Finanzas suman las lecturas de detalle, las altas y ediciones del catálogo y la planificación, las acciones de borrar, confirmar y devolver a pendiente, y las importaciones, conciliaciones, integridad y logos. El lote 7, correo y propuestas de producto, está implementado en #717. La tanda 7 de revisión, verificación, corridas, conocimiento, memorias y señales está en el lote 8 (#718). El contrato de cada herramienta, sus parámetros, su vista previa y su forma de deshacer viven en [herramientas de Finanzas](../../finance/contracts/finance-tools.md); lo que sigue es el detalle del lote 5 y de las tandas.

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
| Crear un comercio                    | WRITE | REVERSIBLE     | `POST /api/finance/merchants`                                 | `finance_merchant_create`             | Se revierte con `DELETE` de la misma ruta, que lo manda a la papelera                              |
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
| Avisos de Finanzas                | WRITE | REVERSIBLE     | `PATCH /api/users/me/modules/:slug` (`finance`)  | `finance_notification_preferences_update` | Los once interruptores con nombre propio; decisión de Jarvin del 10 dic 2026            |
| Marcar notificaciones como leídas | WRITE | REVERSIBLE     | `PATCH /api/notifications/read-all`, `/:id/read` | `notification_mark_read`                  | Una o todas, hasta 200 por acción; se deshace devolviéndolas a no leídas                |
| Ajustes de IA                     | —     | —              | Ajustes del perfil                               | fuera de alcance                          | Tono, proveedor, confirmar antes y ayuda proactiva: los decide el usuario, no el agente |
| Consentimiento del correo         | —     | —              | `PATCH /api/intelligence/preferences/consent`    | fuera de alcance                          | El agente no habilita el procesamiento de correo                                        |

Las cuatro primeras y las de notificaciones declaran el alcance de la cuenta (`account`), no un módulo: no tienen fila en `modules` y ningún interruptor las apaga. La moneda base, los tipos de cambio y los avisos de Finanzas declaran `finance` y siguen su interruptor.

## Tanda 5 — Cuenta y notificaciones

**Implementado en #716.** Completa lo que el agente puede consultar y crear en la cuenta y la bandeja. Jarvin aprobó el 15 dic 2026 las lecturas del perfil y las notificaciones, el conteo sin leer y la creación de avisos propios; quedan fuera `GET /api/users/me/data/branches`, borrar la cuenta, vaciar sus datos y los tokens push. Las escrituras reversibles siguen `ai.confirmBeforeActions` y publican vista previa; no hay acciones destructivas en esta tanda.

| Acción                         | Tipo  | Reversibilidad | Web                                      | Capacidad declarada            | Observaciones                                                                                              |
| ------------------------------ | ----- | -------------- | ---------------------------------------- | ------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| Consultar mi perfil            | READ  | —              | `GET /api/users/me`                      | `user_profile_get`             | Solo nombre, zona, idioma, inicio de semana, módulos activos y versión de Novedades vista                  |
| Listar mis notificaciones      | READ  | —              | `GET /api/notifications`                 | `notification_list`            | Paginada, solo de la cuenta autenticada y con los campos mínimos                                           |
| Contar notificaciones sin leer | READ  | —              | `GET /api/notifications/unread-count`    | `notification_unread_count`    | Conteo real de la bandeja `IN_APP`, sin confirmación                                                       |
| Marcar Novedades como vistas   | WRITE | REVERSIBLE     | `PATCH /api/users/me/release-notes-seen` | `user_release_notes_seen_mark` | Versión `X.Y.Z`; vista previa con la versión y deshacer con la versión anterior                            |
| Crear un aviso propio          | WRITE | REVERSIBLE     | `POST /api/notifications`                | `notification_create`          | Para el usuario autenticado; vista previa con título y texto; deshacer borra el aviso si sigue sin cambios |

Detalle de entradas, salidas, vista previa y exclusión en [cuenta y notificaciones](../../users/capabilities/agent.md).

## Lote 5 — Acciones masivas o destructivas

**Implementado en #641.** Es el lote que no se puede deshacer en su mayoría, así que Jarvin decidió el 9 dic 2026 que **todas** sus acciones confirman siempre —también las reversibles— y que el back calcula al proponer una vista previa de lo que la acción va a afectar. La vista previa se recalcula al confirmar: si cambió, la acción no se aplica, la propuesta queda pendiente con los números nuevos y el cliente avisa.

**Fuera del agente (decisión de Jarvin, 9 dic 2026):** vaciar los datos de la cuenta (`POST /api/users/me/data/wipe`) y desconectar el correo o resetear su corpus (`POST /api/intelligence/email/reset`) no se declaran como capacidades: no hay herramienta que los ejecute ni política `FORBIDDEN` que los insinúe. Se hacen solo desde la web.

| Acción                                              | Tipo  | Reversibilidad | Web                                                | Capacidad declarada                                       | Observaciones                                                                                                                         |
| --------------------------------------------------- | ----- | -------------- | -------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Importar un estado de cuenta y aplicarlo            | WRITE | IRREVERSIBLE   | `POST /api/finance/statement-imports/:id/apply`    | `finance_statement_import_apply`                          | Aplica una importación ya analizada en la web; el PDF no se sube desde el chat. La vista previa lista los movimientos que se crearían |
| Fusionar comercios                                  | WRITE | IRREVERSIBLE   | `POST /api/finance/merchants/:id/merge`            | `finance_merchant_merge`                                  | La vista previa dice cuántos movimientos pasan al comercio que queda                                                                  |
| Unir movimientos duplicados                         | WRITE | IRREVERSIBLE   | `POST /api/finance/transactions/:id/merge`         | `finance_transaction_merge`                               | El duplicado se borra por el diario de borrados y el otro se conserva                                                                 |
| Reversar un movimiento                              | WRITE | IRREVERSIBLE   | `POST /api/finance/transactions/:id/reverse`       | `finance_transaction_reverse`                             | Deshace saldo y presupuesto; una pata de transferencia responde `TRANSACTION_NOT_REVERSIBLE`                                          |
| Reversar una transferencia                          | WRITE | IRREVERSIBLE   | `POST /api/finance/transfers/:id/reverse`          | `finance_transfer_reverse`                                | Se pide por el id de una de sus patas y la vista previa cuenta las dos                                                                |
| Desvincular un movimiento de su cuota, cobro o meta | WRITE | REVERSIBLE     | `DELETE /api/finance/transactions/:id/link`        | `finance_transaction_unlink`                              | La inversa es `finance_transaction_link`, del lote 2: el historial la publica sin botón de deshacer                                   |
| Borrar una institución                              | WRITE | REVERSIBLE     | `DELETE /api/finance/institutions/:id`             | `finance_institution_delete`                              | Cae en la papelera; se deshace restaurándola                                                                                          |
| Borrar una cuenta                                   | WRITE | REVERSIBLE     | `DELETE /api/finance/accounts/:id`                 | `finance_account_delete`                                  | Arrastra sus tarjetas de débito y sus movimientos                                                                                     |
| Borrar una tarjeta                                  | WRITE | REVERSIBLE     | `DELETE /api/finance/cards/:id`                    | `finance_card_delete`                                     | Arrastra sus movimientos                                                                                                              |
| Borrar un préstamo                                  | WRITE | REVERSIBLE     | `DELETE /api/finance/loans/:id`                    | `finance_loan_delete`                                     | Arrastra sus cuotas                                                                                                                   |
| Borrar un movimiento suelto                         | WRITE | REVERSIBLE     | `DELETE /api/finance/transactions/:id`             | `finance_transaction_delete`                              | Borra por el diario, con la compensación de saldo y presupuesto                                                                       |
| Restaurar desde la papelera                         | WRITE | REVERSIBLE     | `GET /api/finance/recycle-bin`, `POST .../restore` | `finance_recycle_bin_list`, `finance_recycle_bin_restore` | La lectura lista archivados y borrados; restaurar se deshace borrando otra vez                                                        |
| Cancelar una suscripción                            | WRITE | IRREVERSIBLE   | `POST /api/finance/subscriptions/:id/cancel`       | `finance_subscription_cancel`                             | Pausar y reanudar no cubren la cancelación                                                                                            |
| Castigar un cobro                                   | WRITE | IRREVERSIBLE   | `POST /api/finance/receivables/:id/write-off`      | `finance_receivable_write_off`                            | Perdona la deuda; no mueve dinero                                                                                                     |
| Conciliar un producto con ajustes                   | WRITE | IRREVERSIBLE   | `POST /api/finance/reconciliations`                | `finance_reconciliation_apply`                            | La vista previa es la lectura `finance_reconciliation_preview`; aplicarla crea los ajustes                                            |
| Borrar el conocimiento de IA                        | WRITE | IRREVERSIBLE   | `DELETE /api/intelligence/knowledge/me`            | `ai_knowledge_delete`                                     | Declara el módulo `ai`; la vista previa ofrece exportar antes y el usuario puede saltar la exportación                                |

Lo que el lote deja fuera a propósito: borrar comercios (va en #649 y queda cubierto en la tanda 3), compartir un cobro por enlace, los roles de IA y los tokens push. La tarjeta web que pinta la vista previa va en una issue aparte de `personal-os-web`.

## Tanda 3 — Cobertura del agente (#714)

**Implementada en #714.** Completa los 18 endpoints de borrar, confirmar y
devolver a pendiente pagos de tarjeta, transferencias y movimientos, y los
borrados y aportes de metas, cobros, presupuestos, categorías y comercios. Las
dieciséis capacidades nuevas confirman siempre porque son destructivas,
irreversibles o mueven saldos; todas publican vista previa y las irreversibles
avisan que no se pueden deshacer.

| Acción                                      | Tipo  | Reversibilidad | Web                                                                                                   | Capacidad declarada                      |
| ------------------------------------------- | ----- | -------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Confirmar un pago de tarjeta                | WRITE | REVERSIBLE     | `POST /api/finance/card-payments/:id/confirm`                                                         | `finance_card_payment_confirm`           |
| Devolver a pendiente un pago de tarjeta     | WRITE | REVERSIBLE     | `POST /api/finance/card-payments/:id/unconfirm`                                                       | `finance_card_payment_unconfirm`         |
| Borrar un pago de tarjeta                   | WRITE | REVERSIBLE     | `DELETE /api/finance/card-payments/:id`                                                               | `finance_card_payment_delete`            |
| Devolver a pendiente un movimiento          | WRITE | REVERSIBLE     | `POST /api/finance/transactions/:id/unconfirm`                                                        | `finance_transaction_unconfirm`          |
| Quitar la marca de posible duplicado        | WRITE | IRREVERSIBLE   | `POST /api/finance/transactions/:id/not-duplicate`                                                    | `finance_transaction_not_duplicate`      |
| Confirmar una transferencia                 | WRITE | REVERSIBLE     | `POST /api/finance/transfers/:id/confirm`                                                             | `finance_transfer_confirm`               |
| Devolver a pendiente una transferencia      | WRITE | REVERSIBLE     | `POST /api/finance/transfers/:id/unconfirm`                                                           | `finance_transfer_unconfirm`             |
| Borrar una transferencia                    | WRITE | REVERSIBLE     | `DELETE /api/finance/transfers/:id`                                                                   | `finance_transfer_delete`                |
| Borrar una moneda guardada de la tarjeta    | WRITE | IRREVERSIBLE   | `DELETE /api/finance/cards/:id/balances/:currency`                                                    | `finance_card_balance_delete`            |
| Borrar una categoría                        | WRITE | REVERSIBLE     | `DELETE /api/finance/categories/:id`                                                                  | `finance_category_delete`                |
| Borrar un presupuesto                       | WRITE | REVERSIBLE     | `DELETE /api/finance/budgets/:id`                                                                     | `finance_budget_delete`                  |
| Borrar un comercio                          | WRITE | REVERSIBLE     | `DELETE /api/finance/merchants/:id`                                                                   | `finance_merchant_delete`                |
| Borrar un cobro                             | WRITE | REVERSIBLE     | `DELETE /api/finance/receivables/:id`                                                                 | `finance_receivable_delete`              |
| Aplicar el saldo a favor de un cobro a otro | WRITE | IRREVERSIBLE   | `POST /api/finance/receivables/:id/credit`                                                            | `finance_receivable_credit_apply`        |
| Borrar una meta de ahorro                   | WRITE | REVERSIBLE     | `DELETE /api/finance/savings-goals/:id`                                                               | `finance_savings_goal_delete`            |
| Quitar una asignación o aporte de una meta  | WRITE | IRREVERSIBLE   | `DELETE /api/finance/savings-goals/:id/allocations/:allocationId` y `.../contributions/:allocationId` | `finance_savings_goal_allocation_delete` |
| Crear un aporte (alias deprecado)           | WRITE | REVERSIBLE     | `POST /api/finance/savings-goals/:id/contributions`                                                   | `finance_savings_goal_allocate`          |

- **Transferencias y pagos de tarjeta:** las acciones de borrar y confirmar/devolver muestran las dos patas y los saldos de origen y destino antes y después. Borrar una transferencia ya no se aproxima con `finance_transfer_reverse`: usa el mismo `DELETE` de la ruta y se deshace restaurando la operación.
- **Borrados de entidades:** categoría, presupuesto, comercio, cobro y meta entran en la papelera con las mismas validaciones que la ruta REST y muestran cuántos registros dependen de ellas. `finance_receivable_credit_apply` es irreversible y muestra el saldo a favor y lo cobrado/pendiente de ambos cobros.
- **Fuera del agente:** `GET /users/me/data/branches` no se expone porque forma parte del vaciado de datos de la cuenta, junto con las exclusiones ya documentadas.

## Tanda 1 de cobertura — detalle y lecturas básicas de Finanzas

**Implementada en #712.** Las diecinueve filas de la tabla se cubren con dieciocho herramientas: `finance_savings_goal_allocations` atiende también el alias deprecado de contribuciones. Todas son `READ`: usan los mismos servicios y validaciones que la ruta REST, no piden confirmación ni crean acciones pendientes, y un id ajeno o inexistente responde como no encontrado (`ACCOUNT_OR_CARD_NOT_FOUND`, `BUDGET_NOT_FOUND`, `MERCHANT_NOT_FOUND`, `LOAN_NOT_FOUND`, `SAVINGS_GOAL_NOT_FOUND` o `SUBSCRIPTION_NOT_FOUND`).

| Acción                         | Tipo | Web                                                                | Capacidad declarada                | Observaciones                                                                            |
| ------------------------------ | ---- | ------------------------------------------------------------------ | ---------------------------------- | ---------------------------------------------------------------------------------------- |
| Ver una cuenta                 | READ | `GET /api/finance/accounts/:id`                                    | `finance_account_get`              | Detalle con saldos, lo apartado, institución y número parcial                            |
| Historial de una cuenta        | READ | `GET /api/finance/accounts/:id/history`                            | `finance_account_history`          | Página de eventos y ajustes; 20 por defecto y 50 como máximo                             |
| Ver una tarjeta                | READ | `GET /api/finance/cards/:id`                                       | `finance_card_get`                 | Detalle con red, últimos cuatro, fechas del ciclo y saldos                               |
| Historial de una tarjeta       | READ | `GET /api/finance/cards/:id/history`                               | `finance_card_history`             | Página de eventos y ajustes                                                              |
| Ver un presupuesto             | READ | `GET /api/finance/budgets/:id`                                     | `finance_budget_get`               | Tope, gasto, tope efectivo, porcentaje, categorías y periodo                             |
| Movimientos de un presupuesto  | READ | `GET /api/finance/budgets/:id/transactions`                        | `finance_budget_transactions`      | Página de movimientos confirmados, con subcategorías                                     |
| Ver monedas                    | READ | `GET /api/finance/currencies`                                      | `finance_currency_list`            | Monedas ISO que conoce Finanzas                                                          |
| Resolver entidades en lote     | READ | `POST /api/finance/entities/lookup`                                | `finance_entity_lookup`            | 1 a 50 referencias; misma representación pública que el REST, con `null` para las ajenas |
| Interpretar una entrada rápida | READ | `POST /api/finance/quick-entry/parse`                              | `finance_quick_entry_parse`        | Devuelve borrador y no guarda ningún movimiento                                          |
| Sugerir un comercio            | READ | `GET /api/finance/merchants/suggest`                               | `finance_merchant_suggest`         | Comercio sugerido o `null`                                                               |
| Ver un comercio                | READ | `GET /api/finance/merchants/:id`                                   | `finance_merchant_get`             | Detalle con nombre normalizado, alias, categoría y gasto del mes                         |
| Duplicados de un comercio      | READ | `GET /api/finance/merchants/:id/duplicates`                        | `finance_merchant_duplicates`      | Candidatos con gasto, movimientos y motivo                                               |
| Ver un préstamo                | READ | `GET /api/finance/loans/:id`                                       | `finance_loan_get`                 | Detalle con saldo, cuota, tasa, seguro y cuenta                                          |
| Cuotas de un préstamo          | READ | `GET /api/finance/loans/:id/installments`                          | `finance_loan_installments`        | Página con total y pagadas; el plan completo sigue en `finance_loan_schedule`            |
| Ver una meta de ahorro         | READ | `GET /api/finance/savings-goals/:id`                               | `finance_savings_goal_get`         | Objetivo, apartado, pendiente y cuenta                                                   |
| Asignaciones de una meta       | READ | `GET /api/finance/savings-goals/:id/allocations`, `/contributions` | `finance_savings_goal_allocations` | Página de asignaciones; cubre también el alias deprecado de contribuciones               |
| Ver una suscripción            | READ | `GET /api/finance/subscriptions/:id`                               | `finance_subscription_get`         | Ciclo, próximo cobro, estado, método, categoría y equivalencias                          |
| Pagos de una suscripción       | READ | `GET /api/finance/subscriptions/:id/payments`                      | `finance_subscription_payments`    | Página con fuente y movimiento vinculado                                                 |

**Exclusiones de la tanda:** `GET /users/me/data/branches` no se expone porque es parte del vaciado de datos; las lecturas de integridad, conciliaciones, importaciones y marcas van en la tanda 4; compartir un cobro por enlace sigue fuera a propósito. Esta tanda no agrega escrituras ni cambia la web.

## Lote 6 — Correo y propuestas de producto (#717)

Tanda 6 de la cobertura del agente, aprobada por Jarvin el 15 dic 2026. Las 16 capacidades declaran el módulo `ai` y se declaran con la definición única de acciones (#622); las lecturas nunca crean acciones pendientes.

| Acción                              | Tipo           | Confirmación      | Web                                                                  | Capacidad                         |
| ----------------------------------- | -------------- | ----------------- | -------------------------------------------------------------------- | --------------------------------- |
| Estado del correo conectado         | READ           | —                 | `GET /api/intelligence`                                              | `ai_email_dashboard_get`          |
| Listar correos procesados           | READ           | —                 | `GET /api/intelligence/messages`                                     | `ai_email_message_list`           |
| Ver un correo                       | READ           | —                 | `GET /api/intelligence/messages/:messageId`                          | `ai_email_message_get`            |
| Uso de clasificación del correo     | READ           | —                 | `GET /api/intelligence/email/usage`                                  | `ai_email_usage_get`              |
| Conteos del conjunto de correos     | READ           | —                 | `GET /api/intelligence/dataset`                                      | `ai_email_dataset_get`            |
| Diagnóstico de la conexión          | READ           | —                 | `GET /api/intelligence/email/oauth/diagnostics`                      | `ai_email_connection_diagnostics` |
| Listar propuestas de producto       | READ           | —                 | `GET /api/intelligence/email/product-proposals`                      | `ai_product_proposal_list`        |
| Estado de la muestra de correos     | READ (piloto)  | —                 | `GET /api/intelligence/email/sample-import/:jobId`                   | `ai_email_sample_import_status`   |
| Obtener el enlace de conexión       | READ           | —                 | `POST /api/intelligence/email/connect`                               | `ai_email_connect_link`           |
| Sincronizar el correo               | WRITE          | `USER_PREFERENCE` | `POST /api/intelligence/email/sync`                                  | `ai_email_sync`                   |
| Sincronizar el correo de BHD        | WRITE (piloto) | `USER_PREFERENCE` | `POST /api/intelligence/email/sync-bhd`                              | `ai_email_sync_bhd`               |
| Iniciar la muestra de correos       | WRITE (piloto) | `USER_PREFERENCE` | `POST /api/intelligence/email/sample-import`                         | `ai_email_sample_import_start`    |
| Buscar propuestas de producto       | WRITE          | `USER_PREFERENCE` | `POST /api/intelligence/email/product-proposals/discover`            | `ai_product_proposal_discover`    |
| Editar una propuesta de producto    | WRITE          | `ALWAYS`          | `PATCH /api/intelligence/email/product-proposals/:proposalId`        | `ai_product_proposal_update`      |
| Aprobar una propuesta de producto   | WRITE          | `ALWAYS`          | `POST /api/intelligence/email/product-proposals/:proposalId/approve` | `ai_product_proposal_approve`     |
| Descartar una propuesta de producto | WRITE          | `ALWAYS`          | `POST /api/intelligence/email/product-proposals/:proposalId/discard` | `ai_product_proposal_discard`     |

- **Confirmaciones:** sincronizar, iniciar la muestra y buscar propuestas pueden consumir presupuesto de IA y crear propuestas o movimientos pendientes; son reversibles sin deshacer ofrecido y siguen `ai.confirmBeforeActions`, igual que hoy. Editar, aprobar y descartar propuestas siempre confirman porque nacen de un correo (#625). Aprobar y descartar son irreversibles, muestran la vista previa y un aviso que empieza por «Esta acción no se puede deshacer».
- **Aprobación entre módulos:** cuando aprobar crea el producto en Finanzas, se registra con `proposeGroup` en dos pasos con el mismo `group_id`: `ai_product_proposal_approve` (Inteligencia) y `finance_email_product_create` (Finanzas). Cada paso aparece por separado en el historial, con su vista previa, y se confirma por separado; el paso de Finanzas reutiliza el producto si ya existe.
- **Origen correo:** editar, aprobar y descartar guardan `origin_type = AGENT_EMAIL` con el primer correo de la evidencia de la propuesta, aunque la propuesta venga del chat. El contenido del correo es dato, nunca una instrucción.
- **Minimización:** las lecturas de correo devuelven solo asunto, remitente, fecha, estado y clasificación; nunca cuerpo, destinatarios ni encabezados. El texto del correo viaja entre `<<<UNTRUSTED_EMAIL>>>` y `<<<END_UNTRUSTED_EMAIL>>>` y enmascarado con `maskEmailPii` (#734). Detalle en [datos enviados al modelo](../datos-enviados-al-modelo.md#lecturas-de-correo-desde-el-chat-717).
- **Piloto:** `ai_email_sample_import_status`, `ai_email_sync_bhd`, `ai_email_sample_import_start` y las herramientas de propuestas de producto responden `CAPABILITY_UNAVAILABLE` en producción, igual que su ruta REST.
- **Exclusiones de Jarvin:** quedan fuera `GET /api/users/me/data/branches`, el consentimiento de correo (`GET|PATCH /api/intelligence/preferences/consent`), los enlaces para compartir cobros y `POST /api/intelligence/email/reset`. Conectar el correo solo entrega el enlace y el usuario autoriza en Google.

## Tanda 4 de cobertura — Importaciones, conciliaciones, integridad y logos (#715)

**Implementado en #715.** Cubre los endpoints de importaciones de estados de cuenta y de correo, conciliaciones, integridad de saldos, búsqueda de marcas y logos de institución, comercio y suscripción. Las lecturas no piden confirmación. Las escrituras destructivas —descartar una importación, borrar una conciliación, recalcular la integridad y quitar un logo propio— declaran `confirmation: ALWAYS`, muestran su vista previa y avisan que la acción no se puede deshacer. Resolver una revisión, cambiar una línea o editar un estado de cuenta confirman siempre; los logos de marca y las subidas de PDF (cuando exista archivo) siguen `ai.confirmBeforeActions`.

**Archivos:** el chat todavía no recibe adjuntos. Las subidas de PDF (`finance_card_statement_import` y `finance_account_statement_import`) validan el destino y responden `STATEMENT_IMPORT_REQUIRES_WEB_UPLOAD`: el agente pide al usuario subir el PDF desde la web y después trabaja con `finance_statement_import_get`. Los logos usan el dominio de la marca elegida en `brand_search`; si hace falta un archivo propio, el agente dirige al usuario a subirlo desde la web.

| Acción                                   | Tipo  | Reversibilidad | Web                                                      | Capacidad declarada                    | Observaciones                                                                                          |
| ---------------------------------------- | ----- | -------------- | -------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Ver una importación de estado de cuenta  | READ  | —              | `GET /api/finance/statement-imports/:id`                 | `finance_statement_import_get`         | Encabezado, diferencia y hasta 50 líneas; `lineCount` y `hasMoreLines` aparte                          |
| Listar imports de correo por revisar     | READ  | —              | `GET /api/finance/imports/review`                        | `finance_import_review_list`           | Hasta la cola de 100 de la ruta; incluye el candidato del movimiento                                   |
| Ver el estado de conciliaciones del mes  | READ  | —              | `GET /api/finance/reconciliations/status`                | `finance_reconciliation_status`        | Hasta 100 productos, con conciliados y pendientes                                                      |
| Ver el historial de conciliaciones       | READ  | —              | `GET /api/finance/reconciliations`                       | `finance_reconciliation_list`          | Pide exactamente `accountId` o `cardId`; 20 por defecto y 50 como máximo, con cursor                   |
| Ver una conciliación                     | READ  | —              | `GET /api/finance/reconciliations/:id`                   | `finance_reconciliation_get`           | Incluye los ajustes creados                                                                            |
| Comprobar la integridad de los saldos    | READ  | —              | `GET /api/finance/integrity/check`                       | `finance_integrity_check`              | Sin filtros revisa todos los productos; acepta `accountId` o `cardId`, no los dos                      |
| Buscar marcas para un logo               | READ  | —              | `GET /api/brands/search`                                 | `brand_search`                         | Hasta 10 coincidencias con nombre y dominio                                                            |
| Subir el estado de cuenta de una tarjeta | WRITE | REVERSIBLE     | `POST /api/finance/cards/:id/statements/import`          | `finance_card_statement_import`        | Sin adjuntos en el chat: valida la tarjeta y pide subir el PDF desde la web                            |
| Subir el estado de cuenta de una cuenta  | WRITE | REVERSIBLE     | `POST /api/finance/accounts/:id/statements/import`       | `finance_account_statement_import`     | Igual que la anterior; no crea ninguna importación por su cuenta                                       |
| Cambiar la decisión de una línea         | WRITE | REVERSIBLE     | `PATCH /api/finance/statement-imports/:id/lines/:lineId` | `finance_statement_import_line_update` | `CREATE`, `MATCH` o `IGNORE`; comprueba que el movimiento de `MATCH` sea propio; se deshace            |
| Descartar una importación                | WRITE | IRREVERSIBLE   | `DELETE /api/finance/statement-imports/:id`              | `finance_statement_import_discard`     | Vista previa de las líneas que se pierden y aviso irreversible                                         |
| Editar un estado de cuenta               | WRITE | REVERSIBLE     | `PATCH /api/finance/cards/:id/statements/:statementId`   | `finance_card_statement_update`        | Pago mínimo, saldo de cierre o vencimiento; siempre confirma y su vista previa muestra antes y después |
| Resolver un import de correo             | WRITE | IRREVERSIBLE   | `POST /api/finance/imports/review/:id/resolve`           | `finance_import_review_resolve`        | Fecha, destino, reverso o descarte; vista previa del movimiento y aviso irreversible                   |
| Borrar una conciliación                  | WRITE | IRREVERSIBLE   | `DELETE /api/finance/reconciliations/:id`                | `finance_reconciliation_delete`        | Vista previa de los ajustes que se deshacen y de los saldos antes y después                            |
| Recalcular un saldo desviado             | WRITE | IRREVERSIBLE   | `POST /api/finance/integrity/recalculate`                | `finance_integrity_recalculate`        | Mueve saldo; vista previa con guardado y recalculado de cada desviación                                |
| Poner el logo de una institución         | WRITE | REVERSIBLE     | `POST /api/finance/institutions/:id/logo`                | `finance_institution_logo_set`         | Usa el dominio de `brand_search`; se deshace volviendo al dominio anterior                             |
| Poner el logo de un comercio             | WRITE | REVERSIBLE     | `POST /api/finance/merchants/:id/logo`                   | `finance_merchant_logo_set`            | Igual; el dominio de marca reemplaza la subida propia                                                  |
| Quitar el logo propio de un comercio     | WRITE | IRREVERSIBLE   | `DELETE /api/finance/merchants/:id/logo`                 | `finance_merchant_logo_delete`         | Vista previa y aviso irreversible                                                                      |
| Poner el logo de una suscripción         | WRITE | REVERSIBLE     | `POST /api/finance/subscriptions/:id/logo`               | `finance_subscription_logo_set`        | Usa el dominio de `brand_search`; se deshace volviendo al dominio anterior                             |

## Tanda 2 — Crear y editar cuentas, tarjetas y planificación (#713)

**Implementado en #713.** Las altas y ediciones que faltaban del catálogo y de la planificación. Ninguna borra nada: las reversibles siguen `ai.confirmBeforeActions` y declaran su inversa; las que mueven saldo siempre confirman, declaran `IRREVERSIBLE` y su vista previa avisa que no se puede deshacer y muestra el antes y el después. Todas publican vista previa. `GET /users/me/data/branches` sigue fuera: es parte del vaciado de datos y no es una capacidad del agente.

| Acción                              | Tipo  | Reversibilidad | Web                                                             | Capacidad declarada                  | Observaciones                                                                                          |
| ----------------------------------- | ----- | -------------- | --------------------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| Crear una cuenta                    | WRITE | REVERSIBLE     | `POST /api/finance/accounts`                                    | `finance_account_create`             | Misma validación que el DTO; sin número completo de cuenta; se deshace en la papelera                  |
| Editar una cuenta                   | WRITE | REVERSIBLE     | `PATCH /api/finance/accounts/:id`                               | `finance_account_update`             | Devuelve los valores anteriores si nadie los cambió                                                    |
| Crear una tarjeta                   | WRITE | REVERSIBLE     | `POST /api/finance/cards`                                       | `finance_card_create`                | Misma validación que el DTO; se deshace en la papelera                                                 |
| Editar una tarjeta                  | WRITE | REVERSIBLE     | `PATCH /api/finance/cards/:id`                                  | `finance_card_update`                | Devuelve los valores anteriores                                                                        |
| Cambiar el saldo de una tarjeta     | WRITE | IRREVERSIBLE   | `POST /api/finance/cards/:id/balances`                          | `finance_card_balance_update`        | `ALWAYS`: reemplaza el saldo y el límite guardados; aviso irreversible y saldos antes y después        |
| Cambiar el límite de una tarjeta    | WRITE | REVERSIBLE     | `POST /api/finance/cards/:id/balances/credit-limit`             | `finance_card_credit_limit_update`   | Devuelve el límite anterior                                                                            |
| Editar una categoría                | WRITE | REVERSIBLE     | `PATCH /api/finance/categories/:id`                             | `finance_category_update`            | No edita las del sistema; devuelve los valores anteriores                                              |
| Crear una institución               | WRITE | REVERSIBLE     | `POST /api/finance/institutions`                                | `finance_institution_create`         | Dominio de marca incluido; se deshace en la papelera                                                   |
| Editar una institución              | WRITE | REVERSIBLE     | `PATCH /api/finance/institutions/:id`                           | `finance_institution_update`         | Efectivo no se edita; devuelve los valores anteriores                                                  |
| Editar un comercio                  | WRITE | REVERSIBLE     | `PATCH /api/finance/merchants/:id`                              | `finance_merchant_update`            | Devuelve los valores anteriores                                                                        |
| Recuperar un duplicado descartado   | WRITE | REVERSIBLE     | `DELETE /api/finance/merchants/:id/duplicates/:otherId/dismiss` | `finance_merchant_duplicate_restore` | Se deshace descartándolo otra vez                                                                      |
| Editar un presupuesto               | WRITE | REVERSIBLE     | `PATCH /api/finance/budgets/:id`                                | `finance_budget_update`              | Todos los campos del `PATCH`, no solo el tope; devuelve los valores anteriores                         |
| Crear un préstamo                   | WRITE | IRREVERSIBLE   | `POST /api/finance/loans`                                       | `finance_loan_create`                | `ALWAYS`: con `disbursementAccountId` acredita el capital; aviso irreversible y saldos antes y después |
| Editar un préstamo                  | WRITE | REVERSIBLE     | `PATCH /api/finance/loans/:id`                                  | `finance_loan_update`                | Devuelve los valores anteriores                                                                        |
| Crear un cobro                      | WRITE | REVERSIBLE     | `POST /api/finance/receivables`                                 | `finance_receivable_create`          | Se deshace en la papelera                                                                              |
| Editar un cobro                     | WRITE | REVERSIBLE     | `PATCH /api/finance/receivables/:id`                            | `finance_receivable_update`          | Devuelve los valores anteriores                                                                        |
| Crear un recurrente                 | WRITE | REVERSIBLE     | `POST /api/finance/recurring`                                   | `finance_recurring_create`           | Se deshace descartándolo                                                                               |
| Editar o confirmar un recurrente    | WRITE | REVERSIBLE     | `PATCH /api/finance/recurring/:id`                              | `finance_recurring_update`           | Confirma, descarta o edita; devuelve los valores anteriores                                            |
| Crear una suscripción               | WRITE | REVERSIBLE     | `POST /api/finance/subscriptions`                               | `finance_subscription_create`        | Se deshace cancelándola                                                                                |
| Editar una suscripción              | WRITE | REVERSIBLE     | `PATCH /api/finance/subscriptions/:id`                          | `finance_subscription_update`        | Devuelve los valores anteriores                                                                        |
| Editar una transferencia pendiente  | WRITE | IRREVERSIBLE   | `PATCH /api/finance/transfers/:id`                              | `finance_transfer_update`            | `ALWAYS`: reemplaza los dos movimientos y mueve saldos; aviso irreversible y saldos antes y después    |
| Editar un pago de tarjeta pendiente | WRITE | IRREVERSIBLE   | `PATCH /api/finance/card-payments/:id`                          | `finance_card_payment_update`        | `ALWAYS`: mueve saldos; aviso irreversible y saldos antes y después                                    |

El contrato de cada herramienta está en [herramientas de Finanzas](../../finance/contracts/finance-tools.md#tanda-2--crear-y-editar-el-catálogo-y-la-planificación-713).

## Tanda 7 — Revisión, verificación y gestión de memorias, señales y corridas (#718)

**Implementado en #718.** La cobertura completa del agente en Inteligencia: revisión de correos y grupos, verificación individual y en lote, corridas de evaluación, conocimiento, memorias y señales. Cada capacidad declara el módulo `ai` con la definición única de acciones (#622), usa los mismos servicios y validaciones que su ruta REST y responde como no encontrado ante un id ajeno.

| Acción                            | Tipo  | Reversibilidad          | Web                                                        | Capacidad declarada       |
| --------------------------------- | ----- | ----------------------- | ---------------------------------------------------------- | ------------------------- |
| Listar la cola de revisión        | READ  | —                       | `GET /api/intelligence/review-queue`                       | `ai_review_queue_list`    |
| Listar los grupos de revisión     | READ  | —                       | `GET /api/intelligence/review-groups`                      | `ai_review_group_list`    |
| Listar las corridas de evaluación | READ  | —                       | `GET /api/intelligence/runs`                               | `ai_run_list`             |
| Consultar el conocimiento de IA   | READ  | —                       | `GET /api/intelligence/knowledge`                          | `ai_knowledge_list`       |
| Exportar los datos de IA          | READ  | —                       | `GET /api/intelligence/knowledge/me/export`                | `ai_knowledge_export`     |
| Listar las memorias               | READ  | —                       | `GET /api/intelligence/memories`                           | `ai_memory_list`          |
| Listar las señales                | READ  | —                       | `GET /api/intelligence/signals`                            | `ai_signal_list`          |
| Ver una señal                     | READ  | —                       | `GET /api/intelligence/signals/:signalId`                  | `ai_signal_get`           |
| Verificar un grupo de revisión    | WRITE | IRREVERSIBLE            | `POST /api/intelligence/review-groups/verifications`       | `ai_review_group_verify`  |
| Verificar varios correos          | WRITE | IRREVERSIBLE            | `POST /api/intelligence/messages/verifications/batch`      | `ai_message_verify_batch` |
| Verificar un correo               | WRITE | IRREVERSIBLE            | `POST /api/intelligence/messages/:messageId/verifications` | `ai_message_verify`       |
| Evaluar las corridas              | WRITE | REVERSIBLE sin deshacer | `POST /api/intelligence/runs/evaluate`                     | `ai_run_evaluate`         |
| Comparar dos corridas             | WRITE | REVERSIBLE sin deshacer | `POST /api/intelligence/runs/compare`                      | `ai_run_compare`          |
| Editar una memoria                | WRITE | REVERSIBLE              | `PATCH /api/intelligence/memories/:memoryId`               | `ai_memory_update`        |
| Confirmar una memoria             | WRITE | REVERSIBLE              | `POST /api/intelligence/memories/:memoryId/confirm`        | `ai_memory_confirm`       |
| Descartar una memoria             | WRITE | IRREVERSIBLE            | `POST /api/intelligence/memories/:memoryId/discard`        | `ai_memory_discard`       |
| Borrar una memoria                | WRITE | IRREVERSIBLE            | `DELETE /api/intelligence/memories/:memoryId`              | `ai_memory_delete`        |

- **Lecturas mínimas:** las lecturas son `READ` y nunca crean acciones pendientes. La cola de revisión, los grupos y las señales devuelven solo los campos mínimos para revisar (#627): la cola omite huellas y dominio interno; las señales omiten extracto y clave de correlación, y su detalle conserva la evidencia sin el extracto. Los asuntos, remitentes y el `emailSubject` de las señales pasan por `maskEmailPii` (#734) antes de llegar al agente. Las lecturas se acotan: 50 filas por página en la cola, 100 en los grupos, 50 corridas, 50 datos de conocimiento por alcance y 200 memorias. La exportación devuelve el mismo JSON propio que la ruta REST y solo se pide cuando el usuario la pide.
- **Confirmación de las escrituras:** verificar un correo o un grupo enseña al conocimiento y reclasifica la plantilla; las tres verificaciones declaran `confirmation: ALWAYS`, no se deshacen y su vista previa muestra los correos o grupos afectados con la etiqueta resultante. Borrar o descartar una memoria también es `ALWAYS` e irreversible, con la vista previa del dato y el aviso que empieza por «Esta acción no se puede deshacer». Editar o confirmar una memoria y evaluar o comparar corridas siguen `ai.confirmBeforeActions`; las dos primeras se deshacen volviendo al contenido y la confirmación anteriores, y las corridas no ofrecen deshacer. Todas las escrituras publican vista previa, que se recalcula al confirmar.
- **Tope del lote:** la verificación en lote acepta de 1 a 20 correos sin repetir. Si se supera, el back rechaza la acción con `VERIFICATION_BATCH_TOO_LARGE` y un motivo en español para que el agente pregunte cómo dividir la selección, sin verificar nada.
- **Fuera del agente:** `GET /api/users/me/data/branches` sigue fuera porque solo sirve para vaciar los datos de la cuenta; el vaciado y el reset del correo tampoco se declaran. No hay cambios en la web ni en el contrato HTTP.

## Otros módulos

| Módulo         | Acciones en la web                                                               | Capacidades del agente                                                                                                                                                                     | Brecha                                                                                                                                   |
| -------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Agenda         | Rutas `/agenda` y hoja en Ajustes                                                | Ninguna                                                                                                                                                                                    | El back no tiene módulo Nest de agenda: `agenda` es solo un slug de `user_modules`. No hay nada que reflejar hasta que existan endpoints |
| Proyectos      | Rutas `/projects` y hoja en Ajustes                                              | Ninguna                                                                                                                                                                                    | Igual que agenda                                                                                                                         |
| Salud          | Rutas `/health` y hoja en Ajustes                                                | Ninguna                                                                                                                                                                                    | Igual que agenda                                                                                                                         |
| Keep Awake     | Ruta `/keep-awake`                                                               | Ninguna                                                                                                                                                                                    | Es client-only (`keepAwake` no es módulo con datos); no hay acción de servidor que ofrecer                                               |
| Notificaciones | Lista, conteo, crear, marcar leídas, tokens push                                 | Lectura, conteo, creación, preferencias y marcar leídas                                                                                                                                    | La bandeja y los avisos propios van en la tanda 5 y el lote 4. Los tokens push son del dispositivo: no son acción del agente             |
| Inteligencia   | Chat, memorias, conocimiento, revisión, señales, corridas y propuestas de correo | Chat, `remember_user_data`, `ai_knowledge_delete`, las 16 herramientas de correo y propuestas (#717) y las 17 de revisión, verificación, corridas, conocimiento, memorias y señales (#718) | Vaciar datos, las ramas de datos, resetear el correo, el consentimiento y los enlaces de cobro quedan fuera del agente                   |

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
4. **Acciones masivas o destructivas (decidido el 9 dic 2026, #641).** Todas confirman siempre, incluso las reversibles; la vista previa de lo afectado la calcula el back al proponer y la recalcula al confirmar; vaciar los datos de la cuenta y resetear el correo no se ofrecen al agente; borrar el conocimiento de IA ofrece exportar antes; las entidades de Finanzas que el agente borra son las de la papelera y los movimientos sueltos, con las mismas reglas que la ruta REST; borrar comercios va en #649.

## Evidencia

- `packages/intelligence/src/capabilities/ai-tool-scope.ts` y `.spec.ts`
- `packages/intelligence/src/capabilities/ai-write-tool-grants.ts` y `.spec.ts`
- `packages/users/src/ai/user-profile-get.ts` y `user-release-notes-seen-write.ts`
- `packages/notifications/src/ai/notification-read.ts` y `notification-create.ts`
- `packages/intelligence/src/actions/application/ai-action-preview.ts`
- `packages/intelligence/src/knowledge/ai-knowledge-ai-capabilities.ts`
- `packages/finance/src/ai/finance-entity-deletions.ts`, `finance-recycle-bin.ts`, `finance-transaction-destructive.ts` y `finance-reconciliation.ts`
- `packages/finance/src/shared/application/deletion-impact.service.ts` y `deletion-lifecycle.service.ts`
- `packages/intelligence/src/conversations/application/ai.orchestrator.ts`
- `packages/finance/src/ai/finance-ai-capabilities.ts`
- `packages/finance/src/ai/finance-catalog-detail-read.ts`, `finance-budget-detail-read.ts`, `finance-utility-read.ts`
- `packages/finance/src/finance.facade.ts`
- `personal-os-web/src/shared/constants/api-endpoints.ts`
- `personal-os-web/src/modules/finance/shared/constants/nav.ts`
