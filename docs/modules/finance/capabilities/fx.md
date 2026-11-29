# Capacidad: FX

Adapter `exchangerate.host` + cache `FinExchangeRate` (par + **fecha exacta**).

La cotización de presentación (`getHistoricalRate`) usa solo la fecha exacta: si no hay tasa para hoy, `GET /api/finance/exchange-rates` devuelve `rate: null` y nunca inventa una fecha anterior. Así la comprobación de la clave del proveedor no se enmascara.

La conversión del ledger (`getLedgerRate`) usa la fecha exacta cuando existe. En fines de semana y feriados, o cuando el proveedor no publica esa fecha, busca la última publicación real hacia atrás: primero la caché de cada día y, si falta, el proveedor. No se queda con una caché más antigua que una publicación posterior y devuelve `rateDate` con la fecha realmente aplicada. Solo continúa ante una ausencia de publicación confirmada; un 401/403, cuota agotada, 4xx de parámetros o error de red detiene la búsqueda y se reporta como error del proveedor. El importe guarda `exchangeRateDate` en `aiMetadata`; la moneda base añade `baseExchangeRate` y `baseExchangeRateDate`. Los pagos de tarjeta y los retiros ATM guardan además `destinationExchangeRateDate` y `destinationBaseExchangeRateDate` para su segunda pata. La contraparte de un retiro ATM completada desde un gasto guarda la fecha y la tasa de su propia conversión en `exchangeRateDate` y `baseExchangeRateDate`.

Si el proveedor falla, el resultado conserva la causa: `PROVIDER_UNAUTHORIZED` (401/403), `PROVIDER_UNAVAILABLE` (red, 429 o 5xx), `API_KEY_MISSING`, `PROVIDER_ERROR` (respuesta inesperada) o `NO_EXACT_RATE` (no hay tasa exacta ni anterior). El ledger **de escritura** responde 503 para los fallos de proveedor o configuración y 400 solo cuando de verdad no hay tasa; nunca presenta un 401 como «No exact-date rate».

Las vistas (balance general, analítica y el resto de conversiones con `toBaseCurrencyOrNull`) no cierran con 503 cuando el proveedor falla. Tras un 429, un 5xx u otro `PROVIDER_UNAVAILABLE`, usan la última tasa guardada en `fin_exchange_rates` (`getLatestRateOnOrBefore`) y conservan su `rateDate`. Si no hay ninguna, la línea queda sin monto base y el snapshot pasa a `INCOMPLETE`, igual que una cuenta sin tasa.

Las lecturas exactas del mismo par y fecha que coinciden en el proceso comparten una sola llamada al proveedor (single-flight en el adaptador). Dentro de una petición, un fallo de proveedor ya observado para el día exacto no dispara una segunda llamada por el camino `ledger:`.

El importe base y el ledger usan `ResolveAmountsUseCase`; el detalle de la tasa usada viaja a `aiMetadata` de la transacción importada.

`GET /api/finance/currencies` lista soportadas.

`GET /api/finance/exchange-rates?base=DOP&quotes=USD,EUR` acepta hasta 20 monedas; un exceso responde 400. Cada par se cotiza una vez por petición, el endpoint tiene timeout propio de 15 s y devuelve la tasa de cada quote en `base` con fecha de **hoy UTC**; tasa ausente → `rate: null` (fail-open de display).

`POST /api/finance/base-currency` body `{ baseCurrency }` cambia la principal y recalcula en una transacción los `amountBaseCurrency` de las transacciones del usuario, el `amountLimit`/`amountSpent` de sus presupuestos y el config del módulo. Usa la última tasa publicada en o antes cuando el día no tiene cotización; si no hay tasa exacta ni anterior → 400 sin escribir nada; si el proveedor falla o la clave no está configurada → 503 con la causa real; mismo código → 200 no-op. Emite `module.config.updated`.

`ResolveUserBaseCurrencyUseCase` resuelve la base desde `user_modules.config.baseCurrency` (ISO-3) y cae al env `BASE_CURRENCY` si falta o es inválido. `ResolveAmountsUseCase` recibe la base explícita; los callers la resuelven una vez por request.

Env: `EXCHANGE_RATE_HOST_API_KEY`, `BASE_CURRENCY` (solo fallback).
