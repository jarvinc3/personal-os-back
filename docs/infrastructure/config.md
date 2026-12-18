# Configuración

Fuente: [`packages/config/src/env.schema.ts`](../../packages/config/src/env.schema.ts). Validación al boot (Zod).

## Claves

| Variable                                                                                                    | Regla                                                                                                      |
| ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                                                              | Requerida                                                                                                  |
| `SUPABASE_URL`                                                                                              | URL                                                                                                        |
| `SUPABASE_SERVICE_ROLE_KEY`                                                                                 | Requerida                                                                                                  |
| `GROQ_API_KEY` / `OPENROUTER_API_KEY`                                                                       | Al menos una, salvo `NODE_ENV=test`                                                                        |
| `AI_MODEL_GROQ_*` / `AI_MODEL_OPENROUTER_*`                                                                 | Modelo de cada tarea, `proveedor/modelo`; un valor vacío usa el default documentado abajo                  |
| `AI_PRIMARY_PROVIDER_*`                                                                                     | Proveedor principal de cada tarea: `groq` u `openrouter`; un valor desconocido falla al arrancar           |
| `MAX_EMAIL_LLM_EXTRACTS` / `AI_DAILY_INSIGHT_QUOTA`                                                         | Enteros > 0; defaults 25 y 20 respectivamente                                                              |
| `AI_VIEW_SUGGESTION_DAILY_MODEL_BUDGET` / `AI_VIEW_SUGGESTION_TTL_MINUTES`                                  | Enteros > 0; defaults 100 generaciones por día y 30 minutos de caché                                       |
| `AI_EMAIL_DAILY_TOKEN_BUDGET` / `AI_EMAIL_INITIAL_BUDGET`                                                   | Enteros > 0; defaults 320 000 tokens por día y 500 clasificaciones iniciales                               |
| `AI_EMAIL_CLASSIFICATIONS_PER_MINUTE`                                                                       | Entero > 0; default 20 clasificaciones por minuto y usuario                                                |
| `AI_EMAIL_DAILY_COST_LIMIT_USD` / `AI_EMAIL_COST_ALERT_RATIO`                                               | Costo > 0 y proporción 0–1; defaults 5 USD y 0.8                                                           |
| `AI_EMAIL_MAX_CONTENT_CHARS` / `AI_EMAIL_MAX_SUBJECT_CHARS` / `AI_EMAIL_MAX_SENDER_CHARS`                   | Enteros > 0; defaults 2 500, 300 y 254                                                                     |
| `AI_EMAIL_SYNC_INTERVAL_MINUTES` / `AI_EMAIL_SYNC_STALL_MINUTES` / `AI_EMAIL_CLASSIFICATION_BUDGET_MINUTES` | Enteros > 0; defaults 10, 15 y 5 respectivamente                                                           |
| `AI_ACTION_UNDO_WINDOW_DAYS`                                                                                | Entero > 0; días para deshacer una acción reversible del agente; default 3                                 |
| `AI_DEV_ADMIN_EMAIL`                                                                                        | Email opcional; promueve esa cuenta a ADMIN solo en `development`                                          |
| `AI_GLOBAL_MIN_CONTRIBUTORS`                                                                                | Entero > 0 opcional; mínimo de contribuyentes para conocimiento GLOBAL automático (default dev 1, resto 3) |
| `AI_EMAIL_BANK_SENDER_DOMAINS`                                                                              | Dominios CSV con al menos uno; default la lista del piloto                                                 |
| `AI_DAILY_COST_BUDGET_USD`                                                                                  | Costo > 0; presupuesto diario de IA por usuario, default provisional 1 USD                                 |
| `AI_PROVIDER_RPM_GROQ` / `AI_PROVIDER_RPM_OPENROUTER`                                                       | Enteros > 0; RPM contratado por proveedor, defaults 30 y 20                                                |
| `AI_GMAIL_CLIENT_ID` / `AI_GMAIL_CLIENT_SECRET` / `AI_GMAIL_REDIRECT_URI`                                   | Opcionales; con cualquiera presente se exigen `AI_GMAIL_TOKEN_ENCRYPTION_KEY` y `OAUTH_STATE_SECRET`       |
| `LOGO_DEV_SECRET_KEY` / `LOGO_DEV_PUBLISHABLE_KEY`                                                          | Opcionales; búsqueda y descarga de logos; sin secreta la búsqueda devuelve `[]`                            |
| `AI_GMAIL_TOKEN_ENCRYPTION_KEY`                                                                             | ≥32; cifra tokens OAuth de Gmail; obligatoria con Gmail configurado                                        |
| `DATA_ENCRYPTION_KEY`                                                                                       | ≥32; cifra números de cuenta en reposo (distinta de `AI_GMAIL_TOKEN_ENCRYPTION_KEY`)                       |
| `OAUTH_STATE_SECRET`                                                                                        | ≥32; firma el state OAuth; obligatoria en production y con Gmail configurado                               |
| `NODE_ENV`                                                                                                  | `development` \| `production` \| `test` (default `development`)                                            |
| `PORT`                                                                                                      | Default **3100** en schema y `.env.example`                                                                |
| `CORS_ORIGIN`                                                                                               | URLs CSV                                                                                                   |
| `CORS_ORIGIN_PATTERNS`                                                                                      | Regex ancladas CSV (`^…$`) para previews de rama; solo fuera de production                                 |
| `PUBLIC_WEB_URL`                                                                                            | URL opcional; base de los links `/c/<token>`. Sin valor, primer origin de `CORS_ORIGIN`                    |
| `REDIS_URL`                                                                                                 | URL; **obligatoria en production**                                                                         |
| `REDIS_ENABLED`                                                                                             | true solo con `true`/`1`                                                                                   |
| `BULL_BOARD_USER` / `BULL_BOARD_PASSWORD`                                                                   | Ambas o ninguna                                                                                            |
| `DATABASE_SSL_REJECT_UNAUTHORIZED`                                                                          | `true`/`false`/`1`/`0` only; pool Nest/pg, no Prisma CLI                                                   |
| `DATABASE_SSL_CA`                                                                                           | PEM opcional                                                                                               |
| `API_PREFIX`                                                                                                | Default `api`                                                                                              |
| `SWAGGER_PATH`                                                                                              | Default `docs`                                                                                             |
| `BASE_CURRENCY`                                                                                             | ISO 3 letras, default `DOP`                                                                                |
| `EXCHANGE_RATE_HOST_API_KEY`                                                                                | Opcional                                                                                                   |
| `SENTRY_DSN` / `SENTRY_AUTH_TOKEN` / `SENTRY_ORG` / `SENTRY_PROJECT`                                        | Opcionales; sin `SENTRY_DSN` la SDK no se inicializa                                                       |
| `SENTRY_TRACES_SAMPLE_RATE`                                                                                 | 0..1, default 0.1                                                                                          |
| `EXPO_ACCESS_TOKEN`                                                                                         | Push Expo (cliente nativo; el web usa VAPID)                                                               |
| `FIREBASE_PROJECT_ID` / `FIREBASE_CLIENT_EMAIL` / `FIREBASE_PRIVATE_KEY`                                    | Opcionales; las tres juntas habilitan el push Android (FCM)                                                |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT`                                                  | Web Push                                                                                                   |
| `EMAIL_DELIVERY_ENABLED`                                                                                    | Default false; si true exige `RESEND_API_KEY` + `MAIL_FROM`                                                |
| `RESEND_API_KEY` / `MAIL_FROM`                                                                              | Condicionales                                                                                              |

**Auth:** JWT vía JWKS. No usar `SUPABASE_JWT_SECRET`.

**Modelo por tarea:** cada tarea tiene un proveedor principal y un modelo por proveedor; el respaldo es el otro proveedor. Toda llamada usa el principal y solo pasa al respaldo cuando el principal falla, está en enfriamiento por 429 o 402, el limitador de ritmo no le da turno o no tiene clave configurada. Ya no hay round robin: la misma tarea no alterna de modelo mientras el principal responde. `AI_PRIMARY_PROVIDER_<TAREA>` acepta `groq` u `openrouter` (default `groq`); un valor desconocido falla al arrancar con el nombre de la variable. Cada `AI_MODEL_<PROVEEDOR>_<TAREA>` es `proveedor/modelo`, se valida al arrancar y un valor vacío usa el default. Todas arrancan con el par de siempre, así que sin configurar nada el modelo de cada tarea es el mismo que antes.

| Variable                                   | Tarea                                                                               | Default |
| ------------------------------------------ | ----------------------------------------------------------------------------------- | ------- |
| `AI_PRIMARY_PROVIDER_CHAT`                 | Chat del agente (`AI_CHAT`)                                                         | `groq`  |
| `AI_PRIMARY_PROVIDER_CHAT_SUMMARY`         | Resumen de conversación (`AI_CHAT_SUMMARY`)                                         | `groq`  |
| `AI_PRIMARY_PROVIDER_VIEW_SUGGESTIONS`     | Sugerencias de vista (`VIEW_SUGGESTIONS`)                                           | `groq`  |
| `AI_PRIMARY_PROVIDER_PROACTIVE_SUGGESTION` | Propuestas proactivas (`PROACTIVE_SUGGESTION`)                                      | `groq`  |
| `AI_PRIMARY_PROVIDER_EMAIL_CLASSIFICATION` | Clasificación y extracción de correos (`EMAIL_CLASSIFICATION`)                      | `groq`  |
| `AI_PRIMARY_PROVIDER_DEFAULT`              | Tareas sin proveedor propio (`finance.quick-entry`, `finance.statement-extraction`) | `groq`  |

| Variable                                   | Tarea                                                                            | Default                      |
| ------------------------------------------ | -------------------------------------------------------------------------------- | ---------------------------- |
| `AI_MODEL_GROQ_CHAT`                       | Chat del agente (`AI_CHAT`)                                                      | `qwen/qwen3.8-27b`           |
| `AI_MODEL_OPENROUTER_CHAT`                 | Chat del agente (`AI_CHAT`)                                                      | `deepseek/deepseek-v4-flash` |
| `AI_MODEL_GROQ_CHAT_SUMMARY`               | Resumen de conversación (`AI_CHAT_SUMMARY`)                                      | `qwen/qwen3.8-27b`           |
| `AI_MODEL_OPENROUTER_CHAT_SUMMARY`         | Resumen de conversación (`AI_CHAT_SUMMARY`)                                      | `deepseek/deepseek-v4-flash` |
| `AI_MODEL_GROQ_VIEW_SUGGESTIONS`           | Sugerencias de vista (`VIEW_SUGGESTIONS`)                                        | `qwen/qwen3.8-27b`           |
| `AI_MODEL_OPENROUTER_VIEW_SUGGESTIONS`     | Sugerencias de vista (`VIEW_SUGGESTIONS`)                                        | `deepseek/deepseek-v4-flash` |
| `AI_MODEL_GROQ_PROACTIVE_SUGGESTION`       | Propuestas proactivas (`PROACTIVE_SUGGESTION`)                                   | `qwen/qwen3.8-27b`           |
| `AI_MODEL_OPENROUTER_PROACTIVE_SUGGESTION` | Propuestas proactivas (`PROACTIVE_SUGGESTION`)                                   | `deepseek/deepseek-v4-flash` |
| `AI_MODEL_GROQ_EMAIL_CLASSIFICATION`       | Clasificación y extracción de correos (`EMAIL_CLASSIFICATION`)                   | `qwen/qwen3.8-27b`           |
| `AI_MODEL_OPENROUTER_EMAIL_CLASSIFICATION` | Clasificación y extracción de correos (`EMAIL_CLASSIFICATION`)                   | `deepseek/deepseek-v4-flash` |
| `AI_MODEL_GROQ_DEFAULT`                    | Tareas sin modelo propio (`finance.quick-entry`, `finance.statement-extraction`) | `qwen/qwen3.8-27b`           |
| `AI_MODEL_OPENROUTER_DEFAULT`              | Tareas sin modelo propio                                                         | `deepseek/deepseek-v4-flash` |

Un modelo sin tarifa publicada en `packages/intelligence/src/inference/inference-pricing.ts` deja `ai_inferences.cost_usd` vacío y avisa en el log una vez por modelo: no se inventa un costo. Para cobrarlo, agrega su fila con el precio del proveedor.

**Correo al modelo:** el techo del extracto lo pone `packages/intelligence/src/email/email-model-input.ts` (2 500, 300 y 254 caracteres) y estas variables solo pueden pedir menos. Inventario por tarea: [datos-enviados-al-modelo.md](../modules/intelligence/datos-enviados-al-modelo.md).

**FCM:** la credencial se arma con `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL` y `FIREBASE_PRIVATE_KEY`; la clave acepta saltos de línea reales o `\n` literales. Si falta alguna, el canal push queda apagado y el arranque sigue; los logs solo nombran la variable faltante, nunca su valor.

**Redis en development:** BullMQ solo si `REDIS_ENABLED=true` y `REDIS_URL`.

**TLS:** `PrismaService` aplica rejectUnauthorized/CA; Prisma CLI usa `DATABASE_URL`/`sslmode`.

## Evidencia

- Schema: `packages/config/src/env.schema.ts`
- Tests: `packages/config/src/env.schema.spec.ts`
- Ejemplo: `.env.example`
