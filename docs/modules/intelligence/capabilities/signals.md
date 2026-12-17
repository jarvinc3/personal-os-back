# Señales (AI-7)

La inteligencia convierte un candidato financiero de AI-5 en una señal durable y consultable, con su evidencia, sin mutar datos de Finanzas. La clasificación solo publica cuando marca relevancia, incluye la ruta `FINANCE` y contiene un candidato `transaction`.

## Cardinalidad de correo

AI-5 conserva rutas/clasificaciones independientes, pero su candidato transaccional vive en el mensaje. AI-7 crea **una señal por correo** y guarda el candidato y todas las rutas de clasificación en el payload. En un correo que describa varias operaciones, esas operaciones quedan agrupadas en una sola señal. La clave de correlación se deriva de usuario y mensaje (`<userId>:email:<messageId>`), igual para el candidato completo; la deduplicación usa ese mismo mensaje. Separar operaciones requiere que AI-5 modele candidatos individualmente y queda fuera de este alcance.

## Entrega y ciclo de vida

La señal se crea con estado `ROUTED`, y la señal, su evidencia `EMAIL_CLASSIFICATION` y el evento `ai.signal.routed` se guardan de forma idempotente junto con la finalización de la clasificación. El relay del outbox publica el evento a BullMQ con un `jobId` estable derivado del `eventId`; si el enqueue falla, el relay reintenta el outbox. El procesador carga la señal por usuario y la entrega al consumidor registrado para su dominio. Para FINANCE, AI-11 consume el payload publicado: no lee Gmail ni modifica la señal fuente. Los resultados quedan en `payload.consumption` (`outcome`, `reason`, referencias de dominio y fecha). `APPLIED`/`ALREADY_APPLIED` pasan a `CONSUMED`; las señales de revisión permanecen `ROUTED` y el rechazo pasa a `FAILED`.

Los estados reservados para el flujo son `DETECTED`, `VALIDATED`, `ROUTED`, `CONSUMED`, `DISMISSED`, `SUPERSEDED` y `FAILED`. La lectura lista hasta 50 señales recientes y filtra tanto señales como evidencia por el usuario autenticado. `GET /api/intelligence/signals/:signalId` oculta señales ajenas devolviendo `404`.

La evidencia apunta al mensaje de correo y conserva la ruta, tipo semántico, confianza y procedencia del clasificador. No copia el cuerpo del mensaje. La eliminación de la fuente elimina en cascada la señal y su evidencia.

## Desde el agente (#718)

`ai_signal_list` y `ai_signal_get` son lecturas del módulo `ai` que solo leen señales propias y nunca crean acciones pendientes. La lista está acotada a 50 señales y devuelve los campos mínimos para revisar: id, tipo, dominio, estado, origen, payload, fechas y confianza; omite la clave de correlación, la deduplicación, la prioridad y el extracto de evidencia. El detalle agrega la evidencia con su tipo de origen y fecha, sin el extracto crudo. El `emailSubject` del payload pasa por `maskEmailPii` (#734) antes de devolverse al agente. Una señal ajena o inexistente responde `SIGNAL_NOT_FOUND`.

## Replay administrativo y alertas (#728)

`POST /api/intelligence/admin/signals/replay` (solo `ADMIN`) recupera señales de correo atascadas antes de que `FinanceSignalConsumer` las consuma: toma señales `ROUTED` cuyo evento `ai.signal.routed` está en `DEAD`, acotadas por `userId`, rango de fechas de `detectedAt` (UTC) y `limit` (1 a 100, 20 por defecto), o un lote explícito `signalIds` (1 a 100, ignora `limit`). El cuerpo es opcional y nace con `dryRun: true` para revisar primero el conteo de eventos y señales que se recuperarían sin escribir; con `dryRun: false` reentrega cada señal y devuelve el resultado por señal (`IMPORTED`, `DUPLICATE`, `REVIEW_REQUIRED`, `SKIPPED`, `ERROR`, más `outcome`, `reason`, `transactionId` y `error`) y los conteos agregados. Contrato y ejemplo en [contracts/http.md](../contracts/http.md#replay-de-señales-atascadas-728).

El replay pasa por el mismo `AiSignalRouter` que el worker de BullMQ: `FinanceSignalConsumer` respeta `SignalImportPlanGuard`, la deduplicación por `importReference` y las revisiones existentes. Una revisión solo se recalcula si su motivo es reintentable por destino (`isRetryableTargetReview`); las demás se conservan con su motivo y no crean movimiento. Repetir el replay no duplica transacciones: en modo filtrado los eventos ya cerrados no vuelven a seleccionarse y un lote explícito de señales ya consumidas responde `DUPLICATE` con su `transactionId` original. El replay cierra el evento `DEAD` como `COMPLETED` y no necesita Redis ni BullMQ, así que también funciona mientras la cola está caída.

Alertas:

- `OutboxRelay` registra `error` con evento, `eventId`, `aggregateId` (señal), usuario, intentos y error cuando `ai.signal.routed` pasa a `DEAD`.
- `AiSignalStuckAlertScheduler` corre cada cinco minutos y registra `error` si hay más de 10 señales `ROUTED` con más de 15 minutos sin `payload.consumption` (las que esperan revisión humana ya tienen consumo y no cuentan).
