# Informe de costo de IA

Refs: back #653 · #616, #621, #630.

## Qué mide

El informe lee `ai_inferences` en un rango de días UTC y agrupa las llamadas
por usuario, por tarea y por conversación del chat. Cada grupo muestra:

- llamadas y llamadas fallidas;
- tokens de entrada y de salida;
- costo conocido en USD, sumando solo `cost_usd`;
- llamadas sin costo, contadas aparte y nunca estimadas.

El total sale de la suma de las tareas, así que la suma de `byTask` siempre
coincide con `totals`. También publica el costo medio por día del rango y el
costo medio por día y por usuario con llamadas, que son los datos para fijar el
presupuesto diario.

No incluye prompts, respuestas ni contenido de correos: `ai_inferences` no los
guarda.

## Reglas

- Solo un usuario con rol `ADMIN` puede consultarlo. Sin ese rol responde 403.
- El costo usa únicamente `cost_usd`. Una llamada sin tokens informados o sin
  tarifa del modelo queda en `unknownCostCalls` y no suma.
- El rango no puede terminar antes de la retención de 90 días de
  `ai_inferences`. Si empieza antes pero termina dentro, se recorta al primer
  día retenido y la respuesta lo indica con `range.truncated` y
  `range.requestedFrom`. Si todo el rango quedó fuera, responde 400 con un
  mensaje que nombra la retención, en vez de devolver ceros que parezcan una
  medición.
- Un rango dentro de la retención sin llamadas devuelve totales en cero sin
  error.

## Rendimiento

Las tres agrupaciones filtran por `created_at` y comparten el índice
`ai_inferences_created_at_idx`, así que el informe no recorre la tabla entera
aunque la telemetría tenga meses de llamadas. `test/integration/ai-cost-report-index.integration-spec.ts`
revisa el plan de las tres consultas y los totales contra PostgreSQL.

## Contrato

`GET /api/intelligence/admin/ai-costs?from=AAAA-MM-DD&to=AAAA-MM-DD`

```json
{
  "range": {
    "from": "2026-11-01",
    "to": "2026-11-30",
    "requestedFrom": "2026-11-01",
    "days": 30,
    "retentionDays": 90,
    "truncated": false
  },
  "totals": {
    "calls": 4,
    "failedCalls": 1,
    "inputTokens": 1500,
    "outputTokens": 300,
    "costUsd": 0.0004,
    "unknownCostCalls": 1,
    "averageDailyCostUsd": 0.000013,
    "averageDailyCostPerUserUsd": 0.000007
  },
  "byUser": [
    {
      "userId": "user-1",
      "calls": 3,
      "failedCalls": 1,
      "inputTokens": 1000,
      "outputTokens": 200,
      "costUsd": 0.0003,
      "unknownCostCalls": 1,
      "averageDailyCostUsd": 0.00001
    }
  ],
  "byTask": [
    {
      "task": "AI_CHAT",
      "calls": 2,
      "failedCalls": 1,
      "inputTokens": 900,
      "outputTokens": 200,
      "costUsd": 0.00025,
      "unknownCostCalls": 0
    }
  ],
  "byConversation": [
    {
      "userId": "user-1",
      "conversationId": "conversation-1",
      "calls": 2,
      "failedCalls": 1,
      "inputTokens": 800,
      "outputTokens": 150,
      "costUsd": 0.0002,
      "unknownCostCalls": 0
    }
  ]
}
```

`byConversation` solo incluye filas con `source_type = AI_CONVERSATION` y
`source_id` no nulo. El día se cuenta en UTC y el rango incluye los dos extremos.
