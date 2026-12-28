# Finance — HTTP

Base: `/api/finance`. Auth: Bearer + `@RequiresEnabledModule('finance')`. El link público de cobros vive fuera, en `/api/public/receivable-shares/:token` (`@Public()`).

Envelope `{ data, meta }`.

## Controllers

| Área               | Controllers                                                                             |
| ------------------ | --------------------------------------------------------------------------------------- |
| Ledger             | `TransactionsController`, `TransfersController`, `CardPaymentsController`               |
| Catalog            | Institutions, Accounts, Cards, Categories                                               |
| Statements         | `CardStatementsController`                                                              |
| Import de estados  | `StatementImportsController`                                                            |
| Import de señales  | `ImportReviewController`                                                                |
| Planning           | Budgets, SavingsGoals, Loans, Receivables, TransactionLinks                             |
| Recurrentes        | `RecurringController`                                                                   |
| Suscripciones      | `SubscriptionsController`                                                               |
| Comercios          | `MerchantsController`                                                                   |
| Cobros compartidos | `ReceivableSharesController` (auth) y `PublicReceivableSharesController` (`@Public()`)  |
| Conciliación       | `ReconciliationsController`, `BankChargesController`                                    |
| Integridad         | `IntegrityController`, `RecycleBinController`                                           |
| Entidades          | `EntitiesController`                                                                    |
| Quick entry        | `QuickEntryController`                                                                  |
| Analytics          | `AnalyticsController`                                                                   |
| Balance sheet      | `BalanceSheetController`                                                                |
| FX                 | `CurrenciesController`                                                                  |
| Logos de marca     | `LogosController`: `GET /api/brands/search` (fuera de `/api/finance`, requiere Finance) |

## List shapes (`data`)

