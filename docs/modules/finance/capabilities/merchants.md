# Capacidad: comercios

Catálogo de comercios por usuario: nombre visible, clave normalizada, tipo, alias, categoría y logo. Un movimiento, una importación por señal o un patrón recurrente se enlazan al comercio por su clave y su tipo.

`FinMerchant` conserva una sola entidad compartida y suma `kind` (`FinMerchantKind`: `MERCHANT` | `ORIGIN`). Un `MERCHANT` agrupa gastos y un `ORIGIN` agrupa ingresos; el mismo nombre normalizado puede existir una vez en cada tipo. El backend deriva el tipo del movimiento: `CREDIT` usa `ORIGIN` y cualquier otro tipo usa `MERCHANT`.

## Endpoints

| Método | Path                               | Notas                                                                            |
| ------ | ---------------------------------- | -------------------------------------------------------------------------------- |
| GET    | `/api/finance/merchants`           | Paginado por cursor; filtro opcional `kind`; incluye gasto y movimientos del mes |
| GET    | `/api/finance/merchants/suggest`   | Mejor comercio conocido para un nombre escrito; acepta `kind` opcional           |
| POST   | `/api/finance/merchants`           | Crea un comercio o un origen a mano (`kind` opcional, por defecto `MERCHANT`)    |
| GET    | `/api/finance/merchants/:id`       | Detalle                                                                          |
| PATCH  | `/api/finance/merchants/:id`       | Renombra, define categoría o logo; no cambia el `kind`                           |
| POST   | `/api/finance/merchants/:id/merge` | Mueve movimientos y patrones a otro comercio del mismo `kind`                    |
| POST   | `/api/finance/merchants/:id/logo`  | Sube un logo propio (PNG, JPG o WEBP, 1 MB)                                      |

Cada respuesta de comercio incluye `kind`. `GET /finance/merchants?kind=ORIGIN` devuelve solo orígenes; sin `kind` devuelve ambos tipos.

## Creación manual

`POST /finance/merchants` acepta `name` (obligatorio, 1–120), `kind` opcional (`MERCHANT` por defecto), `categoryId` opcional y `aliases` opcional (hasta 20 nombres de 1–120, se recortan, se descartan vacíos y repetidos).

- El nombre se guarda tal como se escribió; la clave de búsqueda sale de `normalizeMerchant`.
- Responde 201 con la misma forma que el detalle, con el gasto del mes en cero si es nuevo.
- Un nombre sin texto utilizable tras normalizar responde 400 «El nombre del comercio no tiene texto utilizable».
- Un `categoryId` que el usuario no puede ver responde 400 «Categoría no encontrada».
- Si la clave ya existe para el mismo usuario y el mismo `kind` responde 409 con `existingMerchantId`, para que la web ofrezca abrirlo o unirlo.
- Un comercio creado a mano es el que se reutiliza cuando después llega un movimiento con ese mismo nombre y ese mismo `kind`.

Evidencia: `merchants/application/merchants.service.ts`, `merchants/presentation/merchants.controller.ts` y su spec.

## Categoría del comercio

Cada comercio recuerda una sola categoría y expone de dónde salió (`categorySource`), para que la web la muestre como sugerencia mientras no sea definitiva.

| `categorySource` | Origen                                         | ¿Definitiva? |
| ---------------- | ---------------------------------------------- | ------------ |
| `MANUAL`         | La puso o la confirmó el usuario               | Sí           |
| `LEARNED`        | La trajo un movimiento o el enriquecimiento IA | No           |
| `KEYWORD`        | Coincidencia de palabras con una lista interna | No           |

- Precedencia: a mano, luego aprendida o de IA, luego palabra clave. Un origen menor nunca reemplaza a uno mayor: una categoría `MANUAL` no la toca ningún proceso automático, y una `LEARNED` no se cambia al vuelo con cada movimiento.
- `LEARNED` rellena un comercio sin categoría y reemplaza una `KEYWORD`.
- `KEYWORD` solo se asigna al crear el comercio sin categoría y sin movimiento que la traiga, con una categoría que ya existe y es visible para el usuario (nunca se crean categorías). La lista vive en `merchants/domain/merchant-category-keywords.ts` y se amplía por PR. Los nombres ambiguos («Google») no se categorizan solos.
- `PATCH /finance/merchants/:id` con `categoryId` fija `MANUAL`, incluso si es el mismo que ya tenía (así se confirma). `categoryId: null` borra la categoría y su origen. Editar la categoría de un movimiento también confirma esa categoría como `MANUAL` en su comercio.
- `GET /finance/merchants/suggest` devuelve `categoryId` y `categorySource`; la web solo la aplica al movimiento si su tipo (gasto o ingreso) coincide.
- La importación por señal usa la categoría del comercio o alias existente antes de la pista de la IA (`source: 'merchant'`), luego la pista restringida a categorías visibles y luego el historial por texto crudo. Un comercio nuevo recibe su categoría al crearse y esa misma categoría queda en su primer movimiento. Una transferencia o un retiro de cajero quedan sin categoría por diseño.
- Los movimientos ya guardados no se tocan.

