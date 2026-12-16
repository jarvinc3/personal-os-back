# Memorias del agente (#615)

El agente puede recordar datos del dueño entre conversaciones («el café va en Comida»), pero solo después de que él los confirme, y puede verlos, editarlos y borrarlos. Nada se guarda ni se usa sin confirmación.

## Modelo

`ai_memories`: `user_id`, `module_slug` (nulo = general), `content` (frase corta, hasta 280 caracteres), `conversation_id` (se vuelve nulo si la conversación se borra), `confirmed`, `last_used_at`, `created_at` y `updated_at`. RLS como las demás tablas `ai_*`; el borrado de la cuenta se lleva sus filas. Tope de 100 memorias confirmadas por usuario: al llegar, confirmar otra responde 409 y hay que borrar alguna.

## Sin usar

La API devuelve `unused` en cada memoria. Es `true` cuando lleva 6 meses o más sin usarse, contados en UTC desde `last_used_at` o, si nunca se usó, desde `created_at`. La marca es solo informativa: la memoria sigue confirmada y disponible, y usarla la quita. Ninguna memoria se borra sola; las reglas completas están en [retention.md](retention.md).

## API

Todas las rutas exigen JWT y filtran por el dueño autenticado; una memoria ajena o inexistente responde 404.

| Método   | Ruta                                           | Respuesta                                                     |
| -------- | ---------------------------------------------- | ------------------------------------------------------------- |
| `GET`    | `/api/intelligence/memories`                   | Lista propia; `moduleSlug` y `status` (`PENDING`/`CONFIRMED`) |
| `PATCH`  | `/api/intelligence/memories/:memoryId`         | Cambia el dato y lo deja confirmado                           |
| `POST`   | `/api/intelligence/memories/:memoryId/confirm` | Confirma una propuesta                                        |
| `POST`   | `/api/intelligence/memories/:memoryId/discard` | Descarta la propuesta (la borra)                              |
| `DELETE` | `/api/intelligence/memories/:memoryId`         | Borra el dato                                                 |

Un dato con números de cuenta o tarjeta, códigos de seguridad, contraseñas, tokens o claves se rechaza con un mensaje en español.

## El agente

`remember_user_data` es una herramienta incorporada del orquestador: recibe `content` y crea la propuesta sin confirmar. El evento `done` y el historial (`GET /conversations/:id` y `/latest`) devuelven `memoryProposal` con `id` y `content` para que la web pida confirmar o descartar.

Al armar el turno entran al prompt solo las memorias **confirmadas** del módulo de la vista (la primera parte de la ruta) y las generales, con tope de 12 y 1200 caracteres; las que se usan actualizan `last_used_at`. Una memoria sin confirmar nunca llega al modelo.

## Borrado y exportación

La rama de datos `ai.memories` cuenta y borra las memorias de la cuenta, y `GET /api/intelligence/knowledge/me/export` incluye `memories` con sus filas.

## Desde el agente

El módulo `ai` declara las cinco herramientas de memorias con confirmación y validaciones equivalentes a la ruta REST: una memoria ajena o inexistente responde `MEMORY_NOT_FOUND`. La lista es una lectura, no pide confirmación y devuelve hasta 200 memorias; los filtros de módulo y estado son los mismos de la API.

| Herramienta         | Efecto | Confirmación              | Vista previa y deshacer                                                                                              |
| ------------------- | ------ | ------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `ai_memory_list`    | READ   | —                         | No crea acciones pendientes                                                                                          |
| `ai_memory_update`  | WRITE  | `ai.confirmBeforeActions` | Muestra el contenido anterior y el nuevo; se deshace restaurando ambos y la confirmación anterior si nadie la cambió |
| `ai_memory_confirm` | WRITE  | `ai.confirmBeforeActions` | Muestra el dato que pasa a confirmado; se deshace volviendo a pendiente si la memoria sigue como la dejó             |
| `ai_memory_discard` | WRITE  | `ALWAYS`                  | Muestra el dato que se descarta y el aviso «Esta acción no se puede deshacer»; no tiene inversa                      |
| `ai_memory_delete`  | WRITE  | `ALWAYS`                  | Muestra el dato que se borra y el aviso «Esta acción no se puede deshacer»; no tiene inversa                         |

Confirmar una memoria que ya estaba confirmada es un no-op y su deshacer la deja confirmada. El tope de 100 confirmadas responde `MEMORY_LIMIT_REACHED` al agente, igual que el 409 de la ruta REST. Editar con un dato sensible se rechaza con `CAPABILITY_INVALID_ARGUMENTS` antes de crear la propuesta.

## Pruebas

- `ai-memory-rules.spec.ts`: normalización, largo, datos sensibles, módulo desde la ruta, corte de 6 meses para `unused` y recorte del bloque.
- `ai-memories.service.spec.ts`: propuesta sin confirmar, rechazo sensible, edición que confirma, confirmación idempotente, descarte, aislamiento por dueño, contexto por módulo, marca de uso, marca «sin usar» que no borra y borrado.
- `ai.orchestrator.spec.ts`: la herramienta propone el dato y la respuesta lo publica; un dato sensible no crea propuesta.
