# Política y ejecución de acciones (AI-10)

Toda capacidad que pueda mutar datos declara `effect: WRITE` y una política explícita:

| Política           | Comportamiento                                                                           |
| ------------------ | ---------------------------------------------------------------------------------------- |
| `AUTO_ALLOWED`     | Registra la propuesta, la reclama de forma atómica y la ejecuta sin confirmación.        |
| `CONFIRM_REQUIRED` | Registra la propuesta como `PENDING`; no llama al dominio hasta que el usuario confirma. |
| `FORBIDDEN`        | Registra el rechazo como `FAILED` y no llama al dominio.                                 |

El registry rechaza al arrancar una definición `WRITE` sin política. En ejecución exige una fila propia `AiAction` en `RUNNING`, con la misma capacidad, decisión, versión y SHA-256 de argumentos validados. Una llamada directa al registry o un payload cambiado no llega al proveedor del dominio.

## Estado y concurrencia

`AiActionStatus`: `PENDING`, `RUNNING`, `SUCCESS`, `FAILED`, `CANCELLED`. `AiActionPolicy` y `policyVersion` preservan la decisión tomada; `argumentDigest` vincula la confirmación con el payload exacto. `result` guarda el resultado validado o un código de error tipado y sanitizado.

`POST /api/intelligence/actions/:actionId/confirm` hace compare-and-set `PENDING → RUNNING`. Solo quien gana el claim llama una vez a la capacidad. Las confirmaciones posteriores devuelven `ALREADY_CLAIMED` mientras sigue en curso o `ALREADY_EXECUTED` después del éxito. La cancelación también reclama `PENDING` con compare-and-set. La reaper marca `RUNNING` por más de 15 minutos como `FAILED`, cada 5 minutos.

Todas las rutas requieren JWT y consultan por `userId` autenticado. El listado devuelve hasta 100 acciones propias recientes. `GET /api/intelligence/actions/:actionId` devuelve una sola acción propia con el mismo formato que el listado, incluido su `status` final cuando ya se confirmó, canceló o venció; una acción ajena o inexistente responde 404. El export AI incluye payload y resultado; la rama `ai.actions` permite contarlos y borrarlos.

No hay capacidades de dominio `WRITE` registradas todavía; AI-10 aporta el límite común y las siguientes capacidades deberán proponer una política concreta. Sin política expresa, el comportamiento es fail-closed.

## Primera capacidad WRITE: `finance_budget_update_limit`

Finance registra `finance_budget_update_limit` con `effect: WRITE` y `actionPolicy: CONFIRM_REQUIRED`. Cambia el tope (`amountLimit`) de un presupuesto propio para su periodo actual y nunca se aplica dentro del turno.

- **Proponer:** el agente llama la capacidad; el registry valida los argumentos y `AiActionsService` guarda la fila `PENDING` con `originType: AGENT_CONVERSATION`, el `payload` validado y su `argumentDigest`. El turno devuelve la acción en `actions` del evento `done`.
- **Confirmar:** `POST /api/intelligence/actions/:actionId/confirm` reclama `PENDING → RUNNING`, vuelve a verificar política, versión y digest, y ejecuta la capacidad con la API pública de presupuestos (`FinanceFacade`).
- **Rechazos de dominio:** el dominio no se toca y la acción queda `FAILED` con `result.error`:

| Código                     | Cuándo                                                                        |
| -------------------------- | ----------------------------------------------------------------------------- |
| `BUDGET_NOT_FOUND`         | El presupuesto no existe o no es del usuario.                                 |
| `BUDGET_CURRENCY_MISMATCH` | La moneda propuesta no es la moneda base del usuario.                         |
| `BUDGET_LIMIT_CHANGED`     | El tope vigente ya no coincide con el que mostró la propuesta (otra edición). |

Los códigos de dominio viven en `AiDomainErrorCode` (`packages/contracts/src/ai-capabilities.ts`) y se suman a los `CAPABILITY_*` del marco. Los argumentos, la forma de la card y los estados que pinta la web están en [budget-chat.md](budget-chat.md#finance_budget_update_limit-write-confirm_required).
