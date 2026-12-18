# Seguridad (production)

Checklist verificable en `main.ts` + guards:

- Swagger off cuando `NODE_ENV=production`
- Bull Board off (path `/admin/queues` no montado)
- Helmet + `trust proxy`
- Body limit 1mb
- 500 genéricos al cliente (`AllExceptionsFilter`)
- WS CORS = `CORS_ORIGIN`; en non-prod también `CORS_ORIGIN_PATTERNS` (previews de rama)
- CORS REST = `CORS_ORIGIN`; en non-prod también `CORS_ORIGIN_PATTERNS`. Un origen no permitido responde sin cabeceras CORS (sin 500) y una petición sin `Origin` (navegación directa a Swagger, curl) pasa sin cabeceras CORS
- `/api/health` y `/api/health/ready` (y `/startup`) públicos; ready/startup sanitizan el contrato
- Separar `OAUTH_STATE_SECRET` de `AI_GMAIL_TOKEN_ENCRYPTION_KEY` (el schema exige state en producción y con Gmail configurado)
- JWT vía JWKS, no `SUPABASE_JWT_SECRET`
- Gmail: tokens cifrados con `AI_GMAIL_TOKEN_ENCRYPTION_KEY`; scope read-only; state HMAC con `OAUTH_STATE_SECRET`
- Cuentas: número cifrado con `DATA_ENCRYPTION_KEY` (AES-256-GCM) + hash HMAC para unicidad; la API solo expone `accountNumberLast4`. Ambas claves son independientes: rotar una no afecta a la otra.
- Finance REST y tools: `EnabledModuleGuard` / `assertModuleEnabled`
- Datos por usuario: cada consulta filtra por `userId`; `pnpm test:integration` incluye las suites `user-isolation-*` que prueban que un segundo usuario no lista, lee, edita ni borra recursos ajenos por ID (ver [testing.md](../operations/testing.md#aislamiento-entre-usuarios)).

Límites de chat: el throttle global (5 peticiones por segundo, 30 por 10 s y 100 por minuto, contadas por usuario o por IP en `CustomThrottlerGuard`) y el tope por defecto de 5 s de `TimeoutInterceptor`. Las rutas que llaman al modelo declaran su propio `@Timeout`: 30 s en `POST /api/intelligence/conversations` y `GET /api/intelligence/view-suggestions`, y 60 s en `POST /api/intelligence/conversations/:id/messages`, porque un turno hace hasta cuatro rondas de herramientas y el límite global lo cortaba a los 5 s. Las rutas de Finanzas que borran, restauran o fusionan con cascada declaran el suyo: 30 s para institución, cuenta, tarjeta, categoría y comercio, y 15 s para un movimiento o una transferencia. También tienen `@Timeout` propio `GET /api/finance/balance-sheet` (15 s), `GET /api/finance/exchange-rates` (15 s), `POST /api/finance/base-currency` (30 s), `POST /api/finance/imports/review/:id/resolve` (30 s), `GET /api/intelligence/knowledge/me/export` (2 min), `POST /api/intelligence/admin/signals/replay` (2 min), `POST /api/intelligence/email/sync-bhd` (8 min) y `GET /api/intelligence/email/oauth/callback` (20 s). El resto de las rutas conserva los 5 s.
