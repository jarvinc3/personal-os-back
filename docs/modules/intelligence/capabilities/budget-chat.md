# Chat de presupuestos: capacidades, acciones y contrato para la web

Capacidades de Finanzas del agente (AI-9 + AI-10) que sostienen la card
«Presupuesto Alimentación» y los badges de sugerencia del mockup del chat.
Este documento es la superficie que consume `personal-os-web`; el contrato HTTP
general vive en [http.md](../contracts/http.md).

Refs: web #407, #408, #409 · back #356, #357, #358, #421.

## Capacidades de dominio

| Capacidad                     | Efecto  | Política           | Qué hace                                                                                                       |
| ----------------------------- | ------- | ------------------ | -------------------------------------------------------------------------------------------------------------- |
| `finance_monthly_summary`     | `READ`  | —                  | Ingresos, gastos y flujo confirmados de un mes en la moneda base (ya existía).                                 |
| `finance_budget_overview`     | `READ`  | —                  | Presupuestos del mes por categoría: gastado, tope vigente, porcentaje usado y si está sobre el tope.           |
| `finance_budget_update_limit` | `WRITE` | `CONFIRM_REQUIRED` | Propone cambiar el tope de un presupuesto. No toca el dominio hasta que el usuario confirma la acción (AI-10). |

### `finance_budget_overview` (READ)

Argumentos:

```json
{ "month": "2026-12" }
```

`month` es opcional; sin él se usa el mes de la zona horaria del usuario.

Salida:

```json
{
  "month": "2026-12",
  "baseCurrency": "DOP",
  "budgets": [
    {
      "budgetId": "0f5a1b0c-3c9c-4c58-b0e6-9c4b1e2a7d10",
      "categoryName": "Alimentación",
      "currency": "DOP",
      "spentAmount": "7605.00",
      "limitAmount": "6500.00",
      "effectiveLimit": "6500.00",
      "percentUsed": 117,
      "isOverLimit": true,
      "alertThresholdPct": 80,
      "periodStart": "2026-12-01",
      "periodEnd": "2026-12-31"
    }
  ]
}
```

Reglas:

- Solo presupuestos propios del usuario autenticado.
- Montos como **string con dos decimales** (ADR-002); `percentUsed` es un número
  (razón, no dinero).
- `effectiveLimit` suma el arrastre (`carriedOver`); es el tope que el mockup
  muestra como «tope actual» y el que usa el badge `budget_limit`.
- `alertThresholdPct` es el umbral de alerta de ese presupuesto; define cuándo
  se propone una sugerencia `budget_usage`.
- `currency` es la moneda base del usuario: el presupuesto no guarda moneda y el
  gasto se calcula en moneda base.
- Sin presupuestos, `budgets: []` (no es un error).

### `finance_budget_update_limit` (WRITE, `CONFIRM_REQUIRED`)

Argumentos validados. El payload de la acción es exactamente este objeto, y su
SHA-256 (`argumentDigest`) queda vinculado a la propuesta:

```json
{
  "budgetId": "0f5a1b0c-3c9c-4c58-b0e6-9c4b1e2a7d10",
  "categoryName": "Alimentación",
  "currency": "DOP",
  "spentAmount": "7605.00",
  "currentLimit": "6500.00",
  "proposedLimit": "8000.00",
  "periodStart": "2026-12-01",
  "periodEnd": "2026-12-31",
  "reason": "Con 8000.00 quedarías en un 95 % y saldrías de la alerta. Puedes aplicarlo solo para diciembre."
}
```

| Campo           | Regla                                                                   |
| --------------- | ----------------------------------------------------------------------- |
| `budgetId`      | UUID del presupuesto del usuario.                                       |
| `categoryName`  | 1–80 caracteres. Es lo que titula la card.                              |
| `currency`      | ISO 4217 de 3 letras; debe ser la moneda base del usuario al confirmar. |
| `spentAmount`   | Monto con dos decimales; es el gasto del periodo al proponer.           |
| `currentLimit`  | Monto con dos decimales; tope vigente que muestra la card.              |
| `proposedLimit` | Monto con dos decimales, mayor que cero y distinto de `currentLimit`.   |
| `periodStart`   | Fecha del primer día del periodo del presupuesto (`AAAA-MM-DD`).        |
| `periodEnd`     | Fecha del último día del periodo (`AAAA-MM-DD`).                        |
| `reason`        | 1–160 caracteres, sin datos sensibles. Explica el cambio en una frase.  |

