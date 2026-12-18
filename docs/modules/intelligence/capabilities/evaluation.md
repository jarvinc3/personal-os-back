# Evaluación del agente

Refs: back #632, #661 · relacionado con #630 (modelos por tarea), #619 y sus
lotes de paridad (#637, #638, #639, #640, #641, #717 y #718), las tandas de cobertura
(#712, #713, #714, #715, #716 y #718) y #622 (acciones).

Mide, sin intervención humana, si el agente elige la herramienta correcta y si
le pone los argumentos correctos ante pedidos reales en español. Sirve para
detectar regresiones y para comparar modelos por tarea.

## Qué mide

Un conjunto de pedidos escritos en español, cada uno con la herramienta
esperada y, cuando corresponde, sus argumentos esperados. La ejecución devuelve
tres precisiones separadas:

| Precisión    | Qué responde                                                           |
| ------------ | ---------------------------------------------------------------------- |
| Herramienta  | ¿Llamó a la herramienta que resuelve el pedido?                        |
| Argumentos   | ¿Le puso el mes, el tope, la cuenta o el importe correctos?            |
| Vista previa | ¿La tarjeta de la acción dice lo que el back calcula para esa llamada? |

La vista previa solo existe en el lote 5, el de las acciones que confirman
siempre: es la tarjeta que el usuario ve antes de aprobar. El informe también
corta por lote de paridad, por módulo, por modelo, por tipo de pedido (lectura,
escritura, dato faltante, pedido sin herramienta) y por forma de escribir
(directa, coloquial, ambigua).

`VERIFICADO` (código y pruebas):

- Conjunto: **438 casos** en ocho grupos, uno por lote de paridad, con **al menos dos casos por capacidad registrada**:
  - Lote 1 (#637, #712), 128 casos: `agent-evaluation-cases-finance.ts`, incluida la tanda 1 de lecturas de detalle de Finanzas.
  - Lote 2 (#638), 26 casos: metas de ahorro, préstamos, cobros y el vínculo de un movimiento, en `agent-evaluation-cases-lot-2.ts`.
  - Lote 3 (#639), 38 casos: suscripciones, comercios y las consultas del módulo, en `agent-evaluation-cases-lot-3.ts`.
  - Lote 4 (#640, #716), 28 casos: perfil, inicio de semana, módulos y avisos, con la moneda base y los tipos de cambio, más la consulta de perfil, notificaciones y crear avisos propios, en `agent-evaluation-cases-lot-4.ts`. Jarvin aprobó el 9 dic 2026 que este lote entrara; la tanda 5 lo amplió en #716.
  - Lote 5 (#641), 36 casos: las acciones masivas o destructivas y el borrado del conocimiento de IA, en `agent-evaluation-cases-lot-5.ts`.
  - Lote 6 (#713, #714, #715), 114 casos: altas y ediciones del catálogo y la planificación, las acciones de la tanda 3 de Finanzas (confirmar, devolver a pendiente, borrar y quitar asignaciones) y las importaciones, conciliaciones, integridad y logos de la tanda 4, en `agent-evaluation-cases-lot-6.ts`.
  - Lote 7 (#717), 34 casos: correo y propuestas de producto, incluido el paso de Finanzas que crea el producto, en `agent-evaluation-cases-lot-7.ts`.
  - Lote 8 (#718), 34 casos: revisión, verificación, corridas, conocimiento, memorias y señales de Inteligencia, en `agent-evaluation-cases-lot-8.ts`.
- Vistas previas del lote 5: **30 casos** declaran la tarjeta esperada en `agent-evaluation-lot-5-previews.ts`, y el ejecutor la compara con la que calcula el código del back para la misma llamada (`createFinanceEvaluationFacade` responde las lecturas con los datos del escenario; nada se escribe). Una segunda prueba de arquitectura, `apps/api/src/architecture/ai-evaluation-previews.architecture.spec.ts`, comprueba en el CI que la tarjeta del back sigue coincidiendo con la declarada.
- Cobertura: una prueba exige que ninguna capacidad registrada de los proveedores de Finanzas, del paso de producto, de los ajustes, de la cuenta, de notificaciones y de Inteligencia (conocimiento, correo, revisión y corridas, memorias y señales) quede sin casos, y el informe publica en `uncoveredTools` las que aparezcan.
- Reglas de comparación: `agent-evaluation-matcher.ts`.
- Ejecutor, alcance de herramientas y turno: `agent-evaluation-runner.ts`, `agent-evaluation-turn.ts` con `resolveToolScope`.
- Informe y comparación: `agent-evaluation-report.ts` y `agent-evaluation-markdown.ts`.
- Comando: `scripts/ai/evaluate-agent.ts`. `package.json` todavía no expone el alias `ai:eval`; usa `pnpm exec ts-node -r tsconfig-paths/register scripts/ai/evaluate-agent.ts` mientras siga faltando, y ten en cuenta que `.github/workflows/ai-evaluation.yml` invoca `pnpm ai:eval`.

**Decisión de diseño.** El issue pedía unos 50 pedidos por módulo; hay 128 en el
lote 1 para que cada capacidad del registro de ese momento tuviera al menos dos
casos. Un
conjunto de 50 con 17 herramientas dejaría capacidades sin medir, y la precisión
de selección no significaría nada con una sola opción por pedido. Una ejecución
completa sigue costando centavos.

## Reglas del conjunto

- Las herramientas esperadas se nombran **como están en el registro**: los
  proveedores de Finanzas, de la cuenta, de notificaciones y de Inteligencia
  (conocimiento, correo, revisión, memorias y señales) más la incorporada
  `ask_user`. Una prueba de arquitectura
  (`apps/api/src/architecture/ai-evaluation-dataset.architecture.spec.ts`) falla
  si el conjunto pide un id que el registro no conoce, si una capacidad queda con
  menos de dos casos o si alguna no tiene ninguno.
- **El lote va en el grupo, no en el caso:** cada archivo de casos declara sus
  pedidos y el conjunto les pone el lote al armarlos. Agregar un caso no puede
  olvidarse de declarar a qué lote pertenece.
- Una escritura del lote 5 puede declarar `expectedPreview` (`total`, `summary`
  y `examples`). Solo se califica cuando la herramienta decisiva es la esperada;
  si el back no puede calcularla, el caso queda como fallo de vista previa con
  su motivo, no como «sin calificar».
- Un caso puede declarar herramientas alternativas que también resuelven el
  pedido; cuentan como acierto de herramienta y no se les puntúan argumentos.
- Los argumentos se comparan como **subconjunto**: lo que el caso no menciona no
  se evalúa. Un importe se lee igual como `8000` o `8000.00`; un separador de
  miles no se perdona, porque el esquema de la capacidad lo rechaza.
- Los pedidos no llevan datos personales: usan el escenario sintético descrito
  abajo.

## Cómo se califica un turno

El ejecutor corre el mismo turno que el chat, con el mismo prompt de sistema
(`AiContextAssembler`) y las mismas herramientas del alcance de la vista:

1. El modelo recibe el pedido y las herramientas.
2. Una **lectura** que el caso no pedía se responde con los datos del escenario y
   el turno sigue: el agente necesita los ids de la cuenta, la categoría o el
   movimiento antes de proponer.
3. Una **escritura** o una pregunta **cierran el turno**: la escritura queda como
   propuesta y **nunca se aplica** ni se confirma.
4. Se califica la llamada decisiva: la herramienta esperada, la primera escritura
   o `ask_user`. Si la esperada nunca llega, se califica la primera llamada que
   el agente hizo, para que el informe muestre qué eligió en su lugar.

El tope es de cuatro llamadas al modelo por caso, igual que el turno real.

## Escenario sintético

`agent-evaluation-scenario.ts` define el mes actual (`2026-12`), la moneda base
(`DOP`), la zona horaria, los valores por defecto del perfil y los datos que el
agente ve como contexto del módulo: dos cuentas, una tarjeta, cinco categorías,
tres presupuestos y dos movimientos. Los lotes nuevos suman su parte en archivos
propios, todos con ids fijos: metas de ahorro, préstamos con su plan de cuotas y
cobros (`agent-evaluation-scenario-planning.ts`); suscripciones, comercios,
recurrentes, estados de cuenta e instituciones
(`agent-evaluation-scenario-subscriptions.ts`); tipos de cambio
(`agent-evaluation-scenario-settings.ts`); papelera, importación de estado de
cuenta y conciliación (`agent-evaluation-scenario-recycle-bin.ts`); las
lecturas de correo y propuestas (`agent-evaluation-scenario-email.ts`); y las
lecturas que la vista previa del lote 5 necesita, incluido el impacto de cada
borrado (`agent-evaluation-scenario-previews.ts`). El agente ve eso y no
los datos del usuario QA, por dos razones:

- Las lecturas que el agente recibe son deterministas, así que dos ejecuciones
  se comparan sin depender de lo que haya en desarrollo ese día.
- La evaluación no lee ni escribe la base, no pide sesión y no puede tocar datos
  de nadie.

**Decisión de diseño (no estaba en el issue).** El issue pedía correr «contra el
entorno de desarrollo con el usuario QA». Se corre en el mismo entorno y con los
mismos modelos configurados, pero **en proceso**: el detalle de una conversación
publica las llamadas sin argumentos (`ai-conversation-tools.ts`), así que por
HTTP no se puede medir la precisión de argumentos. La contrapartida es que el
contexto del módulo es sintético y no el del usuario QA real (sembrado por
`scripts/seed-qa-user-dev.ts`, `qa-user@personal-os.dev`; en el issue aparece
como `qapos`).

## Ejecución

```bash
pnpm db:generate && pnpm build:packages
GROQ_API_KEY=<clave> pnpm exec ts-node -r tsconfig-paths/register scripts/ai/evaluate-agent.ts

# Un modelo concreto, para comparar dos ejecuciones
pnpm exec ts-node -r tsconfig-paths/register scripts/ai/evaluate-agent.ts -- --provider groq --model qwen/qwen3.8-27b

# Menos casos, o sin pausa entre llamadas
pnpm exec ts-node -r tsconfig-paths/register scripts/ai/evaluate-agent.ts -- --limit 10 --pause-ms 0

# Comparar con la ejecución anterior
pnpm exec ts-node -r tsconfig-paths/register scripts/ai/evaluate-agent.ts -- --against reports/ai-evaluation/<archivo>.json
```

Opciones: `--provider groq|openrouter`, `--model <id>`, `--module <slug>`,
`--limit <n>`, `--pause-ms <ms>` (2000 por defecto, para no chocar con el límite
de llamadas por minuto del proveedor), `--out <carpeta>` y
`--against <informe.json>`.

Cada ejecución escribe dos archivos en `reports/ai-evaluation/`: el informe
`.json` (lo que se compara) y el mismo informe en `.md` (lo que se lee). La
carpeta está en `.gitignore`: los informes no se commitean, se guardan como
artefacto del workflow.

## Ejecución nocturna

`.github/workflows/ai-evaluation.yml` corre todos los días a las 02:00 de
`America/Santo_Domingo` (06:00 UTC) y también a mano. **No** se dispara en
`pull_request` ni en `push`: no es un gate del CI y no bloquea un PR. Una prueba
(`scripts/lib/agent-evaluation-workflow.spec.ts`) verifica los disparadores.

Necesita `GROQ_API_KEY` u `OPENROUTER_API_KEY` en los secretos del repositorio.
Si ninguna está configurada, el trabajo termina con un aviso y no falla: los
PRs no dependen de él. El informe queda como artefacto por 90 días.

**Decisión de diseño.** Los informes no se commitean porque cambian en cada
ejecución y ensuciarían el historial; el artefacto y el `.md` de la salida
alcanzan para comparar, y `--against` acepta cualquier ruta.

## Costo de cada ejecución

- Una ejecución completa hace **una llamada al modelo por caso** (438 hoy) más
  una por cada lectura previa a una escritura y por cada ronda extra.
- El informe suma los tokens de entrada y salida que informó el proveedor y
  calcula el costo con la tabla de `inference-pricing.ts`. Un modelo sin tarifa
  publicada deja el costo marcado como **incompleto** en vez de inventarlo.
- Con las tarifas de la tabla y el tamaño del prompt del chat (herramientas más
  contexto del módulo, unos 2 000 tokens de entrada por llamada), una noche
  cuesta **alrededor de 4 centavos de dólar por modelo medido**. La cifra exacta
  de cada ejecución queda en `cost.costUsd` del informe: no se estima a mano.
- Comparar dos modelos duplica esa cifra. Medir más módulos o más casos crece
  en forma lineal con la cantidad de llamadas; el paso del tiempo no la cambia.

## Cómo se extiende

- **Un caso nuevo:** se agrega al archivo del lote con su `expectedTool` y, si
  aplica, `expectedArgs`. Si pide una lectura que el escenario no sirve, hay que
  sumar su resultado en `EVALUATION_READ_RESULTS`.
- **Un lote nuevo:** un archivo de casos y una entrada en
  `AI_EVALUATION_CASE_GROUPS`; el informe lo corta solo.
- **Un módulo nuevo:** se agrega su proveedor a `capabilityDefinitions()` del
  script y a `EVALUATED_MODULES`; el informe lo corta solo.
- **Una capacidad nueva:** el ejecutor salta los casos cuya herramienta no está
  registrada y los informa aparte (`toolUnavailable`), y la prueba de
  arquitectura falla mientras no tenga sus dos casos, así que no pasa
  desapercibida. Se le agregan sus casos y se sube
  `AI_EVALUATION_DATASET_VERSION`.
- **Una vista previa del lote 5:** el caso declara `expectedPreview` y el código
  del back la calcula. Si una acción cambia su texto o su total, la prueba de
  arquitectura de vistas previas lo dice; se actualiza
  `agent-evaluation-lot-5-previews.ts` a mano, con la tarjeta nueva revisada.
