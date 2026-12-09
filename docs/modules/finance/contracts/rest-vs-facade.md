# REST vs FinanceFacade

Chat tools llaman **solo** `FinanceFacade`. REST es más amplio. No tratar el catálogo de tools como superficie HTTP.

| Capability                         | REST                 | Facade / tools                                                                                                         |
| ---------------------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Create loan                        | `POST /loans`        | No (`listLoans`, `getLoan` + `updateLoan`)                                                                             |
| Receivables                        | list/create/PATCH    | `listReceivables`, `getReceivable`, `listReceivablePayments` y `recordReceivablePayment`                               |
| Savings goals                      | list/create/PATCH    | `listSavingsGoals`, `getSavingsGoal`, `createSavingsGoal`, `updateSavingsGoal`, `deleteSavingsGoal` y las asignaciones |
| Institutions/accounts/cards writes | Sí                   | Lists only                                                                                                             |
| Categories writes                  | Sí                   | `listCategories` only                                                                                                  |
| Delete transaction                 | `DELETE`             | No                                                                                                                     |
| Reverse                            | `POST .../reverse`   | Facade `reverseTransaction`; tool `reverse_transaction`                                                                |
| Budgets list                       | paginado             | Unbounded `listBudgets`                                                                                                |
| Balance sheet                      | `GET /balance-sheet` | Indirecto via `getAnalyticsSummary`                                                                                    |

Tools: [finance-tools.md](./finance-tools.md). Facade: `packages/finance/src/finance.facade.ts`.
