# Capacidad: ajustes de la cuenta desde el agente (#640)

Lote 4 de la paridad de herramientas ([#619](https://github.com/jarvinc3/personal-os-back/issues/640)). El agente cambia el perfil, el inicio de semana, los módulos y las preferencias de notificaciones, y marca notificaciones como leídas. Las capacidades viven en `packages/users/src/ai/` y `packages/notifications/src/ai/`.

## Alcance de la cuenta

Estas capacidades declaran `moduleSlug: "account"` (`ACCOUNT_SCOPE_MODULE_SLUG` en `@personal-os/contracts`). No son un módulo de features: no existe una fila `account` en `modules`, así que ningún interruptor las apaga y el alcance de herramientas las trata como siempre activas. Sus escrituras se conceden con `request_write_tools({ moduleSlug: "account" })`, igual que las de un módulo activo.

Consecuencia conocida: dentro de la vista de un módulo manda ese módulo, así que las acciones de la cuenta se ofrecen en el chat general. La moneda base y los avisos de Finanzas no están aquí: declaran `finance` y funcionan dentro de la vista de Finanzas.

## Acciones

| Capacidad                         | Entrada                                                                        | Deshacer                                            |
| --------------------------------- | ------------------------------------------------------------------------------ | --------------------------------------------------- |
| `user_profile_update`             | `fullName`, `timezone`, `locale`, `avatarUrl` (al menos uno)                   | Devuelve cada campo tocado al valor anterior        |
| `user_week_start_update`          | `weekStartsOn`: 0 domingo, 1 lunes o 6 sábado                                  | Devuelve el día anterior                            |
| `user_module_toggle`              | `slug`, `isEnabled`                                                            | Devuelve el interruptor a su estado anterior        |
| `user_module_settings_update`     | `slug`, `config`                                                               | Devuelve cada valor tocado al que tenía             |
| `notification_preferences_update` | `channels` (push, email, inApp) y `quietHours` (enabled, start, end, timezone) | Devuelve las siete preferencias a su valor anterior |
| `notification_mark_read`          | `notificationId` opcional; sin él, todas las no leídas                         | Vuelve a no leídas las que la acción marcó          |

Todos son escrituras reversibles que siguen `ai.confirmBeforeActions`: con `true` quedan pendientes de confirmación y con `false` se aplican y quedan en el historial con su deshacer. Toda acción con origen en un correo siempre confirma.

- **Validación compartida:** el perfil, el inicio de semana y las preferencias usan los mismos validadores de dominio que el DTO de la ruta (`isLocaleTag`, `isIanaTimeZone`, `isWeekStartsOn`), y los ajustes de módulo pasan por `UsersService.updateModuleConfig`, que aplica el descriptor del módulo. Un valor que el descriptor rechaza se rechaza igual por las dos vías.
- **La moneda base no pasa por los ajustes de módulo:** `user_module_settings_update` responde `MODULE_SETTINGS_REQUIRES_DEDICATED_ACTION` si el patch de Finanzas trae `baseCurrency`, porque moverla exige reconvertir los montos guardados y eso lo hace `finance_base_currency_update`.
- **Un módulo desconocido** responde `MODULE_NOT_FOUND` con la lista de módulos que aceptan ajustes (`UsersService.knownModuleSlugs`). Desactivar un módulo retira sus escrituras del siguiente mensaje: el alcance se recalcula en cada turno.
- **Marcar leídas** trabaja sobre la bandeja `IN_APP` y se acota a 200 notificaciones por acción; con más sin leer responde `NOTIFICATION_BATCH_TOO_LARGE` para que el agente pregunte. La lista de ids que cambió viaja en el resultado, que es lo que permite deshacer exactamente esas y no las que ya estaban leídas. Una notificación ajena responde `NOTIFICATION_NOT_FOUND`.

## Fuera de alcance

- **Ajustes de IA** (tono, proveedor, `confirmBeforeActions`, ayuda proactiva): los decide el usuario; el agente no los cambia y no son capacidades.
- **Consentimiento del correo**: el agente no habilita el procesamiento de correo.
- **Apariencia, roles de IA y tokens push**: se resuelven en el cliente, en la administración del owner o pertenecen a un dispositivo.

## Pruebas

- `packages/users/src/ai/users-ai-capabilities.spec.ts`: niveles, deshacer de cada ajuste y rechazos.
- `packages/notifications/src/ai/notifications-ai-capabilities.spec.ts`: una o todas, tope, deshacer y aislamiento.
- `apps/api/src/architecture/account-ai-parity.architecture.spec.ts`: paridad con la ruta REST, misma entrada inválida por las dos vías, moneda base siempre con confirmación y el flujo de confirmar y deshacer.
- `packages/intelligence/src/capabilities/ai-tool-scope.spec.ts`: el alcance de la cuenta y un módulo apagado que retira sus escrituras.
