# Presupuesto diario de IA

Refs: back #616, #621 · web #656.

## Qué mide

Cada usuario tiene un presupuesto diario de **costo** de IA. El día se cuenta en
la zona de `users.timezone`, de medianoche a medianoche; sin zona se usa UTC. El
gasto sale de sumar `ai_inferences.cost_usd` del usuario en ese rango, así que
incluye el chat, la clasificación de correos, las sugerencias de vista y las
propuestas proactivas. El `cost_usd` lo calcula cada tarea con la tarifa de su
modelo; una llamada sin uso informado no suma.

El día y el monto los resuelve un único punto, `AiBudgetService.resolveAiBudget`.
Hoy devuelve el valor de `AI_DAILY_COST_BUDGET_USD`; un plan futuro lo reemplaza
sin tocar al freno, al endpoint ni al orquestador.

## Monto provisional

`AI_DAILY_COST_BUDGET_USD` no tiene un valor definitivo. El default del schema
es **1 USD por usuario y día**, provisional hasta que el owner fije el monto con
la medición de #621. Cambiarlo es solo configuración: no se toca código.

## Estados y porcentaje

| Uso                   | Estado      |
| --------------------- | ----------- |
| Menos de 80 %         | `normal`    |
| 80 % a menos de 100 % | `warning`   |
| 100 % o más           | `exhausted` |

El estado se decide con la proporción exacta gastada. El porcentaje se trunca
hacia abajo para no mostrar el umbral antes de que el estado lo alcance.
`usedPercent` y `remainingPercent` van de 0 a 100; `resetAt` es la medianoche
siguiente del perfil en ISO 8601. Nunca se exponen dólares, tokens ni cantidad
de mensajes.

## Freno de escrituras

El presupuesto no corta el chat. Al llegar a `exhausted`:

- Las herramientas de lectura siguen disponibles y el agente responde consultas.
- Las herramientas de escritura no se ofrecen; `request_write_tools` y
  `remember_user_data` tampoco. Si el modelo intenta una escritura de todos
  modos, el orquestador la bloquea antes de proponerla o ejecutarla y le devuelve
  `AI_BUDGET_EXHAUSTED` con una explicación en español.
- Una concesión de escrituras guardada en la conversación tampoco salta el
  freno: el turno vuelve a leer el presupuesto y deja solo lecturas.
- No se responde `429` por este motivo. El freno global de 5 USD del correo y las
  sugerencias de vista sigue aparte y conserva su propio 429
  (`AI_DAILY_COST_LIMIT_REACHED`).
- La clasificación lectura/escritura sale del `effect` declarado por cada
  capacidad. Las verificaciones, las memorias y la evaluación o comparación de
  corridas de la tanda 7 son `WRITE`: con el presupuesto agotado no se ofrecen
  ni se ejecutan; evaluar y comparar además siguen `ai.confirmBeforeActions`
  cuando el presupuesto alcanza.

El freno se consulta al abrir el turno y otra vez antes de cada escritura, por si
el turno cruza el 100 % a mitad de una ronda de herramientas. Un reintento con el
mismo `clientMessageId` reutiliza las filas de `ai_inferences`, así que el
porcentaje no sube dos veces.

## Contrato

`GET /api/intelligence/conversations/usage` (JWT) devuelve:

```json
{
  "usedPercent": 74,
  "remainingPercent": 26,
  "state": "normal",
  "resetAt": "2026-12-10T04:00:00.000Z"
}
```

El evento `done` del stream y la respuesta JSON del turno incluyen el mismo
objeto en `usage`, ya actualizado con el costo del turno.
