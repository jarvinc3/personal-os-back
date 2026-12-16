# Registro de capacidades (AI-8)

Las capacidades pertenecen al módulo que las implementa. Ese módulo entrega al registry una definición con nombre, descripción, versión, efecto y esquemas JSON de entrada/salida, además de validadores ejecutables. El paquete neutral `@personal-os/contracts` define el contrato sin importar Nest, Prisma, SDKs ni paquetes de dominio.

`AiCapabilityRegistry` valida definiciones al registrarlas, rechaza IDs duplicados, publica descriptores sin callbacks internos y ejecuta proveedores sin conocer sus implementaciones. Antes de invocar el proveedor valida los argumentos; después valida el resultado. Los validadores y esquemas forman una sola definición propiedad del módulo.

`apps/api` compone los proveedores mediante `AI_CAPABILITY_PROVIDERS`. Cada proveedor recibe un `AiExecutionContext` creado por el host con usuario, invocación y correlación; esos campos nunca se aceptan desde argumentos generados por el modelo. Un proveedor puede declarar que no está disponible para ese contexto; el registry responde con `CAPABILITY_UNAVAILABLE` sin afectar otras capacidades.

El registry también delega la lectura de contexto al proveedor del módulo y las opciones de una pregunta de entidad (`listEntityOptions`): el primer proveedor disponible que maneje el tipo responde `value` y `label` con los datos del propio usuario, o `null` para que siga el siguiente. Una pregunta de cuenta, tarjeta, categoría o institución nunca usa opciones escritas por el modelo. La infraestructura de AI no importa Finance ni ejecuta una selección central por dominio. Los descriptores `WRITE` requieren `actionPolicy`; AI-10 impone el claim auditable antes de cualquier ejecución y mantiene los `READ` sin el ciclo de acciones.

## Alcance de herramientas por módulo (#619)

`resolveToolScope` (`packages/intelligence/src/capabilities/ai-tool-scope.ts`) es una función pura: recibe las capacidades registradas, el módulo de la vista y los módulos activos del usuario, y devuelve las capacidades del turno más si puede pedir escrituras. No toca la base ni el modelo.

| Vista del chat                                 | Herramientas del turno                                                           |
| ---------------------------------------------- | -------------------------------------------------------------------------------- |
| Módulo activo con capacidades                  | Todas las de ese módulo, lecturas y escrituras                                   |
| Chat general                                   | Lecturas de todos los módulos activos                                            |
| Chat general, después de `request_write_tools` | Lo anterior más las escrituras del módulo concedido, el resto de la conversación |
| Presupuesto de IA agotado                      | Solo lecturas; sin `request_write_tools` ni `remember_user_data`                 |
| Módulo inactivo, inexistente o sin capacidades | Se lee como chat general                                                         |
| Capacidades de la cuenta                       | Siempre disponibles; sus escrituras se piden igual que las de un módulo          |
| Módulo `ai` activo                             | Revisión, verificación, conocimiento, memorias, señales y corridas propias       |