La card se arma enteramente con el payload: título «Presupuesto {categoryName}»,
subtítulo con el mes de `periodStart` y el estado del periodo, «Gastado» con
`spentAmount`, «Tope actual → nuevo» con `currentLimit` y `proposedLimit`, y la
nota con `reason`. La barra y el porcentaje proyectado los calcula la web con
`spentAmount / proposedLimit`; el back no envía datos derivados.

Al confirmar, el back vuelve a leer el presupuesto y **rechaza** el cambio con
un código tipado si no existe (`BUDGET_NOT_FOUND`), si la moneda no es la base
del usuario (`BUDGET_CURRENCY_MISMATCH`) o si el tope vigente ya no coincide con
`currentLimit` (`BUDGET_LIMIT_CHANGED`). En los tres casos la acción queda
`FAILED` con ese código en `result.error`; el dominio no se toca.

## Acciones en la respuesta del chat

El evento `done` del stream y el `POST` sin `stream` ya devolvían
`actions?: AiConversationActionDto[]`. Esa forma no cambia; se agregan valores.

```json
{
  "conversationId": "a3f1c0de-2b7f-4fd1-9c02-7b1f5a8c1e33",
  "answer": "Alimentación va en 7605.00 de 6500.00, un 117 %. Te propongo subir el tope a 8000.00.",
  "provider": "groq",
  "model": "llama-3.3-70b-versatile",
  "actions": [
    {
      "id": "a1b2c3d4-1111-4222-8333-444455556666",
      "actionType": "finance_budget_update_limit",
      "targetModule": "finance",
      "policy": "CONFIRM_REQUIRED",
      "status": "PENDING",
      "outcome": "PENDING_CONFIRMATION",
      "createdAt": "2026-12-02T21:57:12.000Z",
      "payload": {
        "budgetId": "0f5a1b0c-3c9c-4c58-b0e6-9c4b1e2a7d10",
        "categoryName": "Alimentación",
        "currency": "DOP",
        "spentAmount": "7605.00",
        "currentLimit": "6500.00",
        "proposedLimit": "8000.00",
        "periodStart": "2026-12-01",
        "periodEnd": "2026-12-31",
        "reason": "Con 8000.00 quedarías en un 95 % y saldrías de la alerta."
      },
      "result": null
    }
  ]
}
```

Estados y resultados que la card debe pintar:

| `status`    | `outcome`                                | Card                                                                        |
| ----------- | ---------------------------------------- | --------------------------------------------------------------------------- |
| `PENDING`   | `PENDING_CONFIRMATION`                   | Botón «Aplicar» activo y botón de descartar. Es el único estado accionable. |
| `RUNNING`   | `ALREADY_CLAIMED` (solo en la respuesta) | «Aplicando…», sin botón.                                                    |
| `SUCCESS`   | `EXECUTED` o `ALREADY_EXECUTED`          | «Aplicado» y el tope nuevo; el botón desaparece.                            |
| `FAILED`    | `FAILED`                                 | Error con `result.error` como código; el botón «Aplicar» ya no aplica.      |
| `CANCELLED` | `CANCELLED`                              | «Descartada», sin botón.                                                    |

Al releer el historial, `outcome` se deriva del estado guardado: `PENDING` →
`PENDING_CONFIRMATION`, `RUNNING` → `ALREADY_CLAIMED`, `SUCCESS` → `EXECUTED`,
`FAILED` → `FAILED`, `CANCELLED` → `CANCELLED`.

`result` es `null` mientras está pendiente; después es
`{ "ok": true, "data": { ... } }` o `{ "ok": false, "error": "CÓDIGO" }`.

### Acciones al recargar el historial

`GET /api/intelligence/conversations/:conversationId` agrega
`actions?: AiConversationActionDto[]` a los mensajes `assistant`. Cada acción se
adjunta al primer mensaje del asistente que se guardó después de crearla, así
que la card vuelve a su sitio con el estado vigente (`SUCCESS`, `FAILED`…) sin
otra consulta.

