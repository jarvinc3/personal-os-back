# Política y ejecución de acciones (AI-10)

Toda capacidad que pueda mutar datos declara `effect: WRITE` y una política explícita:

| Política           | Comportamiento                                                                           |
| ------------------ | ---------------------------------------------------------------------------------------- |
| `AUTO_ALLOWED`     | Registra la propuesta, la reclama de forma atómica y la ejecuta sin confirmación.        |
| `CONFIRM_REQUIRED` | Registra la propuesta como `PENDING`; no llama al dominio hasta que el usuario confirma. |
| `FORBIDDEN`        | Registra el rechazo como `FAILED` y no llama al dominio.                                 |

El registry rechaza al arrancar una definición `WRITE` sin política. En ejecución exige una fila propia `AiAction` en `RUNNING`, con la misma capacidad, decisión, versión y SHA-256 de argumentos validados. Una llamada directa al registry o un payload cambiado no llega al proveedor del dominio.

## Auditoría: conversación, fechas y versión

Cada fila de `ai_actions` guarda lo necesario para auditar la acción y, más adelante, deshacerla:

| Campo             | Cuándo se llena                                                                                   |
| ----------------- | ------------------------------------------------------------------------------------------------- |
| `conversation_id` | Al crear la propuesta desde el chat; queda en nulo si viene de una sugerencia.                    |
| `action_version`  | Al crear la propuesta, con la `version` de la capacidad.                                          |
| `group_id`        | Al registrar una acción entre módulos: el mismo en todos sus pasos; nulo en una acción suelta.    |
| `confirmed_at`    | Al reclamar la acción para ejecutarla (`PENDING → RUNNING`), que es la confirmación del usuario.  |
| `cancelled_at`    | Al reclamar la cancelación (`PENDING → CANCELLED`).                                               |
| `undone_at`       | Al deshacerla, con `POST /api/intelligence/actions/:actionId/undo`.                               |
| `undo_payload`    | Datos para deshacer, redactados; nunca secretos ni datos innecesarios.                            |
| `preview`         | Lo que la acción va a afectar, calculado al proponerla y recalculado al confirmar (#641).         |
| `provider`        | Proveedor de la llamada que propuso la acción; nulo en las filas anteriores a #657.               |
| `model`           | Modelo de esa misma llamada; nulo en las filas anteriores y cuando la propuesta no usó el modelo. |
| `redacted_at`     | Al resumir la acción pasados 12 meses; desde ahí ya no guarda el antes ni el después.             |

Borrar una conversación no borra sus acciones: la clave foránea es `ON DELETE SET NULL`, así que la acción sigue en el historial con `conversation_id` en nulo. Las filas anteriores a la migración quedan con los campos nuevos en nulo y siguen siendo válidas. `GET /api/intelligence/actions/:actionId` publica `conversationId`, `actionVersion`, `groupId`, `confirmedAt`, `cancelledAt`, `undoneAt`, el texto legible `title`, `undoable` y, cuando no se puede deshacer, `undoBlockedCode` y `undoBlockedReason`; `undo_payload` no se publica.

## Vista previa de lo afectado (#641)

Las acciones masivas o destructivas declaran `preview` en su definición: una función que recibe los argumentos ya validados y devuelve `{ summary, total, examples, warnings }`, con el `summary` en español, el total de registros y hasta diez ejemplos. El `preview` es opcional; una acción que no lo declara se comporta como antes.

| Momento   | Qué pasa                                                                                                                                                                                                                                         |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Proponer  | `AiActionsService` calcula la vista previa con el registro ya validado, la guarda en `ai_actions.preview` y la publica en la acción. Si no se puede calcular, la propuesta se registra `FAILED` con el código del rechazo y no llega al usuario. |
| Confirmar | Antes de reclamar la fila, el back la recalcula. Si la firma cambió, no se aplica: la fila sigue `PENDING` con la vista previa nueva y la confirmación responde `PREVIEW_CHANGED`. Si ya no se puede calcular, la fila se cierra `FAILED`.       |
| Historial | `GET /api/intelligence/actions/:actionId` publica `preview` (o `null` cuando la acción no la declara). La lista sigue redactada y no la incluye.                                                                                                 |

El modelo recibe la vista previa en el resultado de su llamada (`preview` con `summary`, `total`, `examples` y `warnings`), así que puede decir qué va a cambiar antes de que el usuario confirme. La firma se compara con el mismo JSON canónico que el resto de la acción, en `ai-action-preview.ts`.

Toda escritura de la tanda 7 de Inteligencia (#718) declara vista previa: las verificaciones muestran los correos o grupos afectados con su etiqueta resultante, las memorias muestran el contenido o el dato que se borra, y las corridas dicen qué evalúan o comparan. Las acciones irreversibles incluyen el aviso que empieza por «Esta acción no se puede deshacer»; las reversibles no.

El lote 5 de Finanzas (#641) aplica todo esto: las quince escrituras y las dos lecturas de la papelera y la conciliación lo declaran, y `ai_knowledge_delete` también. Vaciar los datos de la cuenta y resetear el corpus del correo no se declaran: no hay capacidad que los ejecute.

## Niveles de confirmación y ajustes de IA

La decisión vive en una función pura (`resolveActionPolicy`), con su tabla de pruebas:

| Definición de la acción                   | Nivel                                                                                       |
| ----------------------------------------- | ------------------------------------------------------------------------------------------- |
| `READ`                                    | Nunca confirma (`AUTO_ALLOWED`); no crea acciones.                                          |
| `WRITE` de origen correo                  | Siempre confirma, sin importar la definición ni `ai.confirmBeforeActions`.                  |
| `WRITE` + `confirmation: ALWAYS`          | Siempre confirma, sin importar los ajustes.                                                 |
| `WRITE` + `confirmation: USER_PREFERENCE` | Sigue `ai.confirmBeforeActions`: `true` la deja pendiente, `false` la aplica y la registra. |
| `WRITE` sin nivel declarado               | Su `actionPolicy` o `FORBIDDEN` (fail-closed).                                              |

`FORBIDDEN` bloquea siempre, aunque la escritura sea reversible, venga de un correo o el usuario haya apagado la confirmación. `AiActionsService` lee la preferencia solo cuando la definición la delega, por la API pública de `users`, y sin esa API a mano propone: el silencio nunca aplica un cambio solo. El registry y el guard de confirmación aceptan la decisión efectiva (la guardada en la fila) y siguen rechazando lo irreversible sin confirmar.

El lote 1 de Finanzas (#637) aplica la tabla así: registrar un gasto o ingreso, transferir y pagar la tarjeta son `USER_PREFERENCE` y se deshacen con la reversión del dominio; clasificar, confirmar un movimiento, crear una categoría y crear un presupuesto también siguen la preferencia; ajustar el saldo es `ALWAYS` porque mueve dinero. El nivel de las tres acciones que mueven saldo vive en una sola constante (`REVERSIBLE_WRITE_CONFIRMATION`, `packages/finance/src/ai/finance-ai-confirmation.ts`), y la confirmación quedó decidida por Jarvin el 9 dic 2026.

El lote 4 (#640) trae las acciones de la cuenta: perfil, inicio de semana, interruptor y ajustes de módulo y preferencias de notificaciones son `USER_PREFERENCE` y declaran su inversa; marcar notificaciones como leídas también, y se deshace devolviendo a no leídas las que la acción marcó. Cambiar la moneda base de Finanzas es reversible pero declara `ALWAYS` en lugar de la preferencia del usuario, porque mueve todos los totales del módulo (decisión de Jarvin del 9 dic 2026).

La tanda 5 (#716) añade las lecturas del perfil y de las notificaciones (`user_profile_get`, `notification_list`, `notification_unread_count`) y dos escrituras reversibles que publican vista previa: `user_release_notes_seen_mark` y `notification_create`. Las dos siguen `ai.confirmBeforeActions` con `USER_PREFERENCE`, y crear un aviso se deshace borrándolo si sigue sin cambios. No hay acciones irreversibles en esta tanda.

El lote 3 de Finanzas (#639) agrega dos casos con `undoOffered: false`, porque deshacer no devuelve el estado anterior: descartar las alertas de suscripciones —vuelven a generarse con el próximo cobro— y crear un comercio, que hoy no se puede borrar. Las dos siguen `ai.confirmBeforeActions` y el historial las publica sin botón. Pausar y reanudar una suscripción se deshacen la una con la otra y descartar un duplicado de comercio se deshace con el `DELETE` de la misma ruta.

El lote 5 de Finanzas (#641) declara `ALWAYS` en todas sus escrituras, también en las reversibles: borrar una entidad de la papelera, restaurarla, desvincular un movimiento, y las diez irreversibles (reversar, fusionar, aplicar un estado de cuenta, cancelar una suscripción, castigar un cobro y conciliar). `ai_knowledge_delete` también es `ALWAYS` porque borra los datos de IA del dueño.

La tanda 3 de cobertura de Finanzas (#714) agrega dieciséis acciones que también declaran `ALWAYS`: confirmar o devolver a pendiente transferencias, pagos de tarjeta y movimientos; borrar pagos, transferencias, monedas guardadas, categorías, presupuestos, comercios, cobros y metas; quitar una asignación de meta; quitar la marca de duplicado; y aplicar el saldo a favor de un cobro a otro. Las reversibles conservan su inversa o su restauración desde la papelera; las irreversibles (`finance_transaction_not_duplicate`, `finance_card_balance_delete`, `finance_receivable_credit_apply` y `finance_savings_goal_allocation_delete`) incluyen el aviso «Esta acción no se puede deshacer». Todas publican vista previa; las de transferencias y pagos muestran las dos patas y los saldos antes y después, y los borrados de entidades muestran sus dependientes. Las escrituras reversibles de los lotes anteriores siguen `ai.confirmBeforeActions` como hoy. `GET /api/users/me/data/branches` no se declara: es parte del vaciado de datos, fuera del alcance del agente.

El lote 2 de Finanzas (#638) sigue la misma tabla: crear o editar una meta de ahorro, apartar o retirar dinero y unir un movimiento con su cuota, cobro o meta son `USER_PREFERENCE` y declaran su inversa; pagar la próxima cuota, prepagar capital y registrar el pago de un cobro son `ALWAYS`, no declaran inversa y el historial los marca como no deshacibles. El pago de un cobro es irreversible por decisión de Jarvin del 9 dic 2026. Unir un movimiento a un cobro aplica un efecto parecido a un pago, pero el reporte de paridad lo clasifica reversible porque `DELETE /transactions/:id/link` lo deshace; si el owner prefiere confirmación obligatoria, se cambia su nivel en la definición.

La tanda 6 de cobertura (#717) agrega las acciones de correo y propuestas de producto. Sincronizar, la sync BHD, iniciar la muestra y buscar propuestas son reversibles sin deshacer ofrecido y siguen `ai.confirmBeforeActions`; las cuatro publican su vista previa. Editar, aprobar y descartar una propuesta siempre confirman porque nacen de un correo: la edición es reversible sin deshacer ofrecido, y aprobar y descartar son irreversibles con vista previa y un aviso que empieza por «Esta acción no se puede deshacer». Conectar el correo es una lectura que solo devuelve el enlace de Google. Aprobar sin producto crea un grupo con `proposeGroup`: un paso de Inteligencia y otro de Finanzas (`finance_email_product_create`) con el mismo `group_id`, cada uno con su vista previa y su confirmación.

La tanda 7 de Inteligencia (#718) declara el módulo `ai` con la misma tabla: `ai_review_group_verify`, `ai_message_verify`, `ai_message_verify_batch`, `ai_memory_discard` y `ai_memory_delete` son irreversibles, confirman siempre (`ALWAYS`), no declaran inversa y su vista previa avisa que no se puede deshacer; las tres verificaciones muestran los correos o grupos y la etiqueta resultante, y las memorias muestran el dato que se borra. `ai_memory_update` y `ai_memory_confirm` son reversibles, siguen `ai.confirmBeforeActions` y se deshacen restaurando el contenido y la confirmación anteriores si el registro sigue intacto. `ai_run_evaluate` y `ai_run_compare` siguen `ai.confirmBeforeActions` y se declaran reversibles sin botón de deshacer (`undoOffered: false`), porque una corrida es un registro de auditoría y comparar no cambia datos. Todas publican vista previa; el lote de verificación acepta hasta 20 correos y, si se supera, responde `VERIFICATION_BATCH_TOO_LARGE` con un motivo en español para que el agente pregunte.

La tanda 2 de cobertura (#713) agrega las altas y ediciones del catálogo y de la planificación con la misma tabla: las reversibles declaran `confirmation: USER_PREFERENCE` y su inversa; las que mueven saldo —cambiar el saldo de una tarjeta, crear un préstamo, editar una transferencia o un pago de tarjeta pendientes— declaran `ALWAYS` e `IRREVERSIBLE`, y su vista previa incluye el aviso que empieza por «Esta acción no se puede deshacer» y muestra los saldos o montos antes y después. Todas publican `preview` porque pueden quedar pendientes con la preferencia encendida.

### Origen correo: siempre confirma (#625)

Una acción cuyo `origin_type` es `AGENT_EMAIL` queda pendiente de confirmación aunque la definición declare `AUTO_ALLOWED` o el dueño tenga `ai.confirmBeforeActions: false`: la regla del origen correo tiene precedencia sobre los niveles de la tabla. El origen lo fija el back con la fila de la que nace la acción —la señal guarda `source_type = EMAIL_MESSAGE` y su `source_id` es el mensaje—, nunca el modelo. La confirmación escalada se valida al ejecutar: el guard acepta `CONFIRM_REQUIRED` para una fila de origen correo aunque la definición solo declarara `AUTO_ALLOWED`, y sigue rechazando una política más débil que la declarada y cualquier `FORBIDDEN`.

Del perfil salen también `ai.tone` (conciso, equilibrado o detallado), que cambia la instrucción del prompt, y `ai.defaultProvider`, que el turno pasa como proveedor preferido: si está configurado y tiene clave, ese proveedor es el principal de la conversación y el otro el respaldo; si no está disponible se ignora y manda el principal de la tarea. El contexto del modelo incluye los valores por defecto del usuario —locale, zona horaria, inicio de semana y, por el contexto de Finanzas, la moneda base— con la indicación de usarlos y preguntar solo si falta un dato.

## Estado y concurrencia

`AiActionStatus`: `PENDING`, `RUNNING`, `SUCCESS`, `FAILED`, `CANCELLED`. `AiActionPolicy` y `policyVersion` preservan la decisión tomada; `argumentDigest` vincula la confirmación con el payload exacto. `result` guarda el resultado validado o un código de error tipado y sanitizado.

`POST /api/intelligence/actions/:actionId/confirm` hace compare-and-set `PENDING → RUNNING`. Solo quien gana el claim llama una vez a la capacidad. Las confirmaciones posteriores devuelven `ALREADY_CLAIMED` mientras sigue en curso o `ALREADY_EXECUTED` después del éxito. La cancelación también reclama `PENDING` con compare-and-set. La reaper marca `RUNNING` por más de 15 minutos como `FAILED`, cada 5 minutos.

Todas las rutas requieren JWT y consultan por `userId` autenticado. El listado se pagina por cursor y acepta filtros por módulo, estado y fechas ([Historial paginado y filtrable](#historial-paginado-y-filtrable-628)). `GET /api/intelligence/actions/:actionId` devuelve una sola acción propia con su estado final cuando ya se confirmó, canceló o venció; una acción ajena o inexistente responde 404. El export AI incluye payload y resultado; la rama `ai.actions` permite contarlos y borrarlos.

## Historial paginado y filtrable (#628)

`GET /api/intelligence/actions` devuelve una página de acciones propias, de la más nueva a la más vieja:

| Parámetro    | Regla                                                                          |
| ------------ | ------------------------------------------------------------------------------ |
| `cursor`     | Opaco, de la página anterior. No guarda los filtros: repítelos en cada página. |
| `limit`      | 1 a 100; 20 por defecto.                                                       |
| `module`     | Slug del módulo que cambió (`targetModule`), por ejemplo `finance`.            |
| `state`      | `pending`, `applied`, `failed`, `cancelled` o `undone`.                        |
| `from`, `to` | Rango ISO 8601 sobre `createdAt`, inclusive.                                   |

La respuesta es `{ items, nextCursor, hasMore }`. El orden es `createdAt` descendente con desempate por `id`, y el cursor usa ese par, así que dos páginas seguidas no repiten ni saltan filas. Un cursor, límite, estado o fecha inválidos responden 400.

### Rendimiento del filtro por app

El historial filtra por `user_id` y `target_module` y ordena por `created_at`; el índice `ai_actions_user_module_created_idx` sobre `(user_id, target_module, created_at)` cubre esa lectura, así que filtrar por una app no recorre las acciones del usuario para descartarlas. Los índices por `status` y por conversación o grupo siguen resolviendo las combinaciones con `state`, y el orden y el cursor no cambian. `test/integration/ai-actions-module-index.integration-spec.ts` comprueba el índice y su plan contra PostgreSQL.

Cada ítem publica solo lo necesario para pintar la actividad: `id`, `actionType`, `targetModule`, `title` (el texto con antes y después), `origin`, `source`, `status`, `outcome`, `createdAt`, `executedAt`, `undoable` y, cuando no se puede deshacer, `undoBlockedCode` y `undoBlockedReason`. No publica `payload`, `result`, `conversationId` ni la versión: la lista va redactada. El detalle y las rutas de confirmar, cancelar y deshacer conservan `payload` y `result` para la tarjeta del chat.

`state` traduce el estado que ve el dueño a la fila guardada:

| `state`     | Filas                                                 |
| ----------- | ----------------------------------------------------- |
| `pending`   | `PENDING`                                             |
| `applied`   | `SUCCESS` sin deshacer                                |
| `failed`    | `FAILED` (incluye las prohibidas, que se guardan así) |
| `cancelled` | `CANCELLED`                                           |
| `undone`    | `undone_at` no nulo                                   |

`RUNNING` es transitorio y no es un estado del historial: solo aparece si no se filtra por `state`.

El **origen** sale de `origin_type`, nunca del modelo:

| `origin_type` guardado                             | `origin` publicado                           |
| -------------------------------------------------- | -------------------------------------------- |
| `AGENT_CONVERSATION`                               | `chat`                                       |
| `AGENT_SUGGESTION`                                 | `suggestion` (el chip o sugerencia de vista) |
| `AGENT_EMAIL`                                      | `email`                                      |
| Cualquier otro, incluido `AGENT` de filas antiguas | `other`                                      |

El identificador de grupo de los pasos entre módulos se publica como `groupId` en cada ítem del historial y en el detalle; es `null` en una acción suelta ([pasos entre módulos](#pasos-entre-módulos-626)).

## Pasos entre módulos (#626)

Una acción que toca varios módulos se registra como **pasos separados**: una fila de `ai_actions` por paso, con el mismo `group_id` y su propio `targetModule`, estado, política y deshacer. No hay tabla de grupos ni estado agregado: el grupo se lee de las filas que comparten `group_id`.

- `AiActionsService.proposeGroup` genera el `group_id` y registra cada paso con el flujo normal de propuestas (política, digest y versión por paso). Es el punto de entrada para que una capacidad entre módulos proponga su plan; hoy ninguna lo usa, porque los pasos concretos son issues aparte.
- **Un paso, un ítem:** el historial devuelve cada paso como una fila propia con `groupId`. Deshacer un paso no toca los demás y un paso irreversible no se puede deshacer aunque el grupo tenga pasos reversibles.
- **Si un paso falla, el grupo se detiene:** los pasos pendientes del grupo quedan `CANCELLED`, los ya aplicados conservan `SUCCESS` y no se registran los pasos que faltaban. Nada se revierte. Es la propuesta del issue #626, aplicada; el owner puede cambiarla por otra alternativa.
- Un paso ajeno responde 404 como cualquier acción.
- `group_id` sobrevive a la retención de 12 meses: el resumen borra el antes y el después, no el grupo.
- La migración agrega `group_id` y su índice `(user_id, group_id, created_at)`; las filas anteriores quedan con el grupo en nulo.

## Fuente del correo (#629)

Una acción que nació de un correo publica `source` con la referencia mínima al mensaje:

| Campo        | Contenido                              |
| ------------ | -------------------------------------- |
| `subject`    | Asunto del correo                      |
| `sender`     | Remitente (`from_address`)             |
| `receivedAt` | Fecha de recepción del correo          |
| `link`       | Enlace a la vista del correo en la web |

- `source: null`: la acción no viene de un correo.
- `source` con los cuatro campos en `null`: venía de un correo que ya no existe. La acción sigue válida.
- Nunca viaja el cuerpo, los destinatarios ni encabezados: el resolver solo lee asunto, remitente y fecha.

La cadena se resuelve al leer y sale de lo que guardó el back:

- `AGENT_SUGGESTION`: `origin_reference` es la sugerencia proactiva. `ai_proactive_suggestions.signal_id` lleva a `ai_signals`; si la señal tiene `source_type = EMAIL_MESSAGE`, su `source_id` es el mensaje. Una sugerencia de vista no está en `ai_proactive_suggestions` y no lleva fuente.
- `AGENT_EMAIL`: `origin_reference` es el id del mensaje. Lo crea la propuesta proactiva cuando la señal nació de un correo (`source_type = EMAIL_MESSAGE`), así que la acción se confirma siempre y la fuente se resuelve directo desde el mensaje.
- Cualquier otro `origin_type` no lleva fuente.

Si el correo se borró, la clave foránea elimina la señal en cascada. La sugerencia conserva `signalType`, y los tipos que hoy nacen del correo (`FINANCE.TRANSACTION_DETECTED`) permiten devolver la fuente vacía. Si aparece otro tipo de correo, hay que sumarlo a `EMAIL_DERIVED_SIGNAL_TYPES`. La purga de retención del contenido no borra el mensaje ni sus metadatos; la fuente sigue disponible mientras exista la fila del mensaje.

El enlace usa `PUBLIC_WEB_URL` (o el primer `CORS_ORIGIN` si falta) y apunta a `/intelligence?sheet=intelligence-message&sheetId=<messageId>`. Toda la cadena filtra por `userId`, así que un correo de otra cuenta no produce enlace.

Se publica igual en el `done` del turno, en el historial de la conversación, en la lista y el detalle de acciones. La notificación proactiva sigue llevando `actionId`; la tarjeta abre la acción y lee la fuente de su detalle, sin duplicar datos.

Las capacidades de dominio `WRITE` declaran su política y su nivel de confirmación en la definición única de la acción; sin política expresa, el comportamiento es fail-closed.

## Definición única de una acción

Una acción migrada se declara una sola vez con `defineAiAction` (`packages/contracts/src/ai-action-definition.ts`): el esquema zod del dominio genera el JSON que ve el modelo y, con el mismo `parse`, la validación de la entrada. No hay un segundo esquema escrito a mano.

| Campo            | Regla                                                                                                                                 |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `title`          | Título en español de la acción, obligatorio en una acción declarada.                                                                  |
| `version`        | Entero desde 1; por defecto 1.                                                                                                        |
| `effect`         | `READ` o `WRITE`.                                                                                                                     |
| `reversibility`  | Obligatorio en una escritura declarada: `REVERSIBLE` o `IRREVERSIBLE`.                                                                |
| `confirmation`   | Obligatorio en una escritura declarada: `USER_PREFERENCE` (reversible) o `ALWAYS`.                                                    |
| `handler`        | Ejecuta la acción; el registry lo usa en lugar del `execute` del proveedor.                                                           |
| `undo`           | Aplica la inversa; obligatorio si la acción se declara `REVERSIBLE`.                                                                  |
| `undoCheck`      | Dice si el registro tocado sigue intacto; obligatorio si es `REVERSIBLE`.                                                             |
| `undoCheckBatch` | La misma comprobación para una página de acciones, opcional; sin ella, el historial pregunta fila por fila.                           |
| `undoOffered`    | `false` en una acción reversible cuyo deshacer no devuelve el estado anterior: no declara `undo` y el historial la publica sin botón. |

El registry rechaza al arrancar una acción declarada sin título, una escritura sin reversibilidad o sin confirmación, y una escritura `REVERSIBLE` que no declare su inversa y su comprobación ni diga que no la ofrece. También rechaza una acción `IRREVERSIBLE` que deje la confirmación a la preferencia del usuario: lo irreversible siempre confirma. Una acción sin `handler` conserva la forma anterior y sigue ejecutándose por `execute`, así que las capacidades sin migrar no cambian su contrato. El descriptor que se publica lleva `title`, `reversibility`, `confirmation` y `undoable`, y nunca el `handler`.

Ambas rutas usan la misma definición: la llamada del agente valida la entrada contra el esquema y la confirmación por REST la vuelve a validar al ejecutar. Un mismo argumento inválido termina en `CAPABILITY_INVALID_ARGUMENTS` por las dos, y con el módulo apagado en `CAPABILITY_UNAVAILABLE`; la prueba de paridad vive en `apps/api/src/architecture/ai-action-parity.architecture.spec.ts`.

## Primera capacidad WRITE: `finance_budget_update_limit`

Finance registra `finance_budget_update_limit` con `effect: WRITE` y `actionPolicy: CONFIRM_REQUIRED`. Cambia el tope (`amountLimit`) de un presupuesto propio para su periodo actual y nunca se aplica dentro del turno.

- **Proponer:** el agente llama la capacidad; el registry valida los argumentos y `AiActionsService` guarda la fila `PENDING` con `originType: AGENT_CONVERSATION`, el `payload` validado y su `argumentDigest`. El turno devuelve la acción en `actions` del evento `done`.
- **Confirmar:** `POST /api/intelligence/actions/:actionId/confirm` reclama `PENDING → RUNNING`, vuelve a verificar política, versión y digest, y ejecuta la capacidad con la API pública de presupuestos (`FinanceFacade`).
- **Rechazos de dominio:** el dominio no se toca y la acción queda `FAILED` con `result.error`:

| Código                     | Cuándo                                                                        |
| -------------------------- | ----------------------------------------------------------------------------- |
| `BUDGET_NOT_FOUND`         | El presupuesto no existe o no es del usuario.                                 |
| `BUDGET_CURRENCY_MISMATCH` | La moneda propuesta no es la moneda base del usuario.                         |
| `BUDGET_LIMIT_CHANGED`     | El tope vigente ya no coincide con el que mostró la propuesta (otra edición). |

Los códigos de dominio viven en `AiDomainErrorCode` (`packages/contracts/src/ai-capabilities.ts`) y se suman a los `CAPABILITY_*` del marco. Los argumentos, la forma de la card y los estados que pinta la web están en [budget-chat.md](budget-chat.md#finance_budget_update_limit-write-confirm_required).

## Modelo que propuso la acción (#657)

Cada acción nueva guarda en `provider` y `model` la llamada de IA que la propuso: el turno del chat, la generación de la sugerencia de vista o la de la sugerencia proactiva. Las dos rutas del historial publican `provider` y `model` con la misma forma que el resto de la acción; en las acciones anteriores al cambio, o cuando la propuesta no pasó por el modelo (por ejemplo, una sugerencia de Planificación calculada con los presupuestos reales), vienen en `null`. No se rellenan con un valor supuesto.

El modelo es un dato operativo: la retención de 12 meses conserva `provider` y `model` cuando resume la acción, igual que el tipo y la fecha. Cada usuario solo ve el modelo de sus propias acciones.

## Retención

Una acción se conserva completa 12 meses. Después, un trabajo diario la deja como resumen: tipo, fecha, estado y resultado (`{ ok }` o `{ ok: false, error }`), sin `payload`, sin `result.data`, sin `undo_payload` y sin las referencias `origin_reference` ni `conversation_id`. La marca `redacted_at` hace el trabajo idempotente y el corte no toca acciones más nuevas. Reglas y pruebas en [retention.md](retention.md).

## Deshacer una acción aplicada (AI-13)

`POST /api/intelligence/actions/:actionId/undo` deshace una acción propia que ya se aplicó. La decisión no la toma el cliente: el back publica `undoable` en el historial y responde el motivo cuando no se puede.

| Comprobación                                         | Motivo (`details.reason`) |
| ---------------------------------------------------- | ------------------------- |
| La acción ya estaba deshecha                         | `UNDO_ALREADY_DONE`       |
| Nunca se aplicó (pendiente, cancelada o fallida)     | `UNDO_NOT_APPLIED`        |
| Su capacidad ya no está registrada                   | `UNDO_CAPABILITY_MISSING` |
| Se declaró irreversible                              | `UNDO_IRREVERSIBLE`       |
| Pasó la ventana de `AI_ACTION_UNDO_WINDOW_DAYS`      | `UNDO_WINDOW_EXPIRED`     |
| El registro afectado cambió después                  | `UNDO_TARGET_CHANGED`     |
| El registro afectado ya no existe                    | `UNDO_TARGET_MISSING`     |
| El módulo no respondió la comprobación del historial | `UNDO_CHECK_FAILED`       |

- **Ventana:** `AI_ACTION_UNDO_WINDOW_DAYS` (default 3) cuenta desde `executed_at`; sin esa fecha se usa `created_at`, así que la ventana nunca se alarga por un dato que falta.
- **Registro intacto:** lo comprueba el propio módulo con `undoCheck`, en una lectura, y otra vez dentro de `undo` justo antes de aplicar la inversa. Un cambio posterior se respeta: no se pisa y se responde el motivo.
- **Una comprobación por capacidad en el historial:** el listado aplica primero la regla pura a toda la página y agrupa las filas que siguen en juego por capacidad. Con `undoCheckBatch`, cada capacidad responde en una sola lectura (`#636`); sin él, el registro pregunta fila por fila. Lo que se publica no cambia: mismos campos, mismos códigos y mismos motivos. El deshacer sigue comprobando el registro en el momento de la petición.
- **Nunca borra para deshacer.** Una acción que mueve saldo declara como inversa un movimiento compensatorio, igual que una reversión del dominio; el movimiento original queda intacto.
- **Idempotente:** la marca `undone_at` se escribe con un `update` condicionado a `status = SUCCESS` y `undone_at IS NULL`. Un segundo deshacer responde `ALREADY_UNDONE` sin volver a llamar al dominio. Las inversas declaran ser idempotentes porque dos peticiones simultáneas pueden ejecutar la misma antes de marcar.
- **Sin comprobar disponibilidad del módulo:** deshacer es la reparación de un cambio ya aplicado, no una acción nueva del modelo; si el módulo está apagado, el error del dominio se informa igual.
- **Un paso, un ítem:** cada paso de una acción entre módulos es una fila propia del historial y se deshace por separado.

El historial (`GET /api/intelligence/actions`) publica el texto `title` con antes y después, el `origin`, el estado y si es deshacible; el detalle (`GET /:actionId`) añade `undoable` y, cuando no lo es, `undoBlockedCode` y `undoBlockedReason` en español. `outcome` pasa a `UNDONE` al deshacerla. El motivo del historial es la regla pura más la comprobación del módulo, así que la web puede deshabilitar el botón antes de que el usuario lo intente. Si la comprobación de una fila falla, esa fila se publica como `UNDO_CHECK_FAILED` y el resto del historial se sirve igual. Una fila sin veredicto del módulo se publica con ese mismo motivo.