| Endpoint                                                                                                                                                                                                             | Shape                                                                                                        |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| GET transactions, budgets, budgets/:id/transactions, cards/:id/statements, accounts/:id/history, cards/:id/history, loans/:id/installments, receivables/:id/payments, savings-goals/:id/allocations y /contributions | `{ items, nextCursor, hasMore }`; query `cursor` + `limit` default 20 max 100                                |
| GET recycle-bin                                                                                                                                                                                                      | `{ archived, items, nextCursor, hasMore }`: `archived` completo; `items` (borrados) paginado por `deletedAt` |
| GET accounts, cards, institutions, savings-goals, loans, receivables                                                                                                                                                 | `{ items, nextCursor, hasMore }`; query `cursor` + `limit` default 20 max 100                                |
| GET categories, institution-catalog, loans/:id/schedule, receivable-shares                                                                                                                                           | array                                                                                                        |
| GET analytics/*, balance-sheet                                                                                                                                                                                       | object                                                                                                       |

El cursor es opaco: codifica la fecha de orden y el id de la última fila. Las cuotas de préstamo van de más antigua a más nueva (`dueDate`); el resto, de más reciente a más antigua (`paidAt`, `contributedAt`, `createdAt`, `cycleEnd`, `deletedAt`). Cuentas ordenan por `name` y el cursor de instituciones codifica `sortOrder` + `name`; el resto de las listas nuevas usa `createdAt` o `nextDueDate`.

## Catálogo global de instituciones (#755)

`GET /api/finance/institution-catalog` devuelve en `data` un array con las entradas de `fin_institution_catalog` en el orden de la semilla. Requiere Bearer y `@RequiresEnabledModule('finance')`; es de solo lectura y no tiene UI de administración. Cada entrada trae:

| Campo              | Tipo           | Regla                                                                                                                                                                           |
| ------------------ | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`               | string         | Slug estable de la institución (por ejemplo `banreservas`, `qik`, `alcanza`).                                                                                                   |
| `name`             | string         | Nombre completo de la institución.                                                                                                                                              |
| `shortName`        | string         | Nombre corto para mostrar y para la institución que crea una propuesta de correo.                                                                                               |
| `type`             | string         | Tipo de API listo para `POST /api/finance/institutions`: `bank`, `credit_union`, `digital_wallet` o `broker`.                                                                   |
| `subtype`          | string         | Subtipo detallado: `banco`, `neobanco`, `microfinanza`, `asociacion_ahorro`, `cooperativa`, `fintech`, `billetera_digital`, `broker`, `broker_internacional`, `safi` o `fondo`. |
| `country`          | string         | País ISO (`DO`, `US`, `PA`).                                                                                                                                                    |
| `domain`           | string \| null | Dominio del sitio para el logo (logo.dev).                                                                                                                                      |
| `emailDomains`     | string[]       | Dominios de correo remitentes reconocidos; pueden ser varios por institución.                                                                                                   |
| `emailSubdomains`  | boolean        | Si `emailDomains` también reconoce subdominios; `false` solo para BHD (`bhd.com.do` exacto).                                                                                    |
| `matchAliases`     | string[]       | Frases para reconocer la institución o un fondo en el texto del correo; la más larga gana.                                                                                      |
| `color`            | string \| null | Color de marca; si falta, la UI usa color neutro e iniciales.                                                                                                                   |
| `simvRegistration` | string \| null | Registro SIMV cuando aplica (por ejemplo BHD Fondos `SIVAF-006`).                                                                                                               |
| `notes`            | string \| null | Notas operativas de la entrada, sin `notificaEmail`.                                                                                                                            |

El catálogo lo consume también Intelligence para resolver la institución candidata de un correo por `emailDomains`, normalizar todos sus dominios al `domain` canónico y reconocer fondos por `matchAliases`.

## Prefijo de rutas

Cada recurso vive bajo `finance/<recurso>` (por ejemplo `finance/bank-charges`, no `finance/analytics/bank-charges`). `finance/analytics` agrupa solo los resúmenes (`analytics/*`); los catálogos y operaciones no se montan bajo analítica. El mismo criterio aplica fuera de finance: `intelligence/conversations`, `intelligence/actions`, `intelligence/memories`.

## Rutas (resumen)

Ver inventario en código: `*controller.ts` bajo cada capability. Incluye `POST /api/finance/transactions/:id/reverse` y `/unconfirm`, `GET /api/finance/accounts/:id/history` + `/cards/:id/history`, `POST /api/finance/transfers` + `PATCH /api/finance/transfers/:id` + `POST /api/finance/transfers/:id/unconfirm` + `/confirm` + `/reverse` + `DELETE /api/finance/transfers/:id`, `GET /api/finance/balance-sheet`, `POST /api/finance/entities/lookup`, `GET /api/finance/cards/:id/statements`, `POST /api/finance/cards/:id/statements/import` + `POST /api/finance/accounts/:id/statements/import` + `GET`/`DELETE /api/finance/statement-imports/:id` + `PATCH /api/finance/statement-imports/:id/lines/:lineId` + `POST /api/finance/statement-imports/:id/apply`, `GET /api/finance/loans/:id` + `/installments`, `POST /api/finance/loans/:id/pay-next-installment`, `POST` + `DELETE /api/finance/savings-goals/:id/allocations[/:allocationId]` (con `contributions` como alias equivalente).

## Resolución de importaciones en revisión

| Método y ruta                                  | Qué hace                                                             |
| ---------------------------------------------- | -------------------------------------------------------------------- |
| `GET /api/finance/imports/review`              | Lista hasta 100 imports en `REVIEW_REQUIRED` con motivo y candidato. |
| `POST /api/finance/imports/review/:id/resolve` | Aplica una decisión humana al import.                                |

Cuerpo de `resolve`:

| `action`               | Campos                              | Resultado                                                                                                                                                                 |
| ---------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SET_DATE`             | `transactionDate` (ISO)             | Registra el movimiento con esa fecha.                                                                                                                                     |
| `SET_DESTINATION`      | `accountId`, `cardId` o ambos       | Registra contra el producto elegido; en un pago de tarjeta, `accountId` es la cuenta de origen.                                                                           |
| `LINK_REVERSAL`        | `originalTransactionId`             | Enlaza el reverso sin duplicar el movimiento.                                                                                                                             |
| `CONFIRM_CARD_PAYMENT` | `cardId` y/o `accountId` opcionales | Confirma un pago de tarjeta como `CONFIRMED` y aplica las validaciones del pago; sin destino resuelve por los últimos 4 del correo. Solo aplica a imports `CARD_PAYMENT`. |
| `DISCARD`              | `reason` (obligatorio, 500 máx.)    | Pasa a `DISMISSED` sin crear movimiento.                                                                                                                                  |

Una misma petición puede incluir varias correcciones (por ejemplo `transactionDate` y `accountId`); se aplican juntas. La resolución y el descarte se serializan con un bloqueo por usuario.

Errores: 400 dato faltante o inválido, 404 import o producto inexistente, 409 el import ya no está en revisión, 422 la decisión no resuelve el import (el motivo vuelve en el cuerpo y el ledger no cambia).

## Edición y transferencias

Cada movimiento devuelve `editable`: `FULL` en `PENDING`, `METADATA` en `CONFIRMED` (categoría, comercio, descripción y notas), `NOTES` en revertidos, cancelados y rechazados. Cambiar un campo bloqueado responde 409 con `code` `TRANSACTION_LOCKED`, `TRANSACTION_IMMUTABLE` o `TRANSACTION_LINKED`. `POST /transactions/:id/unconfirm` revierte saldo y gasto y deja el movimiento `PENDING`. `GET /transactions` acepta `includeAdjustments`; por defecto los ajustes quedan fuera. También acepta `amountMin` y `amountMax` (números ≥ 0 con hasta 2 decimales) para filtrar por `amount` original de la pata origen que muestra la lista; si `amountMin > amountMax` responde 400. Acepta `groupOperations`: con `true` cada transferencia vuelve como un ítem `{ kind: 'OPERATION', operationType: 'TRANSFER', legs: [...] }` y cada pago de tarjeta como `{ kind: 'OPERATION', operationType: 'CARD_PAYMENT', legs: [...] }`, con todas sus patas dentro; con `false` (por defecto) vuelve la pata `SOURCE` con `transferTo*`.

`POST /api/finance/balance-adjustments` acepta `kind` opcional (`RETURN` | `LOSS`) solo en cuentas `INVESTMENT`: registra un `ADJUSTMENT` con descripción «Rendimiento» o «Pérdida» y `adjustmentKind` en la respuesta. `RETURN` exige que el saldo suba y `LOSS` que baje; otro tipo de cuenta o una tarjeta responde 400 `ADJUSTMENT_RETURN_NOT_ALLOWED` y un signo que no coincide responde 400 `ADJUSTMENT_RETURN_SIGN_MISMATCH`. Sin `kind` es una corrección (`Reajuste de saldo`). El ajuste no cuenta como ingreso ni gasto del resumen, no crea categoría y actualiza la meta dedicada igual que cualquier movimiento de saldo. En una meta `DEDICATED`, `GET /api/finance/savings-goals/:id/allocations` (y `/contributions`) devuelve esos ajustes como historial con `kind` `RETURN` o `LOSS`.

Una transferencia es una operación atómica entre cuentas distintas; el destino tarjeta responde 400 `TRANSFER_TARGET_NOT_ACCOUNT` (se paga con la ruta de tarjeta, fase 03), la misma cuenta 400 `SAME_ACCOUNT` y una cuenta inexistente 404 `ACCOUNT_NOT_FOUND`. `fee` agrega una tercera pata `DEBIT` en el origen con la categoría del sistema "Comisiones bancarias" (sí cuenta como gasto y en el presupuesto); `rail` (`SAME_BANK`, `ACH`, `LBTR`, `OTHER`) estima la llegada; `destinationPending` crea la pata destino como `PENDING`. `exchangeRate` (tasa par origen→destino) y `receivedAmount` (monto que entra en la cuenta destino) fijan la pata destino; si vienen ambos, manda `receivedAmount`. Sin ninguno de los dos se usa la tasa del día y la operación queda `isEstimated`. El detalle expone `transferToAmount`, `transferToCurrency`, `exchangeRate` y `transferEstimated`. Los pagos de tarjeta también vuelven como una operación `CARD_PAYMENT` en el listado y en el historial de ambos productos, con la cuenta de origen y la tarjeta como destino (`transferToCardId` y `transferToCardName`). Solo se edita si todas las patas están `PENDING` (409 `TRANSFER_LOCKED`); `POST /transfers/:id/unconfirm` las pasa todas a `PENDING`, `/confirm` las confirma y `/reverse` las marca `REVERSED` revirtiendo saldo y presupuesto (409 `TRANSFER_NOT_COMPLETED` si alguna no está completada). El `legRole` de cada pata es `SOURCE`, `DESTINATION` o `FEE`; el listado solo muestra la pata `SOURCE` por operación.

Tras crear una transferencia hacia una cuenta, la respuesta sugiere sus metas de ahorro incompletas: con una única meta incompleta devuelve `suggestGoalId`; con varias devuelve `suggestGoalIds` con los ids ordenados por `createdAt` ascendente y luego `id` ascendente, sin `suggestGoalId`; sin metas incompletas no agrega sugerencia. `suggestGoalIds` queda documentado en `TransferResponseDto` de OpenAPI.

Un pago de tarjeta (`POST /api/finance/card-payments`) es una operación de dos patas `CARD_PAYMENT` que se devuelve con `type: 'CARD_PAYMENT'`: la cuenta baja y el disponible de la tarjeta sube. No cuenta como gasto. Solo tarjetas `CREDIT` (400 `CARD_NOT_CREDIT`) y en una moneda con saldo en la tarjeta (400 `CARD_CURRENCY_MISSING`). Si ya existe un pago importado por correo con la misma cuenta de origen, tarjeta, monto y moneda dentro de ±10 minutos, o con la misma referencia, responde 409 `CARD_PAYMENT_POSSIBLE_DUPLICATE` con el candidato y solo guarda cuando se reenvía con `duplicateAcknowledged: true`. Los cortes guardan `status` (`OPEN`, `CLOSED`, `PARTIAL`, `MINIMUM_PAID`, `PAID`, `OVERDUE`), `minimumPayment` (estimado a 1/36 del balance si no viene importado) y `paidAmount` calculado con los pagos de `(cycleEnd, dueDate]`.

La importación por correo de una transferencia o de un pago de tarjeta no agrega endpoints: usa la misma semántica de ledger y la señal existente. El contrato está en [email-import.md](./email-import.md): la transferencia de una pata está implementada y el resto sigue `NO_IMPLEMENTADO`. La ruta manual conserva su endpoint y sus dos patas, y pide confirmación explícita con `duplicateAcknowledged` cuando el pago se parece a uno importado.

Un préstamo guarda un `name` opcional y, al crearlo, un `disbursementAccountId` opcional: el capital entra a esa cuenta como `ADJUSTMENT` (sube el saldo, no cuenta como ingreso) y queda ligado por `disbursementTransactionId`. La cuenta de desembolso debe estar activa y en la moneda del préstamo; el detalle devuelve `disbursementAccount { id, name }`. Un préstamo sigue el sistema francés: `POST /loans/:id/pay-next-installment` reparte el pago en mora, cargos, seguro, interés y capital, y el saldo baja solo por capital. `POST /loans/:id/prepayments` abona a capital con `REDUCE_TERM` o `REDUCE_INSTALLMENT`; `GET /loans/:id/prepayments/preview` proyecta sin escribir. Errores 400 `PAYMENT_EXCEEDS_INSTALLMENT`, 409 `LOAN_HAS_OVERDUE` y 404 `LOAN_NOT_FOUND`.

Una asignación a una meta con `kind: WITHDRAWAL` exige `toAccountId` (400 `GOAL_WITHDRAWAL_ACCOUNT_REQUIRED`), no puede superar `currentAmount` (409 `GOAL_WITHDRAWAL_EXCEEDS_AVAILABLE`) y mueve el dinero con una transferencia; la fila guarda `destinationAccountId` y el `transferGroupId`, sin `transactionId`, para que el retiro siempre reste al progreso. Archivar o eliminar una cuenta con dinero apartado en una meta responde 409 `ACCOUNT_HAS_GOAL_MONEY`; eliminar una institución con una cuenta en esa situación responde el mismo conflicto. Si las metas están en 0, el borrado sigue y al restaurar la cuenta desde la papelera se vuelven a enlazar las metas que siguen sin cuenta.

Las metas en modo `DEDICATED` se crean con `POST /api/finance/savings-goals` y `mode: DEDICATED` sobre una cuenta `INVESTMENT` o `SAVINGS` sin otras metas; `currentAmount` es el saldo actual de la cuenta y se actualiza con cualquier transferencia, movimiento o ajuste de saldo, sin aportes EARMARK. Una cuenta con metas EARMARK se rechaza con 409 `ACCOUNT_HAS_EARMARK_GOALS`, una cuenta dedicada rechaza otras metas con 409 `ACCOUNT_HAS_DEDICATED_GOAL`, y `CHECKING`/`CASH` se rechazan con 400 `DEDICATED_ACCOUNT_TYPE_NOT_ALLOWED`. Las asignaciones manuales sobre una meta dedicada responden 409 `GOAL_DEDICATED_USES_ACCOUNT_BALANCE`; `PATCH` no cambia el modo (409 `GOAL_MODE_NOT_CHANGEABLE`); `DELETE /api/finance/savings-goals/:id` desactiva el vínculo y conserva la cuenta y su saldo. `swagger-spec.json` documenta activar/desactivar dedicado y que `currentAmount` en `DEDICATED` es el saldo de la cuenta.

La sugerencia post-transferencia (`suggestGoalId`) solo apunta a metas EARMARK incompletas de la cuenta destino; una cuenta dedicada no sugiere un aporte manual porque su progreso ya sigue el saldo.

Un cobro aplica el pago a lo pendiente; el excedente se resuelve con `excessHandling` (`EXTRA_INCOME` lo deja como ingreso con la categoría "Ingreso extra", `CREDIT_BALANCE` lo guarda como saldo a favor y `APPLY_TO_RECEIVABLE` lo aplica a otro cobro). Sin `excessHandling`, un pago mayor responde 422 `RECEIVABLE_EXCESS_UNRESOLVED`. `POST /receivables/:id/write-off` cierra el cobro como `WRITTEN_OFF` sin movimiento.

Un movimiento `CONFIRMED` sin vínculo se liga a una cuota, un cobro o una meta con `POST /api/finance/transactions/:id/link` (`kind` `LOAN_INSTALLMENT` | `RECEIVABLE_PAYMENT` | `SAVINGS_CONTRIBUTION` con el id del destino). No crea un movimiento nuevo: aplica el efecto con los casos de uso de planificación (paga la cuota repartiendo mora, cargos, seguro, interés y capital, registra el abono del cobro o el aporte a la meta). Un movimiento ya ligado o parte de una transferencia responde 409 `TRANSACTION_LINKED`; estado distinto de `CONFIRMED` o tipo, moneda o cuenta incompatible responde 409 `TRANSACTION_LINK_INVALID`; un importe que no cabe responde 400 `TRANSACTION_LINK_AMOUNT_INVALID`. `DELETE /api/finance/transactions/:id/link` quita el vínculo y revierte el efecto; sin vínculo responde 404 `TRANSACTION_NOT_LINKED`. El detalle del movimiento expone `planningLink { kind, targetId, label }`.

## Deshacer un borrado

Cada `DELETE` de una entidad de finance guarda un snapshot en `fin_deletion_journal` (`entityType`, `entityId`, `snapshot`, `sizeBytes`, `expiresAt`) dentro de la misma transacción. El `DELETE` de un movimiento responde `{ success: true, undoId }`; el de una cuenta, tarjeta, institución, categoría o comercio responde `{ success: true }` y se deshace por la papelera. `POST /api/finance/<entidad>/:id/restore` vuelve a crear las filas, repone los enlaces que la cascada anuló y aplica otra vez el saldo y el gasto del presupuesto que el borrado revirtió, solo para los movimientos `CONFIRMED` cuyo efecto se revirtió. Los movimientos y los patrones recurrentes de un comercio borrado guardan en `merchantsCleared` a quién apuntaban y se vuelven a enlazar al restaurar; el nombre del movimiento nunca se pierde porque vive en la columna de texto `merchant`. Para una transferencia, `undoId` es el `transferGroupId` y se restaura completa. Restaurar dos veces responde 409 `ALREADY_RESTORED`, un choque con datos nuevos 409 `RESTORE_CONFLICT` y una operación incompleta 409 `PARTIAL_OPERATION`. Las entradas sin restaurar se purgan a los 30 días. La entrada se valida al leerla, con la lista cerrada de modelos del diario y la forma de cada fila: una entrada vieja o dañada —modelo que ya no existe, fila sin `id`, campo renombrado— responde 409 `SNAPSHOT_INVALID` con `details.fields`, no escribe nada y deja la entrada pendiente para revisarla. Un borrado cuyo snapshot superaría los 20 MB responde 422 `DELETION_TOO_LARGE` antes de escribir nada: ni entrada en el diario ni filas borradas. El mensaje es «Este borrado supera el límite de la papelera. No se eliminó nada.» y no revela el tope ni el tamaño guardado; tampoco viajan `sizeBytes` ni `maxBytes` en el cuerpo. El tope lo fijó el dueño del producto en #675 y quedó en 20 MB en #708.

`DELETE /api/finance/accounts/:id`, `cards/:id`, `institutions/:id`, `categories/:id`, `merchants/:id` y `transactions/:id` aceptan `?permanent=true`. Con la marca el borrado se ejecuta sin guardar snapshot en el diario —aunque el snapshot habría superado el tope—, no deja entrada nueva en la papelera y la respuesta no trae `undoId`, porque no hay nada que deshacer. Sin la marca se comporta como siempre. El borrado definitivo solo ocurre si el cliente lo pide; la confirmación vive en la web (jarvinc3/personal-os-web#732).

Las rutas que guardan el snapshot de un producto entero —institución, cuenta, tarjeta, categoría y comercio, con su borrado, su restauración y la fusión de comercios— declaran `@Timeout` de 30 s, porque la cascada escribe tantas filas como movimientos tenga el producto y el tope global de 5 s cortaba la transacción. Borrar, restaurar o fusionar un movimiento y borrar una transferencia declaran 15 s: tocan una o dos filas del ledger. Al vencer, la respuesta es 408 con `details.code` `REQUEST_TIMEOUT` y `details.maxMs` con el límite de esa ruta; repetir con la misma `Idempotency-Key` no repite el borrado.

La restauración agrupa el trabajo: reinserta las filas en un `createMany` por modelo, repone cada vínculo con un `updateMany` por destino e `id IN (...)`, y aplica el saldo y el gasto de presupuesto con un incremento por cuenta, tarjeta y presupuesto en vez de uno por movimiento. Las tarjetas y los presupuestos se leen una vez; el número de consultas depende de cuántas cuentas y presupuestos toca el borrado, no de cuántos movimientos tenía.

## Archivados y borrados

`GET /api/finance/recycle-bin` devuelve `{ archived, items, nextCursor, hasMore }`. `archived` son instituciones, cuentas, tarjetas y préstamos con `isActive:false` (`{ type, id, label }`), siempre completo. `items` son las entradas pendientes de `fin_deletion_journal` (`{ type, id, label, deletedAt }`) paginadas por `deletedAt`; `label` sale de la fila principal guardada y es `null` en un presupuesto, que no tiene nombre. Un comercio borrado entra en `items` con `type: merchant` y su nombre como `label`. Restaurar un archivado es `PATCH /api/finance/<entidad>/:id { isActive: true }`.

`DELETE /api/finance/merchants/:id` manda el comercio a la papelera con sus alias y sus pares descartados y responde `{ success: true }`; `POST /api/finance/merchants/:id/restore` lo trae de vuelta. Un id ajeno o inexistente responde 404. Los movimientos que lo apuntaban conservan su nombre en `merchant` (texto) y vuelven a enlazarse al restaurar, igual que sus patrones recurrentes.

`FinMerchant` comparte una sola entidad para comercios y orígenes con `kind` (`FinMerchantKind`: `MERCHANT` | `ORIGIN`). `GET /api/finance/merchants` acepta `kind` y cada respuesta incluye `kind`; `POST /api/finance/merchants` acepta `kind` opcional (por defecto `MERCHANT`). El alta, la edición, la importación y los recurrentes derivan el `kind` del tipo del movimiento (`CREDIT` → `ORIGIN`; el resto → `MERCHANT`). La fusión entre tipos distintos responde 400 y los duplicados solo comparan registros del mismo `kind`.

## Conciliación

`POST /api/finance/reconciliations/preview` calcula `difference = realBalance - appBalance` sin escribir y propone `IMPUESTO_DGII` con el 0.15 % de las salidas del mes más `OTRO` con el resto; con diferencia cero no propone líneas. `POST /api/finance/reconciliations` exige que la suma de los ajustes sea exactamente la diferencia (422 `UnprocessableEntityException` si no) y, con diferencia cero, registra el cierre sin movimientos. Un cierre por moneda del producto: una tarjeta con dos monedas se concilia dos veces.

`GET /api/finance/reconciliations?accountId|cardId` devuelve el historial paginado; `GET /reconciliations/status?month=YYYY-MM` marca cada producto como conciliado o pendiente del mes; `GET /api/finance/bank-charges` agrupa los ajustes por mes, institución y tipo. `DELETE /api/finance/reconciliations/:id` solo acepta el último cierre del producto (422 si no) y guarda un snapshot en el diario de borrados (`entityType` `reconciliation`); el cierre, sus líneas y sus movimientos vuelven con `POST /api/finance/reconciliations/:id/restore`. Los ajustes no aparecen en el tablero ni en presupuestos.

## Cobros compartidos

`POST /api/finance/receivable-shares` (`receivableIds` 1-50 sin duplicados, `debtorName`) respeta `Idempotency-Key`, exige que todo cobro sea del usuario (404 `RECEIVABLE_SHARE_RECEIVABLE_NOT_FOUND` si no) y devuelve `{ id, token, url, debtorName, isActive, expiresAt, createdAt, items }`; `url` se arma con `PUBLIC_WEB_URL` y la ruta web `/c/<token>`; sin esa variable usa el primer origin de `CORS_ORIGIN`. `GET /api/finance/receivable-shares` lista los links del usuario (activos y revocados) con `itemCount`. `PATCH /api/finance/receivable-shares/:id/revoke` marca `isActive=false` y `revokedAt`; `PATCH /api/finance/receivable-shares/:id/regenerate` rota el token y reactiva.

`GET /api/public/receivable-shares/:token` no exige auth, va limitado a 30 peticiones por minuto y por IP y responde `X-Robots-Tag: noindex`. Falta, inactivo, revocado o vencido dan el mismo 404 genérico (`RECEIVABLE_SHARE_NOT_FOUND`). El payload trae `ownerFirstName`, `debtorName`, `updatedAt`, `totalsByCurrency` (una entrada por moneda, sin convertir) e `items` (`ref` opaco, `concept`, `createdAt`, `dueDate`, `amount`, `paid`, `pending`, `currency`, `status`, `note`, `payments`). No expone cuentas, instituciones, transacciones, ids internos ni el email del dueño; `CANCELLED` y `WRITTEN_OFF` se excluyen.

## Integridad de saldos

`GET /api/finance/integrity/check` recalcula el saldo esperado de cada cuenta y tarjeta desde sus movimientos `CONFIRMED` y compara con el guardado; sin query revisa todos los productos y con `accountId` o `cardId` (exactamente uno) solo ese. Registra cada desviación abierta en `fin_balance_drifts` y devuelve `{ drifts: [...] }` con nombres y montos como strings. `POST /api/finance/integrity/recalculate` exige `accountId`, o `cardId` con `currency` (400 si falta), corrige el saldo guardado a la suma de los movimientos y cierra las desviaciones abiertas del producto en una sola transacción; no crea movimientos. Un `accountId`/`cardId` sin producto responde 404.
