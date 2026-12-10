# Evaluación de correos bancarios

Refs: back #655 · #208 (clasificación) · #632 (evaluación del agente).

Mide si un cambio de modelo o de prompt empeora la clasificación de correos
bancarios. Pasa un conjunto anonimizado por el mismo prompt, el mismo JSON
Schema y el mismo validador que usa producción, y compara la etiqueta y cada
campo extraído contra la respuesta correcta.

## Conjunto

El conjunto vive en
`packages/intelligence/src/evaluation/bank-email-evaluation-dataset.ts` y sus
correos en fixtures del repositorio:

- BHD: casos tomados de los 20 correos del piloto v6
  (`packages/intelligence/test/fixtures/bhd-emails/pilot-v6-20.json`), que ya
  usan titular, tarjeta y comercio ficticios. Se miden consumo, reverso,
  transferencia de entrada y salida, aviso de estado de cuenta, marketing y
  pago de servicio.
- Popular y Qik: copias anonimizadas en
  `packages/intelligence/test/fixtures/bank-email-evaluation/`. Nombres,
  montos y referencias se reemplazaron por valores de prueba. Se miden depósito
  de nómina, transferencia, retiro y depósito ACH/Toke.

Cada caso declara `relevance`, `semanticType`, `routes` y, si es un movimiento,
`movementClass`, `direction`, monto, moneda, fecha, comercio y últimos 4. Los
valores cerrados son los mismos de la verificación humana. Un correo que no es
movimiento no debe traer `transaction`.

El conjunto se amplía cuando aparece un banco o un formato nuevo. No usa
correos de usuarios reales ni producción: los fixtures son la copia anonimizada
del piloto de dev. Una prueba verifica que no aparezcan el nombre del titular ni
números de tarjeta completos.

## Ejecución

```bash
pnpm db:generate && pnpm build:packages
GROQ_API_KEY=<clave> pnpm ai:eval:banks

# Un proveedor y modelo concretos, para comparar dos corridas
pnpm ai:eval:banks -- --provider groq --model qwen/qwen3.8-27b

# Un banco o una muestra
pnpm ai:eval:banks -- --bank BHD --limit 4
```

Opciones: `--provider groq|openrouter`, `--model <id>`, `--bank BHD|POPULAR|QIK`,
`--limit <n>`, `--pause-ms <ms>` (2000 por defecto) y `--out <carpeta>`. Si no se
elige proveedor, usa el que tenga clave. El modelo elegido se aplica a la tarea
`EMAIL_CLASSIFICATION`.

La corrida es en proceso y no escribe en la base: usa `AiInferenceGateway` con
telemetría apagada y un limitador de ritmo sin estado. No es un gate del CI.

## Informe

Cada corrida escribe un `.json` comparable y un `.md` legible en
`reports/bank-email-evaluation/` (ignorada por git). El JSON incluye:

- `totals` con precisión de clasificación, de campos y casos completos;
- `byBank` con el mismo corte por banco;
- `bySemanticType` por etiqueta esperada;
- `byField` por cada campo extraído;
- `cost` con tokens, latencia y costo conocido;
- `cases` con la etiqueta esperada, la obtenida y cada campo fallido con su
  valor esperado y el obtenido.

La precisión de clasificación exige coincidir en relevancia, tipo semántico y
rutas. Las rutas se comparan como conjunto. Las fechas se comparan como instante
y los textos sin distinguir mayúsculas ni espacios repetidos. Una llamada que
falla el esquema se reintenta con la reparación de producción; el caso queda
marcado como `repaired`.
