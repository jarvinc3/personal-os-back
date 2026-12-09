# Capacidad de Finance para Intelligence (AI-9)

`FinanceAiCapabilities` implementa el contrato neutral `AiCapabilityProvider` dentro de Finance. Intelligence registra y ejecuta el provider; el runtime no importa `FinanceFacade`.

Las tres acciones se declaran con `defineAiAction` y `financeActionInput`: el esquema zod de cada entrada genera el JSON de la herramienta y su validación. Cada una lleva su título en español y las dos de lectura no declaran reversibilidad ni confirmación porque nunca confirman. El detalle del marco está en [actions.md](../../intelligence/capabilities/actions.md#definición-única-de-una-acción).

## `finance_monthly_summary`

- Efecto: `READ`.
- Entrada: `month` en formato `AAAA-MM`.
- Resultado: `baseCurrency`, `income`, `expenses` y `cashFlow`, todos los montos como cadenas decimales.
- Fuente: `AnalyticsService.getAnalyticsSummary`, que agrega solo movimientos `CONFIRMED` y aplica las reglas financieras vigentes para transferencias.
- Intervalo: límites del mes local convertidos a UTC con la zona horaria guardada en `users.timezone`.
- Disponibilidad: requiere que el módulo `finance` esté habilitado para el usuario; si está apagado, responde `CAPABILITY_UNAVAILABLE`.

No acepta `userId` en argumentos. Finance deriva el usuario de `AiExecutionContext` autenticado. No se escriben movimientos ni otros datos de dominio.

## `finance_budget_overview`

- Efecto: `READ`.
- Entrada: `month` opcional en formato `AAAA-MM`; sin él usa el mes actual de `users.timezone`.
- Resultado: `month`, `baseCurrency` y `budgets[]` con `budgetId`, `categoryName`, `currency`, `spentAmount`, `limitAmount`, `effectiveLimit`, `percentUsed`, `isOverLimit`, `alertThresholdPct`, `periodStart` y `periodEnd`, ordenados de mayor a menor uso.
- Fuente: `FinanceFacade.listBudgets` (gasto calculado de los movimientos del periodo) y la moneda base del usuario. `effectiveLimit` incluye el arrastre.
- Montos como cadenas con dos decimales; `percentUsed` es un número (razón, no dinero).
- Sin presupuestos devuelve `budgets: []`.

## `finance_budget_update_limit`

- Efecto: `WRITE` con `actionPolicy: CONFIRM_REQUIRED`. Nunca se ejecuta dentro del turno: lo propone el agente y lo confirma el usuario.
- Entrada validada: `budgetId`, `categoryName`, `currency`, `spentAmount`, `currentLimit`, `proposedLimit`, `periodStart`, `periodEnd` y `reason`. `proposedLimit` debe ser mayor que cero y distinto de `currentLimit`.
- Al confirmar, vuelve a leer el presupuesto por `FinanceFacade.getBudget` y rechaza con `BUDGET_NOT_FOUND`, `BUDGET_CURRENCY_MISMATCH` (la moneda propuesta no es la base) o `BUDGET_LIMIT_CHANGED` (el tope vigente ya no es el que mostró la tarjeta). Solo entonces llama a `FinanceFacade.updateBudget` con `{ amountLimit }`.
- Resultado: `budgetId`, `categoryName`, `currency`, `previousLimit`, `limitAmount`, `spentAmount`, `percentUsed`, `periodStart` y `periodEnd`.

El detalle de la propuesta y de la tarjeta que pinta el cliente está en [budget-chat.md](../../intelligence/capabilities/budget-chat.md).

## Qué queda fuera de la definición única en Planificación

De Planificación solo el tope de un presupuesto y la vista del mes tienen las dos partes: capacidad del agente y controlador REST. Las dos están declaradas con `defineAiAction` y su entrada se valida con el mismo esquema en la propuesta y en la confirmación.

Crear un presupuesto y todo lo de metas de ahorro (alta, aportes, retiros y reparto) existen hoy solo como REST. Declararlas como acciones les daría al agente herramientas de escritura que mueven dinero, y eso es una decisión de producto pendiente de aprobación: el detalle vive en el issue de seguimiento con etiqueta `roadmap`. Hasta entonces esas rutas no cambian.

**Código y pruebas:** `packages/finance/src/ai/finance-ai-capabilities.ts`, `finance-budget-overview.ts`, `finance-budget-update-limit.ts` y `finance-budget-ai.spec.ts`.
