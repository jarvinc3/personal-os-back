# Retención de memorias y acciones (#631)

Las memorias y las acciones del agente se conservan con reglas fijas. Ninguna memoria se borra sola; una acción de más de 12 meses queda como resumen. Borrar la cuenta se lleva todo lo del usuario.

## Memorias: 6 meses sin usarse solo marcan

La API publica `unused: true` cuando la memoria lleva 6 meses o más sin usarse. La cuenta corre en UTC y sale de `last_used_at`; si nunca se usó, de `created_at` (`isMemoryUnused` y `MEMORY_UNUSED_MONTHS` en `ai-memory-rules.ts`). Como es una regla de calendario, el corte ajusta el día al último del mes de destino.

- La marca es informativa: la memoria sigue confirmada, entra al contexto y el agente puede usarla.
- Usarla actualiza `last_used_at` y la marca desaparece.
- No existe ni se agrega en esta capacidad un trabajo que borre memorias. Solo las borra el usuario, o el borrado de su cuenta.

## Acciones: 12 meses y después solo el resumen

`AiActionsRetentionScheduler` corre todos los días a las 4 AM. Toma las acciones creadas hace más de 12 meses (`actionRetentionCutoff`) y todavía sin resumir, y las deja como resumen.

| Se conserva                                                                                                         | Se borra                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `action_type`, `created_at`, `status`, `policy`, `policy_version` y `result` como `{ ok }` o `{ ok: false, error }` | `payload` (el antes), `result.data` (el después), `undo_payload`, `argument_digest`, `origin_reference` y `conversation_id` |

- `redacted_at` marca la acción ya resumida. El trabajo es idempotente: una segunda corrida no encuentra nada y no cambia lo anterior.
- El corte es estricto. Una acción de menos de 12 meses no se toca.
- El resumen no lleva datos de correo ni datos sensibles: la carga, el después y las referencias desaparecen.
- La ventana de deshacer (3 días) ya venció cuando la acción se resume.
- Los datos derivados de correos siguen su propia retención y quedan fuera de esta capacidad.

## Borrar la cuenta

`DELETE /api/users/me` borra la fila `users`. Las claves foráneas en cascada eliminan `ai_memories`, `ai_actions`, `ai_conversations` y `ai_conversation_messages` de ese usuario, y no tocan los de otra cuenta. Los borradores por rama de `POST /api/users/me/data/wipe` (`ai.memories`, `ai.actions`, `ai.conversations`) siguen disponibles para vaciar datos sin cerrar la cuenta.

## Pruebas

- `ai-memory-rules.spec.ts`: corte de 6 meses, uso desde `last_used_at` o `created_at`, y ajuste de fin de mes.
- `ai-action-retention.spec.ts`: corte de 12 meses, resumen del resultado y agrupación para redactar.
- `ai-actions-retention.scheduler.spec.ts`: resumen por lotes, nada que tocar y segunda corrida idempotente.
- `ai-actions.repository.spec.ts`: consulta de lo vencido y escritura del resumen sin carga ni referencias.
- `test/integration/ai-retention.integration-spec.ts`: contra PostgreSQL, una acción de más de 12 meses queda como resumen, una de menos no cambia, la segunda corrida no repite y borrar la cuenta elimina memorias, acciones, conversaciones y mensajes de ese usuario sin tocar los de otro.
- `test/users.e2e-spec.ts`: las ramas `ai.memories`, `ai.actions` y `ai.conversations` borran lo de la cuenta autenticada.
