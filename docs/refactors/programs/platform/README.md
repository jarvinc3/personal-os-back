# Fronteras de plataforma

> Registro histórico: PLATFORM-EVENTS-1 y PLATFORM-SETTINGS-1/2 se completaron en el refactor. El estado vigente está en `docs/modules/` y `CHANGELOG.md`.

## Diagnóstico

Core concentra hoy contratos semánticos de eventos de varios dominios y ya aloja la infraestructura genérica de outbox (`OutboxRelay`, `PrismaDomainEventOutbox` y `DomainEventsModule`). Users conserva identidad y preferencias globales después de PLATFORM-SETTINGS-1; los defaults y validadores de cada módulo viven en su descriptor. El límite de eventos quedó resuelto en PLATFORM-EVENTS-1 y el de settings en PLATFORM-SETTINGS-1; queda migrar los consumidores a los providers genéricos en PLATFORM-SETTINGS-2.

## Objetivo

Core conserva la infraestructura genérica de transporte de eventos y de module settings. Cada dominio es dueño de sus nombres, payloads, defaults y validación. La composición de providers queda en la aplicación, mediante contratos neutrales.

## Fases

El [índice de fases](phases/README.md) reúne objetivos, issues, PRs relacionados y estados. PLATFORM-SETTINGS-2 depende de PLATFORM-SETTINGS-1.

## Propiedad y garantías

- Cada módulo es dueño de su schema, defaults, validación, versión del payload y semántica de preferencias de notificación. La capa de plataforma registra providers y ofrece merge, validación, actualización y lectura genéricos.
- Users conserva identidad, perfil, preferencias globales, orquestación de borrado y la asociación/activación de módulos mientras esa siga siendo la frontera de persistencia elegida; no absorbe semántica de configuración de otros módulos.
- Los roles son una responsabilidad de autorización/cuenta; el consentimiento para contribuir a Knowledge pertenece semánticamente a Intelligence aunque se persista mediante settings genéricos.
- Los contratos en `@personal-os/contracts` no dependen de Nest, Prisma ni SDKs. `apps/api` compone providers; los módulos sin Nest pueden registrar descriptores estáticos.
- Mover el relay no elimina las garantías de leases, fencing, atomicidad ni recuperación ante fallos.
- No se cambia el formato persistido de settings mientras no sea necesario para el contrato aprobado.
