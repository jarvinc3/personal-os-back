# Intelligence — HTTP

Auth: JWT de Supabase (`Authorization: Bearer <token>`). Envelope `{ data, meta }`; `meta` es `{ timestamp, path, requestId? }`. Fechas ISO 8601. Error estándar: `{ statusCode, error, message, code?, details?, requestId, timestamp, path }`. Las rutas de administración se autorizan con el rol guardado en `user_roles`; sin fila, el rol es `USER`.

`GET /api/intelligence/admin/roles` lista a los usuarios con su rol y `PATCH /api/intelligence/admin/roles/:userId` lo cambia. Degradar al único `ADMIN` responde 409 `Debe permanecer al menos un ADMIN`: la comprobación y la escritura corren en una transacción que bloquea las filas `ADMIN` (`SELECT … FOR UPDATE`), así que dos degradaciones simultáneas se serializan, una se aplica y la otra responde 409 en vez de dejar la cuenta sin administración. Un usuario sin fila en `user_roles` recibe el rol nuevo sin conflicto.

Las rutas antiguas de chat (`/api/ai/providers`, `/api/ai/chat`, `/api/ai/sessions`) fueron retiradas. Las conversaciones vigentes están en [Conversaciones](#conversaciones-ai-9).

AI-3 (JWT):

| Método | Path                                                                                                                                                                                              | Notas                                                                                                                                                                                                     |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/intelligence/dataset`                                                                                                                                                                       | Conteos `TRAIN`, `VALIDATION`, `HOLDOUT` de `EMAIL_V1`, filtrados por cuenta. Solo lectura; sin fila devuelve `id: ""`, nombre `EMAIL_V1` y conteos en cero                                               |
| GET    | `/api/intelligence/review-queue?partition=...&status=...&semanticType=...&route=...&confidenceMin=...&confidenceMax=...&fromAddress=...&subject=...&dateFrom=...&dateTo=...&order=...&cursor=...` | Cola paginada por cursor con filtros combinables; cada item trae clasificación y última verificación                                                                                                      |
| POST   | `/api/intelligence/messages/:messageId/verifications`                                                                                                                                             | `CONFIRMED`, `CORRECTED` o `REJECTED`; guarda secuencia y marca HOLDOUT como verdad de referencia                                                                                                         |
| GET    | `/api/intelligence/runs`                                                                                                                                                                          | Runs del usuario con configuración, versiones y watermarks de evidencia                                                                                                                                   |
| POST   | `/api/intelligence/runs/evaluate`                                                                                                                                                                 | Crea un run `EVALUATE` sobre la membresía HOLDOUT congelada; calcula métricas por correo sin escribir observaciones ni conocimiento                                                                       |
| POST   | `/api/intelligence/runs/compare`                                                                                                                                                                  | `{ "firstRunId": "…", "secondRunId": "…" }`; declara comparables solo runs completos con dataset, watermark, versiones y configuración iguales                                                            |
| POST   | `/api/intelligence/email/reset`                                                                                                                                                                   | Requiere `{ "confirmed": true }`; vacía el corpus de correo y derivados del usuario, conserva OAuth; 409 `GMAIL_NOT_CONNECTED` o `GMAIL_SYNC_IN_PROGRESS`                                                 |
| POST   | `/api/intelligence/email/sync-bhd`                                                                                                                                                                | Solo fuera de producción; sync Gmail acotada a BHD, con ventana y tope; devuelve `found`, `imported`, `skipped` y `nextPageToken`                                                                         |
| GET    | `/api/intelligence/email/usage?days=7`                                                                                                                                                            | Llamadas, tokens y costo por día, hora, banco y tipo; restante de cada tope. `days` de 1 a 30. El tope diario de tokens cuenta todos los del día UTC y el costo global es del piloto (`scope: ALL_USERS`) |
| GET    | `/api/intelligence/review-groups?order=IMPACT&page=1&pageSize=20`                                                                                                                                 | Grupos por impacto: pendientes, remitente nuevo y confianza media ascendente                                                                                                                              |
| POST   | `/api/intelligence/review-groups/verifications`                                                                                                                                                   | Aplica `CONFIRMED` o `CORRECTED` a los pendientes del grupo; `REJECTED` responde 400                                                                                                                      |
| POST   | `/api/intelligence/messages/verifications/batch`                                                                                                                                                  | Verifica atómicamente de 1 a 20 correos seleccionados                                                                                                                                                     |

`GET /api/intelligence/review-queue` acepta estos parámetros. Todos se combinan entre sí y con la paginación, siempre dentro de la cuenta autenticada.

Los runs `EVALUATE` guardan la cantidad y huella SHA-256 de los IDs HOLDOUT congelados junto con los watermarks y versiones. Métricas: `transactionRecall`, `precision`, `deterministicCoverage`, `modelFallbackRate`, `unknownRate`, `truePositive`, `falsePositive` y `falseNegative`. La comparación devuelve deltas solo cuando ambos runs son comparables; repetir la evaluación crea otro run y conserva los anteriores.

| Parámetro                        | Valores                                         | Notas                                                                                      |
| -------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `partition`                      | `TRAIN`, `VALIDATION`, `HOLDOUT`                | Partición del dataset                                                                      |
| `status`                         | `PENDING`, `CONFIRMED`, `CORRECTED`, `REJECTED` | Uno o varios separados por coma o repetidos; sin el parámetro solo se devuelven pendientes |
| `fromAddress`                    | dirección completa                              | Comparación exacta sin distinguir mayúsculas                                               |
| `subject`                        | texto                                           | Se devuelven los asuntos que lo contienen, sin distinguir mayúsculas                       |
| `dateFrom`, `dateTo`             | `AAAA-MM-DD`                                    | Días completos en la zona de `users.timezone`; `dateTo` incluye ese día                    |
| `order`                          | `OLDEST`, `NEWEST`, `IMPACT`                    | Fecha recibida o impacto; por defecto `OLDEST` y el ID desempata                           |
| `cursor`                         | valor opaco de la página anterior               | Reenviar los mismos filtros y el mismo orden                                               |
| `uncertain`                      | `true`                                          | Predicción bajo el umbral personal o sin predicción; HOLDOUT conserva `0.7`                |
| `semanticType`                   | `SEMANTIC_TYPES`                                | Tipo de la última clasificación                                                            |
| `route`                          | `SEMANTIC_ROUTES`                               | Ruta de clasificación                                                                      |
| `confidenceMin`, `confidenceMax` | número entre `0` y `1`                          | Límites inclusivos; el mínimo no puede superar el máximo                                   |

El estado de un correo es el de su última verificación; sin verificación es `PENDING`. Un pendiente exige además una clasificación que aún requiera revisión: los correos en `PROCESSED` salen de la cola y de los conteos sin recibir verificación. Esa exclusión afecta solo al estado `PENDING`; con estados combinados, el historial `CORRECTED` o `REJECTED` de mensajes `PROCESSED` se conserva. Con estados verificados, cada item incluye `verification` con el veredicto, las etiquetas guardadas, la nota y la fecha; en pendientes vale `null`. Los conteos por partición cuentan solo pendientes (sin verificación y fuera de `PROCESSED`) y aplican remitente, asunto y fechas; el filtro de partición y el orden no los cambian. Un estado, orden o partición fuera de lista, una fecha que no sea `AAAA-MM-DD` válida o un rango invertido responden 400.

```json
{
  "items": [
    {
      "id": "b3c1...",
      "receivedAt": "2026-10-25T12:00:00.000Z",
      "fromAddress": "notifications@github.com",
      "fromDomain": "github.com",
      "subject": "Nueva actividad en tu cuenta",
      "contentFingerprint": "a1b2...",
      "processingStatus": "INGESTED",
      "partition": "TRAIN",
      "status": "CORRECTED",
      "verification": {
        "verdict": "CORRECTED",
        "labels": {
          "relevance": true,
          "semanticType": "TECH_NOTIFICATION",
          "routes": []
        },
        "notes": "No es un cobro",
        "createdAt": "2026-10-25T12:30:00.000Z"
      }
    }
  ],
  "counts": { "TRAIN": 410, "VALIDATION": 40, "HOLDOUT": 41, "all": 491 },
  "hasMore": true,
  "nextCursor": "eyJrZXk..."
}
```

`GET /api/intelligence/review-groups` pagina por página (`page` desde 1, `pageSize` hasta 100) y devuelve solo grupos con al menos un pendiente. `order=IMPACT` es el único orden y el predeterminado: más pendientes, remitente sin conocimiento `EMAIL_SENDER` estable del usuario, menor confianza media de los pendientes y desempate por remitente/plantilla. Un grupo con `templateFingerprint` nulo reúne los correos de ese remitente sin huella. `sampleMessageIds[i]` es el correo de `sampleSubjects[i]`; un asunto repetido no duplica la muestra y conserva el primer id.

```json
{
  "items": [
    {
      "fromAddress": "notifications@github.com",
      "templateFingerprint": "5c1e...",
      "total": 526,
      "pending": 526,
      "pendingHoldout": 52,
      "sampleSubjects": [
        "Revisión de seguridad de <n>",
        "Nueva actividad en tu cuenta",
        "Aviso de inicio de sesión"
      ],
      "sampleMessageIds": ["b3c1...", "6f2a...", "9d4e..."]
    }
  ],
  "page": 1,
  "pageSize": 20,
  "totalGroups": 12,
  "hasMore": true
}
```

`POST /api/intelligence/review-groups/verifications` recibe la identidad del grupo y las mismas etiquetas que la verificación individual. `OTHER` exige nota y `FIN_TRANSACTION` exige `transaction.kind`. La verificación individual también acepta `movementClass` (con `CARD_PAYMENT`), `accountNumberLast4`, la fecha sugerida con su procedencia y las referencias del original de un reverso; la fecha sugerida y su procedencia van juntas o no van.

```json
{
  "verdict": "CONFIRMED",
  "fromAddress": "notifications@github.com",
  "templateFingerprint": "5c1e...",
  "relevance": true,
  "semanticType": "TECH_NOTIFICATION",
  "routes": []
}
```

```json
{
  "verified": 91,
  "holdoutExcluded": 9,
  "alreadyVerified": 0,
  "requeued": 12
}
```

`verified` son las filas nuevas, una por correo pendiente fuera de HOLDOUT. `holdoutExcluded` son los pendientes HOLDOUT que quedan para revisión individual. `alreadyVerified` son los correos del grupo que ya tenían verificación. `requeued` son los correos ya clasificados de la misma plantilla (mismo remitente y misma huella) que se reclasificaron con la etiqueta verificada, sin verificación humana y fuera de HOLDOUT. Una huella nula no se generaliza. Repetir la petición devuelve `verified: 0` y vuelve a contar los correos que se reclasifican. Un `semanticType`, `routes` o `verdict` fuera de lista responde 400 sin registrar nada, y un grupo de otra cuenta responde 404.

`POST /api/intelligence/messages/:messageId/verifications` devuelve la verificación creada y añade `requeued` con el mismo criterio, tomando como alcance los correos de la misma plantilla del mensaje verificado. Repetir la misma petición (mismo veredicto, etiquetas y nota) reutiliza la última verificación idéntica, no agrega otra fila y reintenta la reclasificación. Si la reclasificación falla, responde 500 después de guardar la verificación; el reintento es seguro.

`POST /api/intelligence/messages/verifications/batch` recibe de 1 a 20 `messageIds` únicos, un veredicto y las etiquetas de la verificación individual. Valida que todos los mensajes pertenezcan a la cuenta antes de escribir y agrega una fila append-only por mensaje en una transacción; una selección con un correo ajeno responde 404 sin escrituras. HOLDOUT explícito queda como `isGroundTruth=true`. Un reintento idéntico no agrega filas y se cuenta en `alreadyVerified`; otra etiqueta crea una nueva secuencia. Después se reclasifica una vez cada plantilla distinta seleccionada con huella no nula; esa reclasificación queda fuera de la transacción y el reintento vuelve a intentarla.

La configuración por usuario se guarda en `PATCH /api/users/me/modules/:slug` con el slug `ai`, dentro de `config.email`: `reviewConfidenceThreshold` acepta un número de `0` a `1` (predeterminado `0.7`) y `acceptVerifiedSenders` un booleano (predeterminado `false`). Afecta clasificación y filtro `uncertain` fuera de HOLDOUT; HOLDOUT mantiene `0.7` y no adopta el autoaceptado por remitente.

`GET /api/intelligence/messages/:messageId` incluye `provenance.observations` y `provenance.verifications` en orden de secuencia.

`GET /api/intelligence/messages` y el detalle publican `classificationProvider` y `classificationModel`: el proveedor y el modelo de la última clasificación del correo. Un correo sin clasificación, o clasificado sin modelo registrado, los devuelve en `null`; no se rellenan con un valor supuesto. Cada clasificación por ruta sigue publicando su propio `provider` y `model` en `classifications` ([#657](https://github.com/jarvinc3/personal-os-back/issues/657)).

## AI-4: Knowledge

Todas las rutas requieren JWT. `data` es el objeto o array indicado; `meta` es el envelope común. No hay paginación: ninguna ruta de Knowledge acepta `cursor`, `limit` ni `page`, y un query string enviado se ignora. El explorador, la cola y la exportación devuelven todas las filas que cumplen su filtro, sin recortes por página.

| Método | Ruta                                                     | Rol                      | Request                 | HTTP | `data` en éxito                                             |
| ------ | -------------------------------------------------------- | ------------------------ | ----------------------- | ---- | ----------------------------------------------------------- |
| GET    | `/api/intelligence/knowledge`                            | USER, CONTRIBUTOR, ADMIN | —                       | 200  | `KnowledgeExplorer`                                         |
| GET    | `/api/intelligence/knowledge/admin/queue`                | ADMIN                    | —                       | 200  | `KnowledgeItem[]`                                           |
| POST   | `/api/intelligence/knowledge/admin/rebuild`              | ADMIN                    | sin body                | 201  | `KnowledgeRebuild`                                          |
| POST   | `/api/intelligence/knowledge/admin/:knowledgeId/promote` | ADMIN                    | sin body                | 201  | `KnowledgeItem` GLOBAL en `STABLE`; 404/409                 |
| POST   | `/api/intelligence/knowledge/admin/:knowledgeId/revert`  | ADMIN                    | sin body                | 201  | `KnowledgeItem` GLOBAL en `BLOCKED`; 404 si el id no existe |
| GET    | `/api/intelligence/knowledge/me/export`                  | USER, CONTRIBUTOR, ADMIN | —                       | 200  | `KnowledgeExport` (JSON)                                    |
| DELETE | `/api/intelligence/knowledge/me`                         | USER, CONTRIBUTOR, ADMIN | `{ "confirmed": true }` | 200  | `KnowledgeDeletion`                                         |

### `KnowledgeExplorer`

```json
{
  "personal": ["KnowledgeItem"],
  "global": ["KnowledgeItem"]
}
```

`personal` son las filas `USER` del usuario autenticado, que pueden estar en `OBSERVED` o `STABLE`. `global` solo devuelve filas `GLOBAL` en `STABLE`; `REVIEW_REQUIRED` y `BLOCKED` no se exponen al usuario general. Ambas listas ordenan por `knowledgeType` y después por `knowledgeKey`. La cola ADMIN devuelve todos los estados `GLOBAL` y ordena por estado (orden del enum) y después por `updatedAt` descendente.

### `KnowledgeItem`

| Campo                | Tipo                                                                                             | Notas                                                                                                                                                                    |
| -------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `id`                 | string                                                                                           | UUID estable entre rebuilds mientras exista la misma clave.                                                                                                              |
| `scope`              | `USER` \| `GLOBAL`                                                                               |                                                                                                                                                                          |
| `userId`             | string \| null                                                                                   | Solo en `USER`; `GLOBAL` siempre `null`.                                                                                                                                 |
| `knowledgeType`      | `EMAIL_SENDER` \| `EMAIL_DOMAIN` \| `EMAIL_TEMPLATE` \| `ENTITY` \| `RELATION` \| `USER_MAPPING` | AI-4 solo genera los tres `EMAIL_*`; los otros valores existen en el enum de base de datos.                                                                              |
| `knowledgeKey`       | string                                                                                           | `EMAIL_SENDER`: dirección sin nombre ni `+alias`. `EMAIL_DOMAIN`: dominio registrable. `EMAIL_TEMPLATE`: `dominio\|asunto` normalizado con `<n>`, `<fecha>` y `<monto>`. |
| `state`              | `OBSERVED` \| `STABLE` \| `REVIEW_REQUIRED` \| `BLOCKED`                                         | `OBSERVED` es una observación automática sin verificación humana y solo aparece en `USER`.                                                                               |
| `payload`            | `{ label: KnowledgeLabel }`                                                                      | Ver abajo. `GLOBAL` solo lleva estructura; nunca montos, last4, comercio ni referencia.                                                                                  |
| `messagesSeen`       | number                                                                                           | Mensajes que alimentaron la fila (votos vigentes u observaciones).                                                                                                       |
| `rejectedMessages`   | number                                                                                           | Mensajes rechazados para esa clave; no crean conocimiento.                                                                                                               |
| `distinctUsers`      | number                                                                                           | Colaboradores distintos que votaron la clave en `GLOBAL`; `0` en `USER`.                                                                                                 |
| `humanVerifiedCount` | number                                                                                           | Votos humanos vigentes que alimentaron la fila; `0` en `OBSERVED`.                                                                                                       |
| `promotedBy`         | `AUTO` \| `CONTRIBUTOR` \| `ADMIN` \| null                                                       | El enum admite los tres valores; AI-4 solo escribe `AUTO` en `GLOBAL` `STABLE` y `null` en el resto.                                                                     |
| `projectorVersion`   | string                                                                                           | Constante del proyector.                                                                                                                                                 |
| `policyVersion`      | string                                                                                           | Constante de la política de promoción.                                                                                                                                   |
| `normalizerVersion`  | string                                                                                           | Versión del normalizador de claves.                                                                                                                                      |
| `sanitizerVersion`   | string                                                                                           | Versión del saneador GLOBAL.                                                                                                                                             |
| `firstSeenAt`        | string (ISO 8601)                                                                                |                                                                                                                                                                          |
| `lastSeenAt`         | string (ISO 8601)                                                                                |                                                                                                                                                                          |
| `updatedAt`          | string (ISO 8601)                                                                                |                                                                                                                                                                          |

### `KnowledgeLabel`

| Campo                                        | Tipo                                                                                                                                                                                                                        | USER | GLOBAL |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- | ------ |
| `relevance`                                  | boolean                                                                                                                                                                                                                     | sí   | sí     |
| `semanticType`                               | `FIN_TRANSACTION`, `PURCHASE_RECEIPT`, `SUBSCRIPTION_BILLING`, `FIN_STATEMENT_NOTICE`, `FIN_ACCOUNT_NOTICE`, `SECURITY_OTP`, `SECURITY_ALERT`, `TECH_NOTIFICATION`, `JOB`, `CALENDAR_EVENT`, `MARKETING`, `SOCIAL`, `OTHER` | sí   | sí     |
| `routes`                                     | array de `FINANCE`, `SUBSCRIPTIONS`, `CALENDAR`, `SECURITY`                                                                                                                                                                 | sí   | sí     |
| `transaction`                                | object; en GLOBAL solo conserva `kind`                                                                                                                                                                                      | sí   | sí     |
| `transaction.kind`                           | `TRANSACTION`, `PENDING`, `NOT_TRANSACTION`                                                                                                                                                                                 | sí   | sí     |
| `transaction.amount`                         | number positivo                                                                                                                                                                                                             | sí   | no     |
| `transaction.currency`                       | string ISO 4217 de 3 letras                                                                                                                                                                                                 | sí   | no     |
| `transaction.transactionDate`                | string ISO 8601                                                                                                                                                                                                             | sí   | no     |
| `transaction.direction`                      | `DEBIT`, `CREDIT`, `TRANSFER`                                                                                                                                                                                               | sí   | no     |
| `transaction.merchant`                       | string                                                                                                                                                                                                                      | sí   | no     |
| `transaction.bankReference`                  | string                                                                                                                                                                                                                      | sí   | no     |
| `transaction.last4`                          | string de 4 dígitos                                                                                                                                                                                                         | sí   | no     |
| `transaction.accountNumberLast4`             | string de 4 dígitos de la cuenta propia; no es la tarjeta                                                                                                                                                                   | sí   | no     |
| `transaction.movementClass`                  | `PURCHASE`, `INCOME`, `PAYROLL`, `ATM_WITHDRAWAL`, `TRANSFER_OUT`, `TRANSFER_IN`, `CARD_PAYMENT`, `FEE`, `REFUND`, `OTHER`                                                                                                  | sí   | no     |
| `transaction.suggestedTransactionDate`       | string ISO 8601; solo sugerencia, no fecha de operación                                                                                                                                                                     | sí   | no     |
| `transaction.suggestedTransactionDateSource` | `EMAIL_HEADER`; va junto con la fecha sugerida                                                                                                                                                                              | sí   | no     |
| `transaction.reverseOfBankReference`         | string; referencia del movimiento original de un reverso                                                                                                                                                                    | sí   | no     |
| `transaction.reverseOfEmailMessageId`        | string; id del correo original de un reverso                                                                                                                                                                                | sí   | no     |

### `KnowledgeRebuild`

`POST /api/intelligence/knowledge/admin/rebuild` lee los watermarks y todas las filas de evidencia dentro de una sola transacción PostgreSQL `REPEATABLE READ`, borra la proyección y la vuelve a crear. Después registra un `AiAnalysisRun` con `configuration.snapshot = "REPEATABLE_READ"`.

```json
{
  "runId": "uuid",
  "observationSequence": "42",
  "verificationSequence": "42",
  "consentRevision": "7",
  "items": 11
}
```

`observationSequence`, `verificationSequence` y `consentRevision` son `BigInt` y se serializan como strings decimales. `items` es la cantidad de filas proyectadas más las filas `GLOBAL` retenidas sin evidencia.

### `KnowledgeRevert`

`POST /api/intelligence/knowledge/admin/:knowledgeId/revert` no lleva body. Registra una verificación `KNOWLEDGE` con veredicto `REJECTED` y rol `ADMIN`, bloquea solo esa clave y devuelve la fila `GLOBAL` con `state: "BLOCKED"` y `promotedBy: null`. No ejecuta el rebuild completo; el siguiente rebuild conserva la decisión. Responde 404 si el id no existe o no es de alcance `GLOBAL`.

`POST /api/intelligence/knowledge/admin/:knowledgeId/promote` no lleva body. Solo acepta una fila `GLOBAL` en `REVIEW_REQUIRED`; registra una verificación `KNOWLEDGE` con veredicto `CONFIRMED` y rol `ADMIN`, reconstruye la proyección y devuelve la fila con `state: "STABLE"` y `promotedBy: "ADMIN"`. Responde 404 si el id no existe o no es `GLOBAL`, y 409 si la fila ya no está en revisión.

### `KnowledgeExport`

`GET /api/intelligence/knowledge/me/export` devuelve en `data` un JSON con los datos de la cuenta. Las secuencias `BigInt` van como strings decimales; las fechas, en ISO 8601.

| Campo           | Contenido                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `exportedAt`    | string ISO 8601                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `connection`    | `null` o `{ id, provider, emailAddress, isActive, initialSyncCompletedAt, lastSyncedAt, createdAt }`                                                                                                                                                                                                                                                                                                                                    |
| `messages`      | Correos propios: `id`, `userId`, `connectionId`, `providerMessageId`, `providerThreadId`, `receivedAt`, `fromAddress`, `fromDomain`, `subject`, `contentFingerprint`, `templateFingerprint`, `processingStatus`, `createdAt`, `updatedAt`, `classificationProvider`, `classificationModel` y `content` (`messageId`, `rawBody`, `sanitizedBody`, `canonicalBody`, `snippet`, `retentionExpiresAt`). Los cuerpos ya purgados son `null`. |
| `datasetItems`  | `{ id, datasetId, userId, sourceType, sourceId, partition, createdAt }`                                                                                                                                                                                                                                                                                                                                                                 |
| `runs`          | `id`, `userId`, `datasetId`, `mode`, `status`, `observationSequence`, `verificationSequence`, `consentRevision`, `reproductionStatus`, `missingEvidence`, `projectorVersion`, `policyVersion`, `pipelineVersion`, `detectorVersion`, `promptVersion`, `schemaVersion`, `configuration`, `metrics`, `error`, `startedAt`, `completedAt`, `createdAt`; las tres secuencias van como strings.                                              |
| `observations`  | `sequence` (string), `runId`, `userId`, `knowledgeType`, `knowledgeKey`, `proposedScope`, `sourceType`, `sourceId`, `inferenceId`, `payload`, `contributorTombstone`, `tombstoneEligible`, `normalizerVersion`, `derivedFromKnowledgeIds`, `weight`, `createdAt`                                                                                                                                                                        |
| `verifications` | `sequence` (string), `userId`, `verifierRole`, `targetType`, `targetId`, `verdict`, `correctedPayload`, `notes`, `structuralKeys`, `structuralPayload`, `contributorTombstone`, `tombstoneEligible`, `normalizerVersion`, `isGroundTruth`, `createdAt`                                                                                                                                                                                  |
| `knowledge`     | Filas `USER` propias (`KnowledgeItem`)                                                                                                                                                                                                                                                                                                                                                                                                  |
| `consent`       | `sequence` (string), `userId`, `contributorTombstone`, `contributeToGlobalKnowledge`, `reason`, `createdAt`                                                                                                                                                                                                                                                                                                                             |
| `settings`      | `null` o `{ userId, contributeToGlobalKnowledge, contributionConsentAt, createdAt, updatedAt }`                                                                                                                                                                                                                                                                                                                                         |
| `inferences`    | `id`, `userId`, `task`, `sourceType`, `sourceId`, `provider`, `model`, `promptVersion`, `schemaVersion`, `inputFingerprint`, `fingerprintVersion`, `status`, `errorCode`, `fallbackCount`, `latencyMs`, `inputTokens`, `outputTokens`, `createdAt`, `expiresAt`                                                                                                                                                                         |

La exportación nunca incluye `accessTokenEncrypted` ni `refreshTokenEncrypted`. Tampoco incluye filas `GLOBAL` ni evidencia anonimizada, propia o de otros usuarios.

### `KnowledgeDeletion`

`DELETE /api/intelligence/knowledge/me` exige el body exacto `{ "confirmed": true }`: el campo `confirmed` debe ser el booleano `true`. Cualquier otro valor, un campo extra o la ausencia del body devuelve 400. El borrado es inmediato, sin periodo de gracia.

```json
{
  "deleted": true,
  "deletedMessages": 128,
  "detachedVerifications": 12,
  "detachedObservations": 40,
  "deletedConversations": 2
}
```

Qué hace en una sola operación:

- Borra los correos, los `datasetItems`, los runs y todas las inferencias del usuario.
- Borra su conocimiento `USER` y reconstruye `GLOBAL`.
- Anonimiza sus verificaciones y observaciones: quita `userId`, `targetId`/`sourceId`, payload y notas. Los eventos de consentimiento anteriores quedan anonimizados con la misma lápida.
- Conserva una lápida solo si el consentimiento estaba vigente al borrar y la clave es segura para `GLOBAL` (`EMAIL_DOMAIN` y plantillas del vocabulario permitido). La lápida lleva `contributorTombstone`, `normalizerVersion`, `structuralKeys` y `structuralPayload` estructurales.
- Revoca el consentimiento y escribe un `AiConsentEvent` con `reason: "USER_DELETED_AI_DATA"`. La revocación se registra después de anonimizar para no borrar la elegibilidad de la lápida.
- Elimina la conexión de Gmail y sus tokens OAuth. El reinicio de correo (`POST /api/intelligence/email/reset`) es la ruta que conserva la conexión.
- Elimina conversaciones del agente y mensajes relacionados. La exportación incluye esas conversaciones antes del borrado.

`deleted` siempre es `true`. `deletedMessages` cuenta los correos eliminados; `detachedVerifications` y `detachedObservations` son las filas anonimizadas, que no se borran físicamente.

### Errores

| HTTP | Cuándo                                                                                                         | `message`                                                  |
| ---- | -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| 400  | Body inválido o sin `confirmed: true` en `DELETE /me`                                                          | `Confirma el borrado de datos AI` o el error de validación |
| 401  | Sin JWT, JWT vencido o inválido                                                                                | `Authentication required`                                  |
| 403  | Rol insuficiente en `admin/queue`, `admin/rebuild`, `admin/:knowledgeId/promote` o `admin/:knowledgeId/revert` | `No tienes permisos para esta operación`                   |
| 404  | `admin/:knowledgeId/promote` o `revert` con un id inexistente o que no es `GLOBAL`                             | `Conocimiento GLOBAL no encontrado`                        |
| 409  | `admin/:knowledgeId/promote` sobre una fila que no está en `REVIEW_REQUIRED`                                   | `Solo se puede promover conocimiento GLOBAL en revisión`   |

### Efectos en endpoints existentes

- `GET /api/intelligence/runs` (array, máximo 50, más reciente primero) añade `consentRevision` (string), `reproductionStatus` (`COMPLETE` o `INCOMPLETE`) y `missingEvidence` (`{ observations, humanVerifications }`). Un run pasa a `INCOMPLETE` cuando se retiró evidencia que cubría su corte; no participa en comparaciones de evidencia equivalente.
- `POST /api/intelligence/email/reset` mantiene `{ "confirmed": true }` y responde `{ connected: true, deletedMessages }` cuando existe la conexión. Anonimiza verificaciones y observaciones antes de vaciar el corpus, conserva la conexión OAuth y reconstruye `GLOBAL`. Devuelve 409 `GMAIL_NOT_CONNECTED` sin conexión y 409 `GMAIL_SYNC_IN_PROGRESS` con un sync activo o esperando cuota.
- `POST /api/intelligence/email/sync-bhd` es una operación de piloto disponible solo fuera de producción. Recibe `{ dateFrom, dateTo, maxMessages?, pageToken? }`, consulta Gmail con `from:bhd.com.do after:… before:…` y un tope de 500 por página, e importa solo los mensajes BHD que aún no están en el corpus. Devuelve `{ connected, query, found, imported, skipped, nextPageToken, estimatedTotal }`; `imported` son los nuevos. No cambia el cursor del bootstrap ni el estado de la sync normal, no usa `/email/reset` y no existe en producción.

### Conexión de Gmail y fecha de importación (#382)

`POST /api/intelligence/email/connect` acepta un cuerpo opcional y devuelve `{ authorizationUrl }`:

| Campo          | Tipo                                    | Efecto                                                                                                                              |
| -------------- | --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `period`       | `TODAY`, `LAST_MONTH` o `LAST_3_MONTHS` | Fecha desde la que se importa. `TODAY` es la medianoche UTC; los otros restan meses de calendario (día ajustado al último del mes). |
| `senderFilter` | dominio, por ejemplo `bhd.com.do`       | Limita la importación a ese dominio y sus subdominios.                                                                              |

Sin cuerpo en una conexión nueva se conserva el comportamiento anterior: bootstrap desde `2026-01-01` UTC y sin filtro de remitente, para no romper a la web anterior a #421. En una reconexión, omitir `period` y `senderFilter` conserva los valores guardados; `senderFilter: null` borra el filtro y un período nuevo mueve la fecha de inicio hacia adelante.

La elección viaja en el `state` OAuth firmado y se guarda en la conexión (`import_start_at`, `sender_filter`). `GET /api/intelligence` los devuelve como `connection.importStartAt` y `connection.senderFilter`.

La sincronización los respeta en todas sus fases:

- Bootstrap: consulta Gmail con `after:` de la fecha guardada y `from:` del filtro.
- Recuperación: el `after` es el mayor entre `lastSyncedAt` menos la ventana y la fecha guardada; también lleva `from:`.
- Incremental: el historial de Gmail no acepta consulta, así que el corte y el remitente se aplican antes de guardar el correo; un mensaje anterior a la fecha o de otro remitente no se persiste.
- La sync acotada del piloto BHD cruza su ventana con la fecha guardada: nunca consulta ni descarga correo anterior a ese corte. Usa el dominio más específico entre `bhd.com.do` y el filtro guardado (por ejemplo `alerts.bhd.com.do`); si no se solapan, responde 400 sin consultar Gmail. Cuando la conexión tiene alcance, pre-filtra metadata antes del cuerpo. Si la ventana queda fuera del corte, devuelve todo en cero sin consultar Gmail.

Errores: 400 por un período o un filtro con formato inválido. En una reconexión, `senderFilter: null` borra el filtro guardado; omitirlo conserva el anterior. Cambiar el período en una reconexión no borra correo ya importado; solo cambia el corte hacia adelante.

# Señales de inteligencia (AI-7)

- `GET /api/intelligence/signals`: devuelve las últimas 50 señales del usuario autenticado, cada una con su evidencia.
- `GET /api/intelligence/signals/:signalId`: devuelve una señal propia con evidencia; responde `404` si no existe o pertenece a otro usuario.

La respuesta contiene `type`, `domain`, `status`, `sourceType`, `sourceId`, `payload`, `correlationKey`, `occurredAt`, `detectedAt`, `confidence` y `evidence`. Las señales de correo llevan el candidato clasificado como payload y un enlace a `EMAIL_CLASSIFICATION`; `payload.consumption` registra resultado, motivo, referencias del dominio y fecha de procesamiento. AI-11 crea el movimiento en Finance solo tras una señal válida, con importación idempotente; los candidatos ambiguos quedan en revisión. La evidencia no incluye el cuerpo del correo.

### Replay de señales atascadas (#728)

`POST /api/intelligence/admin/signals/replay` requiere rol `ADMIN` y responde 200 con el envelope común. El cuerpo es opcional; todos los campos son opcionales y se combinan entre sí:

| Campo       | Tipo                               | Default | Regla                                                                                                 |
| ----------- | ---------------------------------- | ------- | ----------------------------------------------------------------------------------------------------- |
| `dryRun`    | boolean                            | `true`  | Con `true` no escribe: cuenta eventos `ai.signal.routed` en `DEAD` y señales `ROUTED` recuperables.   |
| `userId`    | string                             | —       | Limita a las señales de ese usuario.                                                                  |
| `from`      | ISO 8601                           | —       | Primer instante UTC inclusivo de `detectedAt` de la señal.                                            |
| `to`        | ISO 8601                           | —       | Último instante UTC inclusivo de `detectedAt` de la señal. Un rango invertido responde 400.           |
| `limit`     | entero 1–100                       | `20`    | Señales por corrida en la selección por filtros. Se ignora si viene `signalIds`.                      |
| `signalIds` | array de strings, 1–100 ids únicos | —       | Lote explícito. Admite señales ya consumidas para informarlas como `DUPLICATE`; no puede venir vacío. |

La respuesta contiene `dryRun`, `filters` con los filtros normalizados (`from`, `to`, `limit`, `userId`, `signalIds`; `null` si no se enviaron), `counts` y `results`. `counts.events` son los eventos `DEAD` asociados a las señales seleccionadas; `counts.signals` es la cantidad de señales de la corrida (en `dryRun`, solo las recuperables `ROUTED`). `imported`, `duplicate`, `reviewRequired`, `skipped` y `errors` cuentan los resultados de la ejecución y quedan en cero en simulación. Cada item de `results` trae `signalId`, `userId`, `eventId` (el primer evento `DEAD` asociado o `null`), `status`, `outcome`, `reason`, `transactionId` y `error`.

```json
{
  "dryRun": false,
  "filters": {
    "userId": null,
    "from": null,
    "to": null,
    "limit": 20,
    "signalIds": null
  },
  "counts": {
    "events": 2,
    "signals": 2,
    "imported": 1,
    "duplicate": 1,
    "reviewRequired": 0,
    "skipped": 0,
    "errors": 0
  },
  "results": [
    {
      "signalId": "email-1",
      "userId": "user-1",
      "eventId": "ai.signal.routed:email-1",
      "status": "IMPORTED",
      "outcome": "APPLIED",
      "reason": null,
      "transactionId": "tx-1",
      "error": null
    }
  ]
}
```

`status` es `CANDIDATE` en `dryRun`, o `IMPORTED` (`APPLIED`), `DUPLICATE` (`ALREADY_APPLIED` o señal ya consumida), `REVIEW_REQUIRED`, `SKIPPED` (`REJECTED` o señal no ruteable) o `ERROR` (la señal se queda `ROUTED` y su evento `DEAD` sin cerrar). El replay no altera `ai_signal` a mano: usa `AiSignalRouter` y `recordConsumerOutcome`; cierra el evento `DEAD` como `COMPLETED` cuando la reentrega termina sin error. Un `userId` sin señales o un rango sin coincidencias devuelve conteos en cero. Un cuerpo inválido o un rango invertido responde 400; un usuario sin rol ADMIN responde 403.

# Conversaciones (AI-9)

Todas las rutas requieren JWT y operan con el `userId` autenticado. Una conversación ajena o inexistente responde 404. El chat no se corta por presupuesto: al 100 % (`state: exhausted`) sigue respondiendo lecturas y solo se detienen las escrituras, sin 429. El freno global de gasto de IA sí responde 429 con `code: AI_DAILY_COST_LIMIT_REACHED` y no llama al modelo; con `stream: true` y el flujo ya abierto, el mismo código llega como evento `error`.

| Método   | Ruta                                                       | Respuesta                                                                                                                                                                                                                                                                                              |
| -------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST`   | `/api/intelligence/conversations`                          | Acepta opcionalmente contexto de invocación (`route`, `view`/`sheet`, `entityRef` y `filters`) y crea `{ id, title, createdAt, updatedAt }`. Sin contexto mantiene compatibilidad.                                                                                                                     |
| `GET`    | `/api/intelligence/conversations`                          | Lista conversaciones propias por cursor, cada una con `messageCount`; devuelve `{ items, nextCursor, hasMore }`.                                                                                                                                                                                       |
| `GET`    | `/api/intelligence/conversations/latest?context=<sha256>`  | Devuelve `{ "conversation": null }` si no hay una conversación para la clave SHA-256, o `{ "conversation": <detalle> }` para la más reciente del usuario. Las conversaciones anteriores a `context_key` reciben la clave en lotes de 50 por consulta, sin cambiar su fecha de actualización.           |
| `GET`    | `/api/intelligence/conversations/usage`                    | Devuelve `{ usedPercent, remainingPercent, state, resetAt }` del presupuesto diario de IA del usuario. Sin importes en dinero ni conteo de mensajes.                                                                                                                                                   |
| `GET`    | `/api/intelligence/conversations/:conversationId`          | Devuelve título, fechas, contexto guardado y mensajes `user`/`assistant` en orden, cada uno con las `actions` propuestas en ese turno y su estado vigente, sus `toolCalls` redactadas y la `question` del turno con su estado. Oculta llamadas y resultados internos de herramientas.                  |
| `POST`   | `/api/intelligence/conversations/:conversationId/messages` | Acepta `content`, `clientMessageId` opcional, `stream` opcional, `answerToQuestionId` opcional y contexto opcional (`route`, `view`/`sheet`, `entityRef` y `filters`); persiste el mensaje/contexto y devuelve `{ conversationId, answer, provider, model, usage }` o un flujo SSE con `stream: true`. |
| `DELETE` | `/api/intelligence/conversations/:conversationId`          | Borra la conversación y sus mensajes en cascada; devuelve `{ deleted: true }`.                                                                                                                                                                                                                         |

`GET /intelligence/conversations` acepta `cursor` opcional y `limit` de 1 a 100 con 20 por defecto. El orden es por última actualización descendente con desempate por id. El cursor es opaco y guarda la posición de la última conversación de la tanda, así que una conversación nueva entre dos lecturas no repite ni salta filas: queda arriba y la página siguiente continúa donde terminó la anterior. La primera tanda no manda `cursor`; la última responde `hasMore: false` y `nextCursor: null`. Un cursor mal formado o un `limit` fuera de rango responde 400 sin consultar la base.

Con `stream: true` la misma ruta responde `text/event-stream` (200) y emite `start`, `status`, `tool_start`, `tool_end`, `question`, `chunk`, `reset`, `done` y `error`. `done` lleva `conversationId`, `answer`, `provider`, `model`, `usage`, `actions` y, si el turno pregunta, `question` con `id`, `prompt`, `field`, `kind`, `entityType?`, `options`, `allowFreeText` y `status: PENDING`. Un `reset` limpia el texto parcial cuando una herramienta cambia el rumbo de la respuesta. `error` lleva `code` (`TURN_TIMEOUT`, `PROVIDER_UNAVAILABLE`, `CONVERSATION_NOT_FOUND`, `QUESTION_UNAVAILABLE`, `INVALID_REQUEST`, `AI_DAILY_COST_LIMIT_REACHED` o `INTERNAL`) y un mensaje en español; el stream siempre cierra con `done` o con `error`, y manda comentarios `: keep-alive` cada 15 s que el cliente ignora. El uso diario se mide por costo del usuario en su día (`ai_inferences`), se expone en `usage` y reemplaza al tope de 50 mensajes; al 100 % el chat sigue respondiendo y solo se bloquean las escrituras, sin 429. El gasto de IA del día tiene un freno global de 5 USD: cada llamada al modelo del chat deja su costo en `ai_inferences` y suma a la misma fila diaria que el correo y las sugerencias de vista; al alcanzar el tope, el turno responde `AI_DAILY_COST_LIMIT_REACHED` y no llama al modelo. El `clientMessageId` es un UUID por turno: repetirlo con el mismo contenido reutiliza el mensaje del usuario y devuelve la respuesta guardada con sus `actions` y su `question` si ya existe; con otro contenido responde 409. Los mensajes internos de herramientas se guardan al cerrar el turno, no durante el flujo.

Preguntar el dato que falta: el agente usa la herramienta incorporada `ask_user` y el turno termina esperándolo, sin otra llamada al modelo. Con `kind: entity` las opciones las arma el back con los datos del usuario (cuentas, tarjetas, categorías e instituciones) y solo llevan `value` y `label`. La respuesta va en el mensaje siguiente con `answerToQuestionId` y el valor en `content`; una pregunta ajena o inexistente responde 404, una ya respondida o que quedó atrás en el hilo responde 409 con `code: QUESTION_UNAVAILABLE` en el stream, y un valor fuera de las opciones responde 400. Reglas en [chat.md](../capabilities/chat.md#preguntar-el-dato-que-falta-617).

Las dos rutas de escritura del agente declaran un tope de 60 s en la ruta y un plazo de turno de 45 s, porque un turno hace hasta cuatro rondas de herramientas. `POST /conversations` no llama al modelo: valida el contexto y crea la fila. Al agotarse el plazo del turno con `stream: true` llega un evento `error` con `code: TURN_TIMEOUT` y la respuesta cierra limpia; el turno sigue en segundo plano y, si termina, su respuesta queda guardada. Sin `stream`, la ruta responde 408. En ambos casos el mensaje del usuario ya está guardado: repetir su `clientMessageId` devuelve la respuesta con sus `actions` o retoma el turno.

El runtime ofrece herramientas `READ` y `WRITE`. `finance_monthly_summary` recibe `month` en formato `AAAA-MM` y devuelve ingresos, gastos, flujo neto y moneda base confirmados; `finance_budget_overview` devuelve los presupuestos del mes por categoría con gastado, tope vigente, porcentaje usado, umbral de alerta y sobregasto. Los montos son cadenas decimales con dos decimales. Una herramienta `WRITE` como `finance_budget_update_limit` solo registra una propuesta: el endpoint de mensaje devuelve `actions` con su política, estado, payload validado y `outcome`, y el cambio se aplica únicamente en `POST /intelligence/actions/:actionId/confirm`. Si Finance está desactivado, el runtime entrega un error de capacidad sanitizado al modelo y puede continuar la conversación.

`ai_conversations` y `ai_conversation_messages` son privados por usuario, tienen RLS habilitado y revocan acceso a `anon`, `authenticated` y `PUBLIC`. Los datos completos persisten hasta un borrado explícito del usuario o de la cuenta; no hay purga automática en AI-9. La exportación AI los incluye y la rama de borrado correspondiente es `ai.conversations`.

El resumen interno de conversación se guarda en `ai_conversations.summary`. Solo vuelve al contexto de esa conversación y nunca se proyecta a Knowledge.

# Informe de costo de IA (ADMIN)

| Método | Ruta                                                             | Rol   | Request                              | HTTP | `data` en éxito |
| ------ | ---------------------------------------------------------------- | ----- | ------------------------------------ | ---- | --------------- |
| GET    | `/api/intelligence/admin/ai-costs?from=AAAA-MM-DD&to=AAAA-MM-DD` | ADMIN | `from` y `to` obligatorios, días UTC | 200  | `AiCostReport`  |

El rango incluye los dos extremos y no puede terminar antes de la retención de 90 días de `ai_inferences`: si empieza antes y termina dentro, se recorta al primer día retenido y `range.truncated` queda en `true` con `range.requestedFrom`; si todo el rango quedó fuera, responde 400. Agrupa por usuario, por tarea y por conversación del chat. Cada grupo cuenta llamadas, fallidas, tokens de entrada y salida, costo conocido y llamadas sin costo; las llamadas sin `cost_usd` no suman al total. El total sale de la suma de las tareas. `averageDailyCostUsd` divide el costo conocido entre los días del rango y `averageDailyCostPerUserUsd` además entre los usuarios con llamadas. Respuesta completa y reglas en [cost-report.md](../capabilities/cost-report.md).

# Sugerencias por vista (#358)

Todas las rutas requieren JWT y operan con el `userId` autenticado. La vista se identifica por `route` más `view` o `sheet`, sin filtros ni entidad. La respuesta de la lista es `{ "suggestions": [...] }` y cada sugerencia trae `id`, `label`, `prompt`, `badge` opcional y `action` (`null` o la propuesta AI-10 con `id`, `actionType`, `targetModule`, `policy`, `status` y `payload`). En `/finance/planning` las sugerencias salen de los presupuestos reales y traen `badge` (`kind` `budget_usage` o `budget_limit`, `categoryName`, `percentUsed`, `limit` y `currency`) sin llamar al modelo; el chip `budget_limit` trae `action` con la propuesta `finance_budget_update_limit` en `PENDING` y el `budget_usage` la deja en `null`.

| Método   | Ruta                                                           | Respuesta                                                                                                                                                                                                                              |
| -------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`    | `/api/intelligence/view-suggestions?route=<ruta>&view=<vista>` | Sugerencias activas y no descartadas del usuario para esa vista. También acepta `sheet=<sheet>` en lugar de `view`. Si el modelo, el ritmo, el cupo o el presupuesto no están disponibles, devuelve `{ "suggestions": [] }` sin error. |
| `DELETE` | `/api/intelligence/view-suggestions/:suggestionId`             | Descarta la sugerencia propia de forma persistente y cancela su acción pendiente; devuelve `{ "dismissed": true }`. Responde 404 si la sugerencia es de otro usuario o no existe.                                                      |

El descarte es por usuario, vista y sugerencia: no oculta las sugerencias de otra vista ni afecta a otro usuario. El recurso no reutiliza `review-queue`, `knowledge` ni `signals`. Comportamiento y límites: [view-suggestions.md](../capabilities/view-suggestions.md).

`GET /view-suggestions` declara un tope de 30 s, porque genera con el modelo cuando la caché venció. A diferencia de una respuesta sin modelo o sin presupuesto, un tope agotado responde 408 y no la lista vacía.

# Acciones (AI-10)

| Método | Ruta                                          | Respuesta                                                                                                                           |
| ------ | --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/api/intelligence/actions`                   | Página de acciones propias (`cursor`, `limit`, `module`, `state`, `from`, `to`), con `groupId` por ítem, sin `payload` ni `result`. |
| `GET`  | `/api/intelligence/actions/:actionId`         | Una acción propia con su estado actual y su `groupId`; 404 si no existe o es de otra cuenta.                                        |
| `POST` | `/api/intelligence/actions/:actionId/confirm` | Reclama y ejecuta una acción `CONFIRM_REQUIRED`, o informa `ALREADY_CLAIMED` / `ALREADY_EXECUTED`.                                  |
| `POST` | `/api/intelligence/actions/:actionId/cancel`  | Cancela una acción propia `PENDING` con claim atómico.                                                                              |
| `POST` | `/api/intelligence/actions/:actionId/undo`    | Deshace una acción propia aplicada y dentro de la ventana; 409 con `details.reason` si no se puede.                                 |

El listado devuelve `{ items, nextCursor, hasMore }` con `title`, `origin`, `source`, `outcome` (`UNDONE` cuando ya se deshizo), `provider`, `model` y `undoable`; si no se puede deshacer, `undoBlockedCode` y `undoBlockedReason` en español. `provider` y `model` son la llamada que propuso la acción y vienen en `null` en las acciones anteriores al registro del modelo. `source` es la referencia mínima al correo (asunto, remitente, fecha y enlace) o `null`; si el correo ya no existe, los cuatro campos vienen en `null`. No publica `payload`, `result`, `conversationId` ni la versión: la lista va redactada. El detalle y las rutas de confirmar, cancelar y deshacer conservan `payload` y `result` para la tarjeta del chat, publican la misma `source` y también `provider` y `model`. Un deshacer imposible responde `409` con `code: ACTION_NOT_UNDOABLE`, el motivo en `message` y `details.reason` con el mismo código. Un doble deshacer responde `ALREADY_UNDONE` sin repetir el efecto. Filtros, estados y mapas en [actions.md](../capabilities/actions.md#historial-paginado-y-filtrable-628); la fuente del correo, en [actions.md](../capabilities/actions.md#fuente-del-correo-629); el modelo que propuso cada acción, en [actions.md](../capabilities/actions.md#modelo-que-propuso-la-acción-657).

Solo la decisión `AUTO_ALLOWED` ejecuta sin confirmación. `CONFIRM_REQUIRED` no muta hasta confirmación. `FORBIDDEN` se audita como `FAILED` y no invoca el dominio. El registry bloquea `WRITE` si no hay una acción propia en `RUNNING` y el hash del payload validado no coincide. Una mutación fallida conserva el código tipado en el resultado; no se reintenta con una confirmación posterior.

Las acciones se conservan completas 12 meses. Después, un trabajo diario deja solo el resumen (tipo, fecha, estado y resultado) y borra la carga, el después y las referencias que podían traer datos de correo; una acción de menos de 12 meses no cambia. Reglas en [retention.md](../capabilities/retention.md).
