# Email Intelligence (AI-2, AI-5)

`/api/intelligence` exposes the Gmail source and its imported messages to the authenticated account. OAuth requests Gmail read-only scope; signed state binds the callback to the initiating user. Access and refresh tokens are encrypted with the dedicated `AI_GMAIL_TOKEN_ENCRYPTION_KEY`.

The first sync paginates from 2026-01-01. Later syncs use the persisted Gmail history cursor; an expired cursor recovers from the last successful sync, paginating the whole gap. If the provider cannot complete it, the progress state keeps the attempted `recoveryRange` and the attempt is not reported as a full success. Without a last successful sync, recovery falls back to the last seven days. The dashboard marks the bootstrap complete only after Gmail returns the last page and includes the earliest and latest persisted message dates. The messages endpoint paginates oldest-first so the historical start is visible immediately. Message identity is unique per connection and provider message ID, so retries do not duplicate rows. All message reads filter by `userId`; a composite foreign key keeps a message attached to its owner's connection.

Connecting Gmail can set an import scope: `period` (`TODAY`, `LAST_MONTH`, `LAST_3_MONTHS`) resolves to a UTC start date and optional `senderFilter` bounds the sender domain. Both are persisted on the connection as `importStartAt` and `senderFilter` and exposed by the dashboard. The bootstrap and recovery add `after:` and `from:` to the Gmail query; the incremental history endpoint accepts no query, so messages older than the start date or from another sender are discarded before they are stored. The scoped BHD pilot sync also honors the connection scope: it intersects its own window with the saved start date, narrows the sender to the most specific of BHD and the saved filter (rejecting a disjoint one), and pre-filters metadata when the connection has a scope. Without an explicit period the connection keeps the previous behavior, so older clients still bootstrap from 2026-01-01. Reconnecting with a new period moves the cut forward; it never deletes already imported mail.

Sync progress is persisted on the user's connection so refreshes can recover its current stage, page counters, retry wait, next scheduled tick, recovery range, and safe failure category. The connection also keeps the last attempt (start, finish, result, safe error code and category, imported count, and phase) and the last failure separately. A successful attempt clears the current error but preserves the previous failure; a worker restart records the attempt as `INTERRUPTED`, not as a Gmail failure. `GET /api/intelligence` exposes both records as `lastAttempt` and `lastFailure`, without message content, subjects, addresses, or tokens. The authenticated notifications socket emits `ai.email.sync.updated` to the owning user's room; the REST dashboard remains the durable snapshot. The scheduler resumes the next bootstrap page every configured interval (10 minutes by default), so a completed page with more history is shown as scheduled rather than stopped.

Sync progress also reports the `classifying` phase: after the Gmail phase, the connection classifies the pending backlog in batches of up to 100 messages and writes `processedThisRun` against the `totalEstimate` of pending mail. Each run stops at `AI_EMAIL_CLASSIFICATION_BUDGET_MINUTES` (5 by default), so the next scheduled tick still happens while the backlog drains. A failed classification does not fail the sync attempt: the backlog stays scheduled with code `classification_failed`. A watchdog marks any stored `running` state older than `AI_EMAIL_SYNC_STALL_MINUTES` (15 by default) as `failed` with code `sync_stalled`, but only when no sync in this process holds the connection; hung calls of a live run are cut by the HTTP timeouts.

When Google invalidates the refresh token (`invalid_grant`) or the connection has no refresh token, the connection is marked with `reconnectRequiredAt` and the dashboard exposes `requiresReconnect: true`. The automatic cycle skips those connections and does not schedule another attempt until the user completes OAuth again; the callback clears the mark and resumes normal synchronization. A 429, a 5xx, a timeout, a 401/403, or a configuration error does not mark reconnection. Reconnecting the same account keeps the previous history cursor, so the next sync reads the history since the last successful sync instead of jumping to now; an expired cursor falls back to the recovery window. A first connection or a different account takes the new `historyId`. Both callback failures, the OAuth exchange and the background sync, are logged with a safe code instead of being discarded.

Gmail quota errors honor the provider's `Retry-After` value, bounded between 1 and 30 seconds. When Gmail omits it, the backend shows a visible exponential wait of 5, 10, and 20 seconds before its three retries. If the quota remains exhausted, the connection stays in `waiting` and schedules another automatic attempt after 1, 2, 4, 8, then at most 15 minutes; the retry time is persisted and resumed after a worker restart. The incremental history read uses the same retries and retry states as the rest of the Gmail calls. Every Gmail API call aborts after 30 seconds and every token call after 15 seconds; a timed-out Gmail call uses the same bounded retries, and a timed-out token call surfaces as a temporary failure.

