# Evaluación del agente

Refs: back #632 · relacionado con #630 (modelos por tarea) y #622 (acciones).

Mide, sin intervención humana, si el agente elige la herramienta correcta y si
le pone los argumentos correctos ante pedidos reales en español. Sirve para
detectar regresiones y para comparar modelos por tarea.

## Qué mide

Un conjunto de pedidos escritos en español, cada uno con la herramienta
esperada y, cuando corresponde, sus argumentos esperados. La ejecución devuelve
dos precisiones separadas:

| Precisión   | Qué responde                                                     |
| ----------- | ---------------------------------------------------------------- |
| Herramienta | ¿Llamó a la herramienta que resuelve el pedido?                  |
| Argumentos  | ¿Le puso el mes, el tope, el presupuesto o el importe correctos? |

El informe también corta por módulo, por modelo, por tipo de pedido (lectura,
escritura, dato faltante, pedido sin herramienta) y por forma de escribir
(directa, coloquial, ambigua).

`VERIFICADO` (código y pruebas):

- Conjunto: `packages/intelligence/src/evaluation/agent-evaluation-cases-finance.ts`, 53 casos de Finanzas.
- Reglas de comparación: `agent-evaluation-matcher.ts`.
- Ejecutor y alcance de herramientas: `agent-evaluation-runner.ts` con `resolveToolScope`.
- Informe y comparación: `agent-evaluation-report.ts`.
- Comando: `pnpm ai:eval` (`scripts/ai/evaluate-agent.ts`).

## Reglas del conjunto

- Las herramientas esperadas se nombran **como están en el registro**: las
  capacidades de `packages/finance/src/ai/` más las incorporadas del chat
  (`ask_user`). Una prueba de arquitectura
  (`apps/api/src/architecture/ai-evaluation-dataset.architecture.spec.ts`)
  falla si el conjunto pide un id que el registro no conoce.
- Un caso puede declarar herramientas alternativas que también resuelven el
  pedido; cuentan como acierto de herramienta.
- Los argumentos se comparan como **subconjunto**: lo que el caso no menciona no
  se evalúa. Un importe se lee igual como `8000` o `8000.00`; un separador de
  miles no se perdona, porque el esquema de la capacidad lo rechaza.
- Los pedidos no llevan datos personales: usan el escenario sintético descrito
  abajo.

## Cómo se califica un turno

El ejecutor corre el mismo turno que el chat, con el mismo prompt de sistema
(`AiContextAssembler`) y las mismas herramientas del alcance de la vista:

1. El modelo recibe el pedido y las herramientas.
2. Una **lectura** se responde con los datos del escenario y el turno sigue.
3. Una **escritura** o una pregunta **cierran el turno**: la escritura queda como
   propuesta y **nunca se aplica** ni se confirma.
4. Se califica la llamada decisiva: la lectura pedida, la primera escritura o
   `ask_user`. Sin llamadas, el turno cuenta como «respondió sin herramientas».

El tope es de cuatro llamadas al modelo por caso, igual que el turno real.

## Escenario sintético

`agent-evaluation-scenario.ts` define el mes actual (`2026-12`), la moneda base
(`DOP`), la zona horaria, los valores por defecto del perfil y tres
presupuestos con ids fijos. El agente ve eso como contexto del módulo, no los
datos del usuario QA, por dos razones:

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
GROQ_API_KEY=<clave> pnpm ai:eval

# Un modelo concreto, para comparar dos ejecuciones
pnpm ai:eval -- --provider groq --model qwen/qwen3.8-27b

# Menos casos, o con otra pausa entre llamadas
pnpm ai:eval -- --limit 10 --pause-ms 0

# Comparar con la ejecución anterior
pnpm ai:eval -- --against reports/ai-evaluation/<archivo>.json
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

- Una ejecución completa hace **una llamada al modelo por caso** (53 hoy) más
  una por cada lectura previa a una escritura: entre 57 y 65 llamadas.
- El informe suma los tokens de entrada y salida que informó el proveedor y
  calcula el costo con la tabla de `inference-pricing.ts`. Un modelo sin tarifa
  publicada deja el costo marcado como **incompleto** en vez de inventarlo.
- Con las tarifas de la tabla y el tamaño del prompt del chat (herramientas más
  contexto del módulo, unos 2 000 tokens de entrada por llamada), una noche
  cuesta **alrededor de 2 centavos de dólar por modelo medido**. La cifra exacta
  de cada ejecución queda en `cost.costUsd` del informe: no se estima a mano.
- Comparar dos modelos duplica esa cifra. Medir más módulos o más casos crece
  en forma lineal con la cantidad de llamadas; el paso del tiempo no la cambia.

## Cómo se extiende

- **Un caso nuevo de un módulo con capacidades:** se agrega a
  `agent-evaluation-cases-finance.ts` con su `expectedTool` y, si aplica,
  `expectedArgs`. Si pide una lectura que el escenario no sirve, hay que sumar su
  resultado en `EVALUATION_READ_RESULTS`.
- **Un módulo nuevo:** se agrega a `EVALUATED_MODULES` en el script, a
  `moduleContexts` y a `readResults`; el informe lo corta solo.
- **Capacidades del lote 1 de paridad (#637):** todavía no existen en `develop`,
  así que el conjunto no las pide. Cuando entren, cada una se agrega con sus
  casos. El ejecutor salta los casos cuya herramienta no está registrada y los
  informa aparte (`toolUnavailable`), de modo que una capacidad nueva se nota en
  el informe en vez de bajar la precisión en silencio.