```json
{
  "id": "a3f1c0de-…",
  "title": "¿Cómo voy con el presupuesto de comida?",
  "context": { "route": "/finance/planning", "view": "planning" },
  "messages": [
    {
      "role": "user",
      "content": "¿Cómo voy con el presupuesto de comida?",
      "createdAt": "…"
    },
    {
      "role": "assistant",
      "content": "…",
      "createdAt": "…",
      "actions": [
        {
          "id": "a1b2c3d4-…",
          "actionType": "finance_budget_update_limit",
          "status": "SUCCESS",
          "outcome": "EXECUTED"
        }
      ]
    }
  ]
}
```

### Confirmar y cancelar

Siguen igual, sin cambios de forma:

- `POST /api/intelligence/actions/:actionId/confirm` → `{ outcome, action }`.
- `POST /api/intelligence/actions/:actionId/cancel` → `{ outcome, action }`.

Ambas son idempotentes y con compare-and-set: doble confirmación devuelve
`ALREADY_EXECUTED`; una confirmación simultánea devuelve `ALREADY_CLAIMED`. Un
usuario ajeno recibe 404.

## Sugerencias por vista con dato real

`GET /api/intelligence/view-suggestions?route=/finance/planning` (y la fila de
la página) devuelve, para Planificación, sugerencias construidas con los
presupuestos reales del usuario. La forma admitida suma un campo opcional
`badge`; `label` y `prompt` se mantienen para compatibilidad.

```json
{
  "suggestions": [
    {
      "id": "6c1e2f50-1111-4222-8333-444455556666",
      "label": "Alimentación 117%",
      "prompt": "¿Cómo voy con el presupuesto de Alimentación este mes?",
      "badge": {
        "kind": "budget_usage",
        "categoryName": "Alimentación",
        "percentUsed": 117,
        "limit": "6500.00",
        "currency": "DOP"
      },
      "action": null
    },
    {
      "id": "6c1e2f50-2222-4222-8333-444455556666",
      "label": "Tope de Alimentación",
      "prompt": "¿Qué puedo ajustar para no pasarme del tope de Alimentación?",
      "badge": {
        "kind": "budget_limit",
        "categoryName": "Alimentación",
        "percentUsed": 117,
        "limit": "6500.00",
        "currency": "DOP"
      },
      "action": {
        "id": "a1b2c3d4-1111-4222-8333-444455556666",
        "actionType": "finance_budget_update_limit",
        "targetModule": "finance",
        "policy": "CONFIRM_REQUIRED",
        "status": "PENDING",
        "payload": {
          "budgetId": "0f5a1b0c-3c9c-4c58-b0e6-9c4b1e2a7d10",
          "categoryName": "Alimentación",
          "currency": "DOP",
          "spentAmount": "7605.00",
          "currentLimit": "6500.00",
          "proposedLimit": "9507.00",
          "periodStart": "2026-12-01",
          "periodEnd": "2026-12-31",
          "reason": "Con 9507.00 quedarías en un 80% y saldrías de la alerta."
        }
      }
    }
  ]
}
```

| Campo         | Regla                                                                                                  |
| ------------- | ------------------------------------------------------------------------------------------------------ |
| `badge.kind`  | `budget_usage` (uso de la categoría) o `budget_limit` (tope vigente).                                  |
| `percentUsed` | Número con dos decimales como máximo (`117`, `117.5`).                                                 |
| `limit`       | Monto con dos decimales; la web lo pinta con `formatFinanceMoney`/`currencyGlyph` (`money.ts`).        |
| `badge`       | Ausente o `null` en las sugerencias que siguen generando el modelo (otras vistas).                     |
| `action`      | En `budget_limit`, la propuesta `finance_budget_update_limit` en `PENDING`; en `budget_usage`, `null`. |

Reglas de generación en Planificación:

1. Una sugerencia `budget_usage` por presupuesto con `percentUsed` mayor o igual
   al umbral de alerta (80 % por defecto, o el suyo) o sobre el tope, ordenadas
   de mayor a menor porcentaje.
