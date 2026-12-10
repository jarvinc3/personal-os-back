# Inferencia

## Contrato

Finance llama `INFERENCE_COMPLETION.infer` desde `@personal-os/contracts`; no
importa `packages/intelligence` ni SDK de proveedor. El gateway recibe mensajes,
tarea, versiones de prompt/esquema y un validador del dueño del dato. Añade el
JSON Schema a las instrucciones del modelo, extrae JSON, valida y solo devuelve
un valor tipado validado. Un error de proveedor, JSON o esquema permite probar
el respaldo una vez por solicitud. El chat del agente usa el mismo pool de
proveedores y comparte esta telemetría y el freno de gasto.

## Modelo por tarea

Cada tarea de IA tiene un proveedor principal y un proveedor de respaldo: uno
de Groq y otro de OpenRouter. El principal se configura con
`AI_PRIMARY_PROVIDER_<TAREA>` (`groq` u `openrouter`, default `groq`) y cada
proveedor tiene su modelo en `AI_MODEL_<PROVEEDOR>_<TAREA>`. Toda llamada usa
primero el principal; solo pasa al respaldo cuando el principal falla con un
error reintentable, está en enfriamiento por 429 o 402, el limitador de ritmo no
le da turno o no tiene clave configurada. Ya no hay round robin: una tarea no
alterna de modelo mientras el principal responde.

Las tareas con configuración propia son `AI_CHAT`, `AI_CHAT_SUMMARY`,
`VIEW_SUGGESTIONS`, `PROACTIVE_SUGGESTION` y `EMAIL_CLASSIFICATION`; esta última
cubre la clasificación y la extracción de datos del correo. Las tareas que no
tienen variables propias, como `finance.quick-entry` y
`finance.statement-extraction`, usan las variables `_DEFAULT`. Un valor vacío
usa el modelo por defecto documentado, un identificador con formato inválido
falla al arrancar con el nombre de la variable y un proveedor principal
desconocido también falla al arrancar. Si el principal no tiene clave, la tarea
arranca en el respaldo y se registra un aviso. Tabla completa en
[config.md](../../../infrastructure/config.md).

El chat guarda en el perfil un proveedor preferido (`ai.defaultProvider`).
Cuando está configurado y tiene clave, ese proveedor es el principal de la
conversación y el otro el respaldo; sin preferencia manda el principal de la
tarea. La preferencia no recupera la rotación: cada llamada mantiene el mismo
orden.

El modelo que se registra en `ai_inferences` es el que la tarea resolvió para el
proveedor que respondió, también en los fallos y en el chat. `fallback_count`
indica si esa llamada usó el respaldo (1) o el principal (0). La reserva previa
de costo toma el precio más alto de los modelos configurados para esa tarea, y
el costo real usa la tarifa del modelo que respondió.

## Consumidores vigentes

- `finance.quick-entry`: tarea `finance.quick-entry`, versión de prompt
  `quick-entry-v1` y esquema `quick-entry-extraction-v1`.
- `finance.statement-import`: tarea `finance.statement-extraction`, con `userId`
  e `importId` en `sourceId` como contexto correlacionable.

Finance mantiene las reglas financieras y transformaciones de sus esquemas. La
entrada no confiable del usuario o del estado de cuenta se considera contenido,
nunca instrucciones.

## Telemetría y privacidad

`ai_inferences` registra dueño, tarea, tipo/id de origen, proveedor/modelo,
versiones, resultado operativo, latencia, fallbacks, uso de tokens si el SDK lo
devuelve, huella HMAC con versión explícita, costo estimado en `cost_usd` y
vencimiento a 90 días. Los tokens suman el uso que informan los intentos de la inferencia, incluidos
los rechazados por validación; el costo es null si algún intento no lo informa. El costo usa la tarifa del modelo y, si el modelo no está en la
tabla de precios, el costo queda vacío y se avisa en el log: nunca se inventa una
tarifa. No guarda prompts, respuestas,
contenido de errores ni secuencias de tokens. La clave HMAC
deriva `DATA_ENCRYPTION_KEY` con el propósito versionado
`personal-os:ai-inference:fingerprint:v1`; rotar la clave de cifrado rota la
huella y no requiere conservar el texto original. Qué datos de correo recibe
el modelo en cada tarea y qué se guarda de la respuesta:
[datos-enviados-al-modelo.md](../datos-enviados-al-modelo.md).

