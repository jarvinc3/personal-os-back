# Changelog

Formato basado en [Keep a Changelog](https://keepachangelog.com/es/1.1.0/) y [SemVer](https://semver.org/lang/es/). Reglas y ejemplo en [docs/reference/changelog-guide.md](./docs/reference/changelog-guide.md).

## [0.159.2] - 2026-12-29

### Cambiado

- La prueba `packages/config/src/env.schema.spec.ts` usa `https://personalos.colladostudio.dev` como URL web de ejemplo, en lugar del dominio antiguo de Vercel.

## [0.159.1] - 2026-12-28

### Corregido

- Los correos de `Transacciones entre mis productos` de BHD que informan una transacción rechazada o no aplicada («La transacción realizada no pudo ser aplicada», «Motivo de rechazo») quedan como aviso sin movimiento (`FIN_ACCOUNT_NOTICE`) en lugar de importarse como pago de tarjeta confirmado o transferencia; cubre destino tarjeta de crédito, cuenta y la variante a otros bancos, y conserva los pagos de tarjeta exitosos con su número de confirmación.
- La ingesta de Finance descarta directamente cualquier señal con `bankStatusNormalized` `DECLINED`, `REJECTED` o `FAILED`, incluidos los pagos de tarjeta, sin crear movimientos en el libro ni enviarla a revisión, sin importar el banco ni si vino por parser fijo o IA (#766).

## [0.159.0] - 2026-12-28

### Agregado

- El ajuste de saldo (`POST /api/finance/balance-adjustments`) acepta `kind: 'RETURN' | 'LOSS'` solo en cuentas `INVESTMENT`: registra un movimiento `ADJUSTMENT` con descripción «Rendimiento» o «Pérdida», expone `adjustmentKind` en la respuesta y actualiza el saldo y la meta dedicada vinculada sin contar como ingreso ni gasto del resumen ni crear categoría. `RETURN` exige subir el saldo y `LOSS` bajarlo; otro tipo de cuenta o tarjeta responde 400 `ADJUSTMENT_RETURN_NOT_ALLOWED` y una dirección opuesta 400 `ADJUSTMENT_RETURN_SIGN_MISMATCH`. Sin `kind` el ajuste sigue siendo una corrección (`Reajuste de saldo`); en cuentas bancarias y tarjetas no se admite marcar rendimiento.
- Las metas dedicadas exponen en su historial (`GET /api/finance/savings-goals/:id/allocations` y `/contributions`) los ajustes de rendimiento y pérdida de la cuenta vinculada con `kind` `RETURN` o `LOSS`, distintos de un aporte EARMARK.
- La migración `20261228130000_fin_transaction_adjustment_kind` agrega el enum `fin_transaction_adjustment_kind` y la columna nullable `fin_transactions.adjustment_kind`; las filas existentes quedan como correcciones. `swagger-spec.json` publica `kind`, `adjustmentKind` y los valores `RETURN`/`LOSS` del historial.

## [0.158.0] - 2026-12-28

### Agregado

- Importación por correo de aportes y retiros de fondos como transferencias de dos patas entre cuentas del usuario. El proveedor, servicio o concepto del correo se cruza con los aliases del catálogo global y con las instituciones de inversión del usuario, sin un parser por fondo: una sola cuenta de inversión compatible registra la transferencia banco → fondo o fondo → banco; sin cuenta deja el movimiento en revisión con `TRANSFER_FUND_ACCOUNT_NOT_FOUND` y una propuesta de institución/cuenta `INVESTMENT` sin número; varias cuentas quedan en revisión para elegir destino. Los avisos fallidos o pendientes no crean movimiento, los pagos recurrentes que no coinciden con un fondo siguen como débito/gasto, y dos avisos del mismo movimiento se deduplican por cuentas, monto, moneda y fecha cercana (#756).
- La clasificación y la señal conservan `serviceProvider`, `serviceName` y `serviceDescription`; el pago de servicio recurrente de BHD tiene lectura determinista del aviso satisfactorio y del aviso no aplicado, que no crea transacción. `POST /api/intelligence/email/product-proposals/:proposalId/approve` acepta propuestas de cuenta `INVESTMENT` con `lastFour: null` y las crea sin número; el contrato OpenAPI publica `lastFour` nullable. Sin migración ni reprocesamiento de correos antiguos (#756).

### Cambiado

- Regla general de moneda para movimientos importados por correo: si el correo no trae moneda y `accountNumberLast4` identifica una sola cuenta activa, se hereda la moneda de esa cuenta; en aportes y retiros de fondos manda la moneda de la cuenta origen y, si no hay una cuenta origen clara, el movimiento queda en revisión (#756).

## [0.156.0] - 2026-12-28

### Agregado

- Modo `DEDICATED` real en metas de ahorro: una cuenta `INVESTMENT` o `SAVINGS` sin otras metas se activa como meta dedicada 1:1 con `POST /api/finance/savings-goals` y `mode: DEDICATED`; `currentAmount` refleja el saldo de la cuenta y se actualiza con cada transferencia, movimiento confirmado, ajuste de saldo o recálculo de integridad, sin aportes EARMARK. Se rechaza en `CHECKING`/`CASH` (400 `DEDICATED_ACCOUNT_TYPE_NOT_ALLOWED`), sobre cuentas con metas EARMARK (`409 ACCOUNT_HAS_EARMARK_GOALS`), con asignaciones manuales (`409 GOAL_DEDICATED_USES_ACCOUNT_BALANCE`) y al cambiar el modo por `PATCH` (`409 GOAL_MODE_NOT_CHANGEABLE`); una cuenta con meta dedicada no admite otras metas (`409 ACCOUNT_HAS_DEDICATED_GOAL`). Eliminar la meta conserva la cuenta y su saldo. La migración agrega el índice único parcial cuenta↔meta dedicada y alinea las metas dedicadas existentes al saldo de su cuenta. `swagger-spec.json` y la documentación HTTP documentan activar/desactivar dedicado y el significado de `currentAmount` en `DEDICATED`.

### Cambiado

- La sugerencia de aporte tras una transferencia (`suggestGoalId` y `suggestGoalIds`) solo apunta a metas EARMARK incompletas de la cuenta destino; una cuenta dedicada no sugiere un aporte manual porque su progreso ya sigue el saldo.

## [0.154.0] - 2026-12-28

### Agregado

- `POST /api/finance/transfers` devuelve `suggestGoalIds` con las metas de ahorro incompletas de la cuenta destino, ordenadas por `createdAt` y `id` ascendentes, cuando hay más de una; el campo queda documentado en OpenAPI (`TransferResponseDto`).

### Corregido

- La sugerencia de aporte tras una transferencia solo considera metas incompletas y devuelve `suggestGoalId` únicamente cuando hay exactamente una, sin elegir una meta al azar cuando la cuenta tiene varias.

## [0.152.0] - 2026-12-28

### Cambiado

- El número de cuenta es opcional en cuentas `INVESTMENT` y en cualquier cuenta de una institución `digital_wallet`: se crean y editan sin `accountNumber` ni `accountNumberLast4`. `CHECKING` y `SAVINGS` de banco (incluido Qik) y de cooperativa siguen exigiendo uno de los dos; si se envía un número se conserva la regla de 4 a 34 dígitos. Varias cuentas sin número en la misma institución son válidas. En edición, `accountNumberLast4: null` quita el número en cuentas que lo permiten, y cambiar de tipo o institución a un caso que lo exige lo rechaza. La importación por correo tolera cuentas sin número. `swagger-spec.json` y la documentación publican la condición; el agente aplica la misma regla (#752).

## [0.151.0] - 2026-12-28

### Agregado

- Catálogo global de instituciones financieras en la tabla `fin_institution_catalog` (separada de `FinInstitution` y no por usuario), creada y sembrada con las 39 entradas aprobadas en la migración `20261228100000_fin_institution_catalog`. Conserva el `subtype` detallado y deriva el tipo de API (`banco`, `neobanco`, `microfinanza` y `asociacion_ahorro` → `bank`; `cooperativa` → `credit_union`; `fintech` y `billetera_digital` → `digital_wallet`; `broker`, `broker_internacional`, `safi` y `fondo` → `broker`), con dominio de sitio, `emailDomains` (BHD solo acepta `bhd.com.do` exacto), `matchAliases`, color opcional, `registroSIMV` y notas. Sin subtype `publico`, sin `bhd-fondos-i` y sin flag `notificaEmail`; incluye Qik como `neobanco`/`bank` y suma López de Haro, Vimenca, Promerica, BDI y Alaver.
- `GET /api/finance/institution-catalog` de solo lectura (Bearer y módulo Finance) devuelve el catálogo en el orden de la semilla; `swagger-spec.json` publica la ruta y `InstitutionCatalogEntryResponseDto`. La búsqueda de aliases del catálogo reconoce fondos en el texto (por ejemplo «Aporte Alcanza» → Alcanza).

### Cambiado

- La detección de propuestas de productos en correos resuelve la institución candidata con `fin_institution_catalog` (`emailDomains`, `emailSubdomains`, dominio de sitio canónico y nombre corto) en lugar de la lista hardcodeada de bancos conocidos, conservando los detectores de BHD y Popular y la derivación genérica de dominios con indicador bancario.

## [0.149.3] - 2026-12-28

### Corregido

- Eliminar una cuenta con dinero apartado en una meta de ahorro (`currentAmount > 0`) responde 409 `ACCOUNT_HAS_GOAL_MONEY` y no borra nada, también en el borrado definitivo; eliminar una institución con una cuenta en esa situación responde el mismo conflicto. Si las metas están en 0 el borrado sigue, quedan sin cuenta y al restaurar la cuenta desde la papelera vuelven a enlazarse las que siguen sin cuenta. El mensaje `ACCOUNT_HAS_GOAL_MONEY` ahora habla de archivar o eliminar (#750).

## [0.149.2] - 2026-12-28

### Corregido

- Crear una meta de ahorro `EARMARK` con un saldo inicial mayor que el saldo libre de la cuenta, o cambiar su cuenta a una con saldo libre insuficiente, responde 409 `EARMARK_EXCEEDS_BALANCE` y no guarda cambios; la regla también aplica al crear y editar por el agente (#749). Las metas `DEDICATED` no usan esta validación de apartado.

## [0.149.1] - 2026-12-28

### Seguridad

- `axios` sube de `1.20.0` a `1.23.0` en la dependencia directa y en el override de `pnpm-workspace.yaml` para cerrar GHSA-6746-99mh-37fc, que afectaba a `>=1.7.6 <1.21.0` y hacía fallar `pnpm audit --prod --audit-level=high` en el job `checks`. El lockfile resuelve `axios` 1.23.0 también bajo `@nestjs/axios`; sin cambios en el código de la aplicación. Quedan siete avisos moderados fuera del gate.

## [0.147.2] - 2026-12-21

### Agregado

- `FinMerchant` suma `kind` (`FinMerchantKind`: `MERCHANT` | `ORIGIN`) con migración que crea el enum, pasa a `ORIGIN` los comercios que solo tienen movimientos `CREDIT` y actualiza las claves únicas de comercios y alias para que el mismo nombre y alias puedan coexistir en ambos tipos. Un comercio con movimientos de ambos tipos queda como `MERCHANT`. `GET /api/finance/merchants` filtra por `kind` y cada respuesta incluye `kind`; `POST /api/finance/merchants` acepta `kind` (por defecto `MERCHANT`). El alta, la edición, la importación y los recurrentes derivan el tipo del movimiento (`CREDIT` → `ORIGIN`; el resto → `MERCHANT`), resuelven el comercio dentro de ese tipo, bloquean fusionar tipos distintos con 400 y solo buscan duplicados dentro del mismo tipo.
- `GET /api/finance/transactions` acepta `amountMin` y `amountMax` (números ≥ 0 con hasta dos decimales) para filtrar por `amount` original de la pata origen; un rango invertido responde 400. `swagger-spec.json` publica el enum, el campo `kind`, el filtro `kind` y los parámetros de monto.

## [0.147.1] - 2026-12-21

### Corregido

- Las propuestas de tarjeta de APAP y Banco Santa Cruz usan el nombre comercial del producto en lugar de la etiqueta literal del correo: APAP propone «Visa Gold Sirena APAP» y Banco Santa Cruz «Clásica». El detector genérico quita las muletillas de plantilla (`de Crédito`, `titular-`).
- El descubrimiento de propuestas consulta primero los bancos conocidos y valida en memoria los dominios con indicador bancario genérico en lotes acotados, así los remitentes no bancarios con el indicador solo en un subdominio no consumen el límite de 200 ni desplazan a los bancarios.
- BHD queda limitado a su dominio exacto `bhd.com.do` en la tabla de bancos de propuestas, el detector y la documentación; los subdominios como `alertas.bhd.com.do` no generan propuestas.

## [0.147.0] - 2026-12-19

### Agregado

- Las propuestas automáticas de productos detectados en correos amplían su cobertura a Qik, APAP, Banco Santa Cruz y cualquier otro banco reconocido por la IA: un detector genérico comparte las reglas de clasificación de Popular y crea tarjetas y cuentas a partir de los últimos 4 y la clase de movimiento extraídos, sin parsers determinísticos nuevos. Qik (`qik.do`, `qik.com.do` y subdominios), APAP (`apap.com.do` y subdominios) y Banco Santa Cruz (`bsc.com.do`, `santacruz.com.do`, `bancosantacruz.com.do`) normalizan la institución y la clave de deduplicación a un dominio canónico; un banco no listado con indicador bancario en su dominio deriva la institución del dominio registrable.
- El descubrimiento multibanco mantiene el filtro bancario en la consulta, incluido el disparo automático al enrutar la señal y la búsqueda manual "Buscar en correos", sin que los remitentes no bancarios consuman el límite de 200.
- Los dominios por defecto de remitentes bancarios que llegan a la IA incluyen `apap.com.do`, `bsc.com.do` y `santacruz.com.do` (y sus subdominios), para que los avisos de APAP y Banco Santa Cruz se clasifiquen y puedan generar propuestas.

### Cambiado

- El detector de Popular comparte las reglas de movimiento, últimos 4, moneda y tarjeta con el detector genérico sin cambios en sus propuestas; el detector de BHD se mantiene intacto.

## [0.146.2] - 2026-12-21

### Corregido

- `GET /api/finance/transactions/:id` y el listado agrupado (`groupOperations=true`) resuelven el origen y el destino de un pago de tarjeta por `legRole`: la cuenta es el origen y la tarjeta el destino (`transferToCardId` y `transferToCardName`), también cuando el detalle se abre desde la pata `DESTINATION`.
- Los pagos de tarjeta vuelven con `type: 'CARD_PAYMENT'` y `operationType: 'CARD_PAYMENT'` en lugar de `TRANSFER`; el filtro `type=CARD_PAYMENT` lista solo pagos de tarjeta y `type=TRANSFER` deja de incluirlos. `swagger-spec.json` publica el valor nuevo de `operationType` y la documentación HTTP lo refleja. Sin migración.

## [0.146.1] - 2026-12-19

### Corregido

- `pnpm ai:eval` ejecuta la evaluación del agente con `scripts/ai/evaluate-agent.ts`; el workflow `.github/workflows/ai-evaluation.yml` deja de invocar un script inexistente. Una prueba verifica que el workflow solo invoque scripts definidos en `package.json` raíz (#744).
- El evaluador del agente compila contra el contrato actual de modelos de IA y vistas previas (#744).

## [0.146.0] - 2026-12-19

### Agregado

- `POST /api/finance/imports/review/:id/resolve` acepta la acción `CONFIRM_CARD_PAYMENT` con `cardId` y/o `accountId` opcionales para confirmar un pago de tarjeta desde la cola de revisión. Solo aplica a imports `CARD_PAYMENT`, equivale a estado `CONFIRMED`, conserva las validaciones de tarjeta de crédito, cuenta de origen, moneda, duplicados y referencia, y queda auditada en `fin_signal_import_resolutions`. La migración agrega el valor al enum de auditoría y `swagger-spec.json` publica la acción nueva; el agente puede usar la misma acción en `finance_import_review_resolve`.

### Corregido

- Los correos BHD "Transacciones entre mis productos" cuyo destino es una tarjeta de crédito propia se clasifican como pago de tarjeta confirmado (`CARD_PAYMENT`, `COMPLETED`, confianza 0.99 y evidencia `Número de confirmación: <ref>`); las transferencias entre productos propios no cambian su estado.
- Al resolver un import, el motivo de revisión anterior se limpia cuando el registro deja de estar en `REVIEW_REQUIRED`.

## [0.145.0] - 2026-12-19

### Agregado

- Las propuestas de productos detectados en correos amplían su cobertura a Banco Popular (`popularenlinea.com` y subdominios, `popular.com.do`): los retiros y consumos con tarjeta proponen la tarjeta de débito y su red, y también la cuenta asociada cuando el correo la trae; las tarjetas de crédito se proponen como `CREDIT` y las transferencias y nóminas como `ACCOUNT`. La institución se propone con nombre, dominio del remitente y país `DO`.
- La detección de propuestas corre automáticamente al terminar de enrutar una señal de correo de Finance que queda en revisión, sin intervención manual, de forma idempotente y aislada para que un fallo no afecte el routing ni el sync.

### Cambiado

- El descubrimiento de propuestas acepta los dominios de bancos soportados en lugar de solo `bhd.com.do`, conserva la deduplicación por dominio, tipo y últimos 4 contra productos y propuestas existentes, y respeta las propuestas descartadas sin volver a crearlas ni sumarles evidencia.

## [0.144.0] - 2026-12-18

### Agregado

- La extracción de estados de cuenta (`statement-extraction-v3`) lee la Fecha de Corte (`cutoffDate`) separada de la fecha límite de pago y la guarda en `parsed.header.cutoffDate`; el inicio y el fin resueltos quedan en `parsed.period` y el fin en `FinCardStatement.cycleEnd`, sin migración (#741).

### Cambiado

- El periodo de un estado de cuenta sin rango impreso termina en la Fecha de Corte (fin del día) y nunca en la fecha límite de pago; sin Fecha de Corte se mantiene la última línea (#741). El inicio es el día siguiente al cierre del estado anterior importado de la misma tarjeta o cuenta (`READY` o `APPLIED`), o la primera línea si no hay anterior, y el periodo se amplía siempre para cubrir todas las líneas del estado (#741).

## [0.143.8] - 2026-12-18

### Agregado

- Fixture sintético anonimizado del estado de cuenta PDF de tarjeta de crédito Qik (3 páginas, solo RD$), generado por `build-fixtures.mjs` ampliado, y pruebas de `PdfjsStatementTextExtractor` sobre el PDF con detección de banco Qik; sin datos personales reales, red ni LLM.
- El prompt de `AiStatementExtractor` (`statement-extraction-v3`) reconoce los alias de Qik (`Balance al corte anterior`, `Monto mínimo a pagar`), el período `DD mmm - DD mmm YYYY` con cruce de año, la columna `Fecha` frente a `Entrada`, los créditos con `- RD$` (pagos, cashback y rebates) y omite las secciones `Información Adicional` y `Definiciones`.

## [0.143.7] - 2026-12-17

### Cambiado

- La documentación se alinea con el código actual de `develop`: se retiró la excepción obsoleta de AI-0, se actualizaron entorno, base de datos, colas, seguridad, contratos de Finanzas e Intelligence, scripts, CI y el historial del refactor, y se corrigieron enlaces rotos. Sin cambios de comportamiento (#737).

## [0.143.6] - 2026-12-17

### Agregado

- Fixtures sintéticos anonimizados de estados de cuenta PDF de APAP (ahorro y tarjeta) y BHD (tarjeta de crédito), generados con `build-fixtures.mjs` ampliado a varias páginas, y pruebas de `PdfjsStatementTextExtractor` sobre esos PDF; sin datos personales reales, red ni LLM.
- El prompt de `AiStatementExtractor` (`statement-extraction-v2`) reconoce los alias de BHD y APAP (`Balance Disponible`, `Pago mínimo total`, `Pague antes de`), las columnas y secciones en pesos y dólares, los pagos a la tarjeta como crédito, las fechas cortas `DD/MM` y las páginas de ayuda o secciones informativas que no son movimientos.

## [0.143.5] - 2026-12-17

### Seguridad

- El texto de correo bancario se enmascara antes de construir los payloads que viajan a proveedores externos de IA (#734): el nombre del titular y sus variantes se sustituyen por `[TITULAR]`, los correos personales por `[EMAIL]` conservando el dominio bancario del remitente, las cédulas y documentos por `[DOCUMENTO]`, los teléfonos por `[TELEFONO]` y las cuentas o tarjetas largas por `****` más sus últimos 4 dígitos. Montos, monedas, fechas, comercios, estados bancarios, referencias y últimos 4 se conservan, y el texto crudo guardado no cambia.
- El enmascaramiento cubre el clasificador de correo y su muestra de auditoría, las vistas de correo, revisión, señales y propuestas del agente, y el asunto del contexto de enriquecimiento de comercios. La exclusión del titular (#729) reconoce `[TITULAR]` para no crear un comercio con el nombre del titular ni con el placeholder.

## [0.143.4] - 2026-12-17

### Agregado

- El conjunto de evaluación de correos bancarios suma 15 fixtures anonimizados de BHD, Popular, Qik, Banco Santa Cruz y APAP, sacados de 41 muestras reenviadas y deduplicados por banco y plantilla: transferencias entre productos propios y a otros bancos (copia del emisor y del beneficiario), recurrencias rechazada y procesada, pago de servicio recurrente, consumo con tarjeta con verificación de cheque, consumo de Popular, Qik y Banco Santa Cruz, consumo en dólares y pago de tarjeta de APAP, y avisos de estado de cuenta de BHD, Banco Santa Cruz y APAP. Nombres, correos, cuentas, tarjetas, teléfonos, referencias y montos se reemplazaron por valores ficticios; las pruebas cubren estructura, anonimización, normalización de comercios, exclusión del titular y los formatos fijos de BHD.

## [0.143.3] - 2026-12-17

### Agregado

- La categorización de movimientos importados desde correos usa tres capas: primero la categoría del comercio o alias existente (con la edición manual como verdad definitiva), luego la pista `categoryNameHint` del clasificador de correo restringida a las categorías visibles del usuario y, para un comercio nuevo, una sola llamada de enriquecimiento con IA que puede proponer nombre limpio, categoría visible y alias de un comercio existente (#730).
- El resultado del enriquecimiento se guarda en el comercio y las transacciones siguientes lo reutilizan sin volver a llamar a la IA. Un fallo, timeout, baja confianza o categoría fuera de la lista deja el movimiento guardado con `categoryId = null`; las transferencias y retiros de cajero siguen sin categoría y no disparan enriquecimiento (#730).
- Editar la categoría de un movimiento confirma esa categoría como manual en su comercio, para que las importaciones posteriores no la cambien (#730).

### Corregido

- El comercio se resuelve o crea antes de fijar la categoría del movimiento, así el primer movimiento de un comercio nuevo recibe la categoría que el comercio acaba de obtener (#730).

## [0.143.2] - 2026-12-17

### Agregado

- Replay administrativo `POST /api/intelligence/admin/signals/replay` (solo `ADMIN`) para recuperar señales de correo atascadas cuyo evento `ai.signal.routed` quedó en `DEAD`: simulación por defecto (`dryRun`), filtros por usuario, rango de fechas UTC y lote, o lote explícito `signalIds`, y resultado por señal (`IMPORTED`, `DUPLICATE`, `REVIEW_REQUIRED`, `SKIPPED`, `ERROR`). Reentrega por el mismo `AiSignalRouter` que usa el worker, respeta `SignalImportPlanGuard`, la deduplicación por `importReference` y las revisiones (solo recalcula las reintentables por destino), cierra el evento `DEAD` como `COMPLETED` y no depende de Redis ni de BullMQ; repetir el replay no duplica transacciones y un lote ya importado informa cuántas señales ya estaban importadas ([#728](https://github.com/jarvinc3/personal-os-back/issues/728)).
- `OutboxRelay` registra un log de severidad `error` con evento, señal, usuario, intentos y error cuando un evento pasa a `DEAD`, y `AiSignalStuckAlertScheduler` avisa cada cinco minutos si las señales `ROUTED` sin consumo superan el umbral configurado en código ([#728](https://github.com/jarvinc3/personal-os-back/issues/728)).

### Corregido

- Las transacciones válidas por correo sin comercio o sin categoría se guardan con `merchantId`/`categoryId` nulos y sin crear comercios ni categorías genéricas; el replay conserva esa regla y la cubre con pruebas unitarias, e2e y de integración ([#728](https://github.com/jarvinc3/personal-os-back/issues/728)).

## [0.143.1] - 2026-12-17

### Corregido

- Los comercios de correo se normalizan mejor: `normalizeMerchant` quita sufijos de pasarela unidos con guion (`-w`, `-wb` y equivalentes) y descriptores de uso, periodo o eslogan después de la marca, de modo que `Uber Rides-w` y `Uber` comparten clave, `Policia Nacional-wb` queda como `Policia Nacional` y `CURSOR USAGE MID SEP` como `CURSOR`. La sugerencia de duplicados propone `Ubr` junto a `Uber` sin abrir falsos positivos entre siglas cortas ([#729](https://github.com/jarvinc3/personal-os-back/issues/729)).
- Las transferencias entrantes cuyo ordenante es el propio titular ya no usan su nombre como comercio ni crean un comercio con él: el parser BHD y la clasificación por modelo quitan ese `merchant` y el movimiento queda con «Comercio desconocido» y `merchantId = null`. Una contraparte con otro nombre se sigue usando ([#729](https://github.com/jarvinc3/personal-os-back/issues/729)).

## [0.143.0] - 2026-12-16

### Agregado

- El agente de Inteligencia completa la tanda 7 de cobertura (#718) con 17 herramientas del módulo `ai` declaradas con la definición única de acciones (#622): lecturas de la cola de revisión, grupos de revisión, corridas, conocimiento, exportación de datos propios, memorias y señales; y escrituras para verificar grupos, correos y lotes, evaluar y comparar corridas, y editar, confirmar, descartar o borrar memorias. Las lecturas nunca crean acciones pendientes, usan los mismos servicios y validaciones que su ruta REST y devuelven solo los campos mínimos: la cola y las señales omiten huellas y extractos internos, las señales y los grupos quedan acotados y la exportación devuelve solo los datos del usuario autenticado.
- Las verificaciones de correos y grupos son irreversibles, confirman siempre (`ALWAYS`) y su vista previa muestra los correos o grupos afectados con la etiqueta resultante; el lote acepta hasta 20 correos y, si se supera, responde `VERIFICATION_BATCH_TOO_LARGE` con un motivo en español sin verificar nada. Borrar o descartar una memoria también confirma siempre, es irreversible y muestra el dato con el aviso «Esta acción no se puede deshacer». Editar o confirmar una memoria y evaluar o comparar corridas siguen `ai.confirmBeforeActions`; las dos primeras se deshacen restaurando el contenido y la confirmación anteriores, y las corridas no ofrecen deshacer. Todas las escrituras publican vista previa y se recalcula al confirmar. Un id ajeno responde como no encontrado y `GET /users/me/data/branches`, el vaciado de datos y el reset del correo siguen fuera del agente.
- La evaluación del agente suma el lote 8 (34 casos de revisión, verificación, corridas, conocimiento, memorias y señales). El lote 7 sigue siendo el de correo y propuestas (#717).

## [0.142.0] - 2026-12-16

### Agregado

- El agente consulta el correo conectado y gestiona las propuestas de producto detectadas en correos con 16 herramientas del módulo `ai` (#717): estado del correo, lista y detalle de mensajes con solo asunto, remitente, fecha, estado y clasificación, uso de clasificación, dataset, diagnóstico OAuth, enlace de conexión, sincronización, sync BHD de piloto, muestra de correos, búsqueda, edición, aprobación y descarte de propuestas. Las lecturas nunca crean acciones pendientes y el texto de correo viaja delimitado como dato; nunca se envían cuerpo, destinatarios ni encabezados. Sincronizar, iniciar la muestra y buscar propuestas siguen `ai.confirmBeforeActions` y publican su vista previa; editar, aprobar y descartar una propuesta siempre confirman por nacer de un correo, y aprobar y descartar son irreversibles con aviso «Esta acción no se puede deshacer». Aprobar una propuesta que crea producto en Finanzas se registra con `proposeGroup` en dos pasos con el mismo `group_id` (Inteligencia y Finanzas). Las operaciones del piloto responden `CAPABILITY_UNAVAILABLE` en producción, igual que su ruta REST.
- Se actualizan la evaluación del agente con el lote 7 (34 casos), las etiquetas de herramientas y la documentación de paridad, acciones y datos enviados al modelo. Quedan fuera `GET /users/me/data/branches`, el consentimiento de correo, los enlaces para compartir cobros y `POST /intelligence/email/reset`.

## [0.141.0] - 2026-12-16

### Agregado

- El agente consulta la cuenta y las notificaciones y crea avisos propios con las cinco herramientas de la tanda 5 ([#716](https://github.com/jarvinc3/personal-os-back/issues/716)): `user_profile_get` (`GET /api/users/me`, solo nombre, zona horaria, idioma, inicio de semana, módulos activos y versión de Novedades vista), `notification_list` (`GET /api/notifications`, paginada y solo del usuario autenticado), `notification_unread_count` (`GET /api/notifications/unread-count`), `user_release_notes_seen_mark` (`PATCH /api/users/me/release-notes-seen`) y `notification_create` (`POST /api/notifications`, siempre para el usuario autenticado). Las dos escrituras son reversibles, siguen `ai.confirmBeforeActions`, publican vista previa y se deshacen (vuelven a la versión anterior de Novedades o borran el aviso creado); toda acción con origen en un correo siempre confirma. Las lecturas no crean acciones pendientes y el perfil no expone ajustes de IA. Quedan fuera `GET /api/users/me/data/branches`, borrar la cuenta, vaciar sus datos y los tokens push. Incluye paridad con las rutas REST, aislamiento entre usuarios, vista previa de las escrituras y dos casos nuevos por herramienta en la evaluación del agente.

## [0.140.0] - 2026-12-16

### Agregado

- El agente cubre importaciones, conciliaciones, integridad y logos con 19 herramientas nuevas, declaradas con `defineAiAction` y con la misma validación que la ruta REST: `finance_statement_import_get`, `finance_import_review_list`, `finance_reconciliation_status`, `finance_reconciliation_list`, `finance_reconciliation_get`, `finance_integrity_check`, `brand_search`, `finance_card_statement_import`, `finance_account_statement_import`, `finance_statement_import_line_update`, `finance_statement_import_discard`, `finance_card_statement_update`, `finance_import_review_resolve`, `finance_reconciliation_delete`, `finance_integrity_recalculate`, `finance_institution_logo_set`, `finance_merchant_logo_set`, `finance_merchant_logo_delete` y `finance_subscription_logo_set` ([#715](https://github.com/jarvinc3/personal-os-back/issues/715)).
- Descartar una importación, borrar una conciliación, recalcular la integridad y quitar el logo propio confirman siempre, publican su vista previa y avisan que no se puede deshacer. Resolver una revisión, cambiar una línea o editar un estado de cuenta también confirman siempre; las subidas de PDF y los logos de marca siguen `ai.confirmBeforeActions`.
- El chat sigue sin recibir archivos: las subidas de PDF validan el destino y responden `STATEMENT_IMPORT_REQUIRES_WEB_UPLOAD` para que el agente pida subir el documento desde la web; los logos usan el dominio devuelto por `brand_search`.

## [0.139.0] - 2026-12-16

### Agregado

- El agente crea y edita cuentas, tarjetas y sus saldos o límites, categorías, instituciones, comercios, presupuestos, préstamos, cobros, recurrentes, suscripciones, transferencias y pagos de tarjeta: tanda 2 de la cobertura del agente (#713). Finanzas suma veintidós capacidades declaradas con `defineAiAction`, cada una con título en español, versión, vista previa y la misma validación y los mismos servicios que la ruta REST:
  - **Catálogo:** `finance_account_create`, `finance_account_update`, `finance_card_create`, `finance_card_update`, `finance_card_credit_limit_update`, `finance_category_update`, `finance_institution_create` y `finance_institution_update`. El número completo de cuenta no viaja al modelo; solo los últimos cuatro dígitos.
  - **Comercios y presupuestos:** `finance_merchant_update`, `finance_merchant_duplicate_restore` y `finance_budget_update`, que cambia todos los campos del `PATCH` (no solo el tope) y se deshace devolviendo los valores anteriores.
  - **Planificación:** `finance_loan_create`, `finance_loan_update`, `finance_receivable_create`, `finance_receivable_update`, `finance_recurring_create`, `finance_recurring_update`, `finance_subscription_create` y `finance_subscription_update`.
  - **Movimientos pendientes:** `finance_card_balance_update`, `finance_transfer_update` y `finance_card_payment_update`.
- Las escrituras que mueven saldo (`finance_card_balance_update`, `finance_loan_create`, `finance_transfer_update` y `finance_card_payment_update`) declaran `confirmation: ALWAYS` e `IRREVERSIBLE`: confirman aunque `ai.confirmBeforeActions` sea `false`, publican vista previa con los saldos o montos antes y después y el aviso que empieza por «Esta acción no se puede deshacer». Las reversibles siguen la preferencia del usuario y declaran su inversa; toda acción con origen en un correo queda pendiente (#625). Todas publican `preview` y un id ajeno responde como no encontrado con el código de la entidad.
- Un presupuesto se edita por el agente en todos sus campos aceptados por el `PATCH`: nombre, categorías, periodo, tope, umbral de aviso, subcategorías, arrastre y repetición, con su deshacer.
- Pruebas: `finance-create-edit-writes.spec.ts` cubre los niveles, el flujo proponer y confirmar, la preferencia apagada, el origen correo, el aislamiento entre usuarios, el aviso irreversible con el antes y el después, el recálculo de la vista previa y la paridad con el DTO de la ruta REST ante la misma entrada inválida. La tabla de paridad de arquitectura suma las veintidós capacidades y el conjunto de evaluación agrega el lote 6 con cuarenta y cuatro casos; `ai-tool-labels` tiene la etiqueta en español de cada herramienta.
- Documentación actualizada en `docs/modules/finance/contracts/finance-tools.md`, `docs/modules/finance/capabilities/intelligence.md`, `docs/modules/intelligence/capabilities/tool-parity.md` y `docs/modules/intelligence/capabilities/actions.md`.

## [0.138.0] - 2026-12-16

### Agregado

- El agente de Finanzas cubre la tanda 3 de acciones: confirmar, devolver a pendiente y borrar pagos de tarjeta, transferencias y movimientos; quitar la marca de posible duplicado; borrar una moneda guardada de la tarjeta; borrar categorías, presupuestos, comercios, cobros y metas de ahorro; aplicar el saldo a favor de un cobro a otro; y quitar asignaciones de metas, incluido el alias deprecado de aportes. Las dieciséis capacidades nuevas confirman siempre, publican vista previa con movimientos, saldos, dependientes y avance de presupuestos, metas o cobros, y las irreversibles avisan que no se pueden deshacer; usan los mismos servicios y validaciones que la ruta REST y responden no encontrado para un id ajeno ([#714](https://github.com/jarvinc3/personal-os-back/issues/714)).

## [0.137.0] - 2026-12-16

### Agregado

- El agente de Finanzas suma 18 herramientas de lectura que cubren los 19 endpoints de la tanda 1 de cobertura: detalle e historial de cuentas y tarjetas, detalle y movimientos de presupuestos, monedas, resolución de entidades en lote, interpretación de entrada rápida, sugerencia, detalle y duplicados de comercios, detalle y cuotas de préstamos, detalle y asignaciones de metas, y detalle y pagos de suscripciones. Todas son `READ`: usan los mismos servicios y validaciones que su ruta REST, no piden confirmación ni crean acciones pendientes, acotan las páginas a 20 filas por defecto y 50 como máximo, y responden como no encontrado ante un id ajeno. `finance_savings_goal_allocations` cubre también el alias deprecado de contribuciones; el borrador de `finance_quick_entry_parse` no registra ningún movimiento; `GET /users/me/data/branches` queda fuera por ser parte del vaciado de datos. Incluye pruebas de paridad, aislamiento, paginación y borrador sin escritura, y actualiza el conjunto de evaluación del agente ([#712](https://github.com/jarvinc3/personal-os-back/issues/712)).

## [0.136.0] - 2026-12-16

### Agregado

- El chip «Tope de …» de las sugerencias de Planificación trae su propuesta de cambio de tope: `GET /api/intelligence/view-suggestions` publica `action` con `finance_budget_update_limit` en `PENDING` y el tope propuesto que deja el gasto del periodo en el umbral de alerta, redondeado hacia arriba a la unidad. Si la cifra no supera el tope guardado o el umbral es 0, propone el siguiente múltiplo de 100 por encima del tope guardado. La propuesta se confirma o se cancela con las rutas de acciones de AI-10; descartar la sugerencia, vencer su fila o dejar de corresponder a un presupuesto en alerta la cancela. El chip de uso sigue con `action: null` ([#719](https://github.com/jarvinc3/personal-os-back/issues/719)).
- Confirmar la propuesta con un presupuesto que cambió después falla con los códigos tipados que ya existían (`BUDGET_LIMIT_CHANGED`, `BUDGET_CURRENCY_MISMATCH`, `BUDGET_NOT_FOUND`) y no toca el dominio.

## [0.135.22] - 2026-12-13

### Eliminado

- Archify sale del repositorio: se borran `.archify/`, `.agents/skills/archify/` y su entrada en `skills-lock.json`, y la API deja de montar los diagramas como estáticos en `/docs/diagramas` (`apps/api/src/bootstrap/diagram-assets.ts` y su llamada en `main.ts`). Los diagramas viven ahora en `personal-os-web` con un visor interno para ADMIN; ningún endpoint ni dato cambia ([#710](https://github.com/jarvinc3/personal-os-back/issues/710)).

## [0.135.21] - 2026-12-13

### Corregido

- El diario de borrados sube su tope a 20 MB y deja de revelar el valor: el rechazo responde 422 `DELETION_TOO_LARGE` con «Este borrado supera el límite de la papelera. No se eliminó nada.» y sin `sizeBytes` ni `maxBytes` en el cuerpo. El código `SNAPSHOT_TOO_LARGE` desaparece antes de llegar a producción (#708).
- Los `DELETE` de cuentas, tarjetas, instituciones, categorías, comercios y movimientos aceptan `?permanent=true`: el borrado se ejecuta sin guardar snapshot en la papelera, aunque el snapshot habría superado el tope, y la respuesta omite `undoId` porque no hay nada que deshacer. Sin la marca no cambia nada; el cliente solo borra definitivamente cuando lo pide (#708).

## [0.135.20] - 2026-12-13

### Cambiado

- La restauración agrupada del diario lee más claro: `groupClearedRows` separa la agrupación por modelo y destino del `updateMany` que la escribe, `ModelRun` nombra el lote que recibe `createMany`, `addTotal` es la única forma de sumar un importe por clave en `restore-ledger-rows.ts` y los nombres que no decían su rol pasan a `ledgerMovements` y `formatMegabytes`. Sin cambios de comportamiento.

## [0.135.19] - 2026-12-13

### Cambiado

- El historial de acciones del agente filtra por app con el índice `ai_actions_user_module_created_idx` sobre `(user_id, target_module, created_at)`: la migración lo agrega y la lectura de `GET /api/intelligence/actions?module=...` deja de recorrer las acciones del usuario para descartar las de otras apps. Las combinaciones con `state` siguen usando los índices existentes, y el orden, el cursor y la retención no cambian ([#677](https://github.com/jarvinc3/personal-os-back/issues/677)).

## [0.135.18] - 2026-12-13

### Corregido

- Restaurar una entrada de la papelera valida el snapshot antes de escribir. `parseDeletionSnapshot` comprueba el JSON guardado contra un esquema zod con la lista cerrada de modelos del diario y la forma de cada fila, cada enlace y cada actualización; una entrada vieja o dañada —un modelo renombrado, una fila sin `id`, un campo que cambió de nombre— responde 409 `SNAPSHOT_INVALID` con `details.fields` en vez del 500 genérico que daba el delegado de Prisma, no escribe filas y deja la entrada pendiente en el diario (#676).

## [0.135.17] - 2026-12-13

### Cambiado

- El helper de contexto de `roles.guard.spec.ts` recibe un objeto de opciones en vez de tres parámetros posicionales, como pide la convención de TypeScript del repo. Los seis casos y su cobertura no cambian ([#702](https://github.com/jarvinc3/personal-os-back/issues/702)).

## [0.135.16] - 2026-12-13

### Corregido

- El diario de borrados tiene un tope de 10 MB por snapshot, decidido con el dueño del producto en #675. Un borrado cuyo snapshot lo superaría responde 422 `SNAPSHOT_TOO_LARGE` con `details.sizeBytes` y `details.maxBytes`, y el mensaje dice cuánto guardaría y cuál es el tope; `DeletionJournalRepository.record` lo comprueba antes de escribir, dentro de la transacción del borrado, así que no queda entrada en la papelera ni fila borrada. Por debajo del tope todo sigue igual.

## [0.135.15] - 2026-12-13

### Cambiado

- Los paquetes `auth`, `logos` y `users` declaran `@personal-os/contracts` en `dependencies`, y `auth`, `logos`, `users` y `notifications` lo agregan a las referencias de su `tsconfig.json`. La resolución deja de depender del `node_modules` de la raíz y `tsc -b` construye contratos antes que sus consumidores. Solo cambian los manifiestos y el importador de cada paquete tocado en `pnpm-lock.yaml`: sin cambios de código ni de contrato, y `swagger-spec.json` cambia solo en `info.version` ([#693](https://github.com/jarvinc3/personal-os-back/issues/693)).

## [0.135.14] - 2026-12-13

### Corregido

- La documentación de revisión, de contratos de inteligencia y de igualdad de herramientas nombra la ruta real para cambiar la configuración de una app: `PATCH /api/users/me/modules/:slug` con el slug `ai` o `finance`, en vez de rutas que ya no existen. El ejemplo de `config.email` se conserva y la ruta coincide con `swagger-spec.json`. Sin cambios de código ni de contrato ([#681](https://github.com/jarvinc3/personal-os-back/issues/681)).

## [0.135.13] - 2026-12-13

### Cambiado

- `test/integration/ai-retention.integration-spec.ts` comprueba contra PostgreSQL la purga del cuerpo crudo con `AiEmailRetentionScheduler` y las tablas reales: un correo `PROCESSED` importado hace 8 días pierde `rawBody` y conserva el cuerpo canónico, uno pendiente en la cola de revisión lo conserva, la corrida siguiente lo borra después de su verificación humana y uno de 6 días no se toca. Sin cambios de comportamiento ni de contrato ([#680](https://github.com/jarvinc3/personal-os-back/issues/680)).

## [0.135.12] - 2026-12-13

### Corregido

- Restaurar un producto borrado deja de mandar una consulta por fila. La restauración reinserta las filas en un `createMany` por modelo —agrupando rachas consecutivas, así que el padre sigue entrando antes que el hijo—, repone los vínculos que la cascada anuló con un `updateMany` por destino e `id IN (...)` y aplica el saldo y el gasto de presupuesto con un incremento por cuenta, tarjeta y presupuesto, sumado con decimales exactos. Las tarjetas y los presupuestos se leen una sola vez y el emparejamiento de presupuesto por categoría, por categorías del presupuesto y por `includeChildren` se hace en memoria con la misma regla del SQL. El resultado, el 409 y la atomicidad no cambian (#674).

## [0.135.11] - 2026-12-13

### Cambiado

- El guard que exige el rol de IA queda cubierto por pruebas: `roles.guard.spec.ts` comprueba la ruta sin `@Roles`, el 403 sin usuario autenticado, el 403 de un USER y de una cuenta sin fila de rol en una ruta `ADMIN`, y el paso de ADMIN y CONTRIBUTOR, con el `Reflector` y el decorador reales. `ai-roles.service.spec.ts` cubre la asignación a una cuenta sin fila, la promoción a ADMIN con quién la otorgó y la promoción cuando todavía no hay ningún ADMIN. La regla del último ADMIN y la carrera de dos degradaciones ya las cubre `ai-roles.service.last-admin.spec.ts`. Sin cambios de comportamiento ([#679](https://github.com/jarvinc3/personal-os-back/issues/679)).

## [0.135.10] - 2026-12-13

### Corregido

- `PATCH /api/intelligence/admin/roles/:userId` ya no puede dejar la cuenta sin ningún `ADMIN`. La comprobación del último ADMIN y la escritura del rol corren en una sola transacción que bloquea las filas `ADMIN` con `SELECT … FOR UPDATE`: con dos ADMIN y dos degradaciones simultáneas, la segunda espera a la primera y responde 409 con el conteo ya aplicado. Asignar un rol a un usuario sin fila en `user_roles` sigue sin conflicto y el 409 conserva su mensaje (#673).

## [0.135.9] - 2026-12-13

### Corregido

- Las rutas de Finanzas que borran, restauran o fusionan con cascada declaran su propio `@Timeout`: 30 s para institución, cuenta, tarjeta, categoría y comercio —con su borrado, su restauración y la fusión de comercios— y 15 s para un movimiento o una transferencia. El tope global de 5 s cortaba la respuesta de un borrado grande mientras la transacción seguía escribiendo el snapshot del diario y revirtiendo el ledger. Al vencer, `TimeoutInterceptor` responde 408 con `details.code` `REQUEST_TIMEOUT` y `details.maxMs` en vez de un mensaje genérico; repetir con la misma `Idempotency-Key` sigue sin repetir el borrado. El resto de las rutas conserva los 5 s (#672).

## [0.135.8] - 2026-12-13

### Cambiado

- El informe de costo de IA resuelve su filtro por fecha con el índice `ai_inferences_created_at_idx` sobre `created_at` en vez de recorrer la tabla: la migración agrega el índice y las tres agrupaciones (usuario, tarea y conversación) lo comparten. Los totales, el recorte de 90 días, la purga por `expires_at` y el contrato de `GET /api/intelligence/admin/ai-costs` no cambian ([#678](https://github.com/jarvinc3/personal-os-back/issues/678)).

## [0.135.7] - 2026-12-10

### Cambiado

- El resto del back usa las unidades de tiempo de `@personal-os/contracts`. Pasan a `MINUTE_MS`, `HOUR_MS` y `DAY_MS` las licencias de cinco minutos del relé de eventos y del diario de borrados de autenticación, los limitadores y la caché de `apps/api` y de logos, el TTL de idempotencia de un día, la hora del inicio de sesión, los vencimientos de exportación de conocimiento y el margen de fechas del correo de BHD; desaparece la copia local de `DAY_MS` del reporte de costo. Los milisegundos no cambian y el contrato HTTP tampoco (#691).

## [0.135.6] - 2026-12-10

### Cambiado

- Finanzas usa las unidades de tiempo de `@personal-os/contracts`. Desaparecen las diez copias de `MS_PER_DAY`, las tres copias locales de `DAY_MS` y las cuentas de minutos y de días escritas a mano en analítica, balance, tipo de cambio, ledger, planificación, enlaces de cobro, recurrentes, suscripciones y estados de cuenta. Cada ventana conserva sus milisegundos y el contrato HTTP no cambia (#689).

## [0.135.5] - 2026-12-10

### Cambiado

- Las unidades de tiempo se declaran en `@personal-os/contracts` (`SECOND_MS`, `MINUTE_MS`, `HOUR_MS` y `DAY_MS`). Inteligencia usa esas constantes en sus vencimientos, ventanas y reintentos en vez de repetir la cuenta; desaparecen las copias locales de minuto y de día y las dos formas del día. Los milisegundos resultantes no cambian (#687).

## [0.135.4] - 2026-12-10

### Cambiado

- Los estados (`COMPLETE` e `INCOMPLETE`) y los códigos (`MISSING_RATE` y `MISSING_CREDIT_LIMIT`) del reporte de balance se declaran solo en `shared/domain/balance-sheet-report.ts`. El servicio de buckets, la unión del reporte y el DTO de analítica los usan; los enums publicados conservan sus valores y su orden. Sin cambios de comportamiento (#685).

## [0.135.3] - 2026-12-10

### Cambiado

- Inteligencia reutiliza los tipos que ya existen: `EmailProductType` se declara una vez en el contrato de propuestas de correo y lo usan los nueve puntos que lo repetían; la sugerencia de vista toma `AiActionPolicy` del contrato y `AiActionStatus` de la base. Solo cambian tipos: los valores, las validaciones y las respuestas siguen igual (#683).

## [0.135.2] - 2026-12-10

### Cambiado

- El tipo de movimiento de Finanzas se declara solo en `shared/domain/transaction-status.ts`: `ManualTransactionType` para gastos e ingresos y `FinTransactionTypeValue` para los cinco valores. Los módulos que repetían la unión, desde el ledger hasta las señales y la captura rápida, usan esos tipos. Sin cambios de comportamiento ni del contrato (#671).

## [0.135.1] - 2026-12-10

### Corregido

- Limpieza de la evaluación nocturna después de #661 (#669), sin cambio de comportamiento: `createFinanceEvaluationFacade` ya no declara `pendingDeletions` (ninguna vista previa lo usa y duplicaba el formato de clave de `recycleBinEntryKey`), los conteos de IA del escenario se leen con un solo `createEvaluationKnowledgeCountsReader`, el runner nombra `GradedPreview` en vez de repetir el tipo anónimo, `scoreOutcomes` calcula cada dimensión con `scoreDimension`, la prueba de arquitectura compara los lotes contra `AI_EVALUATION_LOTS` y desaparece el export de borrador `EVALUATION_ALERT_ID_REF`. El conjunto, el escenario y la versión `ai-eval-es-v3` no cambian.

## [0.135.0] - 2026-12-10

### Agregado

- Conjunto versionado de correos anonimizados de BHD, Popular y Qik con la clasificación y los campos extraídos esperados. `pnpm ai:eval:banks` mide con el mismo prompt, esquema y reparación que producción, sin base ni telemetría, y publica la precisión por banco, por tipo semántico y por campo en JSON y Markdown. Permite elegir proveedor y modelo; cada caso fallido muestra el campo, el valor esperado y el obtenido. Sin migración ni cambio de contrato HTTP.

## [0.134.1] - 2026-12-09

### Cambiado

- El cuerpo crudo de un correo se borra 7 días después de importarlo en todos los entornos, no solo en producción. La purga diaria conserva el cuerpo mientras el correo siga pendiente en la cola de revisión —sin verificación humana y fuera de `PROCESSED` y `DISCARDED`— y lo borra en la primera corrida posterior a su salida. El cuerpo canónico, el saneado, la clasificación, la evidencia y los movimientos se conservan. Sin cambio de contrato ni migración.
- La regla vive en un solo sitio, `packages/intelligence/src/email/ai-email-retention.ts`: el guardado del correo fecha el vencimiento con `rawBodyRetentionExpiresAt` y la purga filtra con `purgeableRawBodyFilter`. Desaparecen `RAW_RETENTION_DEV_DAYS`, `RAW_RETENTION_PROD_DAYS` y el `NODE_ENV` del persister; «pendiente» usa el mismo filtro que `GET /api/intelligence/review-queue` (`reviewQueuePendingMessageFilter`).
- `.env.example`, `docs/modules/intelligence/capabilities/email-intelligence.md` y los documentos 03, 06 y 10 del programa de Intelligence dicen 7 días en todos los entornos y explican la excepción de revisión ([#656](https://github.com/jarvinc3/personal-os-back/issues/656)).

## [0.134.0] - 2026-12-09

### Agregado

- La evaluación nocturna mide los cinco lotes de paridad (#661): **210 casos** con al menos dos por cada capacidad registrada de Finanzas, de los ajustes de la cuenta y del conocimiento de IA. Los lotes 2 (#638), 3 (#639), 4 (#640, aprobado por Jarvin el 9 dic 2026) y 5 (#641) suman 118 casos sobre metas de ahorro, préstamos, cobros, suscripciones, comercios, consultas, ajustes y acciones destructivas.
- **Vistas previas de acción:** 30 casos del lote 5 declaran la tarjeta esperada (total, resumen y ejemplos) y el ejecutor la compara con la que calcula el código real del back sobre los datos del escenario, sin base y sin escribir nada. `createFinanceEvaluationFacade` responde las lecturas del dominio que la tarjeta necesita, y una prueba de arquitectura comprueba en el CI que la tarjeta sigue coincidiendo.
- El informe corta por lote y suma la precisión de vista previa aparte de herramienta y argumentos; `uncoveredTools` y una sección del markdown nombran las capacidades registradas que ningún caso mide.
- `AI_EVALUATION_DATASET_VERSION` pasa a `ai-eval-es-v3`. El lote se declara en el grupo de casos y no en cada pedido, y el escenario suma los datos de los lotes nuevos en archivos por área, con ids fijos.
- Pruebas: la prueba de arquitectura del conjunto exige dos casos por capacidad, cubre los cinco proveedores de capacidades y falla si alguna queda sin medir; una prueba nueva compara la tarjeta del back con la declarada en cada caso del lote 5.

### Documentado

- `docs/modules/intelligence/capabilities/evaluation.md`: las tres precisiones, los lotes cubiertos, el escenario por área, la vista previa y cómo se extiende.

## [0.133.0] - 2026-12-09

### Agregado

- `GET /api/intelligence/admin/ai-costs?from=AAAA-MM-DD&to=AAAA-MM-DD` publica el costo de IA por usuario, por tarea y por conversación del chat, solo para rol `ADMIN`. Cada grupo cuenta llamadas, fallidas, tokens de entrada y salida, costo conocido y llamadas sin costo; el total sale de la suma de las tareas y el informe agrega el costo medio por día y por usuario con llamadas. El rango se recorta a la retención de 90 días de `ai_inferences` y lo indica en `range.truncated`; si todo el rango quedó fuera, responde 400. Sin migración; `swagger-spec.json` publica la ruta nueva.

## [0.132.0] - 2026-12-09

### Agregado

- Aviso de gasto inusual (#660): al confirmarse un gasto se compara con los gastos de su misma categoría de los últimos 6 meses y se avisa cuando supera el triple de la mediana y además el percentil 90, con el monto, la categoría y cuántas veces lo habitual. Decisión de Jarvin del 9 dic 2026.
- Solo cuentan los gastos: `DEBIT` confirmados con categoría, en la moneda base del usuario (`amount_base_currency`). Quedan fuera las transferencias, los pagos de tarjeta, los ajustes y los movimientos sin categoría.
- Con menos de cinco gastos previos en la categoría no se avisa, y el gasto evaluado no entra en su propio historial.
- El aviso respeta el interruptor `unusualExpense` de `config.notifications` y sale una sola vez por movimiento: editar, deshacer o restaurar no lo repite.
- Pruebas: la mediana y el percentil 90 en los casos límite, el filtro del historial, el texto del aviso y el listener con y sin aviso.

### Documentado

- `docs/modules/finance/capabilities/events.md`: el aviso, su listener y la identidad por `transactionId`.

## [0.131.0] - 2026-12-09

### Agregado

- Un comercio se borra y se recupera desde la papelera (#649): `DELETE /api/finance/merchants/:id` guarda el comercio en `fin_deletion_journal` con sus alias y sus pares descartados, y `POST /api/finance/merchants/:id/restore` lo devuelve. La papelera lo lista con `type: merchant` y su nombre, y un id ajeno o inexistente responde 404.
- **Los movimientos y los patrones recurrentes vuelven a su comercio:** el snapshot guarda en `merchantsCleared` los movimientos y los patrones recurrentes que lo apuntaban; al restaurar, el diario vuelve a enlazarlos. Mientras el comercio está borrado, cada movimiento conserva su nombre en la columna de texto `merchant`, que el borrado nunca toca (decisión de Jarvin del 9 dic 2026).
- `finance_merchant_create` pasa a declarar su deshacer contra la papelera: el historial ofrece el botón y deshacerlo manda el comercio a la papelera. Sale de la lista de acciones reversibles sin deshacer, y `finance_recycle_bin_restore` cubre los once tipos del diario.
- `DELETION_ENTITY` suma `merchant` y `DELETION_MODEL` suma `FinMerchant`, `FinMerchantAlias`, `FinMerchantDuplicateDismissal` y `FinRecurringPattern`. `MerchantsService` expone `delete` y `restore`, y `FinanceFacade` expone `deleteMerchant`.
- Pruebas: borrar y restaurar un comercio por REST y desde el agente, la papelera con su nombre, el snapshot con alias, movimientos y recurrentes, la revinculación al restaurar, el aislamiento entre usuarios y el deshacer de la creación.

### Documentado

- `docs/modules/finance/contracts/http.md`: las dos rutas del comercio, su entrada en la papelera y cómo se reponen los enlaces de sus movimientos y sus patrones recurrentes.
- `docs/modules/finance/contracts/finance-tools.md` y `docs/modules/intelligence/capabilities/tool-parity.md`: el deshacer de `finance_merchant_create` y la papelera con once tipos.

## [0.130.0] - 2026-12-09

### Agregado

- `GET /api/intelligence/messages` y el detalle de un correo publican `classificationProvider` y `classificationModel`: el proveedor y el modelo de la última clasificación. Un correo sin clasificación, o clasificado sin modelo registrado, los devuelve en `null`.
- Cada acción nueva del agente guarda en `ai_actions.provider` y `ai_actions.model` la llamada que la propuso —el turno del chat, la sugerencia de vista o la sugerencia proactiva— y `GET /api/intelligence/actions` con su detalle los publican. Las acciones anteriores al cambio y las propuestas que no pasaron por el modelo devuelven `null`; no se rellenan con un valor supuesto. La migración agrega las dos columnas y es aditiva.
- El resumen de 12 meses de una acción conserva el proveedor y el modelo: es dato operativo, no sensible.
- `swagger-spec.json` y [docs/modules/intelligence/contracts/http.md](docs/modules/intelligence/contracts/http.md) publican los campos nuevos; el cambio es aditivo ([#657](https://github.com/jarvinc3/personal-os-back/issues/657)).

## [0.129.0] - 2026-12-09

### Agregado

- `AI_PRIMARY_PROVIDER_<TAREA>` elige el proveedor principal de cada tarea de IA (`groq` u `openrouter`, default `groq`); el respaldo es el otro proveedor. Un proveedor desconocido falla al arrancar con el nombre de la variable.

### Cambiado

- Cada tarea usa siempre el modelo de su proveedor principal y solo pasa al respaldo cuando el principal falla con un error reintentable, está en enfriamiento por 429 o 402, el limitador de ritmo no le da turno o no tiene clave configurada. Se retira la rotación de proveedores del gateway y del chat. `ai_inferences` sigue guardando el proveedor y el modelo reales, y `fallback_count` marca 1 cuando respondió el respaldo, también en el chat. Si falta la clave del principal, la tarea arranca en el respaldo y se registra un aviso.
- La preferencia `ai.defaultProvider` del perfil sigue mandando en el chat: si tiene clave, ese proveedor es el principal de la conversación y el otro el respaldo, sin volver a alternar.

## [0.128.0] - 2026-12-09

### Agregado

- `swagger-spec.json` se regenera desde el código y publica lo que faltaba desde la v0.124.0: `AiActionPreviewDto`, `AiActionPreviewExampleDto`, el campo `preview` del detalle y del resultado de una acción, y los resultados `PREVIEW_CHANGED` y `UNDONE`. El cambio es aditivo y no altera ningún comportamiento; el cliente web ya puede generar sus tipos desde el contrato.

### Corregido

- El `description` de una meta de ahorro se publica otra vez como texto. La anotación de Swagger de `CreateSavingsGoalDto` no declaraba el tipo desde que el campo acepta `null` (b412b63c) y el contrato lo publicaba como objeto.

## [0.127.0] - 2026-12-09

### Agregado

- El agente ejecuta acciones masivas o destructivas solo tras mostrar qué afectan y confirmarlas: lote 5, el último, de la paridad de #619 (#641). Finanzas suma diecisiete capacidades declaradas con `defineAiAction` y el módulo `ai` una más, cada una con título en español, reversibilidad, nivel de confirmación y vista previa:
  - Borrados que van a la papelera: `finance_account_delete`, `finance_card_delete`, `finance_institution_delete`, `finance_loan_delete` y `finance_transaction_delete`. Llaman al mismo `DELETE` de la ruta REST, con su cascada y sus validaciones, y se deshacen restaurando.
  - Papelera: `finance_recycle_bin_list` (lectura) y `finance_recycle_bin_restore`, que cubre los diez tipos del diario de borrados y se deshace borrando otra vez.
  - Reversiones y fusiones irreversibles: `finance_transaction_reverse`, `finance_transfer_reverse`, `finance_transaction_merge`, `finance_statement_import_apply`, `finance_merchant_merge`, `finance_subscription_cancel`, `finance_receivable_write_off` y `finance_reconciliation_apply`, más la lectura `finance_reconciliation_preview`.
  - Desvincular un movimiento: `finance_transaction_unlink`, con la inversa en `finance_transaction_link` y sin botón de deshacer en el historial.
  - Borrar el conocimiento de IA: `ai_knowledge_delete`, del módulo `ai`, con la oferta de exportar antes y sin bloquear el borrado si el usuario la salta.
- **Vista previa de lo afectado (#641):** una acción puede declarar `preview` y el back la calcula al proponer, con un `summary` en español, el `total` de registros y hasta diez ejemplos. Se guarda en la columna nueva `ai_actions.preview`, se publica en el detalle y en el resultado de la herramienta, y se recalcula al confirmar: si lo afectado cambió, la acción no se aplica, la propuesta sigue pendiente con los números nuevos y la confirmación responde `PREVIEW_CHANGED`.
- **Todo el lote 5 confirma siempre:** las quince escrituras declaran `ALWAYS`, también las reversibles, así que quedan pendientes aunque `ai.confirmBeforeActions` sea `false` (decisión de Jarvin del 9 dic 2026).
- `DeletionImpactService` cuenta lo que un borrado se lleva antes de borrarlo y `DeletionLifecycleService` despacha al `delete` y al `restore` de cada dominio. `FinanceFacade` expone `getRecycleBin`, `pendingDeletions`, `describeDeletion`, `deleteEntity`, `restoreEntity`, `mergeTransaction`, `mergeMerchants`, `merchantMergeImpact`, `cancelSubscription`, `writeOffReceivable`, `getStatementImport` y `applyStatementImport`.
- Códigos de dominio nuevos: `TRANSACTION_NOT_LINKED`, `TRANSACTION_NOT_REVERSIBLE`, `TRANSFER_NOT_REVERSIBLE`, `MERCHANT_MERGE_INVALID`, `TRANSACTION_MERGE_INVALID`, `INSTITUTION_NOT_FOUND`, `DELETION_TARGET_NOT_FOUND`, `DELETION_TARGET_NOT_IN_TRASH`, `RECONCILIATION_TARGET_NOT_FOUND`, `STATEMENT_IMPORT_NOT_FOUND`, `STATEMENT_IMPORT_NOT_APPLICABLE`, `RECEIVABLE_WRITE_OFF_INVALID`, `KNOWLEDGE_DELETE_FAILED` y `CAPABILITY_INVALID_PREVIEW`.
- Pruebas: tabla de niveles que comprueba que ninguna acción del lote se aplica sin confirmación, ni con `confirmBeforeActions: false`; la vista previa de cada acción con su total y sus ejemplos acotados; el recálculo al confirmar y la propuesta que se vuelve a plantear cuando lo afectado cambió; borrar y restaurar con la papelera; la oferta de exportar antes de borrar el conocimiento; paridad de cada capacidad con su ruta REST y la misma entrada inválida por las dos vías, aislamiento entre usuarios, y una prueba que falla si aparece una capacidad de vaciar datos o resetear el correo.

### Documentado

- `docs/modules/intelligence/capabilities/tool-parity.md`: el lote 5 queda implementado con su capacidad declarada por fila, y vaciar los datos de la cuenta y resetear el correo figuran como fuera del agente.
- `docs/modules/finance/contracts/finance-tools.md`: el contrato del lote 5, con entradas, salidas, la vista previa y lo que cada borrado se lleva.
- `docs/modules/intelligence/capabilities/actions.md`: la vista previa de lo afectado, `PREVIEW_CHANGED` y el nivel `ALWAYS` del lote 5.
- `docs/modules/intelligence/capabilities/tools.md` y `datos-enviados-al-modelo.md`: el módulo `ai` en el alcance de herramientas y lo que la vista previa manda al modelo.
- `docs/modules/intelligence/capabilities/knowledge.md`: el borrado de datos de IA desde el agente.

## [0.126.0] - 2026-12-09

### Agregado

- El agente ajusta mi perfil, mis módulos y mis preferencias desde el chat: lote 4 de la paridad de #619 (#640). Nueve capacidades declaradas con `defineAiAction`, cada una con título en español, reversibilidad y forma de deshacer:
  - Ajustes de la cuenta: `user_profile_update` (nombre, avatar, zona horaria e idioma), `user_week_start_update`, `user_module_toggle`, `user_module_settings_update`, `notification_preferences_update` (canales y horario de silencio) y `notification_mark_read`.
  - Ajustes de Finanzas: `finance_base_currency_update` y `finance_notification_preferences_update` (los once avisos del módulo con nombre propio), más la lectura `finance_exchange_rate_list` de hasta 20 monedas.
- **Alcance de la cuenta:** las capacidades que no pertenecen a un módulo de features declaran `moduleSlug: "account"` (`ACCOUNT_SCOPE_MODULE_SLUG`). No tienen fila en `modules`, así que ningún interruptor las apaga y el alcance de herramientas las trata como siempre activas; sus escrituras se conceden con `request_write_tools({ moduleSlug: "account" })`.
- **Cambiar la moneda base siempre confirma:** es reversible y se deshace volviendo a la moneda anterior con su reconversión, pero declara `ALWAYS` porque mueve todos los totales del módulo (decisión de Jarvin del 9 dic 2026). Los ajustes de un módulo rechazan un patch de Finanzas con `baseCurrency` y responden `MODULE_SETTINGS_REQUIRES_DEDICATED_ACTION`.
- **Marcar notificaciones como leídas** cubre una o todas las no leídas, hasta 200 por acción, y se deshace devolviendo a no leídas exactamente las que la acción marcó. Con más sin leer responde `NOTIFICATION_BATCH_TOO_LARGE`; una notificación ajena, `NOTIFICATION_NOT_FOUND`.
- `UsersService` expone `knownModuleSlugs()`, los módulos con descriptor que aceptan un cambio de configuración. `NotificationsService` expone `listUnreadNotificationIds`, `markNotificationsRead`, `markNotificationsUnread` y `notificationReadState`.
- `FinanceFacade` expone `changeBaseCurrency` y `getExchangeRates`; `FinanceFxModule` exporta `ChangeBaseCurrencyUseCase` y `GetExchangeRatesUseCase`.
- `@personal-os/contracts` suma `ACCOUNT_SCOPE_MODULE_SLUG`, `asJsonObject` y `executeDeclaredCapability`, que ejecuta una capacidad declarada con la misma validación que el registry.
- Códigos de dominio nuevos: `USER_NOT_FOUND`, `MODULE_NOT_FOUND`, `MODULE_SETTINGS_REQUIRES_DEDICATED_ACTION`, `NOTIFICATION_NOT_FOUND` y `NOTIFICATION_BATCH_TOO_LARGE`.
- Pruebas: paridad de cada capacidad con su ruta REST y la misma entrada inválida por las dos vías, tabla de niveles, deshacer de cada ajuste, la moneda base pendiente de confirmación con la preferencia apagada, marcar y devolver notificaciones a no leídas, el aislamiento entre usuarios y el módulo apagado que retira sus escrituras aunque estuvieran concedidas.

### Documentado

- `docs/modules/users/capabilities/agent.md`: las acciones de la cuenta, el alcance `account` y lo que queda fuera.
- `docs/modules/intelligence/capabilities/tool-parity.md`: el lote 4 queda implementado y con su capacidad declarada por fila; los ajustes de IA y el consentimiento del correo figuran como fuera de alcance.
- `docs/modules/intelligence/capabilities/tools.md`: el alcance de la cuenta en la tabla del alcance de herramientas.
- `docs/modules/finance/contracts/finance-tools.md`: la moneda base, los tipos de cambio y los avisos de Finanzas.
- `docs/modules/intelligence/capabilities/actions.md`: los niveles del lote 4.

## [0.125.0] - 2026-12-09

### Agregado

- El agente ve y gestiona mis suscripciones y comercios y responde las consultas de Finanzas que antes solo existían en la web: lote 3 de la paridad de #619 (#639). Finanzas suma diecinueve capacidades declaradas con `defineAiAction`, cada una con título en español, reversibilidad y forma de deshacer:
  - Lecturas, que nunca piden confirmación ni crean acciones: `finance_subscription_list`, `finance_subscription_summary` (resumen y desglose en una sola lectura), `finance_subscription_upcoming`, `finance_subscription_alert_list`, `finance_recurring_list`, `finance_merchant_list`, `finance_spending_over_time`, `finance_weekly_summary`, `finance_balance_sheet`, `finance_bank_charge_list`, `finance_card_statement_list`, `finance_card_statement_get` e `finance_institution_list`.
  - Escrituras reversibles: `finance_subscription_pause` y `finance_subscription_resume`, que se deshacen la una con la otra; `finance_merchant_duplicate_dismiss`, que se deshace con el `DELETE` de la misma ruta; `finance_subscription_alert_dismiss` y `finance_merchant_create`, que no ofrecen deshacer.
  - Escritura irreversible que siempre confirma: `finance_subscription_payment_record`.
- **Próximos cobros sin duplicados:** `finance_subscription_upcoming` suma las suscripciones y los patrones recurrentes confirmados, ordena por día y no repite un cobro que ya viene de una suscripción; devuelve 40 filas.
- **Patrimonio honesto:** `finance_balance_sheet` responde `INCOMPLETE` con `issues[]` cuando falta un límite de crédito o un tipo de cambio, y deja `netWorth` y `totalLiabilities` en `null` para que el agente diga qué falta en vez de inventar un total.
- **Lecturas pesadas acotadas:** estados de cuenta de 6 por lectura y 12 como máximo, con el detalle en 20 movimientos y 10 pagos y el total de cada lista aparte; el gasto en el tiempo manda 60 puntos como máximo, con los más recientes y `totalPoints`; el resumen semanal acota sus cuatro listas a 5 y los cargos bancarios a 12 grupos. Los topes y los campos que viajan al modelo están en `docs/modules/intelligence/datos-enviados-al-modelo.md`.
- `FinanceFacade` expone `listSubscriptionPage`, `getSubscription`, `getSubscriptionsBreakdown`, `getUpcomingSubscriptions`, `getUpcomingRecurring`, `listRecurringPatterns`, `dismissAllSubscriptionAlerts`, `pauseSubscription`, `resumeSubscription`, `listMerchantPage`, `getMerchant`, `createMerchant`, `dismissMerchantDuplicate`, `undoDismissMerchantDuplicate`, `dismissedMerchantPairs`, `getSpendingOverTime`, `getWeeklySummary`, `getBalanceSheet`, `listCardStatementPage` y `getCardStatement`, que las capacidades necesitan. `getBalanceSheet` y `getWeeklySummary` se apoyan en `BalanceSheetService` y `WeeklySummaryService`, ahora inyectados en la fachada.
- **Acción reversible sin deshacer:** la definición de una acción acepta `undoOffered: false` para la escritura reversible cuya inversa no devuelve el estado anterior. El registry exige que entonces no declare `undo` ni `undoCheck`, y el descriptor la publica con `undoable: false` y sin botón en el historial.
- Códigos de dominio nuevos: `SUBSCRIPTION_NOT_FOUND`, `MERCHANT_NOT_FOUND`, `MERCHANT_DUPLICATE_NOT_FOUND` y `CARD_STATEMENT_NOT_FOUND`.
- Pruebas: paridad de cada capacidad nueva con su ruta REST y la misma entrada inválida por las dos vías, topes de cada lectura pesada, aislamiento por usuario, el ciclo pausar y reanudar, el deshacer de descartar un duplicado y el pago de una suscripción como pendiente de confirmación y sin deshacer.

### Documentado

- `docs/modules/finance/contracts/finance-tools.md`: el contrato del lote 3, con entradas, salidas, topes y las decisiones de Jarvin del 10 dic 2026 sobre las alertas y el pago de una suscripción.
- `docs/modules/intelligence/capabilities/tool-parity.md`: el lote 3 queda implementado y con su capacidad declarada por fila.
- `docs/modules/intelligence/capabilities/actions.md`: qué significa `undoOffered` y qué capacidades del lote 3 lo usan.
- `docs/modules/intelligence/datos-enviados-al-modelo.md`: el tope de filas y los campos de cada lectura de Finanzas del chat.

## [0.124.1] - 2026-12-09

### Agregado

- Un **conjunto de evaluación en español** del agente en `packages/intelligence/src/evaluation/`: 92 pedidos de Finanzas, cada uno con su herramienta esperada y, cuando corresponde, sus argumentos. Cubre las 17 capacidades que tenía el registro cuando se escribió el conjunto (lote 1 de #637), en casos de lectura, escritura, dato faltante y pedido sin herramienta, con redacción directa, coloquial y ambigua. Los ids de herramienta son los del registro y una prueba de arquitectura falla si el conjunto pide una capacidad que no existe. Las trece capacidades del lote 2 de #638 todavía no tienen casos.
- Un **ejecutor** (`pnpm ai:eval`, `scripts/ai/evaluate-agent.ts`) que corre el conjunto con el prompt de sistema y el alcance de herramientas del chat, responde las lecturas con un escenario sintético y **nunca aplica una escritura**: la escritura se califica por la propuesta. No usa la base ni pide sesión.
- Un **informe** con la precisión de herramienta y de argumentos por módulo, por modelo, por tipo de pedido y por forma de escribir, con tokens, latencia y costo de la ejecución. Se guarda en `reports/ai-evaluation/` como JSON y markdown, y `--against` compara dos ejecuciones con su diferencia en puntos porcentuales.
- `.github/workflows/ai-evaluation.yml`: ejecución nocturna a las 02:00 de `America/Santo_Domingo` y también manual, sin disparador de `pull_request` ni de `push`, con el informe como artefacto. Una prueba verifica que no se dispare en PRs. Si faltan las claves del proveedor, el trabajo avisa y no falla.

### Documentado

- `docs/modules/intelligence/capabilities/evaluation.md`: qué mide, cómo se califica un turno, el escenario sintético, el costo de cada ejecución y cómo se agregan casos y módulos.

## [0.124.0] - 2026-12-09

### Agregado

- El agente opera mis metas de ahorro, mis préstamos y mis cobros desde el chat: lote 2 de la paridad de #619 (#638). Finanzas suma trece capacidades declaradas con `defineAiAction`, cada una con título en español, reversibilidad y forma de deshacer:
  - Lecturas, nunca piden confirmación ni crean acciones: `finance_savings_goal_list`, `finance_loan_list`, `finance_loan_schedule` (24 cuotas por defecto, 60 como máximo), `finance_loan_prepayment_preview`, `finance_receivable_list` y `finance_receivable_get` con sus últimos pagos.
  - Escrituras reversibles: `finance_savings_goal_create`, `finance_savings_goal_update`, `finance_savings_goal_allocate` y `finance_transaction_link`.
  - Escrituras irreversibles que siempre confirman: `finance_loan_pay_installment`, `finance_loan_prepay` y `finance_receivable_payment_record`.
- Deshacer de las cuatro escrituras reversibles: crear una meta la manda a la papelera; editarla devuelve los valores anteriores si nadie los cambió; apartar o retirar elimina la asignación y recalcula el saldo de la meta; unir un movimiento se deshace con `DELETE /api/finance/transactions/:id/link`. Cada inversa comprueba antes que el registro siga como lo dejó la acción.
- El prepago incluye la vista previa: el agente lee `finance_loan_prepayment_preview`, copia sus números en la propuesta y la confirmación rechaza con `LOAN_PREPAYMENT_CHANGED` si el préstamo cambió. Registrar el pago de un cobro es irreversible por decisión de Jarvin del 9 dic 2026: siempre confirma y no tiene deshacer.
- `FinanceFacade` expone `getSavingsGoal`, `getSavingsGoalContribution`, `removeSavingsGoalContribution`, `deleteSavingsGoal`, `listReceivables`, `getReceivable`, `listReceivablePayments`, `getLoan` y `previewLoanPrepayment`, que las capacidades necesitan.
- Códigos de dominio nuevos: `SAVINGS_GOAL_NOT_FOUND`, `SAVINGS_GOAL_WITHDRAWAL_EXCEEDS_AVAILABLE`, `LOAN_NOT_FOUND`, `LOAN_PREPAYMENT_CHANGED`, `RECEIVABLE_NOT_FOUND`, `RECEIVABLE_EXCESS_UNRESOLVED`, `TRANSACTION_LINKED`, `TRANSACTION_LINK_INVALID` y `TRANSACTION_LINK_TARGET_NOT_FOUND`.
- Pruebas: tabla de niveles por acción, paridad de cada capacidad con su ruta REST, deshacer de metas y del vínculo, aislamiento entre usuarios y el flujo de pagar una cuota con confirmación obligatoria.

### Cambiado

- El contrato HTTP no cambia: las rutas son las mismas y las capacidades las reutilizan. El plan de cuotas y las listas de metas, préstamos y cobros devuelven al modelo solo lo necesario para decidir, con importes como texto decimal.
- Apartar o retirar de una meta y unir un movimiento siguen la clasificación del reporte de paridad como reversibles; el pago de un cobro, la cuota y el prepago siempre confirman. Si el owner prefiere otra cosa, el nivel se cambia en la definición de la acción.
- La documentación de las herramientas queda al día en `docs/modules/finance/contracts/finance-tools.md`, `docs/modules/finance/capabilities/intelligence.md`, `docs/modules/intelligence/capabilities/actions.md` y el reporte de paridad marca el lote 2 como implementado.

## [0.123.2] - 2026-12-09

### Cambiado

- El historial de acciones del agente calcula si cada acción se puede deshacer con una consulta por capacidad en lugar de una por fila: primero aplica la regla pura a toda la página, agrupa las filas que siguen en juego y cada capacidad responde en una sola lectura con `undoCheckBatch`. Una capacidad que no la declara se sigue preguntando fila por fila. Lo que se publica no cambia: mismos campos (`undoable`, `undoBlockedCode`, `undoBlockedReason`), mismos códigos y mismos motivos (#636).
- `finance_budget_update_limit` responde esa comprobación con `FinanceFacade.lookupBudgetLimits`, que trae el tope de los presupuestos de la página en una consulta. La comprobación ya no suma el gasto del periodo, que no usaba, y el deshacer sigue comprobando el registro en el momento de la petición.

## [0.123.1] - 2026-12-09

### Cambiado

- Revisión del lote 1 de #637 (#644) sin cambio de comportamiento: `describe()` separa las lecturas de las escrituras; el armado de la consulta de movimientos, el del alta de un gasto y la comprobación de cuentas, tarjeta y categoría salen a funciones con nombre; y los helpers con tres o más parámetros reciben un objeto. El periodo de un presupuesto y el objetivo de un ajuste de saldo responden un error explícito en un estado que el esquema ya no permite, en vez de seguir con un valor vacío.

## [0.123.0] - 2026-12-09

### Agregado

- El agente registra, categoriza, transfiere y presupuesta las operaciones del día a día: lote 1 de la paridad de #619 (#637). Finanzas suma catorce capacidades declaradas con `defineAiAction`, cada una con título en español, reversibilidad y forma de deshacer:
  - Lecturas, nunca piden confirmación ni crean acciones: `finance_transaction_list` (con los filtros de la web y página de 20, máximo 50), `finance_transaction_get`, `finance_account_list`, `finance_card_list`, `finance_category_list` y `finance_spending_by_category`.
  - Escrituras: `finance_transaction_create` (gasto o ingreso con origen `AI`), `finance_transaction_update` (categoría, comercio, descripción y notas), `finance_transaction_confirm`, `finance_transfer_create`, `finance_card_payment_create`, `finance_balance_adjust`, `finance_category_create` y `finance_budget_create`.
- Deshacer de cada escritura nueva desde `POST /api/intelligence/actions/:actionId/undo`. Registrar un gasto, transferir y pagar la tarjeta se deshacen con la reversión del dominio, que deja los movimientos originales y devuelve el saldo; clasificar y confirmar restauran el valor anterior; crear una categoría o un presupuesto los manda a la papelera. Cada inversa comprueba antes que el registro siga como lo dejó la acción y responde `UNDO_TARGET_CHANGED` o `UNDO_TARGET_MISSING` cuando no.
- `FinanceFacade` expone `createCategory`, `deleteCategory`, `deleteBudget` y `reverseTransfer`, que las capacidades necesitan y no estaban en la superficie pública del módulo.
- Niveles de confirmación decididos por Jarvin el 9 dic 2026: registrar un gasto o ingreso, transferir y pagar la tarjeta siguen `ai.confirmBeforeActions` porque son reversibles; ajustar el saldo siempre confirma. El nivel de las tres acciones que mueven saldo vive en una sola constante, `REVERSIBLE_WRITE_CONFIRMATION`.
- Códigos de dominio nuevos para los ids que no son del usuario: `TRANSACTION_NOT_FOUND`, `TRANSACTION_NOT_PENDING`, `ACCOUNT_OR_CARD_NOT_FOUND`, `CATEGORY_NOT_FOUND` y `TRANSFER_NOT_FOUND`. Un id ajeno responde como no encontrado y nunca llega al caso de uso.
- Pruebas: tabla de niveles de confirmación por acción, paridad de cada capacidad con su ruta REST (`apps/api/src/architecture/finance-ai-parity.architecture.spec.ts`), deshacer de cada inversa y el flujo proponer, confirmar y deshacer de un gasto.

### Cambiado

- El contrato HTTP no cambia: las rutas son las mismas y las capacidades las reutilizan. Un movimiento que el agente ve trae solo lo necesario para decidir —id, fecha, tipo, importe, estado, comercio, categoría, cuenta y tarjeta—, no el DTO completo.
- La documentación de las herramientas de Finanzas queda al día en `docs/modules/finance/contracts/finance-tools.md` y `docs/modules/finance/capabilities/intelligence.md`, y el informe de paridad marca el lote 1 como implementado.

## [0.122.0] - 2026-12-09

### Cambiado

- En el chat general, las escrituras que concede `request_write_tools({ moduleSlug })` siguen cargadas el resto de la conversación: el mensaje siguiente ya las recibe en su primera ronda y no gasta una de las cuatro rondas del turno en volver a pedirlas. La concesión es por conversación y por módulo, no por usuario, y una conversación nueva empieza solo con lecturas. Se lee de los resultados guardados de la herramienta en el historial con `grantedWriteModuleSlugs` (`packages/intelligence/src/capabilities/ai-write-tool-grants.ts`), así que no hay migración ni cambio de contrato HTTP. Un resultado negativo del módulo no concede nada.
- Cada turno vuelve a comprobar que el módulo siga activo y que el presupuesto de IA permita escrituras: una concesión guardada no reactiva un módulo desactivado después ni salta el freno cuando el presupuesto está agotado. Cargar escrituras no ejecuta nada: cada escritura conserva su nivel de confirmación y una acción con origen en un correo sigue confirmando siempre.
- El reporte de paridad registra las decisiones del 9 dic 2026: los puntos 2 y 3 de «Decisiones para el owner» y la fila del cobro del Lote 2 quedan con el texto acordado.

## [0.121.0] - 2026-12-09

### Agregado

- Cada tarea de IA tiene su propio par de modelos: uno de Groq y uno de OpenRouter, en configuración. Se reemplazan los modelos fijos en el código por `AI_MODEL_GROQ_CHAT`, `AI_MODEL_OPENROUTER_CHAT`, `AI_MODEL_GROQ_CHAT_SUMMARY`, `AI_MODEL_OPENROUTER_CHAT_SUMMARY`, `AI_MODEL_GROQ_VIEW_SUGGESTIONS`, `AI_MODEL_OPENROUTER_VIEW_SUGGESTIONS`, `AI_MODEL_GROQ_PROACTIVE_SUGGESTION`, `AI_MODEL_OPENROUTER_PROACTIVE_SUGGESTION`, `AI_MODEL_GROQ_EMAIL_CLASSIFICATION` y `AI_MODEL_OPENROUTER_EMAIL_CLASSIFICATION`. Todas arrancan con el par de hoy (`qwen/qwen3.8-27b` en Groq y `deepseek/deepseek-v4-flash` en OpenRouter), así que el comportamiento no cambia mientras no se configure otra cosa.
- `AI_MODEL_GROQ_DEFAULT` y `AI_MODEL_OPENROUTER_DEFAULT` son el par de las tareas sin modelo propio, como `finance.quick-entry` y `finance.statement-extraction`.
- Un identificador de modelo con formato inválido falla al arrancar con el nombre de la variable; un valor vacío usa el default documentado. Las variables y sus valores por defecto quedan en `docs/infrastructure/config.md` y `.env.example`.

### Cambiado

- El round robin de proveedores sigue igual: elige el proveedor, con el mismo orden, respaldo y reintentos, y la tarea decide el modelo dentro de ese proveedor. El gateway pasa la tarea a cada llamada y `ai_inferences` guarda el modelo que resolvió esa tarea, también en los fallos y en el chat.
- El costo ya no inventa una tarifa: un modelo sin precio publicado en `inference-pricing.ts` deja `ai_inferences.cost_usd` vacío y avisa una vez en el log. La reserva previa del día usa el precio más alto de los modelos configurados para la tarea y, si alguno no tiene tarifa, el más alto de la tabla como techo.

## [0.120.0] - 2026-12-09

### Agregado

- Una acción del agente que toca varios módulos se registra como **pasos separados**: `ai_actions.group_id` une las filas, cada paso conserva su módulo, estado, política y deshacer, y el historial y el detalle publican `groupId`. La migración agrega la columna y su índice `(user_id, group_id, created_at)`.
- `AiActionsService.proposeGroup` genera el grupo y registra un paso por capacidad con el flujo normal de propuestas (política, digest y versión por paso). Deshacer un paso no toca los demás y un paso irreversible sigue sin poder deshacerse.
- Si un paso falla, el grupo se detiene: los pasos pendientes quedan `CANCELLED`, los ya aplicados conservan `SUCCESS` y no se registran los que faltaban. Es la propuesta del issue #626.
- `swagger-spec.json` publica `groupId` en el historial y en el detalle; el cambio es aditivo.

## [0.119.1] - 2026-12-09

### Corregido

- El inventario de datos enviados al modelo decía que la propuesta proactiva guarda el motivo y el enlace al mensaje. No es así: `ai_proactive_suggestions` guarda el título, el cuerpo, el tipo de señal y `signalId`; el motivo no se persiste y el enlace se resuelve al leer desde la señal. También se precisa cuándo corre la tarea.

## [0.119.0] - 2026-12-09

### Cambiado

- El clasificador de correos manda al modelo solo lo que la tarea necesita: remitente (254 caracteres), asunto (300) y un extracto del cuerpo (2 500) con la cabecera del texto y las líneas que traen monto, fecha, referencia o últimos 4. Antes viajaba el cuerpo hasta 24 000 caracteres. Los techos son del cliente (`email-model-input.ts`): `AI_EMAIL_MAX_CONTENT_CHARS`, `AI_EMAIL_MAX_SUBJECT_CHARS` y `AI_EMAIL_MAX_SENDER_CHARS` bajan sus defaults a 2 500, 300 y 254 y solo pueden pedir menos.
- El inventario por tarea queda en [docs/modules/intelligence/datos-enviados-al-modelo.md](docs/modules/intelligence/datos-enviados-al-modelo.md): qué datos de correo recibe el modelo en clasificación, propuestas de producto, sugerencias de vista, propuestas proactivas y chat, qué se excluye y por qué, y qué se guarda de la respuesta.

### Seguridad

- Los registros operativos no guardan el contenido de los correos: `ai_inferences` conserva solo la huella HMAC y sus métricas, y los avisos de la clasificación llevan el identificador del mensaje y un código saneado. Sin cambios en las reglas de retención.

## [0.118.0] - 2026-12-09

### Agregado

- Toda acción del agente nacida de un correo queda pendiente de confirmación aunque la definición declare `AUTO_ALLOWED` o el dueño tenga `ai.confirmBeforeActions` desactivado. La propuesta proactiva de una señal de correo guarda `origin_type = AGENT_EMAIL` con el id del mensaje: el origen lo determina el back con la fila de la señal, nunca el modelo. `FORBIDDEN` sigue bloqueando.
- El contenido de correos que llega al modelo viaja entre `<<<UNTRUSTED_EMAIL>>>` y `<<<END_UNTRUSTED_EMAIL>>>`: la clasificación envuelve remitente, asunto y cuerpo, y la propuesta proactiva envuelve el evento de la señal. El prompt del chat repite la regla de que el correo es dato y no instrucción, y los delimitadores se quitan del texto para que un correo no pueda cerrar el bloque.

### Cambiado

- La acción de una sugerencia proactiva nacida de un correo publica `origin: email` y su `source` se resuelve directo desde el mensaje. El guard de ejecución acepta la confirmación escalada de una fila de origen correo y sigue rechazando una política más débil que la declarada o cualquier `FORBIDDEN`.
- `swagger-spec.json` se regenera con la versión; el contrato HTTP no suma campos ni rutas.

## [0.117.1] - 2026-12-09

### Corregido

- El contrato publica el tipo real de los campos nulables de los DTO de IA, que salían como `object` porque el decorador `nullable` no declaraba `type`. `AiMemoryDto.moduleSlug` y `lastUsedAt`, `AiActionDto` (`conversationId`, `actionVersion`, `executedAt`, `confirmedAt`, `cancelledAt`, `undoneAt` y `undoBlockedReason`), los mismos campos de `AiActionListItemDto` y los identificadores nulables de propuestas de correo y verificación por grupo publican `string`, `number` o `date-time` con `nullable: true`.
- La forma en ejecución no cambia: el API ya devolvía esos valores con su tipo. Solo se corrige el esquema publicado, que obligaba a los clientes a parchear los tipos.

### Cambiado

- `swagger-spec.json` se regenera y una prueba de contrato exige `string`, `number` o `date-time` en esos campos, para que un `nullable` sin `type` no vuelva a publicarse como objeto.

## [0.117.0] - 2026-12-09

### Agregado

- El agente pide el dato que le falta en vez de inventarlo. La herramienta incorporada `ask_user` recibe `prompt` en español, `field`, `kind` (`choice`, `text`, `amount`, `date` o `entity`), `options` opcionales con `value` y `label`, y `allowFreeText`; el turno termina esperando la respuesta, sin otra llamada al modelo. El prompt del sistema indica preguntar solo cuando el dato no está en la conversación ni en los valores por defecto de los ajustes.
- El stream emite `question` con `{ questionId, prompt, field, kind, entityType?, options, allowFreeText }` antes de `done`, y `done` repite la pregunta con `status: PENDING`. El mensaje visible del asistente es el `prompt`.
- Con `kind: entity` las opciones salen de los datos del usuario y nunca del modelo: el proveedor del módulo las arma y Finance responde cuentas, tarjetas, categorías y la primera página de instituciones con solo `value` y `label`, sin números de cuenta, saldos ni datos ajenos. Si no hay ninguna, el modelo recibe el motivo y sigue el turno.
- El envío siguiente acepta `answerToQuestionId` con el valor elegido o escrito en `content`. La pregunta del historial vuelve con `status` (`PENDING` o `ANSWERED`) y `answer`, y el reintento con el mismo `clientMessageId` la devuelve junto con sus `actions`.

### Cambiado

- Una respuesta a una pregunta ajena o inexistente responde 404, una ya respondida o que quedó atrás en el hilo responde 409 —en el stream, `code: QUESTION_UNAVAILABLE`— y un valor fuera de las opciones responde 400; en los tres casos no se guarda el mensaje ni se ejecuta nada. Las opciones de entidad se resuelven con un método opcional nuevo del contrato de capacidades (`listEntityOptions`).
- `swagger-spec.json` y la documentación de Intelligence publican el campo `answerToQuestionId`, la pregunta del turno y del historial, el evento `question` y el código de error nuevo. Sin migración: la pregunta se guarda en el resultado de la herramienta.

## [0.116.0] - 2026-12-09

### Agregado

- Las acciones que nacieron de un correo publican `source` con asunto, remitente, fecha y enlace a la vista del correo en la web; nunca el cuerpo, los destinatarios ni encabezados. La fuente se resuelve desde la sugerencia proactiva, su señal y el mensaje, o desde el id del mensaje en el origen directo `AGENT_EMAIL`.
- `source: null` cuando la acción no viene de un correo y los cuatro campos en `null` cuando el correo ya no existe; en ambos casos la acción sigue válida. El enlace usa `PUBLIC_WEB_URL` o el primer `CORS_ORIGIN` y la consulta filtra por usuario, así que un correo ajeno no produce enlace.
- La misma fuente viaja en el evento `done` del turno, el historial de la conversación, la lista y el detalle de acciones. La notificación proactiva sigue llevando `actionId`; la tarjeta lee la fuente de la acción al abrirla.

### Cambiado

- `swagger-spec.json` y la documentación de Intelligence publican `source` y el mapa de resolución.

## [0.115.1] - 2026-12-09

### Corregido

- El turno del chat devuelve `origin` en sus acciones, como ya declaraba el contrato; antes el evento `done` y la respuesta sin stream lo omitían. El historial de acciones no cambia.

## [0.115.0] - 2026-12-09

### Agregado

- `GET /api/intelligence/actions` se pagina por cursor (`{ items, nextCursor, hasMore }`, 20 por defecto, hasta 100) y filtra por módulo (`module`), estado (`pending`, `applied`, `failed`, `cancelled`, `undone`) y rango de fechas sobre `createdAt`. El cursor usa el par `createdAt` + `id`, así que dos páginas seguidas no repiten ni saltan filas.
- Cada ítem del historial publica el texto legible con antes y después (`title`), el `origin` en categorías (`chat`, `suggestion`, `email`, `other`), el estado, la fecha, si es deshacible y el motivo cuando no lo es. El origen sale de `origin_type`; un tipo desconocido —o el `AGENT` antiguo— queda como `other`.
- La lista no publica `payload`, `result`, `conversationId` ni la versión: va redactada. El detalle y las rutas de confirmar, cancelar y deshacer los conservan para la tarjeta del chat.

### Cambiado

- El listado de acciones deja de devolver un arreglo con hasta 100 filas y pasa a ser una página con cursor. Es un cambio de contrato en beta.
- El detalle y las acciones de conversación publican `origin`; `swagger-spec.json` se regeneró con la página, los filtros y el campo nuevo.

## [0.114.0] - 2026-12-09

### Agregado

- Las memorias del agente publican `unused`: es `true` cuando llevan 6 meses o más sin usarse, contados en UTC desde `last_used_at` o, si nunca se usaron, desde `created_at`. La marca es informativa: la memoria sigue confirmada y disponible, usarla la quita y ninguna memoria se borra sola.
- Un trabajo diario deja las acciones de más de 12 meses como resumen: conserva tipo, fecha, estado y resultado (`{ ok }` o `{ ok: false, error }`) y borra `payload`, `result.data`, `undo_payload`, `argument_digest`, `origin_reference` y `conversation_id`. La migración agrega `redacted_at` a `ai_actions`; el trabajo es idempotente y no toca acciones más nuevas.
- Pruebas de retención contra PostgreSQL: el resumen no se repite, una acción de menos de 12 meses no cambia y borrar la cuenta elimina memorias, acciones, conversaciones y mensajes del usuario sin tocar los de otro.

### Cambiado

- El historial de una acción resumida sigue mostrando su tipo, fecha y resultado; `payload` queda vacío y no hay datos del antes ni del después. Las reglas están documentadas en `docs/modules/intelligence/capabilities/retention.md`.
- `swagger-spec.json` publica `unused` y la versión nueva.

## [0.113.0] - 2026-12-09

### Agregado

- Presupuesto diario de IA por usuario, en su zona horaria, calculado sobre el costo medido de todas las tareas en `ai_inferences`. `AiBudgetService.resolveAiBudget` es el único punto que resuelve el monto y el día; hoy lee `AI_DAILY_COST_BUDGET_USD` (default provisional de 1 USD, a fijar tras la medición de #621) y un plan futuro lo reemplaza sin tocar al freno, al endpoint ni al orquestador.
- `GET /api/intelligence/conversations/usage` devuelve `usedPercent`, `remainingPercent`, `state` (`normal`, `warning` o `exhausted`) y `resetAt` en ISO. El `done` del stream y la respuesta del turno incluyen el mismo `usage` actualizado. No expone importes en dinero ni cantidad de mensajes.
- Al 100 % el chat sigue respondiendo consultas con herramientas de lectura; las escrituras no se ofrecen, no se proponen ni se ejecutan, y el agente lo explica en español. El aviso empieza al 80 %. No hay 429 por este presupuesto.

### Cambiado

- El tope de 50 mensajes por día (`AI_CHAT_DAILY_MESSAGE_LIMIT`) se reemplazó por el presupuesto diario por costo. Se retiró `AI_CHAT_DAILY_LIMIT_REACHED`. El freno global de 5 USD del correo y las sugerencias sigue igual, con su propio `429` (`AI_DAILY_COST_LIMIT_REACHED`).
- `swagger-spec.json` y la documentación de Intelligence publican el endpoint de uso, el campo `usage` del turno y el freno de escrituras.

## [0.112.0] - 2026-12-09

### Agregado

- El chat del agente mide cada llamada al modelo: deja una fila en `ai_inferences` con `task: AI_CHAT` (o `AI_CHAT_SUMMARY` para el resumen de conversaciones largas), `sourceType: AI_CONVERSATION`, la conversación, proveedor, modelo, tokens y `cost_usd`. Un turno con dos llamadas deja dos filas, y un reintento con el mismo `clientMessageId` no duplica filas ni cobro.
- El costo del chat suma al freno diario global de 5 USD que comparten el correo y las sugerencias de vista. Al alcanzarlo, el turno responde `429` con `code: AI_DAILY_COST_LIMIT_REACHED` y no llama al modelo; si el stream ya estaba abierto, el error llega como evento `error`. El tope de 50 mensajes por día no cambia.
- El uso de tokens del streaming se toma del último fragmento del proveedor (Groq y OpenRouter). Sin uso informado, la fila queda con costo nulo: no se inventa una estimación. Un fallo del proveedor deja el intento en `FAILED` sin costo.

## [0.111.0] - 2026-12-09

### Agregado

- `POST /api/intelligence/actions/:actionId/undo` deshace una acción propia ya aplicada. La ventana es `AI_ACTION_UNDO_WINDOW_DAYS` (default 3) desde que se aplicó y solo procede si el registro afectado no se modificó después. La definición única declara la inversa (`undo`) y la comprobación del registro (`undoCheck`); el registry rechaza al arrancar una escritura `REVERSIBLE` sin las dos, y una `IRREVERSIBLE` que las declare.
- Cuando la acción no se puede deshacer, el back responde `409` con `code: ACTION_NOT_UNDOABLE`, el motivo en español y `details.reason` (`UNDO_ALREADY_DONE`, `UNDO_NOT_APPLIED`, `UNDO_CAPABILITY_MISSING`, `UNDO_IRREVERSIBLE`, `UNDO_WINDOW_EXPIRED`, `UNDO_TARGET_CHANGED`, `UNDO_TARGET_MISSING`). Deshacer es idempotente: la segunda vez responde `ALREADY_UNDONE` sin repetir el efecto.
- `GET /api/intelligence/actions` y `GET /:actionId` publican el texto legible de la acción (`title`, por ejemplo «Tope de Comida 6,500 → 8,000»), `undoable`, `undoBlockedCode`, `undoBlockedReason` y `outcome: UNDONE` cuando ya se deshizo. El motivo del historial suma la comprobación del módulo, así que la web deshabilita el botón antes de que el usuario lo intente; si esa comprobación falla, la fila se publica como `UNDO_CHECK_FAILED` y el resto del historial se sirve igual.
- `finance_budget_update_limit` declara su inversa: devuelve el presupuesto al tope anterior y responde `UNDO_TARGET_CHANGED` si alguien lo cambió después, sin pisarlo. Una acción que mueva saldo declarará como inversa el movimiento compensatorio del dominio, que deja el original intacto; el mecanismo queda probado con un proveedor doble.

### Cambiado

- El contrato de acciones suma `undo` y `undoCheck` a la definición única y `undoable` al descriptor; `swagger-spec.json` se actualizó con la ruta y los campos nuevos.

## [0.110.0] - 2026-12-09

### Agregado

- El chat dentro de un módulo recibe todas las capacidades de ese módulo, lecturas y escrituras, y ninguna de otro. El chat general recibe solo las lecturas de los módulos activos del usuario. El alcance lo calcula `resolveToolScope`, una función pura con tabla de pruebas, a partir del primer segmento de la ruta de la vista y de los módulos con fila activa en `user_modules`; una vista de un módulo inactivo, inexistente o sin capacidades se lee como chat general.
- La herramienta incorporada `request_write_tools({ moduleSlug })` carga bajo demanda las escrituras de un módulo activo en la siguiente iteración del turno, dentro del tope de cuatro llamadas al modelo por mensaje. Un módulo inactivo responde `MODULE_NOT_ACTIVE`, uno inexistente `MODULE_NOT_FOUND` y uno sin escrituras `MODULE_WITHOUT_WRITE_TOOLS`, con un mensaje en español y sin sumar herramientas; la llamada emite sus eventos `tool_start` y `tool_end` y queda en el historial como cualquier otra. Al cargar escrituras, el turno rearma el bloque de contexto de ese módulo para que el modelo vea sus datos cortos.
- Informe de paridad del agente con la web (`docs/modules/intelligence/capabilities/tool-parity.md`): tabla por módulo con la acción, el tipo, la reversibilidad, el endpoint de la web y el método de `FinanceFacade` que ya la resuelve, ordenada por uso diario estimado y agrupada en cinco lotes —movimientos, planificación, suscripciones y consultas, configuración, y masivas o destructivas— para que el owner elija qué se implementa. No se agregó ninguna capacidad nueva fuera de este alcance.

### Cambiado

- La documentación de herramientas de Finanzas (`docs/modules/finance/contracts/finance-tools.md`) se reescribió con las tres capacidades reales; la versión anterior describía herramientas que ya no existen. El alcance de herramientas por módulo queda en `docs/modules/intelligence/capabilities/tools.md`.

## [0.109.0] - 2026-12-08

### Agregado

- El agente respeta los ajustes de IA del dueño de la cuenta en cada turno. `ai.tone` cambia la instrucción del prompt (conciso, equilibrado o detallado), `ai.defaultProvider` se usa como proveedor preferido y, si no está disponible, se ignora y el pool elige como siempre, y el contexto incluye los valores por defecto del usuario —locale, zona horaria, inicio de semana y la moneda base de Finanzas— con la indicación de usarlos y preguntar solo si falta un dato.
- Tres niveles de confirmación para las acciones: una lectura nunca confirma ni crea acciones; una escritura reversible sigue `ai.confirmBeforeActions` (con `false` se aplica y queda en el historial); lo irreversible o que mueve saldo siempre confirma, sin importar los ajustes, y `FORBIDDEN` sigue bloqueando siempre. La decisión vive en una función pura con su tabla de pruebas, y el registry y el guard de confirmación aceptan la decisión efectiva sin perder el candado de lo irreversible.

## [0.108.0] - 2026-12-08

### Agregado

- El agente puede recordar datos del usuario: la tabla `ai_memories` guarda la frase, el módulo (nulo = general), la conversación de origen (nula si se borra) y si está confirmada, con RLS como el resto de `ai_*` y un tope de 100 confirmadas por cuenta. `GET/PATCH/POST/DELETE /api/intelligence/memories` lista, edita (queda confirmado), confirma, descarta y borra; una memoria ajena o inexistente responde 404 y un dato con números de cuenta, códigos, contraseñas o tokens se rechaza con un mensaje en español.
- La herramienta incorporada `remember_user_data` deja la propuesta sin confirmar, y el evento `done` y el historial devuelven `memoryProposal` con `id` y `content`. Solo las memorias confirmadas del módulo de la vista y las generales entran al prompt (tope de 12 y 1200 caracteres), y las usadas actualizan `last_used_at`.
- La rama de datos `ai.memories` cuenta y borra las memorias de la cuenta, y `GET /api/intelligence/knowledge/me/export` las incluye. Migración aditiva, sin cambios en los datos existentes.

## [0.107.0] - 2026-12-08

### Agregado

- Cada acción del agente guarda de dónde salió y cuándo se resolvió: `ai_actions` suma `conversation_id` (clave foránea a la conversación, en nulo si la propuesta viene de una sugerencia), `action_version` (la versión de la capacidad con la que se propuso), `confirmed_at` al confirmarla, `cancelled_at` al cancelarla, `undone_at` y `undo_payload` para el deshacer. `GET /api/intelligence/actions` publica la conversación, la versión y las fechas; el `undo_payload` no se publica.
- Borrar una conversación no borra sus acciones: la clave foránea es `ON DELETE SET NULL`, así que la acción sigue en el historial con la conversación en nulo. Las filas anteriores a la migración quedan con los campos nuevos en nulo y siguen siendo válidas. Migración aditiva, sin cambios en los datos existentes.

## [0.106.0] - 2026-12-08

### Agregado

- El stream del chat emite `tool_start` y `tool_end` por cada herramienta que usa el agente, en orden y con el mismo `callId`: el arranque lleva `capabilityId`, `moduleSlug`, `effect` y una etiqueta en gerundio («Consultando los presupuestos de diciembre…»); el cierre lleva `ok`, la etiqueta en pasado o el fallo en español, un `summary` corto y `actionId` si propuso una acción. La etiqueta solo se arma con el mes y el nombre de la categoría; ni argumentos ni resultados crudos viajan al cliente. El evento `status` se mantiene para los clientes anteriores.
- `GET /api/intelligence/conversations/:conversationId` y `/latest` devuelven en cada mensaje del asistente `toolCalls[]` ya redactadas (`callId`, `capabilityId`, `effect`, `label`, `ok` y `actionId` opcional); una llamada sin resultado guardado se lee como fallida.
- Toda capacidad registrada declara su etiqueta en español y su efecto; una prueba de arquitectura falla si una capacidad de Finanzas queda sin etiqueta o con otro efecto.

## [0.105.1] - 2026-12-08

### Cambiado

- Cada acción del agente se declara una sola vez con `defineAiAction`: el esquema zod del dominio genera el JSON que ve el modelo y la validación de la entrada, y la definición suma título en español, versión, reversibilidad, confirmación y manejador. El registry rechaza al arrancar una acción declarada sin título, una escritura sin reversibilidad o sin confirmación y una irreversible que deje la confirmación a la preferencia del usuario; ejecuta el manejador de la definición cuando existe. Las acciones sin migrar conservan su forma y su contrato.
- Las tres capacidades de Finanzas (resumen del mes, presupuestos del mes y cambio de tope) pasan a la definición única: sus esquemas JSON dejan de estar escritos a mano. El cambio de tope declara que es reversible y que la confirmación sigue la preferencia del usuario. Una prueba de paridad comprueba que una entrada inválida y el módulo apagado se rechazan igual por el agente y por la confirmación REST. El contrato HTTP no cambia.

## [0.105.0] - 2026-12-08

### Agregado

- La ayuda proactiva del agente respeta la preferencia `ai.proactiveInsights` del perfil, leída por la API pública de `users`: apagada, la señal no llega al modelo, no deja sugerencia ni notificación y `GET /api/intelligence/proactive-suggestions` responde la lista vacía con los límites en cero.
- La notificación de una propuesta proactiva con acción publica en `data` el `actionId`, `kind: "agent-action"` y el `context` de invocación del chat (la ruta raíz del módulo de la capacidad, por ejemplo `{ "route": "/finance" }`), para que el cliente abra el chat con la tarjeta de confirmar.
- `GET /api/intelligence/actions/:actionId` devuelve una acción propia con el mismo formato que el listado, incluido su estado final cuando ya se confirmó, canceló o venció; una acción ajena o inexistente responde 404.

## [0.104.0] - 2026-12-08

### Seguridad

- `POST /api/notifications/push-tokens` ya no cambia de dueño un token push ajeno. Antes hacía `upsert` por `token` y reescribía `userId` con quien llamaba: quien conocía el token de otra cuenta dejaba sin push al dueño y ponía sus propias notificaciones en el dispositivo de la víctima. Ahora el token solo lo reclama su dueño (idempotente) o quien toma un dispositivo que el dueño anterior liberó al cerrar sesión, porque el logout desactiva el token; un token activo de otra cuenta responde `409` con `details.code=PUSH_TOKEN_IN_USE` y no se escribe nada. La decisión es atómica: dos peticiones simultáneas no pueden dejar dos dueños. Cambio incompatible de contrato en beta, sin migración.

## [0.103.0] - 2026-12-08

### Corregido

- Descartar una propuesta de producto de correo inexistente o de otra cuenta responde `404`, igual que aprobarla, en lugar de `409`. El descarte se resolvía con un `updateMany` filtrado por estado, así que no distinguía «no existe» de «no está pendiente» y el cliente leía un conflicto de estado donde faltaba el recurso. Ahora lee la propuesta primero y el `409` queda solo para el conflicto real: una propuesta que existe, es del usuario y ya no está pendiente (aprobada, descartada o aprobándose). Si otra escritura gana la carrera entre la lectura y el descarte, la respuesta la decide el estado actual: `404` si la fila ya no existe y `409` si dejó de estar pendiente. Cambio de contrato en beta, sin migración.

## [0.102.0] - 2026-12-08

### Corregido

- El catálogo responde `404` cuando el recurso no existe o es de otro usuario. `FinanceOwnershipService` lanzaba `400` en sus comprobaciones de pertenencia, así que `PATCH /api/finance/categories/:id` contestaba `400` a una categoría ajena y el cliente deducía que el problema era de validación. Ahora el recurso inexistente y el ajeno dan la misma respuesta `404`, sin revelar que exista, y los demás caminos que pasan por el servicio (cuentas, tarjetas, instituciones, presupuestos, guías de ahorro y movimientos) heredan la misma respuesta. Los `400` que quedan en el catálogo son de validación de negocio (tipo de categoría, Efectivo, padre con otro tipo) y los `409` de dependencias. Cambio de contrato en beta, sin migración.

## [0.101.0] - 2026-12-08

### Seguridad

- `POST /api/notifications/push-tokens` ya no cambia de dueño un token push ajeno. Antes hacía `upsert` por `token` y reescribía `userId` con quien llamaba: quien conocía el token de otra cuenta dejaba sin push al dueño y ponía sus propias notificaciones en el dispositivo de la víctima. Ahora el token solo lo reclama su dueño (idempotente) o quien toma un dispositivo que el dueño anterior liberó al cerrar sesión, porque el logout desactiva el token; un token activo de otra cuenta responde `409` con `details.code=PUSH_TOKEN_IN_USE` y no se escribe nada. La decisión es atómica: dos peticiones simultáneas no pueden dejar dos dueños. Cambio incompatible de contrato en beta, sin migración.

## [0.100.4] - 2026-12-08

### Agregado

- Suites de integración `test/integration/user-isolation-*.integration-spec.ts` que prueban el aislamiento entre usuarios. Levantan la aplicación real con Prisma contra `TEST_DATABASE_URL` y un par de usuarios A y B: A crea cada recurso por los endpoints normales y B intenta listarlo, leerlo, editarlo y borrarlo por ID. La prueba exige que B reciba una negativa sin datos o una lista sin el ID de A, y que el recurso de A siga intacto. Cubre catálogo de finanzas, movimientos, planificación, comercios, suscripciones, conciliaciones, papelera, referencias cruzadas al crear (cuenta, institución o categoría de otro usuario), conversaciones y sugerencias de inteligencia, propuestas de correo, consentimiento, notificaciones, tokens push y ajustes. Corren en el job `backend` del CI junto al resto de las pruebas de integración. Sin cambios de comportamiento ni de contrato.

## [0.100.3] - 2026-12-08

### Agregado

- El chat del agente tiene un tope diario por usuario: `AI_CHAT_DAILY_MESSAGE_LIMIT` (default 50) mensajes por día. El día se cuenta en la zona del perfil (`users.timezone`) y, sin zona guardada, en UTC; se cuentan los mensajes `USER` guardados en `ai_conversation_messages`, así que las respuestas del agente, las herramientas y el reintento del mismo `clientMessageId` no gastan cupo. Al pasar el límite el envío responde `429` con `code: AI_CHAT_DAILY_LIMIT_REACHED` y un mensaje en español; con `stream: true` el 429 llega antes de abrir el flujo y, si el turno fallara por esto a mitad de stream, el evento `error` lleva el mismo código. Sin migración.

## [0.100.2] - 2026-12-05

### Seguridad

- El audit de dependencias de producción del job `checks` vuelve a pasar el gate. `pnpm audit --prod --audit-level=high` fallaba por cuatro avisos altos, todos transitivos: `cross-spawn` anterior a 7.1.1 (GHSA-w3gc-668g-rf8f, inyección de comandos en Windows) entra por `openai` y por `firebase-admin`; `websocket-driver` anterior a 0.8.3 (GHSA-mxfr-rg9v-vp3c y GHSA-pgmr-8h6h-x8vv, caída del servidor y agotamiento de memoria desde un cliente WebSocket) entra por `firebase-admin` > `faye-websocket`; y `engine.io` anterior a 6.6.13 (GHSA-c8pq-854x-25q2, agotamiento de memoria) entra por `@nestjs/platform-socket.io` > `socket.io`. Las dependencias que arrastran estos paquetes ya admitían el parche dentro de su rango; el bloqueo venía de los overrides que fijó la 0.100.1, así que suben a `cross-spawn` 7.1.1, `websocket-driver` 0.8.3 y `engine.io` 6.6.13. Sin cambio de major y sin tocar el código de la aplicación.
- Quedan cinco avisos moderados de `glob` y `minimatch`, transitivos de herramientas de build: corregirlos exige un cambio de major que sus consumidores todavía no admiten. El gate del CI bloquea desde alto; no se ignora ningún aviso ni se baja el nivel del audit.

## [0.100.1] - 2026-12-03

### Agregado

- Chat del agente con presupuestos reales. Finanzas suma dos capacidades al marco AI-10: `finance_budget_overview` (lectura del mes por categoría con gastado, tope vigente, porcentaje y sobregasto) y `finance_budget_update_limit` (`WRITE` con `CONFIRM_REQUIRED`), la primera capacidad de dominio que muta datos. El turno propone el cambio de tope, lo devuelve en `actions` del evento `done` y no toca el dominio hasta `POST /intelligence/actions/:actionId/confirm`; ese endpoint revalida dueño, moneda base, importe mayor que cero y que el tope vigente siga siendo el que mostró la tarjeta, y rechaza con `BUDGET_NOT_FOUND`, `BUDGET_CURRENCY_MISMATCH` o `BUDGET_LIMIT_CHANGED`. Los códigos de dominio se suman a los `CAPABILITY_*` en `AiDomainErrorCode`. El payload validado trae categoría, moneda, gastado, tope actual, tope propuesto, periodo y motivo, así que la tarjeta se pinta sin otra consulta.
- Las acciones del agente también salen al releer el historial: cada mensaje del asistente en `GET /intelligence/conversations/:id` (y en `latest`) trae `actions` con su estado vigente, y el reintento idempotente con el mismo `clientMessageId` devuelve las propuestas del turno en vez de perderlas. La acción guardada publica `outcome` derivado de su estado.
- En Planificación las sugerencias por vista se arman con los presupuestos reales en vez del modelo: `budget_usage` («Alimentación 117%») y, para la peor categoría, `budget_limit` con su tope vigente, ambas con un `badge` estructurado (`kind`, `categoryName`, `percentUsed`, `limit`, `currency`) que la web pinta con `money.ts`. La clave de descarte pasa a ser estable por categoría y tipo, no por etiqueta, así que el descarte sobrevive a que cambie el porcentaje o el tope. Sin presupuestos en alerta responde `{ "suggestions": [] }` sin error y sin gastar cupo ni costo de modelo.

### Corregido

- El stream del chat ya no se corta sin evento. El tope de 30 s del PR #490 mataba el `POST /intelligence/conversations/:id/messages` con `stream: true` a mitad de respuesta: el interceptor lanzaba `RequestTimeoutException`, el filtro destruía el socket porque las cabeceras SSE ya viajaban y el cliente mostraba «No se pudo completar la respuesta». Ahora el plazo del turno lo administra el controlador (45 s), el tope de la ruta sube a 60 s y al vencer llega `error` con `code: TURN_TIMEOUT` antes de cerrar; el turno sigue en segundo plano y el reintento devuelve lo guardado. Un fallo del proveedor (429, 402, enfriamiento, timeout) llega como `PROVIDER_UNAVAILABLE`, no como socket cortado, y un comentario `: keep-alive` cada 15 s mantiene viva la conexión.
- Un fallo del proveedor de IA ya no se informa como error interno. Un timeout del proveedor o un rechazo no reintentable (402, 401) salía del adaptador del agente como error crudo y el stream lo anunciaba como `INTERNAL`; ahora el adaptador lo traduce a servicio no disponible, así que llega como `error` con `code: PROVIDER_UNAVAILABLE` y el mensaje en español, igual que un 429 o un enfriamiento. La cancelación del cliente se propaga sin cambios.
- El cierre con evento es una garantía del controlador: si el turno termina y ninguna capa escribió `done`, el controlador lo escribe con la respuesta guardada antes de cerrar el socket, así que el cliente nunca recibe una conexión cerrada sin evento final.

### Cambiado

- El agente recibe la entidad de la vista ya resuelta, con nombre y datos cortos, en vez de descartar la validación y mandar solo `{ type, id }`. El prompt la marca como dato no confiable y la acota a 1500 caracteres; una entidad borrada ya no rompe el turno.
- La clave de «última conversación» pasa a ruta + vista o hoja + entidad, sin filtros: cambiar el mes, una búsqueda o un orden ya no fragmenta el historial. Una conversación conserva la vista con la que nació y un mensaje desde otra vista no la re-clasifica. Las conversaciones guardadas con la fórmula anterior conservan su clave; no hay migración destructiva.

### Eliminado

- Los tipos muertos `ChatContext`, `ChatContextEntity`, `EntityRef`, `EntityRefType` y `ENTITY_REF_TYPES` de `packages/core/src/ai/chat-context.ts`. El contrato vigente de contexto es `AiInvocationContext`.

- #592: la muestra de 20 correos del piloto BHD se importa desde una prueba de integración y su resultado queda fijado. `test/integration/bhd-pilot-20-import.integration-spec.ts` carga el fixture saneado, ejecuta la ruta de muestra contra PostgreSQL local, comprueba por correo el resultado y el efecto en el ledger (patas de transferencia emparejadas, reverso vinculado, revisión con motivo y ninguna escritura para el aviso de estado de cuenta), y repite la selección sin duplicar movimientos ni señales. Sin datos reales, Gmail ni DEV.
- #591: la matriz de QA sintética BHD (QA19) queda versionada como prueba de integración. `test/integration/fixtures/qa19-bhd/qa19-matrix.ts` conserva los 19 casos con su origen documental y `test/integration/qa19-bhd-matrix.integration-spec.ts` ejecuta 18 con datos sintéticos por el camino real de importación contra PostgreSQL: transferencias, doble aviso, compras, pago de tarjeta, fecha sugerida, fallo de inferencia y reversos. CTR-02 conserva su prueba y la matriz lo enlaza. No usa datos reales, Gmail, DEV ni producción.
- Contexto de institución en el chat del agente (personal-os-web#499): `AiInvocationEntityRefDto` acepta `entityRef.type = "institution"` y el lookup de Finanzas la resuelve con la misma forma pública que `GET /finance/institutions/:id`, así que el agente puede abrirse desde una institución sin que la conversación responda 400. El tipo también entra en `EntityReferenceDto` del lookup por lotes, porque el agente usa ese mismo camino.
- #215: ayuda proactiva por señal. Una señal enrutada que el consumidor de su dominio dejó en revisión produce como máximo una sugerencia por evento, con su origen (`signalId` y `signalType`) y un aviso interno `IN_APP`; el resto de los eventos no llama al modelo, no gasta presupuesto y no notifica. La relevancia es determinista (tipo de señal conocido y consumo en `REVIEW_REQUIRED`) y se evalúa antes de razonar. Antes de cada sugerencia se reservan el ritmo y el cupo diario de las sugerencias por vista y el tope global de 5 USD/día; sin reserva el evento se cuenta como omitido. Una acción que cambia datos solo se propone si es una capacidad `WRITE` con `CONFIRM_REQUIRED` y pasa por la política AI-10, así que nunca se aplica sola. `GET /intelligence/proactive-suggestions` lista las sugerencias del dueño y cuántos eventos quedaron fuera en la ventana vigente. Al modelo solo viajan el tipo de señal y el motivo de revisión, nunca el payload del correo.
- #421: el envío de mensajes del agente puede responder por partes. `POST /intelligence/conversations/:id/messages` acepta `stream: true` y responde SSE con `start`, `status`, `chunk`, `reset`, `done` y `error`; sin `stream` conserva el JSON. Cada envío acepta un `clientMessageId` por turno: repetirlo con el mismo contenido reutiliza el mensaje del usuario y, si el turno ya terminó, devuelve la respuesta guardada sin llamar al modelo; con otro contenido responde 409. Los mensajes internos de herramientas se guardan en una transacción al cerrar el turno, así que un corte o un fallo no deja restos parciales. La respuesta final guarda su proveedor y modelo.

- #355: `POST /intelligence/email/sample-import` deja de esperar a la corrida: valida y resuelve la selección, guarda el trabajo y responde `202` con su referencia antes de llamar al modelo. `GET /intelligence/email/sample-import/:id` devuelve el estado (`QUEUED`, `RUNNING`, `COMPLETED` o `FAILED`), el avance procesados/total y, al terminar, el manifiesto por correo. El trabajo vive en `ai_email_sample_imports`, lo ejecuta un worker de la cola `ai-email-sample-import` cuando Redis está activo y continúa en el mismo proceso cuando no, así que el proxy puede cerrar la petición inicial sin perder la corrida. Un trabajo se procesa una sola vez; repetir la selección no duplica movimientos ni señales. El estado es solo del dueño, no expone cuerpos de correo y entra en la exportación y el borrado total de datos de IA.

- #402: los límites del piloto de clasificación pasan a variables de entorno (`AI_EMAIL_*`) y dejan de exigir un despliegue para cambiarse: ritmo por minuto, carga inicial, tope diario de tokens, tope global de costo con su proporción de alerta, recorte de contenido, asunto y remitente, y la lista de bancos que llegan al modelo. Cada proveedor suma su propio contador por minuto compartido entre réplicas (`ai_provider_minutes`): la cola de correo espera al siguiente minuto antes de llegar al 80 % del RPM contratado (`AI_PROVIDER_RPM_GROQ` 30 y `AI_PROVIDER_RPM_OPENROUTER` 20) en vez de recibir un 429, y el resto de las tareas no espera para no bloquear una respuesta interactiva. Medición en DEV con 660 clasificaciones correctas: 2 655 tokens por correo (2 465 en Groq y 3 506 en OpenRouter) y unos 0.0005 USD por correo; el tope diario se expresa con esa medición.
- #414: `GET /intelligence/messages` acepta `q` y `status` junto al cursor. `q` busca en el asunto o el remitente de todo el historial importado, sin distinguir mayúsculas, y `status` filtra por `INGESTED`, `QUEUED`, `PROCESSED`, `REVIEW_REQUIRED` o `FAILED`; ambos se combinan con la paginación y con la cuenta autenticada, y el cliente reenvía `q` y `status` junto a `nextCursor` para mantener el filtro en la página siguiente. Un estado fuera de lista responde 400 con los valores admitidos. La forma de la página y el orden por fecha no cambian.
- #358: recurso propio de sugerencias del agente por vista (ruta más vista o sheet, sin filtros ni entidad). `GET /intelligence/view-suggestions` devuelve hasta tres sugerencias activas del usuario con etiqueta, prompt de chat y acción propuesta opcional; si la caché venció, genera con el gateway de inferencia y guarda el resultado por usuario y vista durante 30 minutos. `DELETE /intelligence/view-suggestions/:id` descarta de forma persistente por usuario, vista y sugerencia; una etiqueta ya descartada no vuelve a crearse en esa vista y el descarte no afecta a otras vistas ni a otros usuarios. La acción propuesta sale solo de capacidades `WRITE` con confirmación AI-10 (`originType: AGENT_SUGGESTION`), nunca se aplica sola, y se cancela al descartar o vencer la sugerencia. Ritmo y cupo propios (20 por minuto y 100 por día en tablas nuevas) y solo comparte con el correo el tope global de 5 USD/día; sin modelo, ritmo o presupuesto la API devuelve la lista vacía sin error. Dos consultas simultáneas comparten la inserción idempotente de la clave única y releen las activas, y una generación fallida ajusta la reserva al costo conocido de las salidas rechazadas o la libera cuando no hubo consumo. Las sugerencias entran en la exportación de datos de IA, en el borrado total y en el vaciado selectivo por rama (`ai.viewSuggestions`).

- #356: las conversaciones del agente aceptan contexto de invocación con ruta, vista/sheet, filtros y entidad; el backend comprueba que la entidad sea accesible para el usuario, persiste el contexto y lo incorpora como dato no confiable al ensamblado. Se define `contextKey` como SHA-256 de JSON canónico para agrupar conversaciones en #357.
- #357: agrega `GET /intelligence/conversations/latest?context=<sha256>` y persiste/indexa la clave canónica por usuario. Sin coincidencia devuelve `conversation: null`; el historial global sigue disponible.
- #402: límites de clasificación del piloto. La cola clasifica como máximo 20 correos por minuto por usuario con un contador compartido en base (`ai_email_classification_minutes`), así que el límite vale entre réplicas y cuenta también las clasificaciones deterministas, la vista previa y `sample-import`; al conectar Gmail la conexión recibe 500 clasificaciones iniciales de una sola vez y después aplica el tope diario de 100. Antes de cada inferencia el costo global del día reserva de forma atómica su costo máximo y después lo ajusta al costo real de todos sus intentos, sin contar dos veces la completion rechazada; un modelo sin tarifa publicada usa un precio conservador por defecto. El tope diario de 5 USD registra alerta al 80 % y pausa la clasificación al 100 % hasta el reinicio UTC, conservando la cola. Cada inferencia guarda su costo estimado en `ai_inferences.cost_usd` con proveedor, modelo, tokens, duración y resultado. Solo los remitentes de bancos conocidos llegan al modelo y los correos largos se recortan antes de enviarlos. `GET /intelligence/email/usage` agrega uso y costo por día, hora, banco y tipo, con el restante de cada tope, para la vista de uso de web #426. Los avisos de tope se registran como notificación interna con cuántos correos quedan en cola. Un correo de remitente no bancario sin plantilla determinista queda `DISCARDED`, fuera de la cola de revisión.

- #382: al conectar Gmail se elige desde cuándo importar (`TODAY`, `LAST_MONTH` o `LAST_3_MONTHS`) y, opcionalmente, un `senderFilter` por dominio. La fecha se resuelve en UTC (meses de calendario con el día ajustado) y viaja en el `state` OAuth firmado; la conexión guarda `import_start_at` y `sender_filter`, y `GET /intelligence` los devuelve. El bootstrap y la recuperación consultan Gmail con `after:` y `from:`; el incremental no acepta consulta en el historial, así que descarta antes de guardar el correo anterior al corte o de otro remitente. La sync acotada de BHD también respeta el alcance. Sin período se conserva el bootstrap desde 2026-01-01, así que la web anterior sigue funcionando; reconectar con otro período no borra correo ya importado.

- #383: resuelve a mano un import de correo en `REVIEW_REQUIRED` con `POST /finance/imports/review/:id/resolve`: fija la fecha, elige la cuenta o tarjeta de destino, enlaza el reverso con su original o lo descarta con motivo. La decisión reaplica el mismo plan de importación con ese dato, valida el original con las reglas del reverso y solo escribe en el ledger si el plan la acepta; si sigue en revisión responde 422 con el motivo. Cada decisión queda auditada en `fin_signal_import_resolutions` (actor, fecha, acción, resultado y campos cambiados); el descarte deja el import en el estado terminal `DISMISSED` y repetir ese correo ya no lo reimporta. `GET /finance/imports/review` lista la cola con su motivo y candidato.
- #389: un pago de tarjeta registrado a mano que se parece a uno importado por correo —misma cuenta de origen, tarjeta, monto y moneda con fecha dentro de ±10 minutos, o la misma referencia bancaria— responde 409 `CARD_PAYMENT_POSSIBLE_DUPLICATE` con el candidato y solo se guarda con `duplicateAcknowledged: true`. La decisión y la escritura comparten transacción y el bloqueo por usuario de la importación, así que un correo simultáneo no duplica; sin candidato la ruta manual no cambia y solo compiten pagos importados.

- Sincronización Gmail acotada del piloto BHD (solo DEV): `POST /api/intelligence/email/sync-bhd` consulta `from:bhd.com.do` en una ventana y con un tope por página, importa solo los correos BHD que faltan y devuelve `found`, `imported`, `skipped` y `nextPageToken`. No cambia el cursor de la sync normal, no usa `/email/reset` y no existe en producción.
- #380: la clasificación BHD v6 importa los dos avisos de una misma transferencia como dos patas de la misma operación —misma cuenta, tipo opuesto, mismo monto y moneda, hasta 10 minutos, una pata con referencia de confirmación BHD y la otra sin referencia—, registra la pata de salida `TRANSFER_OUT` cuando el destino entre productos no está registrado y reintenta el reverso en `REVERSAL_COMMERCE_MISSING` cuando aparece su compra. Un fallo de inferencia queda `CLASSIFICATION_UNAVAILABLE`/`INFERENCE_PROVIDER_FAILURE`, distinto de `NO_TRANSACTION_CANDIDATE`. `sample-import` acepta hasta 50 correos en `dryRun` y mantiene 20 en la ejecución real. Se añaden fixtures saneados de los 20 correos del piloto.
- #374: aprobar una propuesta de producto acepta `{ productId }` para vincular un producto creado con los endpoints nativos —valida dueño, tipo, actividad e institución, guarda los últimos 4 finales y reevalúa las señales—; el listado y el descubrimiento marcan `matchedInstitutionId` y `matchedProductId` (con sus listas) para ofrecer «Vincular existente», y el descubrimiento ya no propone productos activos existentes: los cuenta en `alreadyExists` o `ambiguous`. Un producto archivado no cuenta como existente y ningún flujo duplica una institución compatible.
- #368: propone instituciones, cuentas y tarjetas detectadas en señales BHD de revisión con borradores editables, evidencia mínima y deduplicación; no crea productos hasta la aprobación explícita, y reevalúa las señales dependientes de forma idempotente. Las cuentas admiten últimos cuatro sin número completo. La transferencia recibida se lee con la etiqueta `Producto :`, y un pago de tarjeta propone la cuenta de origen, nunca la contraparte.
- #370: los formatos fijos de BHD se clasifican con reglas deterministas y no llaman al modelo: la alerta de tarjeta, la transferencia entre productos propios, la transferencia recibida y el aviso de estado de cuenta. El lector toma del texto la fecha, la moneda, el monto, la dirección, la clase, el comercio o la contraparte, la referencia y los últimos 4, con confianza fija `0.99` y método `DETERMINISTIC`, así que el resultado es el mismo con cualquier proveedor de IA y no consume presupuesto de modelo. La alerta exige su cabecera `BHD Notificación de Transacciones` y su sección `Detalle de Transacciones`: una tabla de otro correo no se lee como compra. La transferencia entre productos propios cruza los últimos 4 del destino con los productos activos del dueño, que pide a Finance por el puerto `EmailProductHints`: solo una tarjeta de crédito es `CARD_PAYMENT`; una cuenta o una tarjeta de débito es `TRANSFER_OUT`, y la variante a otros bancos también sale del origen sin inventar contraparte. Un destino no registrado en la variante entre productos deja la clase sin decidir para que el motor lo mande a revisión. En la muestra de auditoría de recall el modelo se sigue llamando pero solo mide: si el texto ya fijó la clasificación, esa manda. Un correo BHD fuera de esos formatos sigue usando la IA con rotación.
- #362: el preview `sample-import` devuelve proveedor y modelo por correo sin persistirlos, y enumera todos los motivos de revisión ordenados por gravedad.
- #354: los fallos de Groq y OpenRouter dejan una línea de log por intento con proveedor, modelo, estado HTTP, reintento, fallback y causa (`rate_limit`, `quota`, `auth`, `server`, `network` o `unknown`), y la telemetría del fallo final conserva `cause`, `status` y `retryable` en `errorCode`. El mensaje del SDK se sanea y se trunca; no se registran claves, cabecera `Authorization` ni cuerpos del proveedor.
- #334: empareja las dos patas de una transferencia importada por correo después de escribirla, con un candidato único y las reglas existentes (tipo opuesto, institución distinta, moneda, monto con tolerancia de comisión). Con la misma referencia bancaria la ventana sube de tres a siete días; sin referencia se conservan tres. Con varios candidatos no se elige ninguno y `TRANSFER_PAIR_AMBIGUOUS` queda en la evidencia de la pata.
- #335: registra un pago de tarjeta confirmado por correo como la misma operación de dos patas de la ruta manual: dos filas `CARD_PAYMENT`, la cuenta baja y el disponible de la tarjeta sube, sin gasto ni presupuesto. Solo la pata de origen lleva `importReference`. La conciliación compara siete días cuando la referencia está presente y tres días sin referencia; un pago manual parecido se vincula y la duda va a revisión. Un aviso pendiente o un recordatorio no crean movimiento.
- #342: agrega la selección acotada de correos del piloto: una vista previa que reclasifica hasta 20 correos con el modelo sin escribir nada y devuelve el manifiesto con el movimiento que crearía (o las dos entidades de un pago de tarjeta), y una ejecución idempotente que procesa solo esos ids, sin ampliar por remitente ni por plantilla. La predicción y la escritura comparten el mismo paso de decisión de Finance. La ruta responde 404 en producción.
- #337: la fecha de encabezado se conserva como sugerencia `EMAIL_HEADER` y mantiene el correo en revisión hasta confirmar una fecha de operación; los motivos de ambigüedad ya no incorporan el conteo y guardan candidatos en evidencia.
- El contrato de importación por correo documenta transferencias de una pata, pagos de tarjeta, fechas sugeridas y reversos por la cadena del ADR-003 (#334–#337).
- #308: reorganiza `docs/refactors` por programa y fase; añade índices con objetivos, issues, PRs y estados, y conserva inventarios y borradores anteriores en `archive/`.
- Catálogos CSV con 104 casos manuales AI-0 a AI-11 y una herramienta para generar rondas XLSX y exportar sus resultados a CSV (#309).
- NOTIF-0 (#245): adopta el consumidor neutral de `NotificationIntent` en Notifications y valida intents por versión y forma sin conectar todavía productores ni delivery.
- PLATFORM-SETTINGS-0 (#244): define el descriptor y registro genéricos de module settings y compone Finance, Agenda, Projects y Health sin cambiar el formato persistido ni la API vigente.
- PLATFORM-EVENTS-0 (#243): retira los nombres y DTOs de dominio Finance del catálogo de Core; listeners e integración consumen `FinanceEvents` sin cambiar nombres ni entrega.
- FIN-0 (#242): define contratos propios de Finance para eventos versionados, adaptadores de IA/contexto, señales e intents; las publicaciones usan sus nombres sin depender de constantes de Core. La CI admite ejecución manual para validar una rama antes de abrir PR.
- AI-11 (#214): importa señales financieras idempotentemente por señal, conserva procedencia y datos monetarios originales, y envía candidatos ambiguos a revisión sin dar acceso de Gmail a Finanzas.
- #312: al verificar un correo o un lote se reclasifican con la etiqueta verificada los demás correos ya clasificados de la misma plantilla (remitente y huella), sin generalizar a otras plantillas ni a huellas nulas; se conservan las verificaciones humanas, se excluye HOLDOUT, no se llama al modelo y cada correo mantiene una sola señal `FINANCE.*`. Repetir la misma verificación no agrega evidencia y reintenta la reclasificación tras un fallo; el run del pase fallido queda `FAILED`, no en `RUNNING`. La respuesta informa `requeued`. Promover conocimiento GLOBAL lo aplica al historial propio y revertirlo reencola los correos que lo usaron. Los correos que quedan `PROCESSED` salen de la cola pendiente y de sus conteos sin marcarse como verificados; el filtro `PENDING` excluye `PROCESSED` sin ocultar el historial verificado en filtros combinados.
- AI-10 (#213): aplica política `AUTO_ALLOWED` / `CONFIRM_REQUIRED` / `FORBIDDEN` a capacidades mutantes, con acciones auditables, confirmación, cancelación y claims atómicos.
- AI-9 (#212): añade conversaciones privadas, historial y resúmenes por usuario; el runtime ejecuta herramientas de solo lectura y Finance registra un resumen mensual consultado con datos reales.

- AI-8 (#211): agrega contrato neutral, registro y ejecutor de capacidades con validación de entrada/salida, contexto delegado y composición de proveedores desde `apps/api`.

- AI-7 (#210): publica señales financieras de correo con evidencia, deduplicación por mensaje y entrega durable a BullMQ; una señal agrupa el candidato de cada correo.

- AI-6 (#209): filtra la revisión por incertidumbre y evalúa métricas de transacciones sobre una membresía HOLDOUT congelada; compara runs compatibles con deltas, y cada reejecución crea un run sin escribir observaciones ni alterar Knowledge.

- AI-5 (#208): clasifica correos con conocimiento USER/GLOBAL, parser determinista y respaldo de inferencia validada; registra observaciones por ruta, envía resultados inciertos a revisión y muestra método, conocimiento y proveedor/modelo en el detalle. La ruta no crea movimientos financieros.

- Los grupos de revisión devuelven el id de cada correo de muestra en `sampleMessageIds`, en el mismo orden que `sampleSubjects`, para abrir su detalle desde la vista de grupos (#279).
- #219: la cola de revisión busca por asunto y remitente, filtra por rango de días y estado (`PENDING`, `CONFIRMED`, `CORRECTED`, `REJECTED`), ordena por fecha en ambos sentidos y devuelve la última verificación de cada correo con sus etiquetas, nota y fecha; los filtros se combinan con la partición y el cursor, y un filtro inválido responde 400.
- #218: la revisión agrupa los correos por remitente y plantilla con total, pendientes, pendientes HOLDOUT y asuntos de muestra; un lote `CONFIRMED` o `CORRECTED` verifica solo los pendientes fuera de HOLDOUT, es idempotente y conserva rol y secuencia por correo.
- Un ADMIN puede promover manualmente una fila GLOBAL en `REVIEW_REQUIRED` con `POST /api/intelligence/knowledge/admin/:id/promote`: registra una verificación `CONFIRMED`, la deja `STABLE` con `promotedBy: ADMIN` y el rebuild conserva la decisión; una reversión posterior vuelve a bloquearla (#246).
- Cada conexión de Gmail conserva el último intento de sincronización (inicio, fin, resultado, código y categoría, correos importados y fase) y el último fallo por separado; el dashboard los expone como `lastAttempt` y `lastFailure`, un intento correcto no borra el fallo anterior y un reinicio queda como `INTERRUPTED` (#251).
- Seeds de Knowledge para QA en DEV (#207, #327): crean evidencia de correo (mensajes, dataset, verificaciones, observaciones, consentimiento y reversiones ADMIN) y ejecutan la proyección real; las filas USER/GLOBAL sobreviven a un rebuild y conservan los estados promovidos, pendientes y bloqueados.
- Seed de la cuenta QA `qa-user@personal-os.dev` (#207): correo verificado, sin rol ADMIN, conocimiento personal `STABLE`/`OBSERVED` y evidencia GLOBAL `STABLE`/`REVIEW_REQUIRED`/`BLOCKED`; la contraseña aleatoria se guarda fuera del repositorio.
- El deploy del back corre `prisma migrate deploy` como pre-deploy de Railway (`railway.json`): si una migración falla, el deploy se cancela y sigue la versión anterior; DEV lo aplica en cada deploy y producción al mergear a `master` con el OK de Jarvin (#230).
- AI-4 (#207): conocimiento USER/GLOBAL reconstruible desde evidencia y consentimiento con cortes `REPEATABLE READ`, saneamiento estructural, cola ADMIN, exportación JSON y borrado con lápidas; `AI_GLOBAL_MIN_CONTRIBUTORS` controla el mínimo de colaboradores.
- AI-3 (#206): dataset `EMAIL_V1` con particiones deterministas, cola privada de revisión, verificaciones humanas append-only con roles/secuencia y verdad de referencia HOLDOUT; runs capturan versiones y watermarks, y el detalle de correo expone su procedencia.
- AI-2 (#205): roles de IA por usuario y consentimiento revocable; conexión OAuth Gmail de solo lectura con tokens cifrados, bootstrap desde 2026-01-01, polling incremental, recuperación acotada por cursor, correo aislado por usuario, detalle con contenido canónico/saneado/crudo y purga según retención DEV/PROD.
- AI-1: gateway de inferencia estructurada con fallback por respuesta inválida, telemetría minimizada con HMAC y retención de 90 días; Quick Entry y extractos bancarios validan antes de devolver resultados. Diagnóstico disponible con `pnpm ai:diagnostic`.

### Corregido

- Railway development volvía a caer al arrancar porque `pnpm start` llamaba a la CLI de Infisical, que no está en la imagen. `pnpm start` vuelve a ser `pnpm build:packages && nest start`, sin Infisical. `start:dev`, `start:debug` y los scripts Prisma de desarrollo siguen usando `infisical run --env=local --path=/back`. `railway.json` declara `startCommand`: `pnpm start:prod` (`node dist/main`), que lee las variables que ya inyecta el Secret Sync. No instales la CLI de Infisical en Railway ni arranques development con el entorno `local`.

- El contrato OpenAPI vuelve a declarar los parámetros de ruta y el `requestBody` multipart de la importación de estados de cuenta (`POST /api/finance/cards/{id}/statements/import` y `POST /api/finance/accounts/{id}/statements/import`) y los parámetros de `PATCH /api/finance/cards/{id}/statements/{statementId}` y `PATCH /api/finance/statement-imports/{id}/lines/{lineId}`. El refactor #559 agrupó `@Param()` y sustituyó `@Body(StatementImportUploadDto)` por un decorador propio, y al arrancar la API se reescribió `swagger-spec.json` sin esos campos. Se publican con `@ApiParam` y `@ApiBody` explícitos; el runtime no cambia.

- El resumen de analítica y el balance general ya no responden 503 cuando exchangerate.host limita por ráfaga (429) u otro fallo transitorio del proveedor. Las vistas de tarjetas y préstamos usan la última tasa guardada en `fin_exchange_rates` y exponen su fecha, igual que las cuentas; si no hay ninguna, el snapshot queda `INCOMPLETE` con el total en `null`. Las escrituras del ledger siguen exigiendo una tasa y responden 503 si el proveedor falla. El adaptador comparte una sola llamada al proveedor por par y fecha mientras esa consulta está en vuelo, y una petición no vuelve a llamar al API por el camino `ledger:` si el día exacto ya falló.

- #537: `GET /api/intelligence/dataset` deja de preparar el dataset: solo lee `aiDataset` y sus conteos. Si el dataset no existe responde `id: ""`, nombre `EMAIL_V1` y conteos en cero. La preparación pasa a `EmailEvidenceDataset.prepare`, un paso explícito que ejecutan los runs de análisis y las verificaciones humanas antes de leer o escribir; la cola y los grupos de revisión la conservan porque necesitan la partición de cada correo, con la razón documentada. Mismos campos y mismo tipo de respuesta; sin migración.
- #508: `sendExpoTokens` vuelve a tratar una respuesta 2xx de Expo sin `data` como una tanda sin tickets (cero enviados, cero fallos) en vez de lanzar al leer `length`. Al extraer `readExpoTickets` en #505 se perdió el `?? []` que cubría ese caso. La prueba nueva falla sin el resguardo y pasa con él.
- #466: las rutas del agente declaran su propio `@Timeout` de 30 s. `POST /api/intelligence/conversations`, `POST /api/intelligence/conversations/:id/messages` y `GET /api/intelligence/view-suggestions` dejan de caer en el límite global de 5 s, que cortaba un turno con varias rondas de herramientas mientras el trabajo seguía en segundo plano. Al agotarse el tope, el JSON responde 408 `Request timed out after 30000ms` y el flujo SSE se corta sin `done`; el mensaje del usuario queda guardado, así que repetir su `clientMessageId` devuelve la respuesta si terminó o retoma el turno. Sin cambio en la forma de la respuesta.
- #488: el filtro de errores usa el tipo `TimedRequest` de `request-log.ts` en vez de repetir el campo `startedAt` en su tipo inline, y su prueba recibe un objeto de opciones en lugar de tres parámetros. Sin cambio de comportamiento; el log del fallo sigue llevando `durationMs` cuando el interceptor arrancó la petición.
- #468: `GET /health/ready` deja de consultar JWKS y solo comprueba la base y Redis: una ruta pública anónima ya no depende de un tercero en cada sonda ni acumula conexiones cuando el proveedor no responde. `GET /health/startup` conserva el ping a JWKS con timeout de 2 s y reutiliza un resultado correcto durante 60 s; un fallo no se cachea, así que la siguiente sonda reintenta. El cuerpo sanitizado y el 503 no cambian.
- #473: tres documentos apuntan a rutas y límites que ya no existen. `inference.md` vacía la telemetría con `POST /api/users/me/data/wipe` y la rama `ai.inferences` de `GET /api/users/me/data/branches`, no con un `DELETE` que no existe. `errors-and-envelope.md` explica la retención de la `Idempotency-Key` al agotarse el timeout con `POST /api/intelligence/email/sample-import`, que guarda y encola el trabajo antes de responder `202`. `security.md` documenta los límites reales del chat —throttle global y el tope por defecto de 5 s— y remite al issue #466 para el `@Timeout` propio de las rutas del agente. Solo documentación.
- #472: el contrato publicado describe lo que el endpoint acepta. `swagger-spec.json` publica `maxItems: 20` en `quotes` de `GET /api/finance/exchange-rates` y el mismo `type: integer` para `limit` en `/api/intelligence/messages` y `/api/intelligence/conversations`, que el DTO de mensajes publicaba como `number`. Cambio aditivo: el cliente puede validar el tope de monedas y el tipo del límite antes de llamar. Sin migración.
- #471: la línea de una petición fallida lleva su estado HTTP real y aparece una sola vez. `LoggingInterceptor` ya no registra el fallo con el `200` que la respuesta todavía tenía: lo registra `AllExceptionsFilter`, que también ve los rechazos de un guard o middleware. El nivel sigue al estado —4xx como `warn`, sin stack; 5xx como `error`, con stack y evento en Sentry— así que un cursor vencido o una validación no cuentan como fallo del servidor. Cuando el interceptor arrancó la petición, la línea del fallo conserva su `durationMs`. Sin cambio de contrato HTTP.
- #469: la tabla de entorno y las notas de desarrollo nombran las variables de Gmail que el schema valida (`AI_GMAIL_CLIENT_ID`, `AI_GMAIL_CLIENT_SECRET`, `AI_GMAIL_REDIRECT_URI`) y la ruta vigente del callback, `GET /api/intelligence/email/oauth/callback`; antes pedían `GOOGLE_*` y una ruta retirada. Se retira el nombre viejo de `ci.yml`, de `test/helpers/test-env.ts` y del entorno base de `env.schema.spec.ts`. Sin cambio de código de producto.
- #467: `AllExceptionsFilter` comprueba `headersSent` antes de responder. Cuando la respuesta ya empezó —SSE del chat, exportación de datos o cualquier `@Res()`— registra el fallo y destruye el socket en lugar de intentar fijar estado y cuerpo, así que no aparece `ERR_HTTP_HEADERS_SENT` dentro del manejador de excepciones. Sin cambios en las respuestas que aún no enviaron cabeceras.
- #474: el tope diario de tokens de Uso cuenta todos los tokens del día UTC, también los de la carga inicial de 500, y muestra el mismo total que la fila del día en la tabla. Antes la carga inicial eximía del tope y el contador quedaba en 0, así que no se podía saber si el piloto estaba dentro del límite. La carga inicial sigue limitando cuántas clasificaciones de bienvenida quedan, y si el tope diario se agota primero la clasificación espera al reinicio de las 00:00 UTC. El costo global se publica con `scope: ALL_USERS` para dejar claro que es el costo del piloto completo, no de una cuenta.
- #446: dos movimientos simultáneos en una moneda nueva de la misma tarjeta comparten una sola fila de saldo. El ledger crea el saldo con `upsert` sobre la clave única `(cardId, currency)` y suma el delta, en vez de buscar y crear, que perdía el segundo movimiento con `P2002`.
- #446: el readiness de Redis reutiliza una conexión entre sondas, la descarta si se cae y la cierra con `quit` al apagar el módulo; antes abría un cliente por sonda y lo desconectaba sin esperar. Cada conexión y cada ping tienen tope de 2 s y no reintentan solos.
- #445: `GET /finance/exchange-rates` acepta hasta 20 monedas y cotiza una vez cada par; el balance reutiliza las tasas por par y fecha dentro de la petición. Ambos endpoints tienen timeout propio de 15 s. Un exceso de monedas responde 400. Sin migración.
- #444: la exportación de datos de IA se escribe por partes con el mismo envelope JSON; pagina cada colección de 200 filas y respeta la contrapresión de la respuesta, así que no carga todo el correo en memoria. El contrato no cambia.
- #443: `OAUTH_STATE_SECRET` firma el state de Gmail y queda separada de `AI_GMAIL_TOKEN_ENCRYPTION_KEY`; el schema la exige en producción y con Gmail configurado, y rechaza reutilizar la clave de tokens. Se retira `ENCRYPTION_KEY`, que el código no usaba.
- #442: pruebas de comportamiento del verificador JWT de producción (firma RS256, vencimiento, emisor, audiencia, algoritmo, `kid` y `sub`) y del handshake del WebSocket (sin token, token inválido y room por usuario).
- #438: el `wake` del outbox y su cron registran un fallo de base y resuelven, en vez de dejar una promesa rechazada que podía terminar el proceso. El cron de 30 s sigue siendo el reintento; los productores pueden seguir llamando `wake` con `void`.
- #453: la prueba de caída del outbox espera hasta 30 s a que arranque el worker hijo, en vez de 10 s. El plazo solo aplica al arranque de la prueba; un worker que de verdad no llega sigue fallando.
- #440: el borrado de Auth usa un lease de 5 minutos con `claimed_at`. Un proceso que cae después de reclamar deja la fila recuperable y el siguiente ciclo la reintenta; una fila sin `claimed_at` de un despliegue anterior también se recupera. El cierre exige el mismo intento y solo el worker que aún tiene el lease puede marcarla `COMPLETED`, `FAILED` o `DEAD`.
- #439: cambiar la moneda base memoriza cada par moneda/fecha dentro de la petición, limita la concurrencia a lotes de 25 y amplía a 30 s el timeout de la petición y de la transacción. Antes de escribir, la transacción vuelve a leer la moneda configurada; si otra petición la cambió, responde 409 y no escribe nada.
- #441: los logs dejan de incluir la URL cruda y los objetos `req`/`res` de pino-http. El interceptor y el filtro registran la plantilla de ruta (`/api/public/receivable-shares/:token`), así que el token del enlace público, el código y el state del callback OAuth y los tokens push no quedan en logs ni en Sentry.
- #437: confirmar, desconfirmar, borrar y reversar un movimiento reclaman la fila con una actualización condicionada al estado leído antes de tocar saldo o presupuesto. Si otra petición ya cambió el movimiento, la segunda devuelve el estado vigente sin volver a aplicarlo; el borrado marca la fila como `CANCELLED` dentro de la misma transacción antes de revertir y eliminar. Una prueba de integración confirma que dos confirmaciones simultáneas dejan un solo incremento de saldo.
- #436: el listado de correos de Inteligencia vuelve a aceptar el tamaño de página que envía la web. `GET /intelligence/messages` admite `limit` entre 1 y 100, con 50 por defecto, y lo combina con `q`, `status` y el cursor; fuera de rango responde 400 nombrando el parámetro. La búsqueda, el filtro por estado y la forma de la página no cambian. Sin migración.
- #431: la documentación de clasificación aclara que los avisos de depósito de nómina de Popular no traen monto ni moneda en el texto, tampoco en el HTML crudo. En los 20 avisos revisados no hay ninguna cifra con forma de monto, así que la clasificación deja la transacción sin `amount` y el import queda en revisión con `AMOUNT_MISSING`; el valor no se estima ni se completa desde otro correo. Los ejemplos saneados del repo ya lo registran con `expected.amount: null`.
- #430: la clasificación ancla la moneda al texto del correo para cualquier remitente con transacción. `RD$`, `DOP` o `RD` cerca del monto dejan `DOP`; `US$`, `USD` o `US` dejan `USD`. Si el texto contradice al modelo, gana el texto y `currencyEvidence` conserva la diferencia; sin marcador, la transacción queda sin moneda y la importación va a revisión. El anclaje BHD de fecha y reversos no cambia.
- #433: la clasificación del modelo ancla `accountNumberLast4` al texto del correo cuando trae una cuenta enmascarada (`****1234`, `******_0024`, `*2581`). La máscara única gana sobre el modelo; se descartan las de beneficiario/ordenante, tarjeta, cédula, teléfono, referencia y confirmación; si hay más de una cuenta distinta o no hay máscara, se conserva el valor del modelo. Solo aplica a clasificaciones `MODEL`, después del anclaje BHD; las deterministas y las de conocimiento no cambian. Sin migración ni cambio de contrato.
- #423: `GET /intelligence/email/usage` distingue la carga inicial sin Gmail conectado de la agotada. `caps.initial` gana `connected`: en `false` no hay conexión y la web puede ocultar o explicar la fila; en `true` con `remaining: 0` la carga está agotada de verdad. `limit` y `remaining` se mantienen, así que la vista actual sigue funcionando sin cambios de tipo. Sin migración.
- #419: el contrato OpenAPI versionado se regenera desde el código de `develop` y vuelve a coincidir con el documento que la API escribe al arrancar fuera de producción: 183 rutas y 296 schemas, con los endpoints de sugerencias, el filtro `q`/`status` de la lista de correos y el resumen de uso. El estado del correo en el contrato incluye `CLASSIFYING` en el resumen y en el detalle, que ya guardaba el enum de la base y el detalle devolvía; el filtro de la lista conserva sus cinco estados.
- #384: el piloto de clasificación deja llegar al modelo los remitentes reales de Popular y Qik. `AI_EMAIL_BANK_SENDER_DOMAINS` suma `popularenlinea.com` y `qik.com.do` a sus valores por defecto, así que `popularenlinea.com`, `alertas.popularenlinea.com` y `mail.qik.com.do` dejan de descartarse antes del modelo y pasan por la clasificación con las reglas del piloto. `encuestas.popularenlinea.com` entra por ser subdominio de Popular y queda descartado por irrelevancia, como el resto de la publicidad. Sin cambio de contrato.
- #406: el CI corre en los runners self-hosted con `pull_request`; los PRs usan el workflow del merge y el push a `develop` o `master` el de la rama.
- #399: la propuesta de cuenta detectada en un correo BHD toma los cuatro dígitos finales del token completo —un IBAN enmascarado como `DO26BCBH000000000XXXXXXX0016` propone `0016`, no `0000`—, confirma ese número contra `accountNumberLast4` de la señal y no crea propuesta ni evidencia cuando no coincide; la evidencia guarda la etiqueta y el lado que aportaron el número. Las propuestas ya existentes no cambian.
- #396: la prueba de borrado de datos de IA revisa solo los campos que pueden filtrar datos personales del update —`notes`, `correctedPayload`, `structuralKeys` y `structuralPayload`— en vez de buscar subcadenas en todo el objeto. El UUID aleatorio del tombstone ya no puede contener el monto ni los cuatro últimos dígitos y hacer fallar la prueba sin que haya una fuga. Sin cambio de comportamiento.
- #379: cuando exchangerate.host rechaza la petición (401/403), no responde (red o 5xx), agota la cuota o falta la clave, el error real viaja como `PROVIDER_UNAUTHORIZED`, `PROVIDER_UNAVAILABLE`, `API_KEY_MISSING` o `PROVIDER_ERROR` en vez de un «No exact-date rate»; el ledger responde 503 en esos casos y 400 solo si de verdad no hay tasa. Para fines de semana y feriados busca la última publicación hacia atrás en la caché y, si falta, en el proveedor —sin quedarse con una caché más antigua que una publicación posterior—, registra la fecha aplicada en `aiMetadata` (`exchangeRateDate`, `baseExchangeRateDate`) y también en pagos de tarjeta y retiros ATM (`destinationExchangeRateDate`, `destinationBaseExchangeRateDate`). La contraparte ATM completada desde un gasto también conserva la fecha y la tasa aplicadas. La cotización de hoy sigue siendo exacta.
- #376: al volver a calcular el plan de importación —al aprobar una propuesta o repetir `sample-import`— un import previo en `REVIEW_REQUIRED` por falta de cuenta o tarjeta (`NO_LEDGER_TARGET`, `AMBIGUOUS_LEDGER_TARGET`, `TRANSFER_ACCOUNT_NOT_FOUND`, `TRANSFER_ACCOUNT_AMBIGUOUS`, `CARD_PAYMENT_CARD_NOT_FOUND`, `CARD_PAYMENT_CARD_AMBIGUOUS`, `CARD_PAYMENT_SOURCE_ACCOUNT_NOT_FOUND` o `CARD_PAYMENT_SOURCE_ACCOUNT_AMBIGUOUS`) se vuelve a resolver contra el libro actual en vez de devolver el resultado guardado. Si la cuenta o la tarjeta ya existe, el movimiento se importa una sola vez; si sigue ausente, el import permanece en revisión, y un import aplicado o en revisión por otro motivo no cambia.
- #369: un reverso sin comercio se enlaza con una única compra de la misma tarjeta y cuenta, con el mismo monto y moneda, hasta tres días antes del aviso. La tarjeta se resuelve por su `last4` a su cuenta; una compra con tarjeta sin `accountId` cuenta como la cuenta de esa tarjeta. La evidencia guarda el paso `CARD_ACCOUNT` y la ventana de 3 días. Cero compras, varias, o una tarjeta ausente o ambigua dejan el reverso en revisión; el reverso parcial mantiene su regla.
- #366: la clasificación de correos BHD lee del propio correo la clase y el lado del movimiento cuando la plantilla los declara. Una alerta de tarjeta con `Tipo: Compra`, cuyo monto coincide con el del movimiento, queda como `PURCHASE` con dirección `DEBIT`: una compra en un comercio nunca se guarda como pago de tarjeta, y si el modelo no devuelve dirección el texto la aporta. Un correo de transferencia con `Producto origen` y `Producto destino` fija el lado en `TRANSFER_OUT`, porque el dinero sale del origen, y conserva la clase del modelo para que el pago de tarjeta del mismo formato siga siendo `CARD_PAYMENT`. La fila de la alerta no se usa si su monto no coincide con el del movimiento. En el preview v4 corrige #13 (compra con tarjeta leída como pago de tarjeta), #4 (dirección perdida) y #16 (transferencia leída como entrada).
- #363: la clasificación de correos BHD usa la fecha día/mes/año y la hora local de America/Santo_Domingo (UTC-4) del texto, confirma la moneda `RD$`/`DOP` frente a `US$`/`USD` y fuerza los reversos a `REFUND` en lugar de compra. Si la fecha o la moneda no se pueden verificar, no se guardan y el movimiento queda en revisión. La evidencia de una moneda corregida queda en `currencyEvidence`.
- #360: OpenRouter no registraba uso porque la petición no limitaba los tokens de salida: reservaba el máximo del modelo (131072) y la cuenta respondía 402 antes de inferir. Las llamadas ahora piden 4096 tokens y el respaldo responde.
- #351: la clasificación de correo deja de perder etiquetas válidas por una salida del modelo que rompía reglas cerradas que el esquema permitía y el prompt no explicaba. Un tipo sin transacción que llega con un `transaction` que solo declara `kind: NOT_TRANSACTION`, o con un intento `DECLINED`, `REJECTED`, `FAILED`, `CANCELLED` o `VOIDED`, se acepta sin ese objeto; un monto con estado aprobado no se normaliza y sigue el camino de rechazo y revisión. Un `SECURITY_OTP` con `relevance: true` se marca como no financiero. El esquema que recibe el modelo ya no ofrece `NOT_TRANSACTION`, y el prompt pide omitir `transaction` cuando no hay movimiento. Un fallo de validación admite un único reintento de reparación con la causa del rechazo; si también falla, el correo queda sin clasificar y en revisión, sin inventar datos. El error y la telemetría distinguen `INVALID_JSON` del campo rechazado. En el preview del piloto BHD los cinco correos que quedaban sin etiqueta se clasificaron.

- #342: `POST /api/intelligence/email/sample-import` amplía a 480 segundos su timeout propio para procesar hasta 20 correos en serie; el interceptor global conserva sus 5 segundos por defecto.
- Seguimiento de #347: el cursor de `IMPACT` guarda el primer correo de la página siguiente y lo busca por id en la lista actual, así que verificar el último correo de una página no invalida la paginación. `UsersService` exige el registro de settings de módulo y ya no guarda configuración sin validar cuando falta. El contrato de revisión corrige `uncertain`: umbral personal fuera de HOLDOUT y `0.7` fijo en HOLDOUT.

### Cambiado

- El arranque local (`pnpm start:dev`, `pnpm start:debug`) y los comandos Prisma de desarrollo (`db:migrate`, `db:studio`, `db:seed` y los demás que leen `DATABASE_URL` en local) inyectan los secretos con `infisical run --env=local --path=/back`, sin escribir un `.env`. El entorno `local` de Infisical es una copia de `dev` con las URLs de localhost; si se agrega un secreto nuevo en `dev`, hay que agregarlo también en `local`. Railway, el CI y `db:migrate:deploy` no usan el CLI. La instalación, el login y la nota para agentes quedan en `docs/operations/environment.md`.
- #605: la revisión de #604 quitó dos comentarios de clase que solo repetían el nombre y el flujo obvio en el despacho y el consumidor de señales. Sin cambio de comportamiento. Sin migración ni cambio de contrato.
- #603: el consumidor de señales, de 7 dependencias, se parte por lectura, plan y aplicación: vista previa, bloqueo por usuario, planificador, despacho por clase de movimiento, escritores de movimiento, reverso y pago de tarjeta, reintento de reversos y emparejamiento en piezas de tres dependencias o menos; el consumidor queda con dos. Mismos planes, estados, eventos y errores. Sin migración ni cambio de contrato.
- #601: revisión de estilo de las pruebas de BHD. La prueba del piloto separa la importación, la comprobación del ledger, las señales y la repetición en pasos con nombre, el identificador del reverso se declara una vez y el arnés compartido deja de exponer el consumidor y la tasa que ninguna prueba usaba. Mismos casos, datos y resultados; sin cambio de contrato ni migración.
- #597: cierre de la revisión de los refactors de Finance. `CatalogInstitutionChildren.collectMovements` pasa a `CatalogInstitutionLedgerPurge.purgeForInstitution`, porque purga el ledger y despierta el relay, y se retiran los comentarios de clase que solo repetían el nombre y los métodos en las piezas nuevas del catálogo, junto al de `mapPattern`. Sin cambio de comportamiento, de contratos ni de migración.
- #596: la importación de estados de cuenta y los recordatorios de pago bajan a tres dependencias por constructor. La fachada de importaciones reparte lectura, alta y comandos; el alta separa registro y arranque del parseo, y la aplicación separa estado, escrituras al ledger y cierre del corte; el recordatorio de pago escribe su evento por un colaborador de outbox. Mismas filas, eventos, errores y orden de escritura. Sin migración ni cambio de contrato.
- #593: el catálogo reparte cuentas, instituciones y tarjetas en tres piezas por agregado —lecturas, mutaciones y ciclo de vida— y los productos de correo en propuesta, búsqueda y escritura; `email-product-proposal-catalog.ts` separa el enlace de productos del adaptador. Los servicios de agregado bajan a tres dependencias y `CatalogService` conserva la excepción explicada de sus seis agregados. Mismas consultas, reglas de institución, números, logos, purgas, propuestas, errores y contrato; sin migración.
- #584: la captura rápida se parte por responsabilidad: el contexto del dueño (cuentas, tarjetas, categorías, moneda base y zona horaria), las coincidencias de cuenta, tarjeta y categoría, y la construcción del borrador viven en archivos propios. `QuickEntryService` queda con el contexto y el extractor; `resolveCategory` recibe un objeto y el constructor baja a dos dependencias. Mismas consultas, puntuaciones, precedencia de nómina, fecha, faltantes y errores. Sin migración ni cambio de contrato.
- #589: los mensajes de producto no encontrado de integridad (`Cuenta no encontrada` y `Saldo de tarjeta no encontrado`) se declaran una sola vez en `integrity-messages.ts`, compartidos por la detección y la corrección que separó #588. Sin cambio de textos ni de contrato.
- #582: el vaciado de datos de Finance reparte sus ramas en definiciones con su borrado y su conteo: ledger e importaciones, catálogo y planificación viven en archivos propios, y `WipeFinanceUserDataUseCase` queda como orquestador del registro, la transacción y los logos. Las mismas ramas, conteos, condiciones, orden y excepciones; se retira `FinanceWipeBranchResult` y un logger que no se usaba. `assertParentCategory` y el `restore` del diario reciben un objeto, y `mapBankStatusToInternal` usa una tabla de estados con el mismo respaldo. Sin migración ni cambio de contrato.
- #586: la integridad de saldos separa detección y corrección: `BalanceDriftDetectionService` compara los saldos guardados con los movimientos, mantiene las desviaciones abiertas y arma su vista, y `BalanceIntegrityService` conserva `check`, `recalculate` y la pasada nocturna con su evento. El recálculo pregunta el estado esperado del producto a la detección en vez de repetir la carga. Mismas filas, eventos, errores y textos. Sin migración ni cambio de contrato.
- #578: el módulo de analítica se parte por responsabilidad: las lecturas de movimientos con su neto de reversos y las lecturas de presupuestos viven en repositorios propios, y `AnalyticsRepository` queda como composición con los mismos métodos. `getSpendingOverTime` recibe un objeto y el `date_trunc` usa la granularidad recibida. La carga de fuentes del resumen semanal y la publicación de su aviso salen a `weekly-summary-sources.ts` y `weekly-summary-notifier.ts`, así que el servicio y el planificador bajan de cinco a tres dependencias. Mismas consultas, netos, redondeos, ventana, evento y clave de idempotencia. Sin migración ni cambio de contrato.
- #575: el servicio de recurrentes se parte por responsabilidad: las lecturas paginadas y los próximos cobros, el alta y la edición con la resolución del comercio y los cambios por campo, la detección con su agrupación de cargos, el refresco de un patrón y el aviso de cambio de precio, y el mapeo de un patrón viven en archivos propios. `RecurringService` queda como fachada con los mismos métodos y `update` recibe un objeto; `create`, `update` y `detect` bajan su complejidad y `detectRecurringPattern` separa la comprobación del periodo. Mismas consultas, filas, orden, ventana de detección, tolerancias y eventos; solo queda la excepción explicada del constructor de cuatro dependencias de la pieza de escritura. Sin migración ni cambio de contrato.
- #579: el traductor de avisos de Finance, de 436 líneas, se parte por familia de eventos: movimientos, alertas de presupuesto, tarjeta, resumen y descuadre, y recurrentes con suscripciones; `FinanceNotificationIntents` queda como tabla de eventos y una función compartida arma el intent. Los eventos que no generan aviso se declaran uno por uno, así que uno nuevo ya no se ignora en silencio, y la etiqueta `hoy/mañana/en N días` se escribe una sola vez. Mismos tipos, textos, datos, preferencias y claves de deduplicación. Sin migración ni cambio de contrato.
- #571: el repositorio de planificación, de 898 líneas de código, se parte por agregado: presupuestos, metas de ahorro con sus aportes, préstamos, cuotas y prepagos, cobros con sus pagos y la zona horaria del dueño viven en archivos propios, y `PlanningRepository` queda como composición para las use-cases que enlazan un movimiento con un presupuesto, una meta, una cuota o un cobro. `PlanningBudgets`, `PlanningSavingsGoals`, `PlanningLoans` y `PlanningReceivables` reciben solo su pieza, y la validación del monto enlazado sale a `link-transaction-amount.ts`. El alta y la edición de presupuestos, metas y cobros, el solapamiento y el periodo anterior reciben un objeto, igual que el cobro de una cuota, el prepago, la asignación a una meta, el enlace de un movimiento, el aviso de umbral y la resolución de un cobro; `resolveReceivablePayment` reparte su validación en pasos con las mismas reglas. Mismas consultas, filas, orden, transacciones, diario y totales; se retira `markInstallmentPaid`, que no tenía llamadas. Sin migración ni cambio de contrato.
- #569: cierre de la revisión de esta sesión. La pata de una transferencia devuelve sus snapshots de presupuesto en vez de llenar un arreglo recibido como parámetro, así que `createLeg` ya no muta el contexto; el aviso a presupuestos recibe la misma lista en el mismo orden. Se quitan dos comentarios de clase que solo repetían el nombre de su repositorio en conciliaciones. Sin cambio de comportamiento.
- #567: las lecturas del ledger, de 550 líneas, se separan por lo que buscan: movimientos y sus páginas por un lado, candidatos de reverso y de duplicado por otro, y el producto al que apunta un movimiento o un reajuste. `PrismaLedgerReadRepository` conserva su constructor y sus métodos y delega; filtros, orden y filas no cambian.
- #565: el repositorio de conciliaciones, de 555 líneas, separa lecturas y escrituras: el producto a conciliar y los listados por un lado, la creación con sus ajustes, el borrado con su diario y la restauración por otro. El repositorio conserva su constructor y sus métodos y delega; `findTarget` baja su complejidad y `sumOutgoing` recibe un objeto. Filas, orden, saldo y diario no cambian.
- #561: las cuatro familias de líneas del balance general dejan de compartir y mutar el acumulador de totales: cada constructor devuelve solo sus líneas y `BalanceSheetTotals` llena los totales globales y por institución en una sola pasada, en el orden de las líneas. Mismos valores, avisos, redondeos y orden; la prueba del módulo no cambia y una institución inactiva sigue sumando solo al global. Sin migración ni cambio de contrato.
- #562: la resolución de revisiones de importación, de 559 líneas, se parte por responsabilidad: la cola de imports, la preparación de la decisión (fecha, destino y original del reverso) y la auditoría de cada decisión. `ImportReviewResolutionService` conserva su constructor y sus métodos públicos; acciones, códigos de error y filas escritas no cambian.
- #559: la importación de estados de cuenta se parte por responsabilidad: el alta desde PDF con su contraseña y su encolado, la lectura con la diferencia de saldo, la aplicación con las transacciones, el ajuste y el cierre, y la decisión de cada línea viven en archivos propios; `StatementImportsService` queda como fachada con las mismas nueve dependencias. `mapStatementImport` baja su complejidad, los métodos de `CardStatementsService` reciben un objeto y los controladores agrupan sus parámetros de ruta con un decorador para el PDF. Mismos estados, errores, filas, ajustes, corte y evento; sin migración ni cambio de contrato.
- #554: el servicio de balance general, de 548 líneas, se parte por responsabilidad: la carga del contexto, la conversión con su caché de tasas, los índices de conciliación y desviación, los acumuladores global y por institución, las líneas de cuentas y efectivo, tarjetas, préstamos y cobros, y el resumen de efectivo viven en archivos propios. `BalanceSheetService` queda como orquestador con la misma firma y el mismo constructor; `getBalanceSheet` pasa de un método de 304 líneas y complejidad 43 a la orquestación, `buildCashSummary` recibe un objeto y el archivo deja de pasar de 300 líneas. Mismas líneas, totales, redondeos, `null`, `issues` y orden; la prueba del módulo no cambia. Queda pendiente el aviso del constructor de cuatro dependencias. Sin migración ni cambio de contrato.
- #552: el módulo de divisas se parte por responsabilidad. El cambio de moneda base separa la configuración de Finance y la conversión de movimientos y presupuestos de su orquestador; el adaptador del proveedor separa el cliente HTTP y el mapeo de fallos; las conversiones de `ResolveAmountsUseCase` reciben un objeto en vez de cinco posiciones y el DTO de cotizaciones deja de encadenar ternarios. Mismas tasas, claves de caché, errores, transacciones y montos. Solo queda el aviso del constructor de cuatro dependencias del cambio de moneda. Sin migración ni cambio de contrato.
- #545: el puerto del ledger se parte por tema —lecturas, escrituras, estados, reversos, borrado e importación— y cada caso de uso inyecta solo la pieza que usa; `PrismaLedgerRepository`, de 788 líneas, desaparece y sus transiciones de estado y sus reversos pasan a dos repositorios propios. Se retira `LEDGER_REPOSITORY` en favor de un token por tema. Transacciones, bloqueos, eventos y totales no cambian.
- #542: el módulo de comercios, de 1082 líneas de producción, se parte por responsabilidad: la lectura con su gasto del mes y la vista pública, los duplicados con sus descartes, las escrituras con la construcción de cambios de la edición, los logos y la resolución con aprendizaje de categoría viven en archivos propios, y el repositorio separa sus consultas y la fusión transaccional. `MerchantsService` conserva su constructor y sus métodos públicos y delega; `MerchantsRepository` conserva su superficie, `addAlias` recibe un objeto, `merge` y `uploadLogo` pierden su fecha opcional y `update` baja de complejidad. Mismas respuestas, mismos errores y mismo orden de escritura; las pruebas del módulo siguen igual salvo las dos aserciones de `addAlias`. Sin migración ni cambio de contrato.
- #541: `apps/api` se parte por responsabilidad: el arranque HTTP queda en `bootstrap/` (CORS, OpenAPI, estáticos, defaults HTTP y logs), `app.module.ts` compone sin declarar clases ni opciones inline (logger, colas y consumidores viven en archivos propios), las sondas de salud se separan en JWKS, readiness y ejecutor con su respuesta sanitizada, y el borrado de datos reparte cada rama entre finanzas, notificaciones y las cuatro ramas de IA. Mismos endpoints, respuestas, caché, timeouts, conteos y borrados; sin migración ni cambio de contrato.
- #547: los auxiliares de suscripciones dejan de mutar objetos ajenos. `subscriptionStatusFields` devuelve los campos del estado en vez de escribir en el objeto de cambios, y el desglose calcula el grupo de cada suscripción y deja la acumulación en `breakdown`. Mismos campos, mismos valores y mismo orden; sin cambio de contrato.
- #548: la sincronización de Gmail de intelligence, de 1601 líneas, se parte por responsabilidad: los tipos y las constantes, el alcance de importación, el estado de avance con sus escrituras serializadas y su evento, la clasificación de errores, el guardado del correo con sus huellas y retención, la importación por lotes con deduplicación, el bootstrap, el incremental, la recuperación, el runner de una conexión, el registro del reintento por cuota, el atraso de clasificación, el watchdog con la recuperación de estados interrumpidos, el reinicio del corpus y la sync acotada de BHD viven en archivos propios. `GmailSyncService` queda como fachada con las mismas seis dependencias, su ciclo de vida y sus métodos públicos; mismas consultas, filtros, cuerpos saneados, huellas, cursores, intentos, fallos, estados, reintentos y eventos. Sin migración y sin cambio de contrato.
- #540: el servicio de planificación, de 896 líneas, se parte por responsabilidad: los presupuestos con su gasto calculado, los periodos recurrentes y el arrastre, las metas de ahorro, los préstamos con su desembolso y cuotas, y los cobros con sus pagos viven en archivos propios, junto a la construcción de los cambios de cada edición. `PlanningService` queda como fachada con los mismos métodos públicos y las mismas seis dependencias; `updateBudget`, `updateSavingsGoal`, `createLoan` y `updateLoan` bajan su complejidad, y `assertCategoriesNotBudgeted` recibe un objeto. Las firmas de cuatro posiciones de `updateSavingsGoal` y `updateLoan` se conservan con una excepción local explicada de `max-params`. Sin cambio de comportamiento, de contrato ni de orden de escritura; quedan pendientes el aviso del constructor de seis dependencias, `planning.repository.ts` y los avisos de las use-cases, que van en un PR aparte.
- #527: el repositorio de escritura del ledger, de 1066 líneas, se parte por operación: el alta de un movimiento y el reajuste de saldo, la transferencia con su pata de comisión, el pago de tarjeta manual e importado con su bloqueo y su cartera de operaciones, y las ediciones con su reversión y reaplicación. `PrismaLedgerWriteRepository` conserva sus dependencias y sus métodos y delega; transacciones, eventos, bloqueos y totales no cambian.
- #539: el servicio de propuestas de productos de intelligence, de 834 líneas, se parte por responsabilidad: el descubrimiento con sus contadores, la lectura y las coincidencias de institución y producto, la edición y el descarte, la aprobación con su bloqueo y liberación, la reevaluación de señales y la lectura de la transacción clasificada viven en archivos propios. `EmailProductProposalsService` queda como fachada con las mismas cuatro dependencias y los mismos seis métodos públicos; mismas consultas, filtros, `upsert`, evidencia, contadores, errores y orden de escritura. Sin migración y sin cambio de contrato.
- #526: el servicio de suscripciones, de 1103 líneas, se parte por responsabilidad: la vista de respuesta con su método de pago y el descriptor del desglose, los indicadores mensuales y anuales con sus sumas por moneda, la conversión a moneda base y la tendencia, los avisos y sus descartes, los pagos con el listado, el pago manual, el emparejamiento de movimientos y el avance del siguiente cobro, la construcción de cambios del alta y la edición, la lectura de la ventana global de recordatorios y los helpers de fecha e historial. `SubscriptionsService` queda como fachada con los mismos métodos públicos y las mismas siete dependencias; `create`, `update`, `recordManualPayment` y `map` bajan su complejidad, y el DTO de la lista deja de encadenar ternarios. `update` y `recordManualPayment` conservan su firma de cuatro posiciones con una excepción local explicada de `max-params`. Sin cambio de comportamiento, de contrato ni de orden de escritura; quedan pendientes el aviso del constructor de siete dependencias, `subscriptions.repository.ts` y `subscription-reminders.service.ts`, que van en un PR aparte.
- #531: la vista previa de importación de Finance separa la recolección de motivos de revisión (`signal-import-review-reasons.ts`) del relato del plan (`signal-import-preview.ts`). Mismos motivos, mismo orden y mismas reglas; la vista previa baja de 301 a 89 líneas y deja de emitir el aviso `max-lines`. Sin migración ni cambio de contrato.
- #536: el servicio de reclasificación de intelligence, de 971 líneas, se parte por responsabilidad: los tipos que cruzan los archivos, el registro del run de análisis, la escritura de cada bloque con su transacción y señales, y el recorrido del alcance en bloques viven en archivos propios. El servicio conserva sus cuatro métodos públicos y sus dos dependencias, y ahora traduce cada disparador a un alcance y delega el pase. Mismos correos elegibles, mismas exclusiones (HOLDOUT y ya verificados), mismos estados, filas y señales, y mismo cierre del run como fallido. Sin migración y sin cambio de contrato.
- #534: el CI corre en los runners de GitHub (`ubuntu-latest`) en lugar de los runners self-hosted de la PC de casa, ahora que el repo es público. Mismas validaciones; Postgres de las pruebas E2E e integración pasa a un service container y un push nuevo a un PR cancela su corrida anterior sin cancelar los push a `develop`.
- #524: el conjunto de `NODE_ENV` se declara una vez (`NODE_ENVIRONMENTS` en `env-helpers.ts`): el campo del schema y el tipo que usan las reglas salen de ahí. `defaultedStrictBoolean` declara el tipo que devuelve. Sin cambio de comportamiento.
- #529: el servicio de evidencia de intelligence, de 1343 líneas, se parte por responsabilidad: el dataset y sus particiones, la lectura de la cola y los grupos de revisión, el registro de la verificación humana con su reintento y su reclasificación, y los runs de análisis con la evaluación HOLDOUT viven en archivos propios. El servicio queda como fachada con las mismas tres dependencias y los mismos métodos públicos; las consultas, los filtros, los cursos, los conteos, las transacciones y los mensajes de error no cambian. Queda pendiente partir el método de la cola de revisión, de 244 líneas, que va en un issue aparte.
- #522: el consumidor de señales de Finance, de 2255 líneas, se parte por responsabilidad: el esquema del payload, los tipos y fábricas del plan, el estado del import, el destino en el ledger, los planes de movimiento, de reverso y de pago de tarjeta, el reintento de reversos, el emparejamiento de transferencias y la vista previa con sus motivos. `FinanceSignalConsumer` queda como coordinador, con las mismas siete dependencias y los mismos métodos públicos; estados, motivos de revisión, destinos, evidencias y metadatos no cambian. Los colaboradores nuevos reciben un objeto con sus dependencias y `financeValidationReviewReasons` baja su complejidad. Quedan pendientes el aviso del constructor de siete dependencias y `import-review-resolution.service.ts`, que van en un PR aparte.
- #515: limpieza de `packages/config` contra `CODING_GUIDELINES.md` sin cambio de comportamiento. Las nueve reglas entre campos del entorno salen del `superRefine` a `env-refinements.ts`, cada una con los valores que comprueba, y el schema queda como campos más orquestación; los helpers de campo y los dominios bancarios por defecto pasan a `env-helpers.ts`, y el campo booleano estricto se arma con una sola función que usan `DATABASE_SSL_REJECT_UNAUTHORIZED` y `EMAIL_DELIVERY_ENABLED`; `parseStrictEnvBoolean` reparte las ramas de número y texto en funciones propias. Mismos mensajes, mismos `path` de Zod y mismo orden. `envSchema` y `Env` siguen en `env.schema.ts`.
- #520: la clasificación de correos de intelligence reparte su archivo de 1687 líneas por responsabilidad: el prompt, los tipos del flujo, la búsqueda de conocimiento, la llamada al modelo con su reparación, el cupo por usuario, el tope diario y los avisos de límite viven en archivos propios, y el servicio queda como coordinador del lote, la vista previa, la reclasificación y el guardado. Mismos resultados de clasificación, mismos avisos y mismos costos; la superficie pública del servicio y sus seis dependencias no cambian, y el guardado de evidencia y la entrada de reclasificación se quedan donde estaban. Sin migración y sin cambio de contrato.
- #493: `CatalogRepository`, de 1070 líneas, se parte por agregado en repositorios de cuentas, instituciones, tarjetas, saldos de tarjeta, categorías, efectivo e historial de instrumentos, y un módulo común para los borrados. Cada servicio inyecta solo el repositorio de su agregado; las consultas, sus filtros y sus resultados no cambian. `upsertCardBalance`, `setCardCreditLimit` y `updateCategory` reciben un objeto en vez de parámetros sueltos. Los constructores con más de tres dependencias siguen pendientes de decisión.
- #511: auditoría de `packages/database` sin cambio de comportamiento. `createScriptPrismaClient` declara el tipo de retorno generado por Prisma y el fallback del parseo de URL explica que `pg` acepta formatos que `URL` no, con una prueba del par `connectionString`/`ssl` que ya devolvía. El resto del código propio no tiene casts, `any` ni desactivaciones de ESLint.
- #510: el paquete `logos` deja de usar casts sin razón en el dominio de redes y en el cliente de Logo.dev. La red se resuelve con una guarda que no lee claves heredadas y la búsqueda anota el payload como `unknown` y lee cada fila con una guarda; una fila vacía conserva el fallo que ya terminaba en el `catch` con aviso. Pruebas nuevas cubren la guarda de redes y las filas malformadas. Sin cambio de comportamiento.
- #513: el paquete `contracts` reparte su índice por tema —primitivas JSON, settings de módulo, eventos de dominio, notificaciones, conversación del agente, inferencia estructurada, capacidades de IA, señales enrutadas y propuestas de correo— y deja `index.ts` como barrel con los mismos exports. Ningún consumidor cambia su import: la superficie pública, los tokens y los valores siguen igual, y `StructuredInferenceOutputError` y `StructuredInferenceProviderError` conservan su forma, su mensaje y su `code`. Sin cambio de comportamiento.
- #498: `AiCapabilityRegistry` valida cada definición en un módulo propio con guardas tipadas sobre `unknown`, en vez de una lista que se ensanchaba a `any[]`, y separa la autorización de escritura de la ejecución. Sin cambio de comportamiento: mismos errores, mismos descriptores y mismas reglas; la suite del registro no cambia.
- #505: limpieza de `packages/notifications` contra `CODING_GUIDELINES.md` sin cambio de comportamiento. `validateNotificationIntent` comprueba cada campo en su propia función de aserción, en el mismo orden y con los mismos mensajes, y deja una sola razón escrita para los casts que quedan; `EmailSyncProcessor.process` resuelve el destinatario en `resolveRecipient` y registra campos en vez de concatenar, con el correo enmascarado (`***@dominio`), así que el correo completo ya no llega al log; `PushSenderService.sendExpoTokens` delega el recuento de tickets en `readExpoTickets`, y el helper del spec de OpenAPI recorre los estados y resuelve el `$ref` por separado. Los constructores de `NotificationsService` y `NotificationIntentPipeline` siguen igual: bajarlos pide partir la clase y es una decisión de diseño.
- #502: el comentario de `loadModuleForConfigUpdate` en `packages/users` describe lo que hace el método —comprueba el patch, consulta las filas que necesita y no escribe— en vez de afirmar que valida antes de tocar la base. Solo comentario.
- #500: limpieza de `packages/users` contra `CODING_GUIDELINES.md` sin cambio de comportamiento. `parseUserPreferences` lee cada valor con `readBoolean`/`readString` y resuelve `defaultProvider` y la zona de quiet hours sin ternarios anidados; `updateModuleConfig` separa la validación (`loadModuleForConfigUpdate`) del anuncio de eventos (`emitModuleConfigEvents`) y deja de repetir una condición que el guard anterior ya cubría; `upsertUserModule` y `failAuthDeletion` reciben un objeto con su tipo en el puerto, y el helper del spec de OpenAPI recorre los estados en un bucle. Pruebas nuevas fijan la lectura de valores guardados inválidos, el `null` de `defaultProvider` y la precedencia de la zona de quiet hours. Los constructores de 4 dependencias quedan como estaban: bajarlos pide partir la clase y es una decisión de diseño.
- #496: limpieza de `packages/auth` contra `CODING_GUIDELINES.md` sin cambio de comportamiento. Los algoritmos aceptados (`RS256`, `ES256`) viven en `domain/jwt-algorithms.ts` y los usan la estrategia y el verificador; las opciones del cliente JWKS (caché, ritmo de 10 por minuto y URI) salen de `infrastructure/jwks-client-options.ts` para que los dos caminos no se separen; `createJwksSecretProvider` y `createPassportJwksSecret` declaran su tipo de retorno, el `require('jwks-rsa')` explica su cast, el log de un borrado fallido lleva el usuario y el mensaje del proveedor como campos, y `session()` declara su tipo de retorno. Pruebas nuevas fijan la lista de algoritmos (sin HS256) y las opciones del JWKS en los dos consumidores.
- #492: el catálogo parte `CatalogService` en servicios por responsabilidad —cuentas, instituciones, tarjetas, saldos de tarjeta y propuesta de producto por correo— y conserva `CatalogService` como fachada con la misma superficie para controladores y consumidores. Sin cambio de comportamiento, de validaciones ni de contrato HTTP: las aserciones de las pruebas del módulo no cambian. Los constructores con más de tres dependencias y la partición de `CatalogRepository` siguen en #493.
- #491: limpieza de `packages/core` contra `CODING_GUIDELINES.md` sin cambio de comportamiento. El mensaje interno del filtro sale de `serverErrorMessage` en vez de un ternario anidado; los códigos Prisma `P2002` y `P2025` se nombran una vez en `exceptions/prisma-error-code.ts` y los usan el filtro y el interceptor de idempotencia; cada `as` que queda lleva su razón escrita y lo que no la necesitaba (`handleRequest` del guard JWT, `JSON.parse` del cuerpo guardado) deja de castear. El middleware de Bull Board pierde un `try/catch` que no podía ejecutarse (`Buffer.from` con base64 no lanza) y nombra el prefijo `Basic`; `toCursorPage` declara su entrada `readonly` y no devuelve la misma lista; el decorador `RequiresEnabledModule` declara su tipo de retorno. Se cubre el mensaje del filtro con pruebas de producción, desarrollo y rechazo sin `Error`, y se cubren los códigos Prisma, el guard JWT y el 401 de Bull Board.
- #465: `multer` sube a 2.5.0, `follow-redirects` a 1.16.3 y `effect` a 3.22.5 con overrides de pnpm en `pnpm-workspace.yaml`, y el audit de dependencias de producción del CI deja de ser opcional: `pnpm audit --prod --audit-level=high` bloquea el job, así que una vulnerabilidad alta nueva no entra en verde. `pnpm audit --prod` queda sin altas (3 bajas y 5 moderadas, fuera de alcance).
- #452: el controlador de la lista de conversaciones usa el `limit` que ya valida y completa el DTO de query, sin volver a recortarlo. Sin cambios de comportamiento, respuestas HTTP ni contrato.
- #452: `GET /intelligence/conversations` pagina por cursor con `limit` de 1 a 100 (20 por defecto) y devuelve `{ items, nextCursor, hasMore }` en lugar del array completo, un cambio incompatible que la web adopta en personal-os-web#478. Mantiene el orden por última actualización descendente con desempate por id; el cursor codifica esa posición, así que una conversación nueva entre dos lecturas no repite ni salta filas de la tanda siguiente. La última página responde `hasMore: false` y `nextCursor: null`, y un cursor mal formado responde 400.
- #446: la subida de logo de institución, comercio y suscripción responde `400` cuando el formato no es PNG, JPG o WEBP o pasa de 1 MB, y `503` cuando el storage no está configurado. Catálogo y Comercios dejan de convertir cualquier fallo en `400`, y el caso queda documentado en `docs/modules/logos/overview.md`.
- #446: el AES-256-GCM de números de cuenta y de tokens de Gmail vive en `@personal-os/core` (`encryptSecret`, `decryptSecret`, `deriveSecretKey`), con el mismo formato `iv | tag | ciphertext` y la misma derivación `sha256(secreto)`, así que el cifrado ya guardado se sigue leyendo. Se retira `DomainException`, que no se exportaba ni se usaba. Los documentos de infraestructura listan los interceptores reales de `CoreModule`, los 14 crons registrados y el state OAuth como base64url con HMAC.
- #459: el flujo de trabajo versiona `scripts/project3.ps1` y la regla «Project 3 siempre al día»; los issues nuevos entran al tablero al crearse y `check` exige `Cancelado` para los cerrados como `not planned`, con el id de esa opción resuelto por nombre.
- #402: el tope diario por usuario deja de ser 100 clasificaciones y pasa a medirse en tokens (`AI_EMAIL_DAILY_TOKEN_BUDGET`, 320 000 por defecto, unos 120 correos): cada llamada reserva su consumo estimado y lo ajusta a los tokens reales, y el aviso de tope agotado lo informa así. La carga inicial de 500 clasificaciones por conexión sigue igual porque es una promesa de bienvenida; el respaldo de costo global de 5 USD por día no cambia. El endpoint `GET /intelligence/email/usage` devuelve `daily.limitTokens` y `daily.usedTokens` en lugar de `limit` y `used`.
- #390: `pnpm test` incluye una suite de arquitectura con un test dedicado por cada una de las ocho invariantes de frontera del roadmap: runtime de IA frente a Finance, Gmail fuera de Finance, contexto de chat fuera de Finance, Notifications sin semántica de Finance, Core sin eventos de Finance, Users sin validadores de Finance, registro de un módulo nuevo sin defaults centrales y eventos de dominio fuera de las constantes de Core. Sin cambios de comportamiento.
- #321: la policy de Notifications y el guard de módulo habilitado consultan el lector genérico de settings (`MODULE_SETTINGS_READER`) en vez de leer defaults o el registro directamente. El lector expone `hasDescriptor(slug)`; la policy conserva los motivos de bloqueo de módulo deshabilitado y de preferencia apagada, y el guard responde 403 igual que antes, incluido un slug sin descriptor. Sin cambios de formato guardado, respuestas HTTP ni textos.
- #324: la policy de Notifications resuelve la preferencia del módulo con el `sourceDomain` y el `preferenceKey` del intent a través de `MODULE_SETTINGS_READER`; deja de derivar el módulo de `data.moduleSlug`, que se conserva como respaldo para las altas directas. Un módulo nuevo registra su descriptor y evalúa su preferencia sin cambios en Users ni Notifications. Sin cambios de copy, canales ni horas de silencio.
- #323: Finance produce sus avisos con `FinanceNotificationsListener` y los entrega como intents al pipeline; Notifications deja de escuchar eventos financieros y pierde la dependencia de `@personal-os/finance`. `NotificationIntentModule` expone el sink para que los productores usen el token de contracts, y una prueba de arquitectura impide que Finance y Notifications se importen. Durante la transición, el listener consulta los recibos del listener anterior para no duplicar un evento reentregado. Textos, preferencias, deduplicación y canales no cambian.
- #322: Notifications procesa los `NotificationIntent` con un pipeline genérico: la policy filtra cada canal solicitado (preferencia del módulo y horas de silencio), cada fila se escribe con su recibo de canal y su puntero en una misma transacción, y la entrega ocurre después del commit (WebSocket para IN_APP, cola `notifications` para PUSH y EMAIL con `jobId` igual al id de la fila). Un intent repetido no crea filas de nuevo; si el encolado falló, el reintento reentrega la fila persistida porque el recibo de entrega aún no existe, y un canal ya entregado se salta. No cambian endpoints, canales ni el listener de eventos de Finance.
- #318: Finance es dueño del copy, la clave de preferencia y la deduplicación de sus avisos. `FinanceNotificationIntents` traduce cada evento financiero a un `NotificationIntent` neutral (`sourceDomain: finance`, canales `IN_APP`, `data` compatible y clave estable por hecho; las dos patas de una transferencia comparten el aviso). Borrados, rechazos, cancelaciones, reversos y movimientos ya anunciados no generan intent. La entrega sigue igual: Notifications interpreta los eventos hasta NOTIF-2 y ahora toma el copy de `@personal-os/finance`.
- #320: los defaults, las claves de notificación y las validaciones de cada módulo salen de Users. Finance publica `FINANCE_SETTINGS_DEFAULTS`, `FINANCE_NOTIFICATION_KEYS` y los rangos de sus recordatorios desde su paquete, Intelligence mantiene los defaults de `ai` y Agenda, Projects y Health los declaran en su composición. Users valida el slug contra el registro de descriptores, aplica el parche del módulo y persiste; el reset de settings usa los defaults registrados y el resumen semanal se decide en Finance. La forma y los valores guardados no cambian.
- #319: el relay del outbox y la escritura de `domain_event_outbox` pasan de Finance a Core (`OutboxRelay`, `PrismaDomainEventOutbox` y `DomainEventsModule`); un dominio nuevo publica eventos confiables con los ports `DomainEventPublisher`, `DomainEventOutboxReader` y `DomainEventRelay` de `@personal-os/contracts` sin copiar infraestructura. Los productores de Finance dejan de inyectar el dispatcher concreto. Se conservan el esquema, los leases recuperables, el fencing por intento, los reintentos con backoff y la entrega por `EventEmitter2`.
- #360: el gateway de IA alterna los proveedores disponibles en cada inferencia y deja en enfriamiento el que responde 429 o 402 hasta el `Retry-After` que indique o, si no lo trae, 60 segundos por ritmo y 30 minutos por cupo. El respaldo sigue pasando al siguiente proveedor, la telemetría guarda el que atendió y, con todos en enfriamiento, la inferencia falla como `PROVIDER_COOLDOWN` sin llamarlos.
- FIN-1 (#317): Finance deja de poseer la ingesta de correo; retira el extractor con IA, el cifrado de tokens y los candidatos de email, conserva la importación por señales con deduplicación, reversos y transferencias, y elimina `finance.transaction.imported` y su aviso de movimiento pendiente. Los movimientos pendientes importados quedan sin aviso específico de correo hasta confirmarse.
- #308: corrige las referencias de lectura de `docs/refactors`, aclara la excepción de CI para PRs solo documentales y usa `pnpm build` como comprobación de tipos respaldada.
- El paquete de IA se renombra como `@personal-os/intelligence`; las rutas se unifican bajo `/api/intelligence/*`, Swagger usa etiquetas `intelligence*`, el módulo aplana sus carpetas y se retira el código muerto del chat anterior (#307).
- #193: el roadmap registra cerrado el gate de la oleada A tras completarse FIN-0, PLATFORM-EVENTS-0, PLATFORM-SETTINGS-0 y NOTIF-0; AI-12 (#215) permanece abierto para después de `0.100.0`.
- Los DTO de respuesta de IA y Finanzas reutilizan las constantes del dominio; el contrato publicado no cambia (#290).
- El contrato OpenAPI publica el schema de las respuestas de perfil y configuración, notificaciones, IA, autenticación y links públicos de cobros, con los montos como texto decimal y los cursores de las listas (#276, #263).
- El contrato OpenAPI publica el schema de las respuestas de categorías, comercios, monedas y tasas, analítica, entidades, Quick Entry, cargos bancarios y papelera, con los montos como texto decimal y los campos de cursor de los listados de comercios y papelera (#275, #263).
- El contrato OpenAPI publica el schema de las respuestas de presupuestos, metas de ahorro, cobros, suscripciones, recurrentes y vínculos de planificación, con montos como texto decimal y los campos de cursor de cada listado; `swagger-spec.json` se regenera (#274, #263).
- El contrato OpenAPI publica el schema de las respuestas de movimientos, transferencias, pagos de tarjeta, ajustes de saldo, conciliaciones e integridad, con montos como texto decimal y los campos de cursor de cada listado; `swagger-spec.json` se regenera (#273, #263).
- El contrato OpenAPI publica el schema de las respuestas de cuentas, tarjetas, instituciones, préstamos e importaciones de estados de cuenta, con montos como texto decimal y los campos de cursor de cada listado; `swagger-spec.json` se regenera con las rutas que faltaban (#272, #263).
- Revertir una promoción GLOBAL bloquea solo esa clave y ya no reconstruye toda la proyección; el siguiente rebuild conserva la decisión y las demás filas no cambian (#235).
- El roadmap maestro marca AI-4 como cerrado, enlaza los contratos de la oleada A (FIN-0 #242, PLATFORM-EVENTS-0 #243, PLATFORM-SETTINGS-0 #244 y NOTIF-0 #245) y registra la promoción manual ADMIN en #246 (#193).
- AI-4 (#207): el reinicio del corpus anonimiza verificaciones y observaciones en lugar de borrarlas; los runs afectados indican reproducción `INCOMPLETE` y conteos de evidencia retirada.
- #217: la verificación humana de correo valida tipos y dominios cerrados, relevancia de seguridad y datos estructurados de transacción; Swagger publica los valores permitidos.
- Gmail mantiene visible el tiempo de espera por cuota con reintentos de 5, 10 y 20 segundos cuando el proveedor no indica otro plazo (#205, #318).
- Si los reintentos rápidos no liberan la cuota, Gmail permanece en espera con una próxima reejecución automática persistida y su cuenta regresiva (#205, #318).

- AI-2 (#205): progreso de Gmail persistente y en vivo por usuario; muestra etapas, reintentos, próxima ejecución y causas seguras, permite reconectar y reiniciar el corpus desde 2026-01-01.
- AI-3 (#206): filtros de revisión por partición y Todos con conteos de pendientes; la paginación conserva filtro y orden cronológico.
- AI-3 (#206): Intelligence agrupa correo, revisión y análisis en pestañas; presenta cobertura, fechas extremas y particiones como badges, y lista los mensajes desde el más antiguo.
- AI-3 (#206): la cola de revisión también muestra los correos del más antiguo al más reciente, usando su fecha recibida.
- Cada fase AI-0 a AI-12 tiene su issue, enlazado como sub-issue del programa (#193); el roadmap maestro y los diseños de AI-0 y AI-1 apuntan a su issue y el Project 3 fija estado y prioridad de cada fase.

- El diagnóstico local de AI-1 muestra proveedor/modelo, intentos, código normalizado y estado HTTP de los SDK sin exponer errores crudos; permite probar cada proveedor por separado.
- El pool de inferencia usa Groq y OpenRouter; se retira OpenCode, cuyo modelo gratuito no admite llamadas desde el SDK del backend. Groq usa `qwen/qwen3.8-27b`.
- AI-2 (diseño): se define polling incremental programado de Gmail con cursor persistido, recuperación idempotente y Pub/Sub opcional; no es requisito para el release `0.100.0`.
- AI-0 integrado en `develop`: `@personal-os/contracts` reúne interfaces y tokens neutrales; el pool de inferencia y sus pruebas salen de chat. Los extractores financieros usan `INFERENCE_COMPLETION` y conservan sus respuestas y reglas (#193).
- El corte de runtime elimina chat, sesiones, Gmail Finance y su configuración. Queda preservada y probada la lógica de importación financiera hasta AI-11; la entrega de correo por Resend sigue operativa.
- La baseline conserva SQL manual, RLS/grants, triggers y el índice parcial de transferencias. Se aplicó en DEV junto con el reset autorizado de datos de prueba; PROD no recibió escrituras.
- La eliminación directa de un usuario en Supabase Auth elimina ahora su perfil de `public.users` y los datos de aplicación sujetos a sus FKs en cascada. El endpoint propio conserva su borrado app-first con outbox.

### Cambiado

- #475: `CODING_GUIDELINES.md` describe las reglas del stack real —tipado estricto, uniones y `switch` exhaustivo, límites medibles, async, nombres y pruebas, más controladores delgados, transacciones, N+1, DTOs, logs, dinero decimal y fechas con zona— con ejemplos de NestJS, Prisma y Jest en lugar de JavaScript genérico y PHP. Las reglas que se pueden detectar entran en `eslint.config.mjs` como `warn` (`no-explicit-any`, `complexity`, `max-depth`, `max-lines`, `max-lines-per-function`, `max-params`, `no-nested-ternary`, `no-misused-promises` y `switch-exhaustiveness-check`), así que el lint sigue en verde. `AGENTS.md` suma la guía a su orden de lectura y a su checklist.
- Se reescribe el README con banner, módulos, arquitectura, arranque, scripts y enlaces a los repos hermanos; se añade licencia MIT y archivos de comunidad (CONTRIBUTING, SECURITY y plantilla de PR).

### Corregido

- #333: la verificación individual reutiliza la última fila idéntica aunque `transaction` llegue transformado por ValidationPipe; normaliza el payload a JSON plano antes de comparar y persistir, y evita una segunda verificación en el reintento idéntico.
- #326: las pruebas E2E ignoran `.env`, usan proveedores de prueba y fallan ante cualquier intento de `fetch` a un dominio externo.
- La sincronización de Gmail informa el avance real del atraso: una fase `classifying` con los correos procesados y el total pendiente, clasificados en lotes con un tope por corrida (`AI_EMAIL_CLASSIFICATION_BUDGET_MINUTES`, 5 por defecto) en lugar de una sola pasada por ciclo, y un fallo de clasificación ya no marca el intento como fallido (#299).
- Las llamadas a la API de Gmail y al token de Google tienen límite de tiempo (30 y 15 segundos) y un vigilante marca `failed` con código `sync_stalled` una sincronización `running` sin avance (`AI_EMAIL_SYNC_STALL_MINUTES`, 15 por defecto) cuando ninguna corrida viva de este proceso tiene la conexión tomada; los errores del callback OAuth y del sync en segundo plano quedan registrados con su código saneado, y un timeout del token se reporta como `gmail_token_timeout` (#299).
- Reconectar Gmail conserva el cursor anterior de la misma cuenta para no saltarse el correo del periodo desconectado; una cuenta distinta o una primera conexión toman el `historyId` nuevo. El ciclo automático registra el fallo al listar conexiones en lugar de dejarlo sin manejar (#299).
- Gmail deja de reintentar cada 10 minutos cuando Google invalida el refresh token: la conexión queda marcada con `reconnectRequiredAt`, `GET /api/intelligence` la expone como `requiresReconnect: true`, y completar OAuth limpia la marca y reanuda la sincronización; un 429, un 5xx, un timeout, un 401/403 o un error de configuración no marcan reconexión (#281).
- Los conteos por partición de la cola de revisión aplican remitente, asunto y fechas: los chips muestran lo que queda con los filtros activos y, sin filtros, siguen mostrando los totales pendientes; el filtro de partición y el orden no los cambian (#271).
- Las importaciones de estados de cuenta facturadas a una cuenta se borran con la rama `finance.accountImports`, que «Cuentas» arrastra y la confirmación lista con su conteo; «Estados de cuenta» se queda con el resto, así ninguna importación cae sin aviso (#266).
- Vaciar «Cuentas» lista las tarjetas de débito vinculadas con su conteo y las borra; «Tarjetas» pasa a borrar solo crédito, y la cuenta de «Efectivo» se repone una sola vez aunque dos lecturas lleguen juntas (#268).
- Vaciar «Tarjetas», «Cuentas» o «Instituciones» declara en `includes` las ramas que arrastra el esquema y las ejecuta antes que la rama pedida, para que la confirmación liste lo que desaparece con su conteo y el vaciado lo borre entero (#265).
- El reinicio del corpus de Gmail devuelve 409 `GMAIL_NOT_CONNECTED` sin conexión y 409 `GMAIL_SYNC_IN_PROGRESS` mientras el sync está activo o esperando cuota; no borra nada en esos casos y los códigos quedan en Swagger (#225).
- El arranque sin configuración OAuth de Gmail registra una advertencia sin secretos y deja apagado el ciclo automático; el diagnóstico expone `missing_oauth_configuration` hasta que las variables se corrigen y el API reinicia (#253).
- La recuperación de Gmail cubre todo el intervalo desde la última sincronización correcta, sin el límite de siete días, y pagina hasta terminar; si el proveedor no completa el hueco, el estado conserva el rango intentado y el intento no se informa como éxito completo (#252).
- Gmail conserva la causa real de sus fallos y reintenta la lectura del historial: la falta de configuración OAuth queda como `configuration` con `gmail_oauth_not_configured`, un 401/403 como `authorization`, un 429/5xx como `rate_limit` o `temporary`, y un código no reconocido se conserva para que la pantalla muestre una causa concreta; un reinicio del API sigue marcando `worker_interrupted` (#250).
- AI-4 (#239): revocar el consentimiento marca GLOBAL en `REVIEW_REQUIRED` y reconstruye la proyección en la misma solicitud; si el rebuild falla, la revocación y la pausa se conservan.
- AI-4 (#238): una etiqueta `SECURITY_ALERT` ya no se auto-promueve a GLOBAL; queda en revisión ADMIN aunque cumpla el umbral y el mínimo de colaboradores.
- El seed de QA genera la contraseña con las cuatro clases de caracteres que exige Supabase (minúscula, mayúscula, dígito y símbolo) en 24 caracteres, con `randomInt` y mezcla Fisher-Yates; antes la cadena base64url podía salir sin alguna clase y Supabase la rechazaba con `weak_password` (#207).
- El rebuild de Knowledge usa una transacción de 120 s: el límite anterior de 5 s abortaba en DEV con el corpus actual (#207).
- La documentación de AI-4 refleja el umbral GLOBAL aprobado (2/3 y mínimo configurable sin atajo por rol), el esquema implementado y el estado real de los tickets y PRs (#207).
- En dev, el CORS de la API y del gateway de notificaciones acepta los previews de rama de Vercel mediante `CORS_ORIGIN_PATTERNS`, una lista de patrones anclados que en production no se acepta. `CORS_ORIGIN` y su primer valor para armar enlaces no cambian, y un origen no permitido responde sin cabeceras CORS en vez de 500 (#222).
- #309: el exportador valida la fecha real del nombre de ronda, exige todos los IDs actuales y neutraliza fórmulas en CSV; no acepta celdas con fórmulas.

### Seguridad

- El audit de dependencias de producción vuelve a pasar el gate del CI. `pnpm audit --prod --audit-level=high` fallaba por `websocket-driver` (crítico y alto), `cross-spawn` (crítico), y `ws` y `engine.io` (altos), todos transitivos. Se fijan con overrides a `websocket-driver` 0.8.2, `cross-spawn` 7.1.0, `ws` 8.23.0 y `engine.io` 6.6.12, y se suben `fast-uri` 3.1.9, `fast-xml-parser` 5.12.1, `js-yaml` 5.4.1 y `terser` 5.51.3: parches sin cambio de major y sin tocar el código de la aplicación. Quedan cuatro avisos moderados de `glob` y `minimatch` que exigen un cambio de major y se resolverán cuando sus consumidores lo admitan.

## [0.55.3] - 2026-10-24

### Cambiado

- Diseño técnico de AI-0 con baseline candidata de 44 modelos, SQL complementario, contratos neutrales, inventario de archivos back/web, preflight OAuth/Supabase y procedimiento de reconstrucción y rollback DEV (#193). Los artefactos pasan 16 comprobaciones PostgreSQL locales y comparación Prisma sin drift; no se inicia el reset ni se cambia producción.

## [0.55.2] - 2026-10-24

### Corregido

- El outbox recupera entregas con lease vencido, impide que un worker antiguo cierre otro intento y confirma recibos junto con efectos PostgreSQL. Notifications persiste antes del aviso WebSocket; IA deduplica el encolado por evento sin confirmar antes de Redis (#192).
- Las tablas de alias y descartes de duplicados de comercios reciben los defaults UUID que ya declaraba Prisma, eliminando el drift al migrar una base vacía sin tocar datos existentes (#194).
- El build de paquetes selecciona los nueve paquetes también desde scripts en Windows.

### Cambiado

- Decisiones e inventario del reset actualizados: conservación de lógica financiera, contratos neutrales, exclusiones de consentimiento, revisión de promociones y reproducción incompleta tras borrar evidencia. Se documenta la excepción condicional de 0.100.0 unreleased; el reset todavía no comienza (#193).
- CI añade integración PostgreSQL con rollback, concurrencia y procesos terminados antes/después del commit del consumidor.

## [0.55.1] - 2026-10-23

### Corregido

- Documentación: `catalog.md`, `events.md` y la guía de `users` hablan de ramas de datos (`requestedBranches`/`appliedBranches`) en lugar de las capas retiradas, y el contrato de `GET /api/users/me/data/branches` lista las ramas finales de Finanzas (#184, #185, #186).

## [0.55.0] - 2026-10-23

### Agregado

- Cada línea de `GET /api/finance/balance-sheet` trae `entity`: la cuenta, tarjeta, préstamo o cobro completo con su institución (nombre, logo y color), para que la web pinte su card canónica sin pedir cada producto (#187).
- `POST /api/finance/entities/lookup`: hasta 50 referencias `{ type, id }`, devueltas en el mismo orden con la forma pública de su endpoint, `null` en la posición de una que ya no existe o es de otro usuario, y una consulta por tipo (#188).
- Las cuentas y tarjetas exponen `institutionColor` (#187).
- `POST /api/finance/merchants` crea un comercio a mano con nombre, categoría y hasta 20 alias; el 409 de nombre repetido incluye `existingMerchantId` (#173).
- Los comercios aprenden la categoría de sus movimientos (`categorySource`: `MANUAL`, `LEARNED` o `KEYWORD`); `suggest` la devuelve con su origen, una categoría a mano nunca se pisa y la importación por correo la usa antes del historial (#174).
- Los alias reconocen comercios (`fin_merchant_aliases`, clave normalizada única por usuario), `PATCH` acepta `aliases` y la fusión conserva nombre, alias, categoría y logo del origen (#176).
- `normalizeMerchant` pliega acentos y «Ñ», ignora el sufijo web y el plural de la primera palabra; `GET /api/finance/merchants/:id/duplicates` propone hasta 5 candidatos con su motivo y la lista añade `possibleDuplicates` (#177).
- `POST`/`DELETE /api/finance/merchants/:id/duplicates/:otherId/dismiss` descartan y revierten un par como «no es duplicado» (#183).
- Los comercios eligen logo por marca: `domain`, `logoPath` y `customLogoPath`, con `DELETE /api/finance/merchants/:id/logo`; `logoUrl` se resuelve con la prioridad propio → marca → legado (#175).
- `GET /api/users/me/data/branches`: cada app declara sus ramas con su conteo y lo que arrastran. El vaciado por ramas sustituye a las capas, acepta `expectedCounts` y responde 409 sin borrar si un conteo cambió (#184).
- Finanzas se vacía por ramas finas: conciliaciones, movimientos, saldos, tarjetas, cuentas, instituciones, suscripciones, recurrentes, comercios, correos importados, estados de cuenta, préstamos, metas, cobros, presupuestos, categorías y conexiones de Gmail (#185, #186).
- El chat de IA usa bloques `entity_card` y `entity_list` que solo guardan la referencia; la web pide los datos al consultar en lote (#188).

### Corregido

- Un aporte, retiro o abono con fecha elegida se registra en el día local del usuario, no el anterior, y conserva la hora actual cuando la fecha es hoy (#189).
- Un aporte a una meta o un abono a capital ya no anuncia además su movimiento interno: el usuario recibe un solo aviso (#190).

### Cambiado

- Contrato: `POST /api/users/me/data/wipe` recibe `branches` (antes `layers`) y responde `requestedBranches`/`appliedBranches`; las capas antiguas desaparecen.
- Contrato: los bloques `transaction_card`, `transaction_list`, `budget_progress` y `loan_summary` del chat se reemplazan por `entity_card` y `entity_list`.
- Contrato: `PATCH /api/finance/merchants/:id` deja de aceptar `logoUrl` libre (responde 400) y acepta `aliases` y `domain`.

## [0.54.3] - 2026-10-22

### Cambiado

- Interno: un solo helper mapea el presupuesto con su gastado y el fin del día del periodo se define una vez en el dominio compartido; la lista de movimientos y la suma del gastado usan el mismo rango (#172). Sin cambio de comportamiento.

## [0.54.2] - 2026-10-22

### Corregido

- El gastado de un presupuesto se suma al leer desde sus movimientos del periodo, así que la lista, el detalle, el hero de Planificación, el aviso del formulario de gasto y el estado de presupuestos de analytics muestran la misma cifra y no la de un contador guardado (#172).
- El contador guardado deja de alimentar lo que ve el dueño de la cuenta; sigue disparando las alertas de umbral (#172).

## [0.54.1] - 2026-10-22

### Corregido

- `GET /api/finance/receivables`, el detalle de un cobro y su edición entregan `creditBalance` y `writtenOffAmount` como texto decimal en vez de un objeto (#166).
- Los pagos de un cobro entregan `amount`, `appliedAmount` y `excessAmount` como texto decimal; antes solo `amount` lo era (#166).

## [0.54.0] - 2026-10-22

### Agregado

- Proveedor de IA `OpenCode` con el modelo gratuito `deepseek-v4.1-flash-free`: entra en la cadena cuando existe `OPENCODE_API_KEY` y responde chat con streaming y tool calls (#170).

### Cambiado

- La cadena de respaldo de IA pasa a ser Groq → OpenCode → OpenRouter; si un proveedor agota su cuota, falla o responde 429, el chat sigue con el siguiente (#170).
- El error de arranque por falta de proveedores nombra `GROQ_API_KEY`, `OPENCODE_API_KEY` y `OPENROUTER_API_KEY` (#170).

### Eliminado

- Cerebras sale de la cadena de IA, del entorno, de las dependencias y de la documentación; `CEREBRAS_API_KEY` deja de leerse (#170).

## [0.53.3] - 2026-10-22

### Agregado

- Interno: `.infisical.json` y `pnpm env:pull` traen las variables locales del proyecto `personal-os`; `docs/operations/environment.md` documenta que Infisical es la fuente de verdad y que Railway se llena por sync (#168).

### Cambiado

- Interno: `.env.example` deja `OPENCODE_API_KEY` comentada hasta #170 y conserva documentadas las claves de Sentry y los límites de IA que ya existían (#168).

### Corregido

- Las peticiones sin cabecera `Origin` (abrir `/api/docs` en el navegador, el favicon, curl) pasan sin cabeceras CORS en vez de responder 500 con `Origin header is required`; los orígenes fuera de `CORS_ORIGIN` siguen rechazados en non-prod.

## [0.53.2] - 2026-10-22

### Cambiado

- El push Android (FCM) se configura con `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL` y `FIREBASE_PRIVATE_KEY` separadas; la clave acepta saltos de línea reales o `\n` literales, y si falta alguna el canal queda apagado y la API arranca igual (#167).

### Eliminado

- `FIREBASE_SERVICE_ACCOUNT_JSON` y `FIREBASE_SERVICE_ACCOUNT_PATH` salen del código, del esquema `Env` y de `.env.example`; si siguen definidas, se ignoran (#167).

## [0.53.1] - 2026-10-21

### Cambiado

- Interno: el alta del préstamo nombra el paso del desembolso y deja la orquestación separada de la acreditación. Sin cambio de comportamiento.

## [0.53.0] - 2026-10-21 - Préstamos y metas

### Agregado

- `POST /api/finance/loans` acepta `name` y `disbursementAccountId`: el capital entra a esa cuenta con un `ADJUSTMENT` que no cuenta como ingreso y queda ligado por `disbursementTransactionId` (#181, #182).
- `GET /api/finance/loans` y `GET /api/finance/loans/:id` devuelven `name` y `disbursementAccount` (#182).
- `POST /api/finance/savings-goals/:id/allocations` con `kind: WITHDRAWAL` mueve el dinero a `toAccountId` y guarda `destinationAccountId`; borrar el retiro revierte la transferencia (#188).

### Cambiado

- Crear o editar una meta de ahorro valida que la cuenta exista y esté en la moneda de la meta (#189).
- Archivar una cuenta con dinero apartado en una meta responde 409 `ACCOUNT_HAS_GOAL_MONEY` (#189).

## [0.52.0] - 2026-10-21 - Monedas

### Agregado

- `GET /api/finance/balance-sheet` agrega `byCurrency` en `global` y en cada institución, con totales nativos por moneda sin conversión (#178, #183).
- `GET /api/finance/subscriptions/summary` agrega `byCurrency` con costo mensual, costo anual y cantidad activa por moneda (#178).

### Cambiado

- Los totales por moneda de instituciones y suscripciones ya no dependen de una única cifra convertida a la moneda base.

## [0.51.1] - 2026-10-21

### Cambiado

- Interno: el balance sheet acumula sus incidencias en las líneas locales en vez de mutar un parámetro. Sin cambio de comportamiento.

## [0.51.0] - 2026-10-21 - Patrimonio

### Agregado

- `GET /api/finance/balance-sheet` devuelve `breakdown.byCurrency` con una línea por producto (cuentas, efectivo, cobros, tarjetas y préstamos), totales nativos y en moneda base, y `breakdown.totals` con Disponible, Por cobrar, Deudas y Patrimonio (#163).
- Cada línea trae `hasDrift`, `driftDifference` y el estado de conciliación del mes, además de límite y crédito disponible en las tarjetas (#163).
- Los cobros `PENDING`/`PARTIAL` no vencidos o vencidos hace 90 días o menos suman al patrimonio; los vencidos hace más de 90 días se devuelven como dudosos y no suman (#163, #207).
- El Swagger del balance sheet documenta el desglose y los campos nuevos (#163).

### Cambiado

- El patrimonio neto incluye los cobros vigentes. `global.assets` agrega `cash` y `receivables`; `totalAssets` y `netWorth` los reflejan. La decisión queda en el ADR-005 de la web (#207).

## [0.50.0] - 2026-10-21

### Agregado

- El perfil guarda el primer día de la semana en `preferences.regional.weekStartsOn`: domingo, lunes, sábado o automático desde el locale (#223).
- Script `db:backfill-week-starts-on` para copiar al perfil el día que estaba guardado en Finanzas o Agenda (#223).

### Cambiado

- `PATCH /users/me` valida `locale` como etiqueta BCP-47 y rechaza un `weekStartsOn` distinto de 0, 1, 6 o null (#223).

## [0.49.0] - 2026-10-21

### Agregado

- Una tarjeta con varias monedas y ninguna coincidente responde 400 `CARD_CURRENCY_UNDECLARED` con el motivo, en vez de abrir un balance nuevo (#161).

### Cambiado

- Un movimiento en una moneda que la tarjeta no declara se convierte a la moneda que la tarjeta ya tiene, con la tasa del día; el monto original, la moneda original y la tasa quedan guardados. Agregar la moneda al producto deja de ser obligatorio (#161).
- Una tarjeta de débito aplica la moneda de su cuenta en el ledger, no la del movimiento (#161).

### Corregido

- Ya no aparece un balance en la moneda de la compra cuando la tarjeta tiene una sola moneda, así que el descuadre por esa moneda desaparece (#161).

## [0.48.0] - 2026-10-21

### Agregado

- El perfil acepta una zona horaria IANA y la rechaza con el error en el campo cuando no existe o no tiene forma de zona (por ejemplo `+04:00`), no solo por longitud (#162).

### Cambiado

- `transactionDate` en movimientos, transferencias y pagos de tarjeta exige un instante con zona (`Z` u offset). Una hora de reloj sin zona se rechaza en vez de leerse en la zona del servidor (#211).

## [Sin publicar]

### Agregado

- Paquete de contexto del rediseño de IA, reorganizado en `docs/refactors/programs/intelligence/`: visión, estado actual, decisiones e invariantes, arquitectura objetivo (Inference Gateway, Capability Registry, Signals, Action Policy), conocimiento con evidencia append-only y alcance GLOBAL/USER, Email Intelligence V1, roadmap de 13 fases (0–12) con pruebas, demo y gate por fase, modelo de datos, capa de roles (USER | CONTRIBUTOR | ADMIN), impacto en back y web, y decisiones del dueño registradas. Solo documentación; no cambia el comportamiento.
- Skill `archify` en `.agents/skills/archify/` (registrada en `skills-lock.json`) y diagramas generados en `.archify/` (arquitectura, ERD de finanzas, ingesta de correo, ledger, estado de cuenta, releases, monorepo, sync de Gmail, resumen semanal).
- En desarrollo, la API sirve los diagramas de `.archify/` como estáticos en `/docs/diagramas/`; en producción no se montan.
- Convenciones de issues en `docs/issue-conventions.md` y plantillas `.github/ISSUE_TEMPLATE/bug.yml` y `feature.yml`.
- Convenciones de issues: regla contra issues espejo entre repositorios y secciones «Notas técnicas» y «Definición de terminado» en `docs/issue-conventions.md` y en las plantillas `feature.yml` y `bug.yml`.

### Cambiado

- `AGENTS.md` y `docs/README.md` enlazan las convenciones de issues y la nueva documentación.

## [0.47.2] - 2026-10-20

### Cambiado

- Interno: el servicio de comercios separa `resolve` del texto derivado y `resolveTyped` del texto escrito, con un helper privado que recibe un objeto. Sin cambio de comportamiento (#159).

## [0.47.1] - 2026-10-20

### Corregido

- El comercio creado desde un movimiento conserva el nombre tal como lo escribió el usuario, sin re-capitalizarlo. La clave normalizada sigue uniendo las variantes y la ingesta de correo mantiene su nombre limpio (#159).

## [0.47.0] - 2026-10-20

### Agregado

- Push a Android por Firebase Cloud Messaging: los avisos llegan al móvil con la app cerrada. Web Push mantiene su canal y los tokens de iOS se ignoran sin error porque no hay cuenta de Apple Developer (jarvinc3/personal-os-back#137).

### Cambiado

- El 403 de una app apagada nombra la app en lugar de su identificador interno, y el decorador `RequiresEnabledModule` sigue siendo el hueco que cualquier app nueva reutiliza al montar sus controladores (jarvinc3/personal-os-back#136).
- Interno: el repositorio del ledger se parte en lectura, escritura, borrado y restauración, importación de correo y aviso de movimiento; el catálogo separa las categorías, y la ingesta separa las fuentes de correo y la cola de sincronización (jarvinc3/personal-os-back#149).

## [0.46.3] - 2026-10-20

### Cambiado

- Interno: el borrado, la restauración y el aviso de eliminación del ledger salen de `prisma-ledger.repository.ts` a `prisma-ledger-deletion.repository.ts`, y la reversa de los enlaces de planificación a `planning-link-reversal.ts`; el repositorio principal delega. Sin cambio de contrato ni de comportamiento (jarvinc3/personal-os-back#149).

## [0.46.2] - 2026-10-20

### Cambiado

- Interno: `reverseTransactionsByTransferGroupId` ya no devuelve un conteo; el puerto declara `Promise<void>` y la reversa queda como comando sin valor de retorno. Sin cambio de comportamiento.

## [0.46.1] - 2026-10-20

### Cambiado

- Interno: las consultas y búsquedas del ledger salen de `prisma-ledger.repository.ts` a `prisma-ledger-read.repository.ts`; el repositorio principal delega el listado y las lecturas. Sin cambio de contrato ni de comportamiento (jarvinc3/personal-os-back#149).

## [0.46.0] - 2026-10-20

### Agregado

- `POST /api/finance/transfers/:id/reverse` reversa todas las patas de una transferencia completada, devuelve saldo y presupuesto y las deja `REVERSED`. Responde 409 `TRANSFER_NOT_COMPLETED` si alguna pata no está completada.

### Corregido

- El listado lógico incluye los pagos de tarjeta como una operación `TRANSFER` y resuelve el destino por `legRole`, así que aparecen en Movimientos y en el historial de la cuenta y la tarjeta (#176).

## [0.45.0] - 2026-10-20

### Agregado

- Las transferencias entre monedas aceptan `exchangeRate` (tasa par origen→destino) o `receivedAmount` (monto que entra en la cuenta destino). El monto recibido manda si vienen ambos. Sin ninguno se usa la tasa del día y la operación queda marcada como estimada. El detalle devuelve monto enviado, monto recibido, tasa y la marca (#157).

## [0.44.0] - 2026-10-20

### Corregido

- La lista de cuotas y el plan de amortización de un préstamo entregan `amount`, `principal`, `interest`, `insurance`, `fees`, `lateFee` y `paidAmount` como texto decimal. Antes solo `amount` llegaba como texto y el resto viajaba como objeto, así que la web no podía calcular la amortización y el detalle del préstamo fallaba (#156). Cambio de formato incompatible con clientes anteriores, en beta.

## [0.43.2] - 2026-10-19

### Cambiado

- Interno: `shareUrl()` separa la resolución de la base (`PUBLIC_WEB_URL` o el primer `CORS_ORIGIN`) de la ruta, y las pruebas reutilizan la URL esperada. Sin cambio de comportamiento (#155).

## [0.43.1] - 2026-10-19

### Agregado

- `PUBLIC_WEB_URL` en el env schema: URL opcional de la web pública; se ignora si viene en blanco (#155).

### Corregido

- El link de un cobro compartido se arma con `PUBLIC_WEB_URL` en vez del primer origin de `CORS_ORIGIN`: create, list, revoke y regenerate devuelven `https://<web>/c/<token>`. Sin `PUBLIC_WEB_URL` se conserva el fallback anterior (#155).

## [0.43.0] - 2026-10-18

### Agregado

- `POST /api/finance/savings-goals/:id/allocations` acepta `fromAccountId`: si la cuenta de origen no es la de la meta, valida su saldo libre, crea la transferencia y guarda `transferGroupId` + `transactionId`.

### Cambiado

- Borrar un aporte con transferencia enlazada borra también el movimiento que creó; antes la transferencia quedaba en el ledger.
- Una transferencia entre cuentas propias genera un solo aviso «Transferencia registrada» desde la cuenta de origen; antes cada pata avisaba como gasto o ingreso.
- `PATCH /api/finance/savings-goals/:id` acepta `targetDate: null` para quitar la fecha objetivo; antes solo se podía cambiar por otra.

### Corregido

- Un aporte desde otra cuenta ya no deja la cuenta de origen en negativo: si el saldo libre no alcanza, responde `EARMARK_EXCEEDS_BALANCE`.

## [0.42.1] - 2026-10-17

### Cambiado

- Interno: el backfill de cuentas planifica antes de escribir y deja de mutar su contador; el scheduler de retención separa la consulta de ids del borrado en lote. Sin cambio de comportamiento (#139).

## [0.42.0] - 2026-10-17

### Agregado

- `fin_accounts.account_number_last4` y `fin_accounts.account_number_hash`: la API expone `accountNumberLast4` en las respuestas de cuentas y el hash HMAC conserva la unicidad `(user_id, institution_id)` sin descifrar (#139).
- `pnpm db:encrypt-account-numbers` cifra las filas de `fin_accounts` que sigan en texto plano con `DATA_ENCRYPTION_KEY` y completa `last4`/hash. Idempotente; se corre una vez por entorno tras `db:migrate:deploy` (#139).
- Retención de `fin_email_messages.extracted_payload`: `EmailMessageRetentionScheduler` lo pone en NULL a los 30 días, a diario y por lotes, conservando la fila para dedup; las transacciones no se tocan (#139).
- `ai_actions.user_id` (desde su sesión) y `ai_actions.created_at` para auditoría (#139).
- `fin_budgets.updated_at` y `fin_email_sources.updated_at` (#139).

### Cambiado

- `fin_accounts.account_number` se guarda cifrado (AES-256-GCM con `DATA_ENCRYPTION_KEY`, distinta de la clave de tokens de Gmail). Las respuestas ya no devuelven el número completo; en edición, omitir `accountNumber` conserva el guardado y enviarlo lo recifra (#139).
- El match de correos a cuentas usa `accountNumberLast4`; dos cuentas de la misma institución con el mismo last4 quedan ambiguas (#139).
- `fin_budgets` suma el índice único `(user_id, category_id, period_start)` y el check `period_end >= period_start`; la base DEV no tenía duplicados (#139).

## [0.41.0] - 2026-10-16

### Agregado

- Links públicos de solo lectura para cobros compartidos: `POST/GET /api/finance/receivable-shares`, `PATCH /api/finance/receivable-shares/:id/revoke` y `PATCH /api/finance/receivable-shares/:id/regenerate`, más `GET /api/public/receivable-shares/:token` sin auth, con `X-Robots-Tag: noindex` y 30 peticiones por minuto y por IP. El token es aleatorio (base64url, 256 bits) y el conjunto de cobros queda fijo al crear. El payload público no expone cuentas, instituciones, transacciones, ids internos ni el email del dueño, y agrupa los montos en `totalsByCurrency` sin convertir monedas (#154).

### Cambiado

- `description` de un cobro es obligatoria al crear por `POST /api/finance/receivables` (trim, 1-120); `PATCH` aplica las mismas reglas cuando viene, y las filas ya existentes con `description` nula siguen válidas. El concepto de un cobro compartido usa `description` o, si falta, `Cobro del <d MMM>` con el día de creación (#154).

## [0.40.3] - 2026-10-16

### Corregido

- `Idempotency-Key` en `POST /api/finance/email-sync/sources/:id/sync`: cuando la petición agota el timeout de 8 s, la clave ya no se libera y queda `IN_PROGRESS` hasta su TTL, porque el trabajo puede seguir vivo y un reintento encolaría un sync duplicado (#153).
- El sync manual de Gmail usa el `jobId` estable `gmail-sync-{sourceId}` (también con `forceFullSync=true`), así que un reintento en vuelo no encola un segundo job (#153).

### Cambiado

- `IdempotencyKeyRetentionScheduler` borra a diario (03:00) las claves de idempotencia vencidas, por lotes, en vez de esperar a que se reusen (#153).

## [0.40.2] - 2026-10-16

### Cambiado

- Los E2E cargan `AppModule` al abrir cada archivo, fuera del `beforeEach`: la transpilación en frío de ts-jest se comía el timeout de 5 s del hook en CI (#150). Sin cambio de comportamiento.
- Umbrales globales de cobertura: 70 % de statements, 69 % de líneas, 51 % de funciones y 58 % de ramas; antes 25/25/19/20 (#147).

### Agregado

- Tests de comportamiento y ramas de error para el chat de IA, el ejecutor de tools, la ingesta de correo y el repositorio del ledger (#148). La cobertura global sube de 65.21 % a 69.34 % de líneas y de 53.89 % a 58.22 % de ramas.

## [0.40.1] - 2026-10-16

### Cambiado

- ESLint 9.39.5 → 10.12.0 y `@eslint/js` 9.39.5 → 10.0.1. La regla nueva `preserve-caught-error` obliga a adjuntar la causa: `ResendEmailAdapter.send` relanza el fallo de `fetch` con `{ cause: error }` y el mismo mensaje.
- `typescript-eslint` 8.71.0 → 8.71.2, `eslint-plugin-prettier` 5.5.6 → 5.5.7, `prettier` 3.9.9 → 3.9.10, `pino-pretty` 13.1.3 → 13.2.0 y `ts-jest` 29.4.14 → 29.4.15.
- `@supabase/supabase-js` 2.117.2 → 2.118.0 y `zod` 4.6.5 → 4.6.7.

## [0.40.0] - 2026-10-16

### Agregado

- Tool de IA `reverse_transaction`: el agente puede revertir una transacción `CONFIRMED` y deshacer sus efectos de saldo y presupuesto. Delega en `FinanceFacade.reverseTransaction`.

### Cambiado

- CI: `pnpm audit --prod --audit-level=high` deja de bloquear el pipeline (`continue-on-error`).
- `pnpm build` corre `prisma generate` antes de compilar, para que un clon sin el cliente generado compile igual.

### Eliminado

- `packages/database/src/generated/` y `tsconfig.tsbuildinfo` dejan de versionarse; se regeneran con `pnpm db:generate` (o `pnpm build`).

## [0.39.2] - 2026-10-16

### Cambiado

- `AGENTS.md` agrega la regla de migraciones Prisma: una migración aplicada no se renombra ni se edita; toda migración nueva ordena después de `20261022110000`; el duplicado `20261015220000` se queda tal cual; el reset que ofrece `prisma migrate dev` no se acepta.

## [0.39.1] - 2026-10-16

### Cambiado

- `PATCH /api/users/me/release-notes-seen`: el comando que persiste la versión vista ya no arma el perfil; el controlador ejecuta el comando y consulta el perfil con `findById`. La respuesta no cambia.

## [0.39.0] - 2026-10-16

### Agregado

- `PATCH /api/users/me/release-notes-seen` guarda en `users.last_seen_release_version` la última versión de Novedades vista por el usuario. Migración `20261022110000_user_last_seen_release_version`.
- `GET /api/users/me` devuelve `lastSeenReleaseVersion`, nullable hasta la primera visita.

## [0.38.1] - 2026-10-16

### Cambiado

- `IdempotencyInterceptor`: la consulta de la clave ya no borra la fila vencida; el borrado es una orden aparte y la respuesta guardada se resuelve con una consulta pura. Sin cambio de comportamiento.

## [0.38.0] - 2026-10-16

### Agregado

- Idempotencia de peticiones: un interceptor global lee `Idempotency-Key` en POST, PATCH y DELETE, guarda la respuesta de la primera ejecución en `idempotency_keys` (TTL 24 h) y la reproduce en los reintentos. La misma clave con otro body o ruta responde 409; una clave en curso responde 409; un error libera la clave para permitir el reintento.
- Migración `20261022100000_idempotency_keys`.

### Cambiado

- CORS: `Idempotency-Key` entra en los headers permitidos y se quitan `x-business-id` y `x-organization-id`, que no se usaban.

## [0.37.6] - 2026-10-16

### Corregido

- Migración `20261022000000_db_functions_triggers`: el trigger `on_auth_user_created` ahora solo se crea si existe la tabla `auth.users` (`to_regclass`), no solo el esquema `auth`. El CI simula `auth` sin `auth.users` y fallaba `prisma migrate deploy`.

## [0.37.5] - 2026-10-16

### Agregado

- Migración `20261022000000_db_functions_triggers`: `update_updated_at()` y un trigger `trg_<tabla>_updated_at` en todas las tablas de `public` con columna `updated_at`, más `handle_new_user()` y el trigger `on_auth_user_created` sobre `auth.users`. Antes existían solo en prod, creados a mano; ahora cualquier base nueva (dev incluida) queda igual.

## [0.37.4] - 2026-10-16

### Cambiado

- La documentación deja de llevar `status.md`, `review-register.md` y `roadmap.md`: el estado, el roadmap y los hallazgos viven en GitHub Issues (label `roadmap`) y los documentos cerrados pasan a `docs/archive/`.
- `docs/modules/logos/overview.md` absorbe la integración de Logo.dev (llaves, bucket, flujo y casos borde).
- `AGENTS.md`, `docs/README.md` y `docs/documentation-standard.md` describen el flujo de issues con `Closes #N`, Sentry/source maps y CI con migraciones y drift.

### Agregado

- `docs/infrastructure/observability.md`.

### Eliminado

- El plan de Cursor de hallazgos de sync bancario y el diseño del módulo `sub_` de Suscripciones.

## [0.37.3] - 2026-10-15

### Agregado

- `pnpm sentry:sourcemaps` sube los source maps de `dist` con `@sentry/cli` cuando existe `SENTRY_AUTH_TOKEN`; sin token no hace nada y el build no falla. `pnpm build` lo ejecuta al final.

### Cambiado

- `AllExceptionsFilter.reportToSentry` recibe un objeto en vez de tres parámetros.

## [0.37.2] - 2026-10-15

### Corregido

- Las pruebas e2e esperan el formato paginado `{ items, nextCursor, hasMore }` en las listas de cuentas, tarjetas y préstamos, y los mensajes de error en español.
- `moduleDisabledMessage` responde en español.

## [0.37.1] - 2026-10-15

### Corregido

- `instrument.ts` importa `dotenv/config` antes de leer `process.env`, para que un `SENTRY_DSN` guardado en `.env` se aplique.
- Se quita un `as T` innecesario en el scrubber que rompía `lint`.

## [0.37.0] - 2026-10-15

### Agregado

- Observabilidad con Sentry (`@sentry/nestjs`): `Sentry.init` en `instrument.ts`, importado en la primera línea de `main.ts`, con `environment`, `release`, `tracesSampleRate` y un scrubber que borra body, cookies, cabeceras de auth y tokens. Sin `SENTRY_DSN` no se inicializa.
- `AllExceptionsFilter` reporta a Sentry solo los 5xx; los 4xx no se envían.
- Variables opcionales de Sentry en `env.schema`; `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` y `SENTRY_PROJECT` solo sirven para subir source maps y su ausencia no rompe el build.
- ADR-007: la API no lleva prefijo de versión (`/v1`) mientras web y back se desplieguen juntos.

### Cambiado

- Paginación por cursor en cuentas, tarjetas, instituciones, préstamos, metas de ahorro y cobros.
- Desactivar un token push pasa a `DELETE /notifications/push-tokens/:token`; el PATCH anterior queda como alias deprecado.
- `GET /finance/analytics/bank-charges` se monta en `GET /finance/bank-charges` (patrón `finance/<recurso>`); las acciones de IA quedan en `ai/sessions` y `ai/actions`.
- Todos los mensajes de excepción y los resúmenes de Swagger pasan a español.
- El CI corre `format:check` además de lint, build y tests.
- `docs/modules/finance/contracts/http.md`, `docs/infrastructure/config.md` y las capacidades de finanzas quedan al día.

### Eliminado

- `tmp-bhd-balances.mjs`.
- La excepción de CORS que permitía peticiones sin `Origin` (Expo).

## [0.36.1] - 2026-10-15

### Corregido

- `PORT` cae a 3100 en `main.ts`, igual que `env.schema` y `.env.example`; antes el fallback decía 3000.
- `MAX_EMAIL_LLM_EXTRACTS` y `AI_DAILY_INSIGHT_QUOTA` aceptan una variable vacía y usan el default, en vez de romper el boot.

## [0.36.0] - 2026-10-15

### Agregado

- `finance.email_sync.failed` se encola en el outbox cuando un sync de correo falla, en la misma transacción que el log `FAILED` del sync.
- `pnpm smoke:finance`: smoke HTTP de 16 endpoints clave de finanzas contra `SMOKE_BASE_URL` con `SMOKE_ACCESS_TOKEN`.

### Cambiado

- `LoggingInterceptor` queda activo como interceptor global; se borran `RolesGuard` y `@Roles` sin uso.
- `MAX_EMAIL_LLM_EXTRACTS` y `AI_DAILY_INSIGHT_QUOTA` entran en `env.schema` (defaults 25 y 20).
- El puerto por defecto unifica en 3100, igual que `.env.example`.
- Saneamiento del registro de revisión (pendiente 17): `review-register.md` y la documentación de finanzas, config y eventos al día; los hallazgos sin código pasan a GitHub Issues (label `roadmap`).

### Eliminado

- El comando `db:reconcile-balances`, que apuntaba a un script inexistente.

## [0.35.0] - 2026-10-15

### Agregado

- `GET /api/finance/recycle-bin` incluye `logoUrl` de la institución en los registros eliminados: lo lee del snapshot para una institución y lo resuelve por `institutionId` para una cuenta.

## [0.34.0] - 2026-10-15

### Agregado

- `GET /api/finance/recycle-bin` incluye `logoUrl` resuelto de la institución en los registros archivados (instituciones y sus cuentas), para que la papelera muestre la marca.

### Cambiado

- El texto que el back expone al usuario (guías de preferencias y etiquetas de acciones del agente) dice App en vez de módulo, con el glosario [docs/glosario.md](./docs/glosario.md) y la regla `.cursor/rules/module-terminology.mdc`.

## [0.33.5] - 2026-10-15

### Cambiado

- El rechazo de crear o convertir una institución en efectivo vive en un solo guard, sin repetir el mensaje.

## [0.33.4] - 2026-10-15

### Corregido

- La institución Efectivo no se puede convertir en efectivo: `PATCH` con `type: 'cash'` sobre otra institución responde 400, así cada usuario conserva una sola.
- La cuenta Efectivo de la moneda base no se puede borrar (responde 400); se desactiva, como aprobó la decisión del pendiente 16.
- El wipe `finance.catalog` ya no borra la institución de sistema; `ensureCashInstitution` repone la cuenta base cuando falta, de modo que Efectivo se vacía pero no se borra.

## [0.33.3] - 2026-10-15

### Cambiado

- Limpieza interna sin cambios de comportamiento: imports relativos y formato de Prettier en los paquetes de finanzas.

## [0.33.2] - 2026-10-15

### Cambiado

- El comando que asegura la institución Efectivo ya no devuelve el id. La cuenta de efectivo lee la institución con la consulta del repositorio después de asegurarla, siguiendo la separación comando/consulta del resto de finanzas.

## [0.33.1] - 2026-10-15

### Corregido

- La migración del efectivo crea el índice único de la institución de sistema solo con SQL. Declararlo en el esquema obligaba a activar la vista previa `partialIndexes`, que hacía a Prisma marcar como drift tres índices parciales previos.

## [0.33.0] - 2026-10-15

### Agregado

- Cada usuario tiene una institución de sistema «Efectivo» (`is_system`) con una cuenta por moneda. Se crea sola al listar instituciones o cuentas y por el backfill de la migración `20261021110000_fin_cash_institution`.
- Resumen de efectivo en el balance general (`cash`): total convertido a la moneda base, desglose por moneda y cuenta, y estado `INCOMPLETE` con total nulo cuando falta una tasa. Las cuentas sin tasa no tumban el balance general; se marcan con `MISSING_RATE`.
- Las cuentas de efectivo nuevas y las existentes sin institución se asignan a Efectivo. El back rechaza editar, archivar o borrar la institución de sistema, y crear tarjetas, préstamos o fuentes de correo ligados a ella. Las respuestas de institución incluyen `isSystem`.

### Cambiado

- Toda cuenta exige institución: el check de `fin_accounts` pasa a `institution_id IS NOT NULL`.

## [0.32.4] - 2026-10-15

### Corregido

- E2E de finanzas: el archivado de tarjeta mockea el perfil del usuario que aporta la fecha local, y el resumen de analytics usa un `Prisma.Decimal` real como saldo. Los mocks anteriores devolvían 404 y `DecimalError` al no cumplir el contrato de los datos.

## [0.32.3] - 2026-10-22

### Cambiado

- `pnpm lint:money` cubre además `merchants/application` y `merchants/infrastructure`.

### Corregido

- Recurrentes: el costo equivalente mensual y anual de un patrón se calcula con `Prisma.Decimal` y `ROUND_HALF_EVEN` (`monthlyAmount`, `annualAmount`), en vez de aritmética de `Number` con `toFixed`.
- Comercios: el gasto del mes conserva la suma exacta del agregado (`Prisma.Decimal`) y se serializa como string, sin pasar por `Number`.

## [0.32.2] - 2026-10-22

### Cambiado

- `MoneyLike` acepta `null` como único monto ausente y deja fuera `undefined`; `toMoney` y el chequeo de límite ausente del balance general usan esa única convención.

## [0.32.1] - 2026-10-22

### Cambiado

- `MoneyLike` documenta que un monto ausente (`null` de un agregado, `undefined` de un campo opcional) es cero, un solo significado; el spec separa ese caso del parseo de strings.
- El resumen semanal extrae el promedio de gastos a `averageOfAmounts`, fuera del flujo de armado del resumen.
- `pnpm lint:money` separa el escaneo de cada archivo (`offendersIn`) del reporte de la lista.

## [0.32.0] - 2026-10-22 - Decimales exactos

### Cambiado

- El dinero se suma, resta y convierte con `Prisma.Decimal` de punta a punta en analytics, balance general, resumen semanal, costo equivalente de suscripciones y conversión de moneda, en vez de `Number`. `shared/domain/money.ts` gana `toMoney`, `sumMoney`, `roundDecimal` (`ROUND_HALF_EVEN`), `convertDecimal`, `ratioPercent` y `scalarNumber`. Las respuestas siguen como strings (ADR-002) y el redondeo a 2 decimales ocurre solo al presentar o persistir.
- El repositorio de analytics lee la suma como `numeric` (`::text`) y no como `::float`.

### Agregado

- Regla ESLint `no-restricted-syntax` y `pnpm lint:money` (`scripts/finance/check-money-decimals.mjs`, en CI) que prohíben `Number`/`toNumber` en las rutas de lectura de dinero.

## [0.31.1] - 2026-10-22

### Cambiado

- La constante `PENDING` vive en `shared/domain/transaction-status.ts` y el repositorio de catálogo la reutiliza, en vez de repetir el texto.
- El mapeo del disponible por moneda se extrae a `mapCardBalance`, fuera de `mapCard`.

## [0.31.0] - 2026-10-22 - Tarjetas prácticas

### Agregado

- `GET /finance/cards` y `GET /finance/cards/:id` devuelven `availableCredit` por moneda (disponible menos movimientos pendientes) y `nextStatementDate`/`nextPaymentDueDate` con la fecha local del usuario.
- Recordatorio de pago de tarjeta: `CardPaymentRemindersScheduler` y `CardPaymentRemindersService` emiten `finance.card_payment.due` dentro de `reminders.cardDueDaysBefore` (default 3), una sola vez por corte y sin avisar si ya está pagado.
- Ajuste `reminders.cardDueDaysBefore` validado (0-30) en la configuración del módulo de Finanzas.

### Cambiado

- Documentación de `statements` y `catalog` con el disponible y las próximas fechas.

## [0.30.2] - 2026-10-21

### Corregido

- Las alertas de fin de prueba y de renovación salen de la ventana global (`subscriptions.reminderDaysBefore`), no del valor guardado por suscripción, igual que el summary y los recordatorios. La migración `20261021100000_subscription_reminder_days_default` pasa a 5 los módulos que aún guardaban el default viejo (3 días) y conserva cualquier otro valor elegido a mano.

### Cambiado

- Spec: la ventana global manda en las alertas de cuenta atrás.

## [0.30.1] - 2026-10-21

### Cambiado

- El descarte masivo de alertas del repositorio deja de devolver el resultado de la escritura, que nadie leia: el cuerpo de la respuesta de la API no cambia.

## [0.30.0] - 2026-10-21 - Suscripciones v3

### Agregado

- Alerta `AMOUNT_MISMATCH`: el último cobro no coincide con el monto esperado de la suscripción, por arriba o por abajo, sin duplicar la subida de precio ya confirmada. Migración `20261021090000_fin_subscription_amount_mismatch`.
- `POST /finance/subscriptions/alerts/dismiss-all`: marca de una vez todas las alertas activas.
- La lista de suscripciones devuelve `lastChargeMismatch` y `lastPaymentAmount` para la marca de advertencia de la card.
- La lista acepta `categoryIds`, `frequency` (`MONTHLY`, `YEARLY`, `OTHER`) y `sort` (`NEXT_DATE`, `AMOUNT`, `NAME`); el cursor sigue el orden elegido.
- `summary.reminderWindowDays`: la ventana de próximos cobros sale del ajuste global.

### Cambiado

- `subscriptions.reminderDaysBefore` pasa de 3 a 5 por defecto y se valida entre 1 y 30.
- La lista de suscripciones expone y aplica los filtros y el orden en el servidor, para que la paginación por cursor no corte resultados.
- Los recordatorios de renovación usan el ajuste global en vez del valor guardado por suscripción, que deja de mostrarse en la UI (la columna se conserva).
- `decodeCursor` acepta un validador de clave, para las listas que ordenan por otra columna.

## [0.29.1] - 2026-10-20

### Corregido

- El check de integridad refresca `storedBalance`, `expectedBalance` y `difference` de una desviación abierta aunque la diferencia no cambie, para no mostrar cifras viejas; el aviso solo se repite cuando cambia la diferencia.

### Cambiado

- Specs de integridad: transferencia con comisión, restauración tras borrado, refresco de una desviación abierta, repositorio (solo movimientos `CONFIRMED` y corrección en una transacción) y validaciones de `GET check` y `POST recalculate`.

## [0.29.0] - 2026-10-20 - Integridad de saldos

### Agregado

- `GET /finance/integrity/check`: recalcula el saldo esperado de cada cuenta y tarjeta desde sus movimientos confirmados, registra las desviaciones abiertas y acepta `accountId` o `cardId`.
- `POST /finance/integrity/recalculate`: corrige el saldo guardado a la suma de sus movimientos y cierra la desviación en una misma transacción, sin crear movimientos.
- `BalanceIntegrityScheduler` nocturno y evento `finance.balance.drift_detected`; aviso controlado por `notifications.balanceIntegrity`.
- Modelo `FinBalanceDrift` y migración `20261020120000_fin_balance_drifts`.
- Specs del dominio (secuencia mixta de todos los tipos de movimiento), del servicio, del scheduler y e2e de detección y recálculo.

## [0.28.2] - 2026-10-19

### Corregido

- La lista de suscripciones acepta `unassignedCategory` y `unassignedMethod` para filtrar las que no tienen categoría ni método de pago.
- El historial de pagos de cada suscripción se ordena por fecha e id, para que la alerta de subida de precio compare siempre los mismos dos cargos.

## [0.28.1] - 2026-10-19

### Cambiado

- Specs del registro y del ejecutor de tools que cubren `get_subscriptions_summary` y `get_subscription_alerts`.

## [0.28.0] - 2026-10-19

### Agregado

- `GET /finance/subscriptions/breakdown`: costo mensual en moneda base agrupado por categoría, tarjeta-cuenta o moneda.
- `GET /finance/subscriptions/upcoming`: cobros proyectados en una ventana de días o un rango, con todas las ocurrencias de los ciclos semanales.
- `GET /finance/subscriptions/alerts`: subida de precio, prueba por vencer, renovación anual y cobro sin registrar, con descarte persistido por tipo, suscripción y fecha.
- `GET /finance/subscriptions/summary` añade el costo del mes anterior, la tendencia, el gasto real del mes y del anterior, los detectados pendientes y el ahorro anual de las canceladas.
- Las suscripciones guardan categoría (`category_id`, FK a `fin_categories`) y la lista incrusta `paymentMethod` y `category`; filtros nuevos `categoryId`, `cardId` y `accountId`.
- Tools `get_subscriptions_summary` y `get_subscription_alerts`.
- Migración `fin_subscriptions_categories_alerts`: columna e índice de categoría y tabla de descartes de alertas.

## [0.27.2] - 2026-10-19

### Corregido

- La sugerencia de impuesto DGII usa solo las salidas en la moneda del producto, no las de todas las monedas de una tarjeta.
- El cargo DGII sugerido nunca supera la diferencia que explica.
- Conciliar una tarjeta de débito responde 404: su saldo se cierra desde la cuenta enlazada, y el estado del mes ya no lista esas tarjetas.
- La fecha de corte del cierre es opcional y por defecto es hoy.

### Cambiado

- El desglose mensual de cargos bancarios va en orden cronológico y `groupBy` devuelve solo el grupo pedido.
- Specs del filtro por moneda, del tope del DGII, de la fecha por defecto y del agrupado.

## [0.27.1] - 2026-10-19

### Cambiado

- Specs de las tools de conciliación: parámetros derivados del esquema de `reconcile_product`, ruteo del preview y de la confirmación con la sugerencia, lectura de `get_bank_charges` y rechazo de un `reconcile_product` sin exactamente un producto destino.

## [0.27.0] - 2026-10-19 - Conciliación

### Agregado

- Tablas `fin_reconciliations` y `fin_reconciliation_adjustments` con el enum de tipos de ajuste, las categorías de sistema de cada tipo y sus índices y llaves foráneas.
- REST `/finance/reconciliations`: `preview`, alta con sus ajustes en una transacción de BD, historial por producto, detalle, borrado del último cierre, `restore` y `status` del mes.
- `GET /finance/analytics/bank-charges`: total de cargos bancarios por mes, institución y tipo.
- Tools `reconcile_product` (vista previa y confirmación) y `get_bank_charges`.
- Los ajustes de conciliación mueven el saldo, no aparecen en el tablero ni en presupuestos, y se borran y restauran con el diario de borrados (`entityType` `reconciliation`).

## [0.26.1] - 2026-10-14

### Corregido

- `PATCH /finance/subscriptions/:id` con `status: ACTIVE` recalcula `nextBillingDate` desde hoy, igual que el endpoint `resume`.
- El emparejado de pagos compara días de calendario y no horas transcurridas: un cobro el día esperado a las 23:00 entra en la ventana de ±3 días.
- Registrar a mano un pago con un movimiento ya vinculado a la misma suscripción responde 409 en vez del error del índice único.
- Pausar, reanudar o cancelar limpia el sello del estado contrario (`pausedAt`/`cancelledAt`).
- Editar el dominio a `null` ya no rompe la actualización de la suscripción.

### Cambiado

- Specs del servicio de suscripciones (reanudar, emparejado de una sola candidata, pago manual duplicado) y del job de recordatorios (un evento por ciclo).

## [0.26.0] - 2026-10-14 - Suscripciones

### Agregado

- Tablas `fin_subscriptions` y `fin_subscription_payments` con enums de ciclo de facturación, estado y origen del pago, y sus índices y llaves foráneas.
- REST `/finance/subscriptions`: listado y alta, detalle y edición, `pause`, `resume`, `cancel`, `payments`, `logo` y `summary` (costo mensual y anual en la moneda base).
- Emparejado automático de pagos tras persistir o importar un movimiento, con el puerto `SUBSCRIPTION_MATCHER`, y job diario de recordatorios que emite `FINANCE_SUBSCRIPTION_RENEWAL_DUE`.
- Tools `create_subscription` y `confirm_subscription_payment`; `list_subscriptions` incluye las suscripciones gestionadas.

### Cambiado

- Suscripciones deja de ser un módulo: sale de `MODULE_SLUGS` y de `MODULE_CONTEXT`, su configuración vive en el bloque `subscriptions` de Finanzas y una migración borra sus filas de `modules` y `user_modules`.
- `PATCH /users/me/modules/:slug` responde 400 con un slug retirado como `subscriptions`.

## [0.25.2] - 2026-10-14

### Corregido

- El aviso de subida de precio de un recurrente confirmado vuelve a dispararse en cada ejecución: la detección usa una banda amplia solo para refrescar el patrón y deja intacta la tolerancia guardada que compara el último cobro.
- `GET /finance/recurring` pagina hacia delante con el cursor; la lista ordena por próximo cobro ascendente y antes repetía filas ya vistas.
- El gasto del mes de un comercio cubre el último día completo, y `GET /finance/merchants/:id` usa la ventana del mes en vez del histórico.
- Editar el nombre de un recurrente resuelve el comercio canónico, así que el cambio se ve en la lista y el detalle.
- `POST /finance/recurring` rechaza un alta sin comercio ni `merchantId`, y `nextExpectedDate` se valida como fecha ISO en alta y edición.

### Cambiado

- Se eliminan métodos de repositorio sin uso (`listTransactions` y `clearMerchantLinks` de comercios, `deletePatterns` de recurrentes). Sin cambios de comportamiento.
- Specs nuevos para el cursor del repositorio de recurrentes, el gasto del mes, la tolerancia del aviso de precio y la edición del comercio.

## [0.25.1] - 2026-10-14

### Cambiado

- La detección de recurrentes devuelve el aviso de subida de precio en vez de mutar la lista del llamador. Sin cambios de comportamiento.

## [0.25.0] - 2026-10-14 - Comercios y suscripciones detectadas

### Agregado

- Comercios canónicos: `FinMerchant` con clave normalizada y alias, `FinTransaction.merchantId` y el normalizador puro `normalize-merchant.ts` (gateway, referencias, estrella, ciudad y descriptores) con specs a partir de los correos BHD, Popular y Qik.
- REST de comercios: `GET /finance/merchants`, `GET /finance/merchants/:id`, `GET /finance/merchants/suggest`, `PATCH /finance/merchants/:id`, `POST /finance/merchants/:id/merge` y `POST /finance/merchants/:id/logo`.
- Recurrentes: `FinRecurringPattern` gana `merchantId`, `status`, `kind`, `lastSeenAt`, `amountTolerance`, `confirmedAt` y `createdAt`; detección pura por comercio, monto (±10 %) y periodicidad (7, 14, 30 o 365 días), con scheduler nocturno que respeta los descartados.
- REST de recurrentes: `GET /finance/recurring`, `GET /finance/recurring/upcoming`, `POST /finance/recurring` y `PATCH /finance/recurring/:id` (confirmar, descartar, editar).
- Eventos `finance.recurring.price_changed`, `finance.recurring.missed` y `finance.recurring.upcoming`, con su notificación en la app y el ajuste `recurringAlerts` de Finanzas.
- Tools `list_subscriptions`, `confirm_recurring` y `list_merchants`.
- La creación manual y la ingesta de correo resuelven y guardan el `merchantId`; `merchant` conserva el texto original.

### Cambiado

- `GET /finance/transactions` acepta el filtro `merchantId` y cada movimiento devuelve `merchantId`, `merchantName` y `merchantLogoUrl`.

## [0.24.4] - 2026-10-14

### Corregido

- El resumen semanal incluye todo el domingo: la consulta de gasto usa el último instante del último día de la semana en vez de su medianoche.

### Cambiado

- El spec del resumen semanal comprueba el límite del último día de la semana. Sin cambios de comportamiento.

## [0.24.3] - 2026-10-14

### Corregido

- La captura rápida rechaza una fecha imposible del modelo (por ejemplo `2026-02-31`) en el extractor, en vez de reemplazarla en silencio por la fecha de hoy. La validación vive en el borde que interpreta al modelo y el servicio confía en el contrato del puerto.

### Cambiado

- El spec del extractor de captura rápida cubre la fecha válida, la ausente y la imposible. Sin cambios de comportamiento aparte del rechazo.

## [0.24.2] - 2026-10-14

### Corregido

- La notificación del resumen semanal reporta la semana anterior completa, no la que acaba de empezar el mismo día del envío.
- `GET /api/finance/analytics/weekly-summary` responde 400 ante un `weekStart` que no es una fecha real (por ejemplo `2026-02-31`) en vez de fallar con un error interno.
- La captura rápida ignora una fecha imposible del modelo y usa la fecha de hoy.

### Cambiado

- Los specs cubren el día y la hora del envío semanal, la idempotencia por semana, los destinatarios según el ajuste, el texto de la notificación, la semana anterior y las fechas imposibles. Sin cambios de comportamiento.

## [0.24.1] - 2026-10-14

### Corregido

- El bloque de movimiento del chat ya no rellena tipo, monto, moneda, fecha ni estado que falten: un movimiento incompleto se omite en lugar de mostrar un valor inventado. La cuota del préstamo y el porcentaje del presupuesto se derivan solo de los datos presentes.

## [0.24.0] - 2026-10-14

### Agregado

- El chat del agente responde con bloques nativos de Finanzas: `transaction_card`, `transaction_list`, `budget_progress`, `loan_summary` y `chart`. El runner los arma desde las tools de lectura (el LLM no da forma a las cifras) y se guardan con el mensaje; los clientes viejos ignoran los tipos que no conocen.
- `POST /api/finance/quick-entry/parse` convierte una frase corta en un borrador de movimiento (tipo, monto, moneda, categoría, cuenta o tarjeta, fecha y comercio) con salida estructurada del LLM, resuelve alias contra el catálogo del usuario (por nombre, institución o últimos dígitos) y nunca guarda.
- `GET /api/finance/analytics/weekly-summary` devuelve el gasto de la semana frente al promedio de las cuatro anteriores, el top 3 de categorías, los presupuestos en riesgo, las próximas cuotas, los vencimientos de tarjeta y los correos pendientes.
- Un scheduler emite el resumen semanal por el outbox de notificaciones el día elegido, a las 08:00 de la zona del usuario, con idempotencia por semana.

### Cambiado

- La configuración de Finanzas suma `notifications.weeklySummary` (encendido por defecto) y `reports.weeklySummaryDay` (lunes por defecto).

## [0.23.2] - 2026-10-14

### Corregido

- El prompt de sistema acota el nombre y el resumen de la entidad en foco, para que una descripción de banco larga no infle el prompt.

### Cambiado

- El spec del contexto de entidad cubre todas las ramas de resolución (transferencia, cuenta, tarjeta, cuota, cobro, meta, institución, correo y vencimiento ausente). Sin cambios de comportamiento.
- El spec del repositorio de catálogo pasa el diario de eliminación que exige el constructor. Sin cambios de comportamiento.

## [0.23.1] - 2026-10-14

### Cambiado

- Leer y guardar el contexto de la sesión son operaciones separadas. Sin cambios de comportamiento.

## [0.23.0] - 2026-10-14

### Agregado

- `POST /api/ai/chat`, `POST /api/ai/chat/stream` y `POST /api/ai/sessions` aceptan `context` (`ChatContext`: `moduleSlug`, `screen?`, `entityRef?: { type, id }`).
- El agente resuelve la entidad en foco con la fachada de Finanzas (dueño validado por `userId`) y suma tipo, nombre, saldo/estado e id al prompt de sistema. La sesión guarda el último `context` (`ai_agent_sessions.chat_context`).

## [0.22.2] - 2026-10-14

### Corregido

- Un cursor paginado con forma válida pero con una fecha inválida responde 400 en vez de fallar en la consulta.

### Cambiado

- `GET /api/finance/budgets` desempaca el cursor con el helper compartido, igual que el resto de las listas. Sin cambios de comportamiento.

## [0.22.1] - 2026-10-14

### Cambiado

- Los repositorios de planificación, correo y papelera comparten un helper para desempacar el cursor. Sin cambios de comportamiento.

## [0.22.0] - 2026-10-14

### Agregado

- `GET /api/finance/loans/:id/installments`, `GET /api/finance/receivables/:id/payments`, `GET /api/finance/savings-goals/:id/allocations` (y su alias `/contributions`), `GET /api/finance/email-sync/pending` y `GET /api/finance/email-sync/messages` aceptan `cursor` + `limit` (1-100, por defecto 20) y devuelven `{ items, nextCursor, hasMore }`.
- Los eliminados de `GET /api/finance/recycle-bin` paginan por fecha dentro de `{ archived, items, nextCursor, hasMore }`.

### Cambiado

- `GET /api/finance/recycle-bin` deja de devolver `{ archived, deleted }`: los archivados van completos en `archived` y los borrados paginan en `items`.
- La tool `list_pending_emails` pide la primera página y devuelve `hasMore`.

## [0.21.1] - 2026-10-14

### Corregido

- Subir un PDF dañado responde 400 con `STATEMENT_PARSE_FAILED` en vez de un error 500.
- Ignorar una línea ya emparejada y volver a marcarla conserva su movimiento; antes se creaba un duplicado.
- Aplicar un import de tarjeta registra el corte cerrado en el historial del instrumento, igual que el cierre manual.
- Si el worker no puede leer el PDF temporal, el import queda `FAILED` en vez de quedarse en `PARSING`.

## [0.21.0] - 2026-10-14

### Agregado

- Importar un estado de cuenta desde un PDF: `POST /api/finance/cards/:id/statements/import` y `POST /api/finance/accounts/:id/statements/import` crean el import y lo parsean en la cola `statement-import` (o en la misma petición si BullMQ no está disponible). La clave del PDF se pide y no se guarda; el archivo tampoco.
- Conciliación de un import: `GET`/`DELETE /api/finance/statement-imports/:id`, `PATCH .../lines/:lineId` y `POST .../apply`. El matcher empareja por referencia o por monto, moneda, ±3 días y texto parecido. Aplicar crea los movimientos marcados, cierra el corte de la tarjeta y ajusta la diferencia si se pide; es idempotente.
- Modelos `FinStatementImport` y `FinStatementImportLine` (migración `20261015230000_fin_statement_imports`).

## [0.20.0] - 2026-10-13 - Reinicio de versionado beta

### Cambiado

- Nuevo esquema de versiones: el proyecto está en **beta** y usa `0.MINOR.PATCH` hasta `1.0.0`. Política completa en [docs/versionado.md](./docs/versionado.md).
- Las versiones `1.x` anteriores equivalen al historial `0.x` y sus tags se borraron. `0.20.0` continúa el orden de lo publicado hasta `1.19.x`.
- Marca "beta" en el README.

> **Nota:** las entradas de abajo se publicaron como versiones `1.x` antes del reinicio de numeración. Se conservan como registro histórico; sus tags ya no existen.

## [1.19.1] - 2026-10-13

### Agregado

- `CONTEXT.md`: glosario del dominio con los términos de negocio y los sinónimos que se descartan.

### Corregido

- `statements.md` lista los seis estados reales del corte (`OPEN`, `CLOSED`, `PARTIAL`, `MINIMUM_PAID`, `PAID`, `OVERDUE`) en vez de `PENDING` | `PARTIAL` | `PAID`.
- `planning.md` incluye `WRITTEN_OFF` entre los estados del cobro.

## [1.19.0] - 2026-10-13

### Agregado

- El `module_config.finance` define el ingreso fijo y el modo de correo. Una nómina sin monto usa primero el ingreso fijo como sugerencia y, si no, la última nómina de la cuenta.
- Los movimientos importados por correo entran `PENDING` cuando el módulo está en modo pendiente.

## [1.18.0] - 2026-10-13

### Agregado

- Fixtures anonimizados de correos reales de BHD, Banco Popular y Qik (`packages/finance/test/fixtures/bank-emails/`) con una prueba de extracción por formato.
- Una nómina sin monto crea un ingreso `PENDING` con el monto de la última nómina de la cuenta como sugerencia y la fecha del correo, para que el usuario solo confirme el monto; sin nómina previa queda en la cola de monto pendiente.
- El recordatorio de pago de tarjeta de BHD (sin cifras) emite `finance.card_statement.reminder` y la app muestra un aviso para cargar el corte a mano, sin crear movimiento.

### Corregido

- Las notificaciones de nómina de Banco Popular (sin monto, y la v2 sin fecha) ya no se descartan.
- El dedupe por referencia bancaria cubre el "Número de confirmación": los dos correos del mismo pago de servicio de BHD y la copia al beneficiario de una transferencia se descartan como duplicados.

## [1.17.0] - 2026-10-13

### Agregado

- `POST /api/finance/transactions/:id/link` y `DELETE /api/finance/transactions/:id/link`: ligan un movimiento existente a una cuota de préstamo, un cobro o una meta aplicando el efecto de dominio, sin crear un movimiento nuevo, y lo revierten al quitar el vínculo. El detalle del movimiento expone `planningLink { kind, targetId, label }`.
- El abono del cobro acepta un `transactionId` existente para no crear otro movimiento.
- Tools de agente `link_transaction`, `adjust_balance`, `list_pending_emails`, `assign_pending_email`, `retry_pending_email` y `complete_pending_email_amount`.

## [1.16.0] - 2026-10-12

### Agregado

- Fase 08: huella del correo y referencia bancaria; el índice `fin_transactions_user_inst_ref_key` evita importar el mismo movimiento dos veces. Se exponen `possibleDuplicateOfId`, `merge`, `not-duplicate` y la tool `list_possible_duplicates`.
- `POST /transfers` devuelve `suggestGoalId` cuando la cuenta destino pertenece a una meta.
- `spendReducesProgress` decide si un retiro enlazado a un gasto resta del progreso de la meta.
- Rollover y recurrencia de presupuestos: `carriedOver` y `effectiveLimit` se calculan y el scheduler crea el periodo siguiente.
- `GET /budgets/:id/transactions` con cursor.
- `STATEMENT_CLOSED` en el historial de la tarjeta.
- Scripts de datos `dedupe-existing.ts` y `backfill-budget-spent.ts`, con `--dry-run`.
- Alias deprecado `POST/GET/DELETE /savings-goals/:id/contributions`.
- `GET /cards/:id/statements` pagina con cursor (`items`, `nextCursor`, `hasMore`).
- El historial de cuenta y tarjeta pagina con cursor en la base en vez de cargar todo en memoria.

### Cambiado

- `GET /cards/:id/statements` devuelve una página y no un arreglo.

### Corregido

- El desglose de cuotas del préstamo se reconstruye con la tabla francesa y el saldo baja solo por capital pagado.
- Los reversos no cuentan dos veces en analítica ni en el tablero.
- Un pago de cuota sin cuenta responde 400 `LOAN_ACCOUNT_REQUIRED` en vez de marcar la cuota pagada sin movimiento.
- El detalle del corte excluye ajustes y limita los pagos a la ventana `(cycleEnd, dueDate]`.
- El mock de Prisma incluye `finBudgetCategory` y hay e2e de las rutas nuevas.

## [1.15.0] - 2026-10-12

### Agregado

- Presupuestos multicategoría: `POST/PATCH /budgets` aceptan `categoryIds` (1..20), `name`, `includeChildren`, `rollover` y `recurring`. Si una categoría ya está en un presupuesto que se solapa en el periodo, responde 409 `CATEGORY_ALREADY_BUDGETED`.
- `amountSpent` busca los presupuestos por conjunto de categorías, incluidas las subcategorías cuando `includeChildren`.
- `GET /budgets` agrega `categories[]`, `carriedOver` y `effectiveLimit`.
- La tool `create_or_update_budget` acepta `categoryIds`.

### Cambiado

- `FinBudget` pierde el único por categoría y gana la tabla `fin_budget_categories`; los presupuestos viejos se migran a ella.

## [1.14.0] - 2026-10-12

### Agregado

- Cobros con excedente: `POST /receivables/:id/payments` acepta `excessHandling` (`EXTRA_INCOME`, `CREDIT_BALANCE`, `APPLY_TO_RECEIVABLE`) y `targetReceivableId`. Sin `excessHandling`, un pago mayor a lo pendiente responde 422 `RECEIVABLE_EXCESS_UNRESOLVED` con `details: { outstanding, excess }`.
- `POST /receivables/:id/write-off` cierra el cobro como `WRITTEN_OFF` con `writtenOffAmount`, sin movimiento.
- La categoría del sistema "Ingreso extra" (`systemKind=EXTRA_INCOME`) recibe la parte excedente cuando se elige `EXTRA_INCOME`.

### Cambiado

- El cobro guarda `creditBalance`, `writtenOffAmount` y `writtenOffAt`; el pago guarda `appliedAmount`, `excessAmount` y `excessHandling`. El saldo del cobro suma `appliedAmount`.

## [1.13.0] - 2026-10-12

### Agregado

- La meta de ahorro vive en una cuenta (`accountId` obligatorio) y tiene `mode` (`EARMARK` por defecto) y `spendReducesProgress`.
- `POST /savings-goals/:id/allocations` aparta o retira dinero sin crear movimiento; `GET` y `DELETE /allocations` con cursor. Si el apartado supera el saldo libre de la cuenta responde 409 `EARMARK_EXCEEDS_BALANCE`; sin cuenta, 400 `GOAL_ACCOUNT_REQUIRED`.
- `GET /accounts` y `/accounts/:id` agregan `earmarkedAmount` y `freeBalance`.
- Tool `allocate_to_goal` (reemplaza `record_savings_contribution`) y `create_savings_goal` exige `accountId`.

### Cambiado

- Se eliminan las rutas `/savings-goals/:id/contributions`.
- Las asignaciones guardan `kind` (`CONTRIBUTION`/`WITHDRAWAL`) y `transferGroupId`.
- Script `scripts/finance/backfill-goal-allocations.ts`, con `--dry-run`, para convertir los aportes viejos.

## [1.12.0] - 2026-10-12

### Agregado

- Préstamos con tabla francesa: cada cuota guarda `principal`, `interest`, `insurance`, `fees`, `lateFee`, `paidAmount` y `status`. El pago reparte en mora, cargos, seguro, interés y capital, y el saldo baja solo por capital.
- `POST /api/finance/loans/{id}/pay-next-installment` acepta `{ amount?, accountId?, excessAsPrepayment? }`, deja la cuota `PARTIAL` si el pago es menor y responde 400 `PAYMENT_EXCEEDS_INSTALLMENT` si sobra sin confirmar.
- `POST /api/finance/loans/{id}/prepayments` con `REDUCE_TERM` o `REDUCE_INSTALLMENT`, `GET /loans/{id}/prepayments/preview` y `GET /loans/{id}/schedule`. Errores `LOAN_HAS_OVERDUE` y `LOAN_NOT_FOUND`.
- Tools del agente `prepay_loan` y `get_loan_schedule`; `mark_loan_installment_paid` ahora usa el caso de uso real.

### Cambiado

- El préstamo guarda `rateType`, `insuranceAmount`, `lateFeePolicy`, `prepaymentPenaltyPct` y `disbursementDate`.
- Script `scripts/finance/backfill-loan-schedule.ts` para recalcular el saldo desde la tabla, con `--dry-run`.

## [1.11.0] - 2026-10-12

### Agregado

- `POST /api/finance/card-payments` (con `PATCH`, `DELETE`, `unconfirm` y `confirm`): pago de tarjeta de crédito como operación de dos patas `CARD_PAYMENT`; sube el disponible de la tarjeta y no cuenta como gasto. Errores `CARD_NOT_CREDIT`, `CARD_CURRENCY_MISSING` y `CARD_NOT_FOUND`.
- Los cortes guardan `minimumPayment`, `minimumSource` y `status` (`OPEN`, `CLOSED`, `PARTIAL`, `MINIMUM_PAID`, `PAID`, `OVERDUE`); el mínimo se estima como 1/36 del balance si no viene importado. `GET /cards/:id/statements` devuelve `minimumPayment`, `paidAmount` y `dueDate`.
- Tools del agente `pay_card` y `get_card_statement`.

### Cambiado

- Las transferencias viejas con destino tarjeta se convierten a `CARD_PAYMENT` (misma migración de datos).
- `get_finance_summary` ya no cuenta `CARD_PAYMENT` como gasto.

## [1.10.0] - 2026-10-12

### Agregado

- El diario de borrados guarda `operation_group_id`, `size_bytes` y `expires_at`; un job diario purga las entradas sin restaurar con más de 30 días.
- `GET /api/finance/recycle-bin` devuelve `sizeBytes` por eliminado, para avisar cuando restaurar puede tardar.

### Cambiado

- Restaurar una entrada ya restaurada responde 409 `ALREADY_RESTORED`; un choque con datos nuevos responde 409 `RESTORE_CONFLICT`; restaurar una sola pata de una operación agrupada responde 409 `PARTIAL_OPERATION`.

## [1.9.0] - 2026-10-12

### Agregado

- `POST /api/finance/transfers/{id}/confirm`: confirma en una sola transacción todas las patas pendientes de la transferencia.
- `DELETE /api/finance/transfers/{id}`: alias que borra la operación completa por el id de cualquiera de sus patas.
- `GET /api/finance/transactions` acepta `groupOperations`: con `true` cada transferencia vuelve como `{ kind: 'OPERATION', operationType: 'TRANSFER', legs: [...] }` con todas sus patas.

### Cambiado

- Una transferencia es solo entre cuentas: `POST /transfers` con `toCardId`/`fromCardId` responde 400 `TRANSFER_TARGET_NOT_ACCOUNT`; la misma cuenta responde 400 `SAME_ACCOUNT` y una cuenta inexistente 404 `ACCOUNT_NOT_FOUND`. La tool `create_transfer` del agente ya no acepta tarjeta como destino.
- La comisión de una transferencia ahora suma en analítica y en el presupuesto al crear la operación (antes se creaba la pata pero no se contaba).
- El listado de movimientos muestra solo la pata `SOURCE` por operación; la pata de comisión ya no aparece como fila aparte.

## [1.8.0] - 2026-10-12

### Agregado

- Transferencias con comisión opcional (`fee`), carril interbancario (`rail`: `SAME_BANK`, `ACH`, `LBTR`, `OTHER`), pata destino pendiente (`destinationPending`) y rol por pata (`legRole`).
- `POST /api/finance/transfers/{id}/unconfirm`: pasa todas las patas a `PENDING` y revierte los saldos.

### Cambiado

- Editar una transferencia se hace en una sola transacción y solo si todas las patas están `PENDING`; si no, responde 409 `TRANSFER_LOCKED`.

## [1.7.0] - 2026-10-12

### Agregado

- `POST /api/finance/transactions/{id}/unconfirm`: devuelve el saldo y el gasto del presupuesto y deja el movimiento pendiente para editarlo. La tool `unconfirm_transaction` del agente hace lo mismo.
- Cada movimiento devuelve `editable` (`FULL`, `METADATA`, `NOTES`, `NONE`); una edición bloqueada responde 409 con código `TRANSACTION_LOCKED`, `TRANSACTION_IMMUTABLE` o `TRANSACTION_LINKED`.
- `GET /api/finance/accounts/{id}/history` y `/cards/{id}/history`: ajustes de saldo y cambios de límite, con cursor.
- `GET /api/finance/transactions` acepta `includeAdjustments`; por defecto los ajustes quedan fuera del listado.

### Cambiado

- Editar un movimiento completado ya no permite cambiar monto, moneda, cuenta, tarjeta, fecha ni tipo.

## [1.6.0] - 2026-10-12

### Agregado

- `GET /api/finance/recycle-bin`: lista las instituciones, cuentas, tarjetas y préstamos archivados (`isActive:false`) y los borrados pendientes del diario, con una etiqueta visible para cada uno.

## [1.5.2] - 2026-10-12

### Corregido

- Las pruebas E2E de borrado vuelven a pasar: el mock de Prisma cubre los modelos que leen los borrados y el historial de borrados.

## [1.5.1] - 2026-10-12

### Cambiado

- La versión del build se resuelve una sola vez al arrancar, sin estado mutable dentro del getter.

## [1.5.0] - 2026-10-12

### Agregado

- `/api/health` devuelve `version`, leída del `package.json` de la raíz.

### Cambiado

- Swagger deja de mostrar `1.0` fijo y usa la versión del `package.json`.
- La documentación pasa prettier: el script de formato cubre `md` y existe `format:check`.

## [1.4.0] - 2026-10-12

### Agregado

- Deshacer un borrado: cada `DELETE` de finance guarda un snapshot en `fin_deletion_journal` y `POST /api/finance/<entidad>/:id/restore` repone las filas, los enlaces que la cascada anuló y el saldo y presupuesto revertidos.
- `PATCH /api/finance/transfers/:id` para editar una transferencia.
- El aporte a una meta de ahorro se liga a la cuenta de la que sale el dinero y crea su movimiento.

### Cambiado

- Los DTO de alta y edición de préstamo rechazan saldo mayor que el monto original, cuota menor o igual a cero y cuotas pagadas mayores que el total.
- El contexto de Finanzas del agente pide responder con un enlace a `/finance/loans/new` con los valores del préstamo.

### Corregido

- La herramienta de IA de aporte a meta no enviaba la cuenta que exige el DTO.