2. La primera de ellas suma además una `budget_limit` con su **tope vigente**
   (no el propuesto), como en el mockup («Alimentación 117%» y «Tope RD$ 6,500»).
3. Máximo tres sugerencias (tope existente).
4. La clave de descarte es estable por categoría y tipo, no por etiqueta: el
   descarte sobrevive a que cambie el porcentaje o el tope. Si el presupuesto
   desaparece, la sugerencia desaparece; el descarte se conserva.
5. Sin presupuestos, `{ "suggestions": [] }` sin error. No se llama al modelo,
   así que no consume cupo ni costo.
6. El chip `budget_limit` propone el cambio de tope con `finance_budget_update_limit`;
   el chip `budget_usage` sigue con `action: null` y solo precarga su pregunta.

### Acción del chip del tope

El payload de `action` es exactamente el de `finance_budget_update_limit`
descrito arriba, así que la web pinta la misma card «Aplicar» del chat y la
confirma o cancela con las rutas de acciones vigentes. No hace falta esperar al
turno: la propuesta ya viene en el GET de sugerencias.

- `currentLimit` es el tope guardado (`limitAmount`), no el efectivo con arrastre
  del `badge.limit`; confirmar compara contra ese valor.
- `proposedLimit` deja el gasto actual en el umbral de alerta, redondeado hacia
  arriba a la unidad de moneda. Si la cifra no supera el tope guardado, o el
  umbral es 0, propone el siguiente múltiplo de 100 por encima del tope guardado.
- `reason` es una frase en español que dice en qué porcentaje quedaría el gasto
  con el tope nuevo.
- La propuesta se crea una vez al guardar la fila y no se recalcula en cada
  lectura. Si el gasto o el tope cambian después, confirmar falla con los códigos
  tipados ya listados y el dominio no se toca.
- Descartar la sugerencia, vencer su fila de 24 h o dejar de corresponder a un
  presupuesto en alerta cancela la propuesta pendiente.

## Clave de contexto de «última conversación»

Decisión 7 de Jarvin: la vista de una conversación es **ruta + vista/hoja +
entidad, sin filtros**. Cambiar el mes, una búsqueda o un orden ya no fragmenta
el historial.

Fórmula exacta (la misma en back y web):

1. Armar el objeto de vista con **solo** estas claves, omitiendo las que no
   existen:

```json
{
  "route": "/finance/planning",
  "view": "planning",
  "entityRef": {
    "type": "budget",
    "id": "0f5a1b0c-3c9c-4c58-b0e6-9c4b1e2a7d10"
  }
}
```

- `route`: la ruta, siempre con `/` inicial, tal como llega en el contexto.
- `view` **o** `sheet`, nunca los dos (si vienen los dos, se rechaza con 400).
- `entityRef`: `{ type, id }` con el tipo del contrato y el UUID en minúsculas.
- **`filters` no entra.** Cualquier otra clave tampoco.

2. Serializar en JSON **canónico**: las claves de cada objeto ordenadas por
   unidades de código (`<`), de forma recursiva; sin espacios
   (`JSON.stringify`); los `undefined` no se incluyen.

3. `context = sha256(UTF-8 del JSON canónico)` en hexadecimal minúsculas de 64
   caracteres. Ese es el valor de `GET /api/intelligence/conversations/latest?context=`.

Ejemplo de cadena canónica y su hash:

```text
{"route":"/finance/planning","view":"planning"}  →  9d832c85c2825db725c3fdc4e57acae1f8566cfec554b69adffbc30d230f4d71
```

(Sin espacios después de `:` ni de `,`. El orden alfabético de claves es
`entityRef` < `route` < `sheet` < `view`.)

El mismo ejemplo con entidad de la vista:

```text
{"entityRef":{"id":"0f5a1b0c-3c9c-4c58-b0e6-9c4b1e2a7d10","type":"budget"},"route":"/finance/planning","view":"planning"}
→  139106c6490bc4badd3e0d106ea12f1ead754e35a4cc2d3f73a9647de708b8ed
```

Los dos valores están fijados en una prueba del back
(`ai-invocation-context-key.spec.ts`), así que si la web calcula lo mismo la
conversación se retoma.

### Comportamiento al enviar desde otra vista

