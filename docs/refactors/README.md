# Refactors de arquitectura

Este directorio conserva la planificación histórica del refactor de arquitectura, cerrado en `0.100.0` (y con AI-12 entregada en `0.100.1`). El roadmap maestro ordena las dependencias entre programas; cada programa conserva su diagnóstico, objetivo e índice de fases. Los estados "abierto", "en revisión" o "pendiente" que aparezcan en estos documentos describen el momento de redacción: el estado vigente vive en GitHub Issues y `CHANGELOG.md`.

## Programas

- [Intelligence y Email](programs/intelligence/README.md): fases AI-0 a AI-12.
- [Finance](programs/finance/README.md): límites de Finance y fases FIN-0 a FIN-4.
- [Plataforma](programs/platform/README.md): propiedad de eventos y module settings.
- [Notifications](programs/notifications/README.md): intents y entrega de notificaciones.

## Documentos transversales

- [Roadmap maestro](01-master-roadmap.md): orden, dependencias y gates de integración.
- [Auditoría de arquitectura](02-architecture-audit.md): hallazgos e invariantes entre módulos.
- [Decisiones de implementación](03-implementation-decisions.md): decisiones acordadas para los cortes y contratos.

## Archivo

[Archivo de refactors](archive/README.md) conserva inventarios, artefactos y borradores históricos. Los estados actuales y el alcance vigente están en los índices de programa y de fase, no en los documentos archivados.