Las escrituras de telemetría son best effort: un fallo se registra como warning
sanitizado y no descarta una inferencia válida. El cron diario elimina filas
vencidas. La telemetría vence 90 días después de crearse. El FK elimina las
filas al borrar al usuario; el usuario también puede vaciarlas con
`POST /api/users/me/data/wipe` y `{ "branches": ["ai.inferences"] }`, una de
las ramas que lista `GET /api/users/me/data/branches`.

Cada fallo de proveedor deja una línea de log con proveedor, modelo, estado
HTTP, si era reintentable, si se intentó el siguiente proveedor y una causa
resumida: `rate_limit`, `quota`, `auth`, `server`, `network` o `unknown`. El
mensaje del SDK se sanea y se trunca; nunca se registran claves, la cabecera
`Authorization` ni cuerpos del proveedor. La telemetría del fallo final conserva
el prefijo `PROVIDER_FAILURE` y añade `cause`, `status` y `retryable` al código;
no guarda el mensaje crudo.

## Chat del agente

Cada llamada al modelo del chat deja una fila en `ai_inferences` con
`task: AI_CHAT` y `sourceType: AI_CONVERSATION`; `sourceId` es el id de la
conversación. Un turno con dos llamadas deja dos filas. El resumen privado de
una conversación larga se mide aparte con `task: AI_CHAT_SUMMARY`. La fila
guarda proveedor, modelo, latencia, tokens y `cost_usd`; el costo solo se
calcula si el proveedor informó tokens de entrada y salida. En streaming se
leen del último fragmento. Sin uso informado, el costo queda en null: no se
inventa una estimación.

El costo del chat suma a `ai_email_daily_costs`, la misma fila del día UTC que
comparten el correo y las sugerencias de vista. El freno se consulta antes de
guardar el mensaje del turno y antes de cada llamada al modelo. Con 5 USD o más
en el día, el turno responde `429` con `code: AI_DAILY_COST_LIMIT_REACHED` y no
llama al modelo. Si el límite aparece con el flujo ya abierto, llega un evento
`error` y el flujo cierra limpio. El tope de mensajes del chat se reemplazó por
el presupuesto diario por usuario; ver [usage-budget.md](usage-budget.md).

La pareja `turnKey`/`callKey` hace idempotente la medición. `turnKey` es el
`clientMessageId` del turno, o el id de invocación si el cliente no lo envía;
`callKey` es el orden de la llamada dentro del turno y `summary:<mensajes>` en
el resumen. Un reintento con el mismo `clientMessageId` repite esas claves, así
que no crea filas ni cobros nuevos. La comprobación y la escritura van en una
transacción con un lock por huella, para que dos reintentos simultáneos en
réplicas distintas tampoco dupliquen.

Un fallo del proveedor deja una fila `FAILED` con `cost_usd` en null y
`errorCode` `PROVIDER_FAILURE`, o `CLIENT_ABORTED` si lo canceló el cliente. El
costo nunca se muestra al usuario; solo se registra.

## Diagnóstico local

Con al menos una clave de proveedor en `.env`, ejecutar `pnpm ai:diagnostic`.
Usa un prompt sintético, muestra tarea, proveedor, modelo, salida, latencia,
fallbacks y error, y no envía `userId`; por ello no crea telemetría.
Si falla, muestra el último proveedor/modelo intentado, número de intentos,
código normalizado y estado HTTP cuando está disponible. Nunca imprime el
mensaje crudo del SDK ni la clave.

Para probar un proveedor de forma aislada, pasar `groq` o `openrouter`, por
ejemplo `pnpm run ai:diagnostic -- --provider groq`.