## Enriquecimiento con IA de un comercio nuevo

Cuando la importación de un correo encuentra un comercio que todavía no existe para el usuario, hace una sola llamada al modelo con el texto crudo del banco, el contexto del correo (asunto enmascarado con los placeholders de PII de #734 y datos del movimiento extraídos, delimitados como dato no confiable), las categorías visibles del usuario y la lista de comercios existentes. El asunto se enmascara con el nombre y el correo del titular antes de salir.

- La respuesta puede aportar un nombre limpio para mostrar (por ejemplo `SM NACIONAL LOPE DE VE` → `Supermercados Nacional`), una categoría por defecto de la lista visible del mismo tipo y un comercio existente del que es alias.
- Solo se acepta una categoría visible y del tipo del movimiento; una categoría inventada se descarta. Una variante solo se guarda como alias de un comercio existente cuando la confianza alcanza; si no, nace un comercio nuevo.
- El nombre, la categoría y el alias aceptados se guardan en el comercio. Las transacciones siguientes del mismo comercio reutilizan ese comercio sin volver a llamar a la IA para crearlo.
- Si el modelo falla, tarda más de 8 segundos, responde por debajo del umbral de confianza o no aporta nada válido, el comercio nace con el nombre normalizado y sin categoría, y el movimiento se guarda igual con `categoryId = null`.
- Una transferencia o un retiro de cajero no disparan el enriquecimiento. Una edición manual del usuario sobre el nombre, el alias o la categoría no se sobrescribe.

Evidencia: `merchants/application/merchants.service.ts`, `merchants/application/merchant-resolver.ts`, `merchants/domain/merchant-enrichment.ts`, `merchants/infrastructure/merchant-ai-enricher.ts`, `ledger/application/email-category-hints.service.ts`, `shared/domain/category-type.ts` y sus specs.

## Alias

Los alias viven en `fin_merchant_aliases` (un registro por texto con su clave normalizada, única por usuario y `kind`) y sirven para **reconocer** el comercio, no solo para guardar historia.

- Al resolver un texto, primero se busca por la clave del nombre y, si no hay, por la clave de un alias dentro del `kind` del movimiento: coincidencia exacta tras normalizar, nunca por parecido. El mismo alias puede existir en `MERCHANT` y en `ORIGIN` sin chocar.
- `PATCH /finance/merchants/:id` acepta `aliases` (lista completa que reemplaza la actual): se recortan, se quitan vacíos y repetidos (sin distinguir mayúsculas ni acentos), máximo 20 de 120 caracteres.
- Un alias no puede coincidir con la clave de **otro** comercio del mismo `kind` ni con un alias de **otro** del mismo `kind`: responde 409 con `existingMerchantId`.
- La lista automática no crece sin límite: no se añade un texto cuya clave ya coincide con el nombre, la clave o un alias existente, y se detiene en 20. Una lista editada a mano reemplaza todo el conjunto, así que siempre tiene prioridad.
- Al renombrar con `name`, el nombre anterior pasa a alias para que un movimiento con ese texto siga apuntando al mismo comercio.
- La fusión conserva lo aprendido: el nombre, la clave y los alias del comercio origen pasan como alias del destino, y el destino hereda la categoría y el logo que no tenía.
- Dos solicitudes simultáneas que crean el mismo comercio nuevo no fallan: la segunda reutiliza el comercio de la primera.
- Quitar un alias a mano es definitivo: si el texto vuelve a llegar y ya no coincide con nada, se resuelve por su clave como cualquier texto nuevo.

Evidencia: `merchants/infrastructure/merchants.repository.ts`, `merchants/application/merchants.service.ts`, `fin_merchants_aliases` en el schema y sus specs.

## Clave normalizada, duplicados y fusion

La clave de búsqueda de un comercio sale de `normalizeMerchant` (`merchants/domain/normalize-merchant.ts`): mayúsculas, sin acentos ni «Ñ», sin sufijo web (`.com`, `.com.do`), sin prefijo de pasarela, sin sufijos de pasarela unidos con guion (`-w`, `-wb` y equivalentes como `RIDES-W` o `NACIONAL-WB`), sin códigos de referencia, sin cola de ciudad y con el plural de la primera palabra plegado al singular («Cinemas Centro» = «Cinema Centro»). También quita las palabras de uso, periodo o eslogan después de la marca (`CURSOR USAGE MID SEP` y `Cursor AI Powered IDE` quedan como `CURSOR`), pero los meses sueltos sin una palabra de uso se conservan. Las palabras posteriores no se tocan, para no mutilar apellidos que acaban en S. Un número final suelto **no** se descarta: «Supermercado Nacional 5» y «Supermercado Nacional» son dos comercios distintos.

`GET /api/finance/merchants/:id/duplicates` devuelve hasta 5 comercios del usuario que parecen el mismo, con `reason` y sus datos de lista (`id`, `name`, `logoUrl`, `monthSpend`, `monthMovements`):

| `reason`          | Cuándo                                                              |
| ----------------- | ------------------------------------------------------------------- |
| `SAME_KEY`        | La clave nueva del nombre es la misma                               |
| `ALIAS_MATCH`     | Un alias de uno coincide con el nombre o un alias del otro          |
| `TRAILING_NUMBER` | Solo difieren en un número final, con una base de 5+ letras         |
| `NAME_CONTAINED`  | Un nombre contiene al otro                                          |
| `SIMILAR_NAME`    | Difieren en una sola letra o `UBR` es `UBER` sin una letra interior |

- La relación es simétrica, un comercio nunca es candidato de sí mismo y solo se comparan comercios del mismo usuario y del mismo `kind`.
- Reglas conservadoras: un nombre de menos de 5 letras solo coincide si es idéntico o es una abreviatura corta de 3 letras que perdió una letra interior (`UBR` con `UBER`), nunca por dos siglas distintas ni por añadir una letra al final (`UBER` con `UBERA`); la regla del número final exige una base de al menos 5 letras.
- La lista de comercios añade `possibleDuplicates` (cantidad) a cada elemento.
- La detección calcula la normalización nueva sobre el nombre y los alias **al consultar**: los comercios creados antes de este cambio generan candidatos sin recalcular sus claves guardadas. La clave nueva se aplica a los comercios nuevos y a los renombrados.
- La unión sigue siendo solo manual (`POST /finance/merchants/:id/merge`) y nunca se hace sola: la fusión borra el comercio origen y no se puede deshacer. Solo se permite entre registros del mismo `kind`; intentar fusionar un comercio con un origen responde 400 «No se pueden fusionar un comercio con un origen».

Evidencia: `merchants/domain/normalize-merchant.ts`, `merchants/domain/merchant-duplicates.ts` y sus specs.

## Pares descartados

Un par de comercios del mismo usuario puede quedar descartado como «no es duplicado» (`fin_merchant_duplicate_dismissals`), para que el aviso no se repita cuando ambos son legítimos.

- `POST /api/finance/merchants/:id/duplicates/:otherId/dismiss` descarta el par. Es idempotente y guarda los dos identificadores en orden canónico, así que A–B y B–A son el mismo registro.
- `DELETE` del mismo camino revierte el descarte; el par vuelve a aparecer como candidato si sigue cumpliendo la regla.
- Un par descartado deja de contar en `duplicates` y en `possibleDuplicates` de ambos comercios, en los dos sentidos, y el descarte no se reactiva solo (ni al renombrar ni con movimientos nuevos).
- Solo se descarta un par del mismo usuario: un comercio de otro usuario responde 404 y un comercio consigo mismo, 400.
- El registro desaparece al borrar cualquiera de los dos comercios (cascada). Al fusionar, los descartes del origen pasan al destino, salvo el que lo relaciona con el propio destino.
- Descartar no une, no borra y no cambia movimientos ni nombres. Ningún proceso automático crea ni borra un descarte.

Evidencia: `merchants/infrastructure/merchants.repository.ts` (`dismissPair`, `undoDismissPair`, `moveDismissals`), `merchants.service.ts` y sus specs.

## Logo: propio o de marca

`FinMerchant` usa la misma semántica que `FinInstitution`: `domain`, `logoPath` (archivo `brands/{domain}.png` del bucket) y `customLogoPath` (subida propia en `custom/{userId}/{merchantId}.ext`). La respuesta devuelve `logoUrl` resuelto con `LogoService.resolveUrl` y añade `domain`.

- Prioridad: logo propio, luego logo de marca, luego el `logoUrl` legado. Los comercios con un logo subido antes de este cambio siguen mostrándolo sin migrar datos.
- `POST /finance/merchants` y `PATCH /finance/merchants/:id` aceptan `domain`: se normaliza como en instituciones, se llama a `ensureLogo` y se guarda `logoPath`. `domain: null` quita el logo de marca.
- Elegir una marca reemplaza el logo propio: se limpia `customLogoPath` y se borra el archivo. `DELETE /finance/merchants/:id/logo` quita el logo propio y borra su archivo, para que la marca vuelva a mostrarse.
- `POST /finance/merchants/:id/logo` guarda el archivo propio en `customLogoPath`. Los límites siguen igual: PNG, JPG o WEBP, máximo 1 MB, sin SVG.
- Un dominio sin logo en Logo.dev no rompe el guardado: `logoPath` queda nulo y la web muestra iniciales.
- `PATCH` ya no acepta `logoUrl` libre (responde 400): no se guardan URL arbitrarias.
- El vaciado de datos borra los archivos propios de los comercios afectados, y la fusión borra el archivo del origen cuando el destino ya tenía el suyo.

Evidencia: `merchants/application/merchants.service.ts`, `merchants/infrastructure/merchants.repository.ts`, `fin_merchants` (domain, logo_path, custom_logo_path) y sus specs.