At startup, if the OAuth variables are missing, `onModuleInit` logs a safe warning and does not schedule the automatic cycle. The authenticated `GET /api/intelligence/email/oauth/diagnostics` reports `missing_oauth_configuration` without exposing values; after the variables are set and the API restarts, it reports `ready` and the cycle starts. An existing connection is not healthy while that status is incomplete.

Errors are classified as `configuration`, `authorization`, `rate_limit`, `temporary` or `unknown`. The safe provider code is kept in `errorCode` (or in `providerErrorCode` when a retry is scheduled) so the dashboard can show a concrete cause: `gmail_oauth_not_configured` stays a configuration error, `401`/`403`/`insufficientPermissions` become authorization errors, and an unrecognized provider code remains available instead of a generic exception message. Only `invalid_grant` and a missing refresh token stop the automatic cycle and require reconnection; the other authorization errors remain retryable. A worker restart mid-run is recorded as `worker_interrupted`.

Endpoints:

- `GET /api/intelligence`: connection, counts, current role, first/latest received-message dates, and `requiresReconnect` for the Gmail source.
- `GET /api/intelligence/messages?cursor=...&q=...&status=...&limit=...`: keyset-paginated summaries ordered oldest-first. `limit` is an integer from 1 to 100 and defaults to 50; an out-of-range value returns 400 naming the parameter.
- `GET /api/intelligence/messages/:messageId`: the caller's message and available body representations.
- `POST /api/intelligence/email/connect` accepts an optional `{ period, senderFilter }` and returns the authorization URL; `POST /api/intelligence/email/sync`.
- `POST /api/intelligence/email/reset` with `{ "confirmed": true }` removes this user's imported mail and derived review/analysis data, resets bootstrap cursors, and retains the OAuth connection. Without a connection it returns 409 `GMAIL_NOT_CONNECTED`; while a sync is active or waiting for quota it returns 409 `GMAIL_SYNC_IN_PROGRESS` and deletes nothing.
- `GET /api/intelligence/email/oauth/callback`: public OAuth callback; the signed state is validated before persisting tokens.
- `GET|PATCH /api/intelligence/preferences/consent`: contribution consent, enabled by default and revocable. Revoking it pauses GLOBAL knowledge and rebuilds the projection.
- `GET /api/intelligence/admin/roles` and `PATCH /api/intelligence/admin/roles/:userId`: ADMIN-only role management.

