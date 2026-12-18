# Contribuir

Repositorio público de una sola persona. El flujo de trabajo completo vive en [AGENTS.md](../AGENTS.md) y este archivo solo resume lo que necesitas antes de abrir un cambio.

## Antes de tocar código

1. Lee el issue en GitHub. Si no existe, créalo con [docs/issue-conventions.md](../docs/issue-conventions.md) y agrégalo al Project 3.
2. Crea una rama corta por issue o fase y trabaja en una copia temporal con `git worktree add` fuera del checkout principal. Integra a `develop` por PR.
3. Escribe el commit en español con el formato `tipo(área): resumen`, por ejemplo `docs(readme): describir los módulos del API`.

## Antes de cerrar

Todo cambio corre las comprobaciones de CI:

```bash
pnpm format:check
pnpm lint
pnpm build
pnpm test
pnpm test:e2e
```

En PRs que solo cambian Markdown o `docs/`, CI omite el job `backend` (E2E e integración PostgreSQL); no los marques como ejecutados si no corrieron. Un test en rojo significa que el cambio no está terminado. Detalle en [docs/operations/testing.md](../docs/operations/testing.md).

## Base de datos

Una migración aplicada no se toca: ni se renombra la carpeta ni se edita su SQL. La baseline activa es `20261101090003_ai0_baseline` y las migraciones se ejecutan solo en DEV. Antes de crear una, revisa que su timestamp ordene después de la última carpeta. El detalle está en [docs/infrastructure/database.md](../docs/infrastructure/database.md).

## Changelog

Cada sesión actualiza `CHANGELOG.md` y la versión de `package.json` según [docs/versionado.md](../docs/versionado.md). Las reglas completas están en [docs/reference/changelog-guide.md](../docs/reference/changelog-guide.md).

## Límites

No se tocan `master`, producción, `.env` ni despliegues. El merge a `master` lo decide el dueño del repositorio.