- **El alcance de la cuenta** (`ACCOUNT_SCOPE_MODULE_SLUG`) es para las capacidades que no pertenecen a un módulo de features: el perfil, el inicio de semana, los módulos y las notificaciones. No tienen fila en `modules`, así que ningún interruptor las apaga; se comportan como un módulo siempre activo y sus escrituras se conceden con `request_write_tools({ moduleSlug: "account" })`. Detalle en [herramientas de la cuenta](../../users/capabilities/agent.md).
- **El módulo `ai`** es el de Inteligencia: declara las lecturas y escrituras de revisión, verificación, conocimiento, memorias, señales y corridas de la tanda 7 (#718), además de `ai_knowledge_delete` (#641). Su interruptor es el de `modules` y sus capacidades responden `CAPABILITY_UNAVAILABLE` cuando está apagado. Las lecturas no piden confirmación; las escrituras irreversibles siempre confirman y las reversibles siguen `ai.confirmBeforeActions`. Vaciar los datos de la cuenta, las ramas de datos y resetear el correo no se declaran.
- **El módulo de la vista** es el primer segmento de `route` (`/finance/planes` → `finance`). Solo cuenta si está activo en `user_modules` y si hay capacidades registradas para él; una vista como `/settings` o `/home` es chat general.
- **Módulo activo** significa una fila de `user_modules` con `isEnabled: true`, la misma regla que usa el proveedor de Finanzas para decir si está disponible. Un usuario sin la fila no tiene el módulo activo.
- **`request_write_tools({ moduleSlug })`** es una herramienta incorporada del chat general: carga las escrituras de un módulo activo para la siguiente iteración del turno, dentro del tope de cuatro llamadas al modelo por mensaje. Una negativa llega al modelo con un motivo en español y no suma herramientas: `MODULE_REQUIRED`, `MODULE_NOT_FOUND`, `MODULE_NOT_ACTIVE` o `MODULE_WITHOUT_WRITE_TOOLS`.
- **La concesión dura la conversación** (decisión del owner, 9 dic 2026, [#635](https://github.com/jarvinc3/personal-os-back/issues/635)): lo que concede `request_write_tools` sigue cargado en los mensajes siguientes de esa conversación, así que el mensaje siguiente no gasta una de las cuatro rondas del turno en volver a pedirlo. Una conversación nueva empieza sin escrituras concedidas y otra conversación del mismo usuario no hereda nada: es por conversación y por módulo.
- **De dónde sale la concesión**: de los resultados guardados de `request_write_tools` en el historial, con `grantedWriteModuleSlugs` (`packages/intelligence/src/capabilities/ai-write-tool-grants.ts`). No hay columna nueva en la base ni migración. El turno lee el historial completo, no solo los 24 mensajes que entran al prompt, así que una concesión de hace muchos mensajes sigue contando. Una negativa guardada no concede nada.
- **Cada turno vuelve a comprobar** el módulo activo y el presupuesto de IA: una concesión guardada no reactiva un módulo que se desactivó después ni salta el freno con el presupuesto agotado. Ver [usage-budget.md](usage-budget.md).
- **Cargar escrituras no ejecuta nada**: cada escritura sigue los tres niveles de confirmación de [#618](https://github.com/jarvinc3/personal-os-back/issues/618) y una acción con origen en un correo siempre confirma ([#625](https://github.com/jarvinc3/personal-os-back/issues/625)).
- **Presupuesto agotado**: con `writesAllowed: false`, el alcance deja solo lecturas y el orquestador bloquea cualquier escritura que el modelo intente, sin `429`. Ver [usage-budget.md](usage-budget.md).
- **El contexto se rearma** con el módulo recién cargado, para que el modelo vea también sus datos cortos (mes actual, moneda base) y no tenga que leerlos aparte.
- **Sin perfil disponible** (el orquestador no recibe `UsersService`) no se filtra por módulo y las escrituras se siguen pidiendo. En la aplicación real `UsersModule` es global, así que ese caso solo aparece en pruebas.
- La llamada a `request_write_tools` emite sus propios eventos `tool_start` y `tool_end`, y queda en el historial como cualquier otra herramienta; ese resultado es el que se lee en los mensajes siguientes.

Una capacidad puede declarar además una vista previa de lo que va a afectar ([acciones](actions.md#vista-previa-de-lo-afectado-641)); el registry la valida y el servicio de acciones la guarda con la propuesta.

Las herramientas incorporadas de la conversación (`remember_user_data`, `request_write_tools` y `ask_user`) no son capacidades de módulo: las suma el orquestador y no pasan por el registry. `ask_user` se suma siempre, porque preguntar un dato no escribe nada; con el presupuesto de IA agotado el chat sigue pudiendo preguntar y recibir respuestas, aunque no proponga escrituras.

Paridad con la web y brechas pendientes: [tool-parity.md](./tool-parity.md).
