# Documentación — personal-os-back

Mapa para agentes y reviewers. Estándar: [documentation-standard.md](./documentation-standard.md).

| Área                                           | Para qué                                                           |
| ---------------------------------------------- | ------------------------------------------------------------------ |
| [architecture/](./architecture/README.md)      | Convención Nest por feature/capa                                   |
| [modules/](./modules/README.md)                | Auth, users, logos, notifications, AI, finance                     |
| [infrastructure/](./infrastructure/README.md)  | Config, health, eventos, colas, Prisma, WS, seguridad              |
| [operations/](./operations/README.md)          | Quick start, env, scripts, tests, CI                               |
| [testing/](./testing/README.md)                | Catálogo manual y registro de rondas AI-0 a AI-11                  |
| [reference/](./reference/README.md)            | Trazabilidad y guía del changelog                                  |
| [issue-conventions.md](./issue-conventions.md) | Cómo se escriben los issues: estructura, etiquetas, talla y cierre |
| [archive/](./archive/)                         | Registro de revisión, implementaciones y auditorías cerradas       |
| [decisions/](./decisions/README.md)            | ADR                                                                |
| [_templates/](./_templates/module/README.md)   | Plantillas                                                         |
| [glosario.md](./glosario.md)                   | App vs módulo: qué dice la interfaz y qué el código                |

Estado, roadmap y hallazgos: GitHub Issues del repositorio (label `roadmap`).

Historial del refactor de arquitectura (cerrado en `0.100.0`): [índice de programas](refactors/README.md), [roadmap maestro](refactors/01-master-roadmap.md) y [diseño técnico de AI-0](refactors/programs/intelligence/phases/ai-0/README.md). El estado vigente vive en los issues y en `CHANGELOG.md`.

## Módulos Nest reales

`auth`, `users`, `logos`, `notifications`, `intelligence`, `finance`. Slugs `agenda` / `projects` / `health` son configuración de `user_modules`, no módulos Nest.