La conversación conserva la vista con la que nació:

- Al **crearla** (`POST /api/intelligence/conversations`) se guarda su contexto y su clave.
- Si la conversación **no tenía** contexto, el primer mensaje con contexto lo fija.
- Si **ya tenía** contexto, un mensaje enviado desde otra vista **no la
  re-clasifica**: el contexto guardado es el que ve el agente y el que responde
  a `latest`. Para hablar de otra vista, la web crea una conversación nueva de
  esa vista.
- Las conversaciones viejas guardadas con la fórmula anterior (que incluía
  filtros) conservan su clave y pueden no retomarse desde una vista con filtros;
  no hay migración destructiva. Al crear una conversación nueva ya se usa la
  clave nueva.

`GET /conversations/latest` sigue exigiendo la clave, así que la web debe
calcularla con esta fórmula antes de pedir la última conversación.

## Eventos y códigos de error del stream

`POST /api/intelligence/conversations/:conversationId/messages` con
`stream: true`.

| Evento       | Datos                                                                            | Cuándo                                                     |
| ------------ | -------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `start`      | `{ type, conversationId }`                                                       | Aceptado el turno.                                         |
| `status`     | `{ type, message }`                                                              | Progreso («Consultando tus datos…»).                       |
| `tool_start` | `{ type, callId, capabilityId, moduleSlug?, effect?, label }`                    | Una herramienta del agente empieza.                        |
| `tool_end`   | `{ type, callId, capabilityId, ok, label, summary, actionId? }`                  | La misma herramienta termina.                              |
| `question`   | `{ type, id, prompt, field, kind, entityType?, options, allowFreeText, status }` | El agente pide un dato: el turno termina esperándolo.      |
| `chunk`      | `{ type, content }`                                                              | Texto parcial acumulable.                                  |
| `reset`      | `{ type }`                                                                       | El texto mostrado ya no vale; descartarlo antes de seguir. |
| `done`       | `{ type, conversationId, answer, provider, model, usage, actions?, question? }`  | Turno terminado y guardado.                                |
| `error`      | `{ type, code, message }`                                                        | El turno no se pudo completar. `message` va en español.    |

El stream **siempre** cierra con `done` o con `error`: el back ya no corta el
socket sin evento. Si el turno termina y el orquestador no escribió `done`, el
controlador lo escribe con la respuesta guardada. Los comentarios SSE
`: keep-alive` que llegan entre eventos no llevan `data:` y se pueden ignorar (el
parser de la web ya los ignora).

Códigos de `error`:

| `code`                   | Significado                                                                       | ¿Reintentar?                                            |
| ------------------------ | --------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `TURN_TIMEOUT`           | Se agotó el plazo del turno (45 s). El mensaje del usuario quedó guardado.        | Sí, con el mismo `clientMessageId`.                     |
| `PROVIDER_UNAVAILABLE`   | Ningún proveedor de IA respondió (429, 402, enfriamiento, timeout del proveedor). | Sí, más tarde; es un fallo del proveedor, no del turno. |
| `CONVERSATION_NOT_FOUND` | La conversación no existe o no es del usuario.                                    | No.                                                     |
| `QUESTION_UNAVAILABLE`   | La pregunta ya se respondió, quedó atrás en el hilo o no es de esa conversación.  | No; escribir el dato en un mensaje nuevo.               |
| `INVALID_REQUEST`        | El `clientMessageId` ya se usó con otro contenido, o el mensaje no es válido.     | No; corregir el envío.                                  |
| `INTERNAL`               | Fallo inesperado. El detalle queda en el log.                                     | Sí.                                                     |

Un cuerpo o un `clientMessageId` inválidos se rechazan con el sobre HTTP
habitual (400) antes de abrir el stream. Cuando el stream ya abrió, todo fallo
del turno —incluida una conversación ajena o inexistente— llega como evento
`error`. La única excepción es un turno que agota los 45 s sin haber escrito ni
un evento: responde 408 con el sobre habitual, porque el socket nunca llegó a
abrirse.

El tope de la ruta sube por encima del plazo del turno para que el interceptor
general no corte un stream en curso: el plazo real lo administra el controlador
y se anuncia con `TURN_TIMEOUT`.
