# Observabilidad

## Sentry

Opt-in: sin `SENTRY_DSN` la SDK no se inicializa. `apps/api/src/instrument.ts` lee `process.env` directamente antes de que Nest lea el entorno. `beforeSend` y `beforeSendTransaction` pasan por `scrubSentryEvent` (`packages/core/src/observability/sentry-scrubber.ts`) para quitar datos sensibles. `AllExceptionsFilter` reporta los errores (`reportToSentry`).

Variables opcionales (`packages/config/src/env.schema.ts`): `SENTRY_DSN`, `SENTRY_TRACES_SAMPLE_RATE` (0–1, default 0.1), `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT`.

Source maps: `pnpm sentry:sourcemaps` (`scripts/sentry/upload-sourcemaps.mjs`) sube los de `dist` con `@sentry/cli` cuando existe `SENTRY_AUTH_TOKEN`; sin token no hace nada y el build no falla. `pnpm build` lo ejecuta al final.

## Logs

Pino (`nestjs-pino`) con `requestId` en el envelope. Fallos de workers Bull vía `@OnWorkerEvent('failed')`.

Cada petición deja una sola línea con su estado HTTP real. `LoggingInterceptor` registra las que responden (`HTTP request completed`, nivel `info`, con `durationMs`); `AllExceptionsFilter` registra las que fallan (`HTTP request failed`) porque también ve los rechazos de guards y middleware, que corren antes del interceptor. El nivel sigue al estado: 4xx salen como `warn` y sin stack; 5xx como `error` con stack y evento en Sentry. Cuando el interceptor llegó a arrancar la petición, la línea del fallo reutiliza su `durationMs`.

Los fallos de proveedores de IA registran una línea por intento con proveedor, modelo, estado HTTP, reintento, fallback y causa; el mensaje se sanea, se trunca y omite el cuerpo del proveedor.

## Alertas de ruteo de señales

`OutboxRelay` emite nivel `error` al pasar una fila a `DEAD`, con `eventName`, `eventId`, `aggregateId` (el id de la señal en `ai.signal.routed`), `userId`, `attempts` y `error`; los reintentos intermedios siguen en `warn`. `AiSignalStuckAlertScheduler` revisa cada cinco minutos las señales `ROUTED` sin `payload.consumption` más viejas que 15 minutos y emite `error` si superan 10 (constantes `STUCK_SIGNAL_MIN_AGE_MINUTES` y `STUCK_SIGNAL_ALERT_THRESHOLD` en `packages/intelligence/src/signals/ai-signal-stuck-alert.scheduler.ts`). El replay administrativo y su contrato están en [events-and-queues.md](./events-and-queues.md) y [signals.md](../modules/intelligence/capabilities/signals.md).
