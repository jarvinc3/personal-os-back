# Herramientas de Finanzas para el agente

Las capacidades de Finanzas viven en `packages/finance/src/ai/` y se registran una sola vez con `defineAiAction`. El módulo se entrega a `apps/api` por `AI_CAPABILITY_PROVIDERS`.

Reglas que valen para todas:

- Solo responden si `user_modules` tiene la fila de `finance` con `isEnabled: true`; si no, el registry responde `CAPABILITY_UNAVAILABLE` y el turno sigue sin esa herramienta.
- El agente recibe todas las capacidades de Finanzas cuando el chat está en una vista del módulo (`/finance/...`). En el chat general recibe solo las lecturas y pide las escrituras con `request_write_tools({ moduleSlug: "finance" })`, que quedan cargadas el resto de la conversación. Detalle en [alcance de herramientas por módulo](../intelligence/capabilities/tools.md#alcance-de-herramientas-por-módulo-619).
- Una escritura nunca se ejecuta dentro del turno: se registra como propuesta y el usuario la confirma en `POST /api/intelligence/actions/:actionId/confirm`.
- Los importes viajan como string decimal, igual que en el resto de las respuestas de Finanzas.

## Capacidades registradas

### `finance_monthly_summary` — READ

Ingresos, gastos y flujo neto confirmados de un mes, en la moneda base del usuario.

| Parámetro | Tipo   | Requerido | Descripción                    |
| --------- | ------ | --------- | ------------------------------ |
| `month`   | string | sí        | Mes local en formato `AAAA-MM` |

Devuelve `{ month, baseCurrency, income, expenses, cashFlow }`. Delega en `AnalyticsService.getAnalyticsSummary` con el rango del mes local del usuario.

### `finance_budget_overview` — READ

Presupuestos del mes con gasto, tope vigente, tope efectivo, porcentaje usado y si está sobre el tope, ordenados de mayor a menor uso. Un presupuesto entra si su periodo se cruza con el mes pedido.

| Parámetro | Tipo   | Requerido | Descripción                                              |
| --------- | ------ | --------- | -------------------------------------------------------- |
| `month`   | string | no        | Mes local `AAAA-MM`; si falta, el mes actual del usuario |

Devuelve `{ month, baseCurrency, budgets[] }`. Delega en `FinanceFacade.getBaseCurrency` y `listBudgets`. Es la lectura que el modelo debe usar antes de proponer un cambio de tope.

### `finance_budget_update_limit` — WRITE, `CONFIRM_REQUIRED`

Cambia el tope de un presupuesto existente. Declara `reversibility: REVERSIBLE` y `confirmation: USER_PREFERENCE`: la confirma el usuario salvo que tenga `ai.confirmBeforeActions` apagado, y el registro la rechaza si llega una cantidad que no coincide con la que se mostró.

| Parámetro       | Tipo   | Requerido | Descripción                          |
| --------------- | ------ | --------- | ------------------------------------ |
| `budgetId`      | uuid   | sí        | Presupuesto a cambiar                |
| `categoryName`  | string | sí        | Nombre de la categoría, legible      |
| `currency`      | string | sí        | ISO 4217 del presupuesto             |
| `spentAmount`   | string | sí        | Gasto actual, string decimal         |
| `currentLimit`  | string | sí        | Tope actual, string decimal          |
| `proposedLimit` | string | sí        | Tope propuesto, string decimal       |
| `periodStart`   | string | sí        | Primer día del periodo, `AAAA-MM-DD` |
| `periodEnd`     | string | sí        | Último día del periodo, `AAAA-MM-DD` |
| `reason`        | string | sí        | Motivo en una frase                  |

Delega en `FinanceFacade.updateBudget`.

Declara su inversa: `POST /api/intelligence/actions/:actionId/undo` vuelve al tope anterior (`previousLimit`) si el presupuesto sigue con el tope que dejó la acción. Si alguien lo cambió después, responde `UNDO_TARGET_CHANGED` y no lo pisa; si ya no existe, `UNDO_TARGET_MISSING`. Reglas de la ventana y de la idempotencia en [actions.md](../intelligence/capabilities/actions.md#deshacer-una-acción-aplicada-ai-13).

## Lo que el agente todavía no puede hacer

El resto del módulo son brechas del issue #619, con la tabla completa, el tipo, la reversibilidad y los lotes propuestos en [paridad de herramientas](../intelligence/capabilities/tool-parity.md). Ahí se ve qué método de `FinanceFacade` ya resuelve cada acción.

## Related

- REST: [http.md](./http.md)
- Façade: [rest-vs-facade.md](./rest-vs-facade.md) · `packages/finance/src/finance.facade.ts`
- Registro y alcance: [tools.md](../intelligence/capabilities/tools.md)
