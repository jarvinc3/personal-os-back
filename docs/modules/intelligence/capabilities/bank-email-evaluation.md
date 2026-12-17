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
  usan titular, tarjeta y comercio ficticios, y muestras anonimizadas propias en
  `packages/intelligence/test/fixtures/bank-email-evaluation/bhd/`. Se miden
  consumo, reverso, transferencia de entrada y salida, transferencia a otros
  bancos (copia del emisor y del beneficiario), aviso de estado de cuenta (en la
  app y de tarjeta de crédito con PDF adjunto), marketing, pago de servicio,
  pago de servicio recurrente, recurrencia rechazada y procesada, y alerta de
  tarjeta con verificación de cheque.
- Popular: depósito de nómina, transferencia instantánea, retiro y consumo con
  tarjeta.
- Qik: depósito ACH, Toke y consumo con tarjeta de crédito.
- Banco Santa Cruz: consumo con tarjeta de crédito y aviso de estado de cuenta.
- APAP: consumo con tarjeta en dólares, pago de tarjeta y aviso de estado de
  cuenta de ahorro.

Las muestras nuevas salen de 41 correos reenviados de los bancos: se quitó la
cabecera de reenvío, se agruparon por banco y formato y se conservó una muestra
por plantilla distinta. Nombres, correos personales, cuentas, tarjetas,
teléfonos, referencias y montos se reemplazaron por valores ficticios
consistentes en `packages/intelligence/test/fixtures/bank-email-evaluation/`.
Los avisos de estado de cuenta conservan solo el cuerpo del correo; los PDF
adjuntos no se versionan.

Cada caso declara `relevance`, `semanticType`, `routes` y, si es un movimiento,
`movementClass`, `direction`, monto, moneda, fecha, comercio y últimos 4. Los
valores cerrados son los mismos de la verificación humana. Un correo que no es
movimiento no debe traer `transaction`.

El conjunto se amplía cuando aparece un banco o un formato nuevo. No usa
correos de usuarios reales ni producción: los fixtures son copias anonimizadas
de dev. Una prueba verifica que no aparezcan el nombre del titular ni números de
tarjeta completos, y que los comercios esperados estén normalizados y excluyan
al titular.

## Ejecución

```bash
pnpm db:generate && pnpm build:packages
GROQ_API_KEY=<clave> pnpm ai:eval:banks

# Un proveedor y modelo concretos, para comparar dos corridas
pnpm ai:eval:banks -- --provider groq --model qwen/qwen3.8-27b

# Un banco o una muestra
pnpm ai:eval:banks -- --bank BHD --limit 4
```

Opciones: `--provider groq|openrouter`, `--model <id>`,
`--bank BHD|POPULAR|QIK|SANTA_CRUZ|APAP`, `--limit <n>`, `--pause-ms <ms>`
(2000 por defecto) y `--out <carpeta>`. Si no se elige proveedor, usa el que
tenga clave. El modelo elegido se aplica a la tarea `EMAIL_CLASSIFICATION`.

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
