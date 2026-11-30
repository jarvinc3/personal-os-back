# Variables de entorno

Tabla canónica: [../infrastructure/config.md](../infrastructure/config.md). En local, `pnpm start:dev` y los comandos Prisma de desarrollo inyectan las variables desde Infisical (ver abajo). `.env.example` documenta las claves sin valores reales.

Notas operativas:

- `AI_GMAIL_REDIRECT_URI` en el ejemplo: `http://localhost:3100/api/intelligence/email/oauth/callback`; debe ser idéntica a la URI registrada en Google Cloud, si no el callback vuelve con `gmail=error`
- `CORS_ORIGIN` debe incluir el origin de `personal-os-web` (`http://localhost:3000` en el ejemplo)
- `CORS_ORIGIN_PATTERNS` acepta los previews de rama de Vercel en dev con patrones anclados, por ejemplo `^https://personal-os-web-git-[a-z0-9-]+-collado-studios\.vercel\.app$`; en production la variable no se acepta y `CORS_ORIGIN` sigue siendo la única fuente
- `PUBLIC_WEB_URL` es la base de los links de cobros compartidos (`<PUBLIC_WEB_URL>/c/<token>`). En producción debe ser el dominio de la web; sin valor se usa el primer origin de `CORS_ORIGIN`
- Production: `REDIS_URL` + `OAUTH_STATE_SECRET` obligatorios; `OAUTH_STATE_SECRET` también con Gmail configurado
- Production: `DATABASE_SSL_REJECT_UNAUTHORIZED=false` obligatorio. La cadena de certificados del pooler de Supabase no pasa la verificación estricta; quitar la variable tumbó prod el 2026-10-22. El arreglo correcto a futuro es cargar el CA de Supabase en `DATABASE_SSL_CA` y volver a `true`
- Sentry es opcional: sin `SENTRY_DSN` no se inicializa; `SENTRY_AUTH_TOKEN` solo sirve para subir source maps y sin él el build no falla

## Variables de entorno y secretos

Infisical es la fuente de verdad: proyecto `personal-os`, entornos `local`, `dev` y `prod`, carpetas `/back` y `/web`. Local usa el entorno `local`, una copia de `dev` con las URLs de localhost (`AI_GMAIL_REDIRECT_URI`, `CORS_ORIGIN` y `PUBLIC_WEB_URL`). Railway development sigue usando `dev`. Railway (back) y Vercel (web) se llenan con sus Secret Syncs, así que no edites variables directo en esas plataformas y no instales la CLI ahí. Los syncs tienen activado el borrado: cualquier variable de Railway o Vercel que no exista en Infisical se elimina en el siguiente sync, y los cambios manuales se sobrescriben. Las variables nuevas se agregan solo en Infisical. Si agregas un secreto nuevo en `dev`, agrégalo también en `local`.

El repo ya trae `.infisical.json` con el `workspaceId` y `defaultEnvironment: local`. No hace falta volver a correr `infisical init`. Ese valor solo aplica al CLI en esta máquina; el CI, Railway y Vercel no leen este archivo.

### Instalar la CLI e iniciar sesión

En Windows (PowerShell), el camino más simple es el mismo paquete npm que ya se usa en la PC de casa:

```powershell
npm install -g @infisical/cli
infisical login
```

También puedes instalarla con `winget install infisical` o, si usas Scoop, `scoop install infisical`. En WSL:

```bash
npm install -g @infisical/cli
infisical login
```

La sesión es personal. Si `infisical profile list` muestra `SESSION expired`, vuelve a correr `infisical login`. No inicies sesión en nombre de otra persona ni guardes tokens en el repo.

### Cómo correr en local

```bash
pnpm install
pnpm db:generate
pnpm start:dev
```

`pnpm start:dev`, `pnpm start:debug`, `pnpm db:migrate`, `pnpm db:migrate:status`, `pnpm db:migrate:reset`, `pnpm db:push`, `pnpm db:pull`, `pnpm db:seed`, `pnpm db:studio` y los backfills locales envuelven el comando con `infisical run --env=local --path=/back`. Los secretos entran en el proceso; no se escribe un `.env`.

El CI y Railway no usan la CLI: `pnpm build`, `pnpm start`, `pnpm start:prod`, `pnpm db:generate`, `pnpm db:validate`, `pnpm db:migrate:deploy`, `pnpm test`, `pnpm test:e2e` y `pnpm test:integration` siguen leyendo las variables del entorno que ya les pone el pipeline o el servicio. Railway arranca con `pnpm start:prod` (`startCommand` en `railway.json`), no con `pnpm start`. Las pruebas E2E e integración no se envuelven a propósito: usan una base local o simulada, nunca la base compartida de development.

Cuando el arranque con Infisical te funcione, puedes borrar el `.env` local. Mientras exista, Nest y Prisma pueden leerlo, pero no pisan una variable que Infisical ya inyectó. No lo commitees ni pongas valores reales en `.env.example`, documentación o tests.

`pnpm env:pull` sigue disponible si una herramienta necesita un archivo `.env`; no forma parte del arranque diario.

### Nota para agentes (pi)

Los agentes que corran `pnpm start:dev` u otros scripts envueltos necesitan la sesión de Infisical de esa PC. Si la sesión está vencida o no hay login, el comando falla: pídele a Jarvin que corra `infisical login` en esa máquina. No crees machine identities ni exportes tokens.