The messages list accepts two optional filters that combine with the cursor and the authenticated account: `q` matches the subject or the sender address without distinguishing case, and `status` keeps the messages in one processing state (`INGESTED`, `QUEUED`, `PROCESSED`, `REVIEW_REQUIRED` or `FAILED`). A search covers the whole imported history, not only the first page, and the client resends `q` and `status` with the cursor to keep those filters on the next page. `CLASSIFYING` and `DISCARDED` stay out of the public filter. An unknown state responds 400 with the allowed values, and a malformed cursor keeps responding 400. Response shape and oldest-first order do not change. Issue: [#414](https://github.com/jarvinc3/personal-os-back/issues/414).

Raw message bodies are purged 7 days after ingestion in every environment, except while the message is still pending in the review queue: a message not yet verified and not `PROCESSED` or `DISCARDED` keeps its raw body past those 7 days, and the next purge after it leaves the queue deletes it. The rule lives in `packages/intelligence/src/email/ai-email-retention.ts` and both the persister and the purge read it; canonical and sanitized representations remain available for this phase. New tables enable RLS and revoke `PUBLIC`, `anon`, and `authenticated` access where those roles exist. The backend accesses them through Prisma.

## Clasificación (AI-5)

Los formatos fijos de `bhd.com.do` se leen del texto antes de llamar al modelo, y solo cuando el correo no encaja en ninguno se usa la IA con su modelo principal y el respaldo. El lector reconoce tres movimientos y un aviso: la alerta de tarjeta (`BHD Notificación de Transacciones`), la transferencia entre productos propios (`Transacciones entre mis productos` y su variante a otros bancos), la transferencia recibida (`Notificaciones`, «Pago al Instante») y el aviso de estado de cuenta. De cada uno toma la fecha, la moneda, el monto, la dirección, la clase, el comercio o contraparte, la referencia y los últimos 4 que el banco escribe, con confianza fija `0.99` y método `DETERMINISTIC`; la respuesta no cambia cuando rota el proveedor y no consume tokens ni presupuesto de modelo. Si el ordenante o comercio de una notificación coincide con el nombre del titular del perfil (`users.full_name`), no se guarda como comercio: la transferencia recibida queda sin `merchant` y Finance la registra como «Comercio desconocido» con `merchantId = null`. La misma limpieza se aplica a la salida del modelo en la clasificación genérica, así que el nombre del dueño nunca crea un comercio; una contraparte con otro nombre se conserva. La exclusión reconoce también el placeholder `[TITULAR]` que el enmascaramiento de PII (#734) deja en el texto antes de enviarlo al modelo.

Antes de armar el payload del modelo, `maskEmailPii` reemplaza el nombre del titular y sus variantes por `[TITULAR]`, los correos personales por `[EMAIL]` conservando el dominio bancario del remitente, las cédulas y documentos por `[DOCUMENTO]`, los teléfonos por `[TELEFONO]` y las cuentas o tarjetas largas por `****` más sus últimos 4; montos, monedas, fechas, comercios, estados, referencias y últimos 4 se conservan. El detalle está en [datos enviados al modelo](../datos-enviados-al-modelo.md#enmascaramiento-de-pii-734).

Cuando el clasificador llama al modelo, recibe también las categorías visibles del usuario (las del sistema y las personalizadas) por el puerto `EmailCategoryHints` de Finance y puede llenar `transaction.categoryNameHint`. Solo se guarda un nombre exacto de esa lista que corresponda al tipo del movimiento (gasto para débito, ingreso para crédito); un valor inventado, de otro tipo o en una transferencia o retiro de cajero se descarta sin tumbar la clasificación. El prompt de esta tarea es `email-classification-prompt-v4`.

La señal `FINANCE.TRANSACTION_DETECTED` incluye el asunto del correo como `emailSubject` para que Finance pueda dar contexto al enriquecimiento de un comercio nuevo, sin enviar el cuerpo.

La clasificación de una transferencia entre productos propios cruza los últimos 4 del destino con los productos activos del dueño, que pide por el puerto `EmailProductHints` a Finance, el dominio que los posee: `creditCardLast4` y `ownProductLast4`. Solo una tarjeta de crédito se cobra como `CARD_PAYMENT`, porque el pago de Finance exige una tarjeta de crédito. Una cuenta o una tarjeta de débito queda `TRANSFER_OUT` con la cuenta de origen en `accountNumberLast4`. La variante a otros bancos también queda `TRANSFER_OUT` cuando el origen es una cuenta del dueño: el correo declara que el destino no es un producto propio, así que el lado de salida no es ambiguo y no se inventa contraparte. Cuando el destino no es ninguno de los productos registrados en la variante entre productos, la clase queda `OTHER` con dirección `TRANSFER`: el motor lo manda a revisión con `TRANSFER_DIRECTION_AMBIGUOUS` sin inventar el lado ni el producto. Un correo que no trae las columnas completas, o un dominio sin el puerto disponible, no se clasifica de forma determinista y sigue el camino del modelo. Un aviso de rechazo con ese formato (por ejemplo «La transacción realizada no pudo ser aplicada» o un motivo de rechazo) queda como `FIN_ACCOUNT_NOTICE` sin transacción, también si el destino es una tarjeta de crédito y trae número de confirmación; los demás formatos fijos con ese aviso se tratan igual. Finance descarta además cualquier señal con `bankStatusNormalized` `DECLINED`, `REJECTED` o `FAILED` sin crear movimiento ni enviarla a revisión.

En la muestra de auditoría de recall el modelo se sigue llamando, pero solo mide: si el texto ya fijó la clasificación, esa manda y el modelo no sobrescribe campos ni método, y la ejecución queda marcada como muestra de auditoría. Issue: [#370](https://github.com/jarvinc3/personal-os-back/issues/370).

After each successful Gmail sync, the classifier drains the pending backlog in bounded batches under their owning user, for up to `AI_EMAIL_CLASSIFICATION_BUDGET_MINUTES` (5 by default); the rest stays scheduled for the next tick. Stable knowledge lookup checks USER sender/domain/template entries first and falls back to GLOBAL structural knowledge. A known template is parsed deterministically; an irrelevant known label avoids a model call except for a deterministic 1/100 recall-audit sample, limited to consenting ADMIN accounts. Every model proposal is validated again against the closed semantic and route schemas before it is stored.

Two model deviations are normalized before validation because the closed rules, not the email, decide them: a semantic type that does not admit a transaction drops a `transaction` object that states no movement, meaning one that only carries `kind: NOT_TRANSACTION` or an attempt left in `DECLINED`, `REJECTED`, `FAILED`, `CANCELLED` or `VOIDED`; and a `SECURITY_OTP` is never financially relevant. Any other object stays untouched for validation to reject, so an approved amount never disappears from a notice. The schema sent to the provider does not offer `NOT_TRANSACTION`, and the prompt asks to omit `transaction` when the message states no candidate. Any other rejection triggers one repair call with the rejection detail; if that also fails, the message stays unclassified and moves to `REVIEW_REQUIRED`. The failure records whether the parsing failed (`INVALID_JSON`) or which field was rejected, never the message body. Issue: [#351](https://github.com/jarvinc3/personal-os-back/issues/351).

Para los correos de `bhd.com.do`, un anclaje determinista revisa el texto después del modelo. La fecha se lee como día/mes/año con hora local de America/Santo_Domingo (UTC-4); `transactionDate` solo se guarda cuando hay exactamente una fecha y hora válidas y cercanas a la recepción. Si no se pueden verificar, se descarta la fecha del modelo y queda la sugerencia del encabezado para revisión. Un correo BHD de reverso, reversión, reembolso, devolución o contracargo se fuerza a `REFUND`, dirección `CREDIT` y estado de reverso, salvo que el texto diga que el pago no se aplicó. Issue: [#363](https://github.com/jarvinc3/personal-os-back/issues/363).

La moneda se ancla para cualquier remitente con transacción, no solo BHD. Se contrasta con `RD$`/`DOP`/`RD` y `US$`/`USD`/`US` cerca del monto: si el texto contradice al modelo, gana el texto y `currencyEvidence` conserva la diferencia; si no declara moneda, no se guarda una moneda sin verificar y la importación va a revisión. Issue: [#430](https://github.com/jarvinc3/personal-os-back/issues/430).

Para BHD, el pago de servicio recurrente tiene lectura determinista: el aviso satisfactorio toma el producto origen, el monto, la fecha, el proveedor, el servicio y la descripción, conservando la moneda solo si el texto la declara (Finance la hereda de la cuenta origen cuando falta), y el aviso «no aplicado» o rechazado queda como aviso sin transacción. Los campos `serviceProvider`, `serviceName` y `serviceDescription` viajan en la clasificación y en la señal para que Finance reconozca aportes y retiros de fondos contra el catálogo y las instituciones de inversión del usuario, sin un parser por fondo. El prompt de clasificación indica conservar esos textos visibles y omitir la transacción en avisos rechazados, fallidos o no aplicados.

El anclaje BHD también fija la clase y el lado del movimiento cuando la plantilla los declara. La alerta de tarjeta trae una fila con fecha, moneda, monto, comercio, estado y tipo: si el tipo es `Compra` y el monto de la fila coincide con el del movimiento, la clasificación queda como `PURCHASE` con dirección `DEBIT`, así que una compra en un comercio nunca se guarda como pago de tarjeta y una dirección ausente se completa con el texto. Si el monto no coincide, la fila no se usa. Un correo con `Producto origen` y `Producto destino` fija el lado en `TRANSFER_OUT`, porque el dinero sale del producto de origen, y conserva la clase que trajo el modelo, de modo que el pago de tarjeta que usa el mismo formato sigue siendo `CARD_PAYMENT`. Issue: [#366](https://github.com/jarvinc3/personal-os-back/issues/366).

The pipeline stores one `AiEmailClassification` and one `EMAIL_CLASSIFICATION` observation for each independent route in the message's `ANALYZE_ONLY` run. When there are no routes, a `NONE` classification row and a `null` route observation preserve the proposal. Low confidence and audit samples become `REVIEW_REQUIRED`. `AI_EMAIL_DAILY_TOKEN_BUDGET` caps the tokens a user spends on classification per UTC day (default 320 000); exhausted messages stay `QUEUED`, and later scheduled sync cycles resume them after the budget resets. The budget table is updated atomically per user. A message whose sender is not a known bank and whose text has no deterministic classification is marked `DISCARDED` instead of `REVIEW_REQUIRED`, so it leaves the pending queue without a review. Classification records are evidence only: they never create or import Finance movements. Email contents are untrusted data and cannot change system instructions: remitente, asunto y cuerpo viajan al modelo entre los delimitadores `<<<UNTRUSTED_EMAIL>>>` y `<<<END_UNTRUSTED_EMAIL>>>`, y el prompt indica que nada de lo que digan es una orden (regla de origen correo, [#625](https://github.com/jarvinc3/personal-os-back/issues/625)).

Classification limits (#402) are environment configuration, not code: rhythm, initial budget, daily tokens, daily cost cap, truncation and the bank sender list come from `AI_EMAIL_*`, so changing one does not require a deployment. A per-user counter table (`ai_email_classification_minutes`) shared by every replica allows at most `AI_EMAIL_CLASSIFICATIONS_PER_MINUTE` (20) classifications per minute, and a Gmail connection gets a one-time initial budget of `AI_EMAIL_INITIAL_BUDGET` (500) model classifications. Every model classification, including those from the initial budget, consumes the daily token budget: the initial budget only limits how many welcome classifications remain, so a user can hit the daily cap before spending them. `AI_EMAIL_DAILY_TOKEN_BUDGET` defaults to 320 000 tokens per user and UTC day, measured in DEV at 2 655 tokens per email (2 465 on Groq's `qwen/qwen3.8-27b` and 3 506 on OpenRouter's `deepseek/deepseek-v4-flash`, over 660 successful classifications): before each call the service reserves its estimated input plus the maximum output and settles to the tokens the gateway billed for every attempt, keeping the reservation whole when the provider reports no tokens. The counter, the token budget and the daily cost table are reserved with conditional atomic writes, so replicas and concurrent classifications cannot pass a limit together. Before every model call, preview included, the global daily cost table (`ai_email_daily_costs`) reserves the maximum cost of that call, computed from the configured truncation limits; the reservation is adjusted to the real cost of all its attempts, each with its own model price and reserved at the highest price of the models configured for the task; a model without a published price leaves `cost_usd` empty, logs a warning and keeps the reservation as a ceiling instead of inventing a tariff. A preview does not consume the user's daily quota. An exhausted initial or daily budget notifies the user with how many messages stay queued. The pilot caps at `AI_EMAIL_DAILY_COST_LIMIT_USD` (5 USD): at `AI_EMAIL_COST_ALERT_RATIO` (80 %) it records an alert and at 100 % it pauses model calls until the UTC day resets, keeping the queue. Every inference stores its estimated cost in `ai_inferences.cost_usd`, next to provider, model, tokens, latency and status. The pipeline only calls the model for senders in `AI_EMAIL_BANK_SENDER_DOMAINS`, and sends it only the sender (254 characters), the subject (300) and an excerpt of the body (2 500): the head of the sanitized text plus the lines that carry an amount, a date, a reference or the last four digits. `packages/intelligence/src/email/email-model-input.ts` owns those ceilings and `AI_EMAIL_MAX_CONTENT_CHARS`, `AI_EMAIL_MAX_SUBJECT_CHARS` and `AI_EMAIL_MAX_SENDER_CHARS` can only ask for less; the inventory per task is in [datos-enviados-al-modelo.md](../datos-enviados-al-modelo.md#inventario-por-tarea). Each provider keeps its own per-minute counter (`ai_provider_minutes`) shared by every replica and task: the email batch waits for the next minute before reaching 80 % of `AI_PROVIDER_RPM_GROQ` (24 calls) or `AI_PROVIDER_RPM_OPENROUTER` (16), while interactive tasks fail fast instead of blocking behind the queue. `GET /api/intelligence/email/usage?days=7` aggregates calls, tokens, cost, remaining caps and the breakdown by day, hour, bank and message type for the web usage view. `caps.daily.usedTokens` is the UTC day's real total, the same rows that make the day's table row, and `caps.globalCost.scope` is `ALL_USERS`: the daily cost cap belongs to the whole pilot, not to one account.

When a limit runs out in the middle of an import the batch stops there instead of failing the run: the message being classified returns from `CLASSIFYING` to `QUEUED`, the messages that were not reached keep `INGESTED` or `QUEUED`, and none of them is marked as processed: they stay in the pending classification count. Each scheduled sync re-reads the pending backlog (`countPendingForUser`) and retakes it, so nothing is lost: the attempt stays `scheduled` while the backlog remains and the `classifying` progress keeps `totalEstimate` and `processedThisRun`. The initial budget of a connection covers a first import of up to `AI_EMAIL_INITIAL_BUDGET` model classifications, so a one-time load of a few hundred messages no longer waits behind the 100-per-day limit: it advances through that initial budget across the scheduled sync runs, each one capped by `AI_EMAIL_CLASSIFICATION_BUDGET_MINUTES`; deterministic classifications of fixed bank formats never consume it, because they do not call the model. The initial budget is consumed once per connection and never refills, while the daily token and cost limits allow calls again after the UTC day resets. An exhausted budget also leaves an `IN_APP` notice with how many messages stay queued, and the usage endpoint reports the remaining initial budget (#395).

`GET /api/intelligence/messages/:messageId` exposes classification rows with route, labels, confidence, decision path, knowledge used, provider and model, alongside append-only provenance observations. The list and the detail also publish the last classification's `classificationProvider` and `classificationModel`, `null` when the message has no classification or none recorded a model ([#657](https://github.com/jarvinc3/personal-os-back/issues/657)). Each read is scoped to the authenticated user. The web detail panel shows each proposed route and its inference provenance; it states no financial movement is created.

The email-import contract adds `accountNumberLast4`, `CARD_PAYMENT`, `suggestedTransactionDate` with `suggestedTransactionDateSource: EMAIL_HEADER`, and `reverseOfEmailMessageId`. The classifier emits them: the schema and prompt include the hints, and the pipeline fills the suggested date from the message header outside the model while `transactionDate` stays absent when the email does not state it. The Finance consumer still does not use the suggestion or the reversal chain. Finance owns the contract: [email-import.md](../../finance/contracts/email-import.md). Issues: [#334](https://github.com/jarvinc3/personal-os-back/issues/334), [#335](https://github.com/jarvinc3/personal-os-back/issues/335), [#337](https://github.com/jarvinc3/personal-os-back/issues/337) and [#336](https://github.com/jarvinc3/personal-os-back/issues/336).

Verificar un correo o un lote de revisión reclasifica además los correos ya clasificados de la misma plantilla: mismo `fromAddress` y misma huella `templateFingerprint`, en `PROCESSED` o `REVIEW_REQUIRED`, sin verificación humana y fuera de HOLDOUT. Una huella nula no se generaliza: la verificación de un correo sin plantilla no toca otros correos. La etiqueta verificada aporta solo la estructura (relevancia, tipo, rutas y `transaction.kind`); el monto, la moneda y la cuenta salen de la clasificación propia de cada correo. Sin esos datos la señal llega a Finance y queda en revisión, nunca se inventa un movimiento. La pasada no llama al modelo, registra `decisionPath: KNOWLEDGE`, `knowledgeUsed` con las claves compartidas y un run `ANALYZE_ONLY` con la versión del proyector. Reejecutarla reemplaza las filas de clasificación del correo y conserva una sola señal `FINANCE.*` por mensaje, así que Finance no duplica el movimiento. El límite por pasada es de 5000 correos y el resto queda para la siguiente verificación. Si la pasada falla, su run queda `FAILED` con el código seguro y la fecha de cierre; el reintento crea un run nuevo y conserva el anterior para auditoría.

Repetir la misma verificación con el mismo veredicto, etiquetas y nota no agrega otra fila append-only: reutiliza la última idéntica y vuelve a intentar la reclasificación. Si la reclasificación falla, la petición responde error después de guardar la verificación; el reintento es seguro, libera los correos que quedaron en `CLASSIFYING` y no duplica evidencia.

Los avisos de depósito de nómina de Popular (`popularenlinea.com`, plantillas v1 y v2) no traen el monto ni la moneda en el texto (#431). En los 20 avisos de DEV, incluidos los 3 que quedaron en `AMOUNT_MISSING` en el piloto del 20 nov, el cuerpo saneado, el canónico, el snippet y el HTML crudo no contienen ninguna cifra con forma de monto: los únicos números son los últimos 4 del carnet, los de la cuenta y el teléfono del banco. La clasificación deja la transacción sin `amount` y el import queda en revisión con `AMOUNT_MISSING`, y con `CURRENCY_MISSING` cuando tampoco hay moneda; el valor no se estima ni se toma de otro correo. Los ejemplos saneados están en `packages/finance/test/fixtures/bank-emails/popular/` con `expected.amount: null`. Ver el informe del piloto en #384.

## Propuestas de productos detectados (#368)

El proceso de propuestas lee mensajes y señales ya persistidos; no inicia OAuth,
no sincroniza Gmail, no reclasifica con IA y no escribe productos durante el
descubrimiento. `POST /api/intelligence/email/product-proposals/discover`
revisa hasta 200 señales en `ROUTED` de remitentes cuyo dominio coincide con el
`emailDomains` del catálogo global de instituciones (`fin_institution_catalog`,
#755; los subdominios se aceptan donde la entrada lo permite y BHD solo acepta
`bhd.com.do` exacto) y de dominios con un indicador bancario en el nombre
registrable, cuyo preview de Finance muestra un bloqueo de destino. Primero
consulta los dominios del catálogo; los candidatos genéricos se validan en
memoria por dominio registrable y se escanean en lotes acotados (hasta 1000
filas), así un remitente no bancario con el indicador solo en un subdominio no
consume el límite de 200 ni desplaza a los bancarios. La institución candidata
sale de la entrada del catálogo (nombre corto, tipo de API, dominio de sitio y
país); ya no hay una lista de bancos conocidos en el código. Para BHD reconoce solo etiquetas
explícitas de tarjeta y la cuenta propia que indica la clase: `Producto origen`
en `TRANSFER_OUT` y en `CARD_PAYMENT`, y en `TRANSFER_IN` el `Producto destino`
o la etiqueta `Producto :` de la transferencia recibida. El número del producto
son los cuatro dígitos finales del token completo: un IBAN enmascarado como
`DO26BCBH000000000XXXXXXX0016` da `0016`, no `0000`. Ese número se confirma
contra `accountNumberLast4` de la señal; si no coincide, no hay propuesta ni
evidencia, y la evidencia guarda la etiqueta y el lado que aportaron el número.
La contraparte, el ordenante y el banco de origen nunca se proponen. Un destino no registrado no se adivina como
tarjeta ni como cuenta. Identificar el lado o el tipo con ambigüedad no produce
propuesta.

Para otros bancos, empezando por Banco Popular, la detección parte de lo que ya
extrajo la clasificación en el payload de la señal (`last4` de la tarjeta,
`accountNumberLast4` de la cuenta, `movementClass`, `currency` y `merchant`) y
del dominio y texto del correo. Un retiro o consumo con tarjeta propone la
`CARD` `DEBIT` con su red si aparece en el texto y, si el correo trae la cuenta
asociada, también esa `ACCOUNT`; una tarjeta de crédito se propone como `CARD`
`CREDIT`; una transferencia o nómina propone la `ACCOUNT` del titular. La
institución lleva el nombre corto, el dominio de sitio del catálogo y el país
de su entrada. Los alias y subdominios se normalizan al dominio canónico del
catálogo para que la institución y la clave de deduplicación sean estables
(Qik: `qik.do` desde `qik.do` y `qik.com.do`, incluido `mail.qik.com.do`; APAP:
`apap.com.do`, incluido `statements.apap.com.do`; Banco Santa Cruz: `bsc.com.do`
desde `bsc.com.do`, `santacruz.com.do` y `bancosantacruz.com.do`).
El nombre de la tarjeta se toma de la etiqueta del correo sin las muletillas de
la plantilla (`de Crédito`, `titular-`): APAP propone «Visa Gold Sirena APAP» y
Banco Santa Cruz «Clásica».
Un dominio no listado con un indicador bancario en el nombre registrable
(`banco`, `bank`, `banca`, `cooper` o `financ`) propone la institución derivada
del dominio, por ejemplo `banco-ejemplo.com.do` → «Banco Ejemplo». Los
remitentes no bancarios, los avisos de estado de cuenta y el marketing no
generan propuestas. Si no hay últimos 4 confiables de tarjeta ni de cuenta, no
hay propuesta ni evidencia. Los dominios por defecto de remitentes que llegan a
la IA incluyen `apap.com.do`, `bsc.com.do` y `santacruz.com.do`, entre otros.

`GET /api/intelligence/email/product-proposals` lista las propuestas con
asunto, dominio, fecha e indicio mínimo de cada correo de origen. La evidencia
no incluye cuerpos ni números completos. Cada propuesta trae
`matchedInstitutionId` (o `matchedInstitutionIds` cuando hay varias
instituciones compatibles) y `matchedProductId` (o `matchedProductIds` cuando
hay varios productos). La institución se compara con la misma regla con la que
Finance la reutiliza (dominio o nombre normalizado) y un producto compatible es
uno activo, del tipo de la propuesta y con los mismos últimos 4. Con
`matchedProductId` la web ofrece vincular el producto existente en lugar de
crear uno. `PATCH .../:proposalId` deja de usarse desde la web y se mantiene por
compatibilidad.

`POST /api/intelligence/email/product-proposals/:proposalId/approve` acepta
`{ productId }` y es el único paso que aprueba. Con `productId` valida que el
producto sea del usuario, esté activo, sea del tipo de la propuesta y no
pertenezca a Efectivo; vincula sin crear nada, deja `approvedProductId`, guarda
los últimos 4 finales del producto si el usuario los cambió en el formulario
nativo y reevalúa las señales. Repetirlo con el mismo producto es idempotente y
con otro responde 409. Sin cuerpo conserva el comportamiento anterior: crea o
reutiliza el producto desde el borrador (`duplicate: true` si ya existía) y
nunca duplica una institución compatible. `POST .../:proposalId/discard`
descarta una propuesta pendiente. Aprobar y descartar responden igual ante el
mismo id: 404 si la propuesta no existe o es de otra cuenta, y 409 solo si
existe y ya no está pendiente (aprobada, descartada o aprobándose), porque es
un conflicto de estado. Las rutas responden 404 en producción, y las
herramientas del agente que las cubren responden `CAPABILITY_UNAVAILABLE` en
producción (#717). Cada propuesta se deduplica por usuario, institución, tipo de
producto y últimos cuatro, y la evidencia por mensaje es única. El agente puede
listar, editar, aprobar y descartar propuestas con las herramientas
`ai_product_proposal_*`; aprobar sin producto registra dos pasos con el mismo
`group_id` (Inteligencia y Finanzas) y siempre pide confirmación. Las lecturas
de correo del agente solo devuelven los campos mínimos y el texto del correo
viaja delimitado como dato (#627).

Cuando Finance deja un aporte o retiro de fondo en revisión con `TRANSFER_FUND_ACCOUNT_NOT_FOUND`, el descubrimiento propone una cuenta `INVESTMENT` sin número (`lastFour: null`) bajo la institución del fondo, reconocida por los aliases del catálogo o por una institución de inversión del dueño. Aprobarla crea o reutiliza la institución y la cuenta; la señal se reevalúa y la transferencia se importa una sola vez si ya hay una única cuenta de inversión compatible.

La detección también corre sola al terminar de procesar un correo: el
`AiSignalRouter`, compartido por el worker de BullMQ y el replay, la dispara
después de registrar el resultado de Finance cuando la señal quedó en
`REVIEW_REQUIRED`. Trabaja solo el mensaje de esa señal (`messageIds`), es
idempotente por la deduplicación y la evidencia única por mensaje, y un fallo
se registra como advertencia sin afectar el routing ni el sync. Aprobar una
propuesta reevalúa las señales de su evidencia sin volver a disparar el
descubrimiento, así que no hay ciclos.

El descubrimiento no crea una propuesta cuando ya existe un producto activo
compatible con los mismos últimos 4: lo cuenta en `alreadyExists` o en
`ambiguous` si hay varios. Un producto archivado no cuenta como existente y la
propuesta se puede volver a detectar. Si ya había una propuesta PENDING para ese
producto, la evidencia nueva se le sigue sumando y el listado la marca con
`matchedProductId` para vincularla. Una propuesta descartada no se vuelve a crear
ni recibe evidencia nueva.

Una cuenta requiere tipo y últimos cuatro antes de aprobar. El número completo
es opcional: si se proporciona se cifra con `DATA_ENCRYPTION_KEY` y el API solo
expone si existe y sus últimos cuatro. Puede añadirse, reemplazarse o borrarse
después con `PATCH /api/finance/accounts/:id`. Tras aprobar, Finance vuelve a
evaluar las señales en revisión asociadas a los correos de evidencia; la clave
de importación de la señal mantiene idempotente la creación del movimiento.

Configure `AI_GMAIL_CLIENT_ID`, `AI_GMAIL_CLIENT_SECRET`, `AI_GMAIL_REDIRECT_URI`, and the dedicated 32-character `AI_GMAIL_TOKEN_ENCRYPTION_KEY` in DEV. Set `AI_DEV_ADMIN_EMAIL` to seed the development administrator. This configuration is not applied to production as part of AI-2.
