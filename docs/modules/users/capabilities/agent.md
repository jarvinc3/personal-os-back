# Capacidad: la cuenta y las notificaciones desde el agente (#640, #716)

El agente consulta el perfil, la bandeja y el conteo de notificaciones, marca la versión de Novedades que el usuario ya vio, crea avisos propios y cambia el perfil, el inicio de semana, los módulos, las preferencias de notificaciones y las notificaciones leídas. Las capacidades viven en `packages/users/src/ai/` y `packages/notifications/src/ai/`.

- **Tanda 5 (#716):** `user_profile_get`, `notification_list`, `notification_unread_count`, `user_release_notes_seen_mark` y `notification_create`. Completan los cinco endpoints de cuenta y notificaciones aprobados por Jarvin el 15 dic 2026.
- **Lote 4 (#640):** `user_profile_update`, `user_week_start_update`, `user_module_toggle`, `user_module_settings_update`, `notification_preferences_update` y `notification_mark_read`.

## Alcance de la cuenta

Estas capacidades declaran `moduleSlug: "account"` (`ACCOUNT_SCOPE_MODULE_SLUG` en `@personal-os/contracts`). No son un módulo de features: no existe una fila `account` en `modules`, así que ningún interruptor las apaga y el alcance de herramientas las trata como siempre activas. Sus escrituras se conceden con `request_write_tools({ moduleSlug: "account" })`, igual que las de un módulo activo.

Consecuencia conocida: dentro de la vista de un módulo manda ese módulo, así que las acciones de la cuenta se ofrecen en el chat general. La moneda base y los avisos de Finanzas no están aquí: declaran `finance` y funcionan dentro de la vista de Finanzas.

## Lecturas

Las lecturas nunca crean una acción pendiente ni piden confirmación. Devuelven resultados acotados y solo los campos que el modelo necesita.

| Capacidad                   | Entrada                                                              | Salida                                                                                      |
| --------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `user_profile_get`          | `{}`                                                                 | `fullName`, `timezone`, `locale`, `weekStartsOn`, `activeModules`, `lastSeenReleaseVersion` |
| `notification_list`         | `cursor`, `limit` (1 a 100, 20 por defecto), `channel`, `unreadOnly` | `{ items, nextCursor, hasMore }` con id, tipo, canal, título, texto, leída y fecha          |
| `notification_unread_count` | `{}`                                                                 | `{ count }` de la bandeja `IN_APP`                                                          |

- **Perfil mínimo:** `user_profile_get` no devuelve `preferences`, email, avatar ni ajustes de IA (tono, proveedor, `confirmBeforeActions`). El inicio de semana es el efectivo: el guardado o, sin él, el que dicta el locale.
- **Solo lo propio:** la lista y el conteo consultan por el usuario del `AiExecutionContext`; una notificación de otra cuenta no aparece. La lista pagina con cursor y respeta el canal y `unreadOnly`, con los mismos límites que `GET /api/notifications`.
- **Sin datos internos:** cada ítem de la lista publica id, tipo, canal, título, texto, estado de lectura y fecha; no publica `userId` ni `data`.

## Escrituras

Todas son escrituras reversibles que siguen `ai.confirmBeforeActions`: con `true` quedan pendientes de confirmación y con `false` se aplican y quedan en el historial con su deshacer. Toda acción con origen en un correo siempre confirma. En esta tanda no hay acciones destructivas ni movimientos de saldo; si las hubiera, declararían confirmación obligatoria y el aviso de que no se pueden deshacer.

| Capacidad                         | Entrada                                                                        | Deshacer                                                       |
| --------------------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| `user_profile_update`             | `fullName`, `timezone`, `locale`, `avatarUrl` (al menos uno)                   | Devuelve cada campo tocado al valor anterior                   |
| `user_week_start_update`          | `weekStartsOn`: 0 domingo, 1 lunes o 6 sábado                                  | Devuelve el día anterior                                       |
| `user_release_notes_seen_mark`    | `version` con formato `X.Y.Z`                                                  | Devuelve la versión que tenía antes; `null` si no había        |
| `user_module_toggle`              | `slug`, `isEnabled`                                                            | Devuelve el interruptor a su estado anterior                   |
| `user_module_settings_update`     | `slug`, `config`                                                               | Devuelve cada valor tocado al que tenía                        |
| `notification_preferences_update` | `channels` (push, email, inApp) y `quietHours` (enabled, start, end, timezone) | Devuelve las siete preferencias a su valor anterior            |
| `notification_create`             | `type`, `channel`, `title`, `body`, `data` opcional                            | Borra la notificación creada si sigue existiendo y sin cambios |
| `notification_mark_read`          | `notificationId` opcional; sin él, todas las no leídas                         | Vuelve a no leídas las que la acción marcó                     |

- **Vista previa:** las dos escrituras nuevas publican `preview` al proponer. `user_release_notes_seen_mark` muestra la versión de Novedades que se marcará y `notification_create` muestra el título y el texto que se guardarán.
- **Aviso propio:** `notification_create` usa siempre el usuario del contexto; no acepta `userId` en los argumentos y nunca crea para otra cuenta. Llama a `NotificationsService.create`, así que aplica la policy de canales, horario de silencio y preferencias. Si la policy no permite crearlo, responde `NOTIFICATION_NOT_CREATED` y no deja la notificación.
- **Deshacer un aviso:** `notification_create` guarda el id y el estado de lectura al aplicarse. No se deshace si la notificación ya no existe (`UNDO_TARGET_MISSING`) o si cambió de leída (`UNDO_TARGET_CHANGED`).
- **Validación compartida:** el perfil, el inicio de semana, Novedades y las preferencias usan los mismos validadores de dominio que el DTO de la ruta (`isLocaleTag`, `isIanaTimeZone`, `isWeekStartsOn`, `isReleaseVersionValue`), y los ajustes de módulo pasan por `UsersService.updateModuleConfig`, que aplica el descriptor del módulo. Un valor que el descriptor rechaza se rechaza igual por las dos vías.
- **La moneda base no pasa por los ajustes de módulo:** `user_module_settings_update` responde `MODULE_SETTINGS_REQUIRES_DEDICATED_ACTION` si el patch de Finanzas trae `baseCurrency`, porque moverla exige reconvertir los montos guardados y eso lo hace `finance_base_currency_update`.
- **Un módulo desconocido** responde `MODULE_NOT_FOUND` con la lista de módulos que aceptan ajustes (`UsersService.knownModuleSlugs`). Desactivar un módulo retira sus escrituras del siguiente mensaje: el alcance se recalcula en cada turno.
- **Marcar leídas** trabaja sobre la bandeja `IN_APP` y se acota a 200 notificaciones por acción; con más sin leer responde `NOTIFICATION_BATCH_TOO_LARGE` para que el agente pregunte. La lista de ids que cambió viaja en el resultado, que es lo que permite deshacer exactamente esas y no las que ya estaban leídas. Una notificación ajena responde `NOTIFICATION_NOT_FOUND`.

## Fuera de alcance

- **Ajustes de IA** (tono, proveedor, `confirmBeforeActions`, ayuda proactiva): los decide el usuario; el agente no los cambia y no son capacidades.
- **Consentimiento del correo**: el agente no habilita el procesamiento de correo.
- **Tokens push**: son de un dispositivo concreto y no se ofrecen al agente.
- **Borrar la cuenta, vaciar los datos y sus ramas** (`DELETE /users/me`, `POST /users/me/data/wipe`, `GET /users/me/data/branches`): fuera del agente.
- **Apariencia y roles de IA**: se resuelven en el cliente o en la administración del owner.

## Pruebas

- `packages/users/src/ai/users-ai-capabilities.spec.ts`: niveles, deshacer de cada ajuste, perfil acotado, versión de Novedades y rechazos.
- `packages/notifications/src/ai/notifications-ai-capabilities.spec.ts`: lista y conteo propios, creación con vista previa, tope de marcado, deshacer y aislamiento.
- `apps/api/src/architecture/account-ai-parity.architecture.spec.ts`: paridad con la ruta REST, misma entrada inválida por las dos vías, confirmación según la preferencia y por origen correo, vista previa de las escrituras y el flujo de confirmar y deshacer.
- `packages/intelligence/src/capabilities/ai-tool-scope.spec.ts`: el alcance de la cuenta y un módulo apagado que retira sus escrituras.
