# REST vs FinanceFacade

Chat tools llaman **solo** `FinanceFacade`. REST es más amplio. No tratar el catálogo de tools como superficie HTTP.

| Capability                         | REST                             | Facade / tools                                                                                                         |
| ---------------------------------- | -------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Create loan                        | `POST /loans`                    | No (`listLoans`, `getLoan` + `updateLoan`)                                                                             |
| Receivables                        | list/create/PATCH                | `listReceivables`, `getReceivable`, `listReceivablePayments` y `recordReceivablePayment`                               |
| Savings goals                      | list/create/PATCH                | `listSavingsGoals`, `getSavingsGoal`, `createSavingsGoal`, `updateSavingsGoal`, `deleteSavingsGoal` y las asignaciones |
| Institutions/accounts/cards writes | Sí                               | Lists y `deleteCardBalance`; las escrituras de saldo y borrado pasan por casos de uso de Finanzas                      |
| Categories writes                  | Sí                               | `listCategories`, `createCategory`, `deleteCategory` y restauración                                                    |
| Delete transaction                 | `DELETE`                         | `deleteTransaction` (la operación completa de transferencia o pago por pedazo), `markTransactionNotDuplicate`          |
| Confirmar/devolver transferencia   | `POST .../confirm`, `/unconfirm` | `confirmTransfer`, `unconfirmTransfer`                                                                                 |
| Cobros                             | list/create/PATCH                | `applyReceivableCredit` además de las lecturas y el pago                                                               |
| Reverse                            | `POST .../reverse`               | Facade `reverseTransaction`; tool `reverse_transaction`                                                                |
| Budgets list                       | paginado                         | Unbounded `listBudgets`                                                                                                |
| Balance sheet                      | `GET /balance-sheet`             | Indirecto via `getAnalyticsSummary`                                                                                    |

Tools: [finance-tools.md](./finance-tools.md). Facade: `packages/finance/src/finance.facade.ts`.
