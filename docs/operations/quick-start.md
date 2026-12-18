# Quick start

## Requisitos

- Node.js 22+ (`.nvmrc`; el CI usa Node 24)
- pnpm
- CLI de Infisical con sesión iniciada (`infisical login`). El repo ya incluye `.infisical.json`.
- PostgreSQL (Supabase) + Auth
- Redis opcional en local; obligatorio en production
- Al menos una API key: `GROQ_API_KEY` o `OPENROUTER_API_KEY` (viven en Infisical, entorno `local`, carpeta `/back`)

```bash
cd personal-os-back
pnpm install
pnpm db:generate
pnpm start:dev
```

- API: `http://localhost:$PORT/api` (`.env.example` y el default del schema Zod usan `PORT=3100`)
- Swagger: `http://localhost:$PORT/docs` (off en production)
- Bull Board: `http://localhost:$PORT/admin/queues` (solo development + Redis)

Detalle de env, instalación de la CLI y nota para agentes: [environment.md](./environment.md).
