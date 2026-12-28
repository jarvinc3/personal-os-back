import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AiAction as StoredAiAction } from '@personal-os/database';
import type {
  AiActionPolicy,
  AiCapabilityDefinition,
  AiCapabilityDescriptor,
  AiExecutionContext,
  JsonObject,
} from '@personal-os/contracts';
import { AI_ACTION_POLICY_VERSION } from '@personal-os/contracts';
import { FinanceAiCapabilities } from '@personal-os/finance';
import { AiKnowledgeAiCapabilities } from '@personal-os/intelligence';
import {
  AiActionPolicyService,
  AiActionsRepository,
  AiActionsService,
  AiCapabilityRegistry,
  aiActionArgumentDigest,
} from '@personal-os/intelligence';

const USER_ID = 'user-1';
const CONTEXT: AiExecutionContext = {
  userId: USER_ID,
  invocationId: 'invocation-1',
  correlationId: 'conversation-1',
};

const ACCOUNT_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ACCOUNT_ID = '22222222-2222-4222-8222-222222222222';
const CARD_ID = '33333333-3333-4333-8333-333333333333';
const CATEGORY_ID = '44444444-4444-4444-8444-444444444444';
const TRANSACTION_ID = '55555555-5555-4555-8555-555555555555';
const SAVINGS_GOAL_ID = '66666666-6666-4666-8666-666666666666';
const LOAN_ID = '77777777-7777-4777-8777-777777777777';
const INSTALLMENT_ID = '88888888-8888-4888-8888-888888888888';
const RECEIVABLE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SUBSCRIPTION_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const MERCHANT_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const OTHER_MERCHANT_ID = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const STATEMENT_ID = 'statement-1';
const BUDGET_ID = '0f5a1b0c-3c9c-4c58-b0e6-9c4b1e2a7d10';
const INSTITUTION_UUID = '12121212-1212-4212-8212-121212121212';
const OTHER_TRANSACTION_ID = '56565656-5656-4656-8656-565656565656';
const STATEMENT_IMPORT_ID = '34343434-3434-4434-8434-343434343434';
const STATEMENT_LINE_ID = '45454545-4545-4454-8454-454545454545';
const RECONCILIATION_ID = '67676767-6767-4767-8767-676767676767';
const IMPORT_REVIEW_ID = '78787878-7878-4787-8787-787878787878';
const PATTERN_UUID = '7b7b7b7b-7b7b-4b7b-8b7b-7b7b7b7b7b7b';
const OTHER_RECEIVABLE_ID = 'abababab-abab-4bab-8bab-abababababab';
const ALLOCATION_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

type ParityCase = {
  capabilityId: string;
  method: 'get' | 'post' | 'patch' | 'delete';
  /** Una ruta o todas las del recurso cuando la capacidad elige por tipo. */
  path: string | readonly string[];
  valid: JsonObject;
  invalid: JsonObject;
};

const PREVIEW_FIELDS = {
  expectedNewBalance: '70000.00',
  expectedTotalInstallments: 10,
  expectedInstallmentAmount: '8200.00',
  expectedInterestRemaining: '12000.00',
  expectedNewEndDate: '2027-10-05',
};

/**
 * Una fila por capacidad nueva: su ruta REST y una entrada válida y otra
 * inválida. La ruta se comprueba contra el contrato HTTP publicado.
 */
const PARITY: readonly ParityCase[] = [
  {
    capabilityId: 'finance_transaction_list',
    method: 'get',
    path: '/api/finance/transactions',
    valid: { month: '2026-12' },
    invalid: { month: '12-2026' },
  },
  {
    capabilityId: 'finance_transaction_get',
    method: 'get',
    path: '/api/finance/transactions/{id}',
    valid: { transactionId: TRANSACTION_ID },
    invalid: { transactionId: 'no-es-un-uuid' },
  },
  {
    capabilityId: 'finance_account_list',
    method: 'get',
    path: '/api/finance/accounts',
    valid: {},
    invalid: { includeInactive: 'sí' },
  },
  {
    capabilityId: 'finance_card_list',
    method: 'get',
    path: '/api/finance/cards',
    valid: {},
    invalid: { includeInactive: 3 },
  },
  {
    capabilityId: 'finance_category_list',
    method: 'get',
    path: '/api/finance/categories',
    valid: { type: 'EXPENSE' },
    invalid: { type: 'OTRO' },
  },
  {
    capabilityId: 'finance_spending_by_category',
    method: 'get',
    path: '/api/finance/analytics/spending-by-category',
    valid: { month: '2026-12' },
    invalid: { month: 'julio' },
  },
  {
    capabilityId: 'finance_transaction_create',
    method: 'post',
    path: '/api/finance/transactions',
    valid: { type: 'DEBIT', amount: '450', accountId: ACCOUNT_ID },
    invalid: { type: 'DEBIT', amount: '0', accountId: ACCOUNT_ID },
  },
  {
    capabilityId: 'finance_transaction_update',
    method: 'patch',
    path: '/api/finance/transactions/{id}',
    valid: { transactionId: TRANSACTION_ID, categoryId: CATEGORY_ID },
    invalid: { transactionId: TRANSACTION_ID },
  },
  {
    capabilityId: 'finance_transaction_confirm',
    method: 'post',
    path: '/api/finance/transactions/{id}/confirm',
    valid: { transactionId: TRANSACTION_ID },
    invalid: { transactionId: 'confirmame' },
  },
  {
    capabilityId: 'finance_transfer_create',
    method: 'post',
    path: '/api/finance/transfers',
    valid: {
      fromAccountId: ACCOUNT_ID,
      toAccountId: OTHER_ACCOUNT_ID,
      amount: '1000',
    },
    invalid: {
      fromAccountId: ACCOUNT_ID,
      toAccountId: ACCOUNT_ID,
      amount: '1000',
    },
  },
  {
    capabilityId: 'finance_card_payment_create',
    method: 'post',
    path: '/api/finance/card-payments',
    valid: { fromAccountId: ACCOUNT_ID, cardId: CARD_ID, amount: '500' },
    invalid: { fromAccountId: ACCOUNT_ID, cardId: CARD_ID, amount: '-100' },
  },
  {
    capabilityId: 'finance_balance_adjust',
    method: 'post',
    path: '/api/finance/balance-adjustments',
    valid: { accountId: ACCOUNT_ID, balance: '1200' },
    invalid: { accountId: ACCOUNT_ID, cardId: CARD_ID, balance: '1200' },
  },
  {
    capabilityId: 'finance_category_create',
    method: 'post',
    path: '/api/finance/categories',
    valid: { name: 'Mascotas' },
    invalid: { name: '' },
  },
  {
    capabilityId: 'finance_budget_create',
    method: 'post',
    path: '/api/finance/budgets',
    valid: { categoryId: CATEGORY_ID, amountLimit: '8000', month: '2026-12' },
    invalid: { categoryId: CATEGORY_ID, amountLimit: '0', month: '2026-12' },
  },
  {
    capabilityId: 'finance_savings_goal_list',
    method: 'get',
    path: '/api/finance/savings-goals',
    valid: {},
    invalid: { limit: 0 },
  },
  {
    capabilityId: 'finance_savings_goal_create',
    method: 'post',
    path: '/api/finance/savings-goals',
    valid: {
      name: 'Viaje a Japón',
      targetAmount: '5000',
      accountId: ACCOUNT_ID,
    },
    invalid: {
      name: '',
      targetAmount: '5000',
      accountId: ACCOUNT_ID,
    },
  },
  {
    capabilityId: 'finance_savings_goal_update',
    method: 'patch',
    path: '/api/finance/savings-goals/{id}',
    valid: { savingsGoalId: SAVINGS_GOAL_ID, name: 'Japón' },
    invalid: { savingsGoalId: SAVINGS_GOAL_ID },
  },
  {
    capabilityId: 'finance_savings_goal_allocate',
    method: 'post',
    path: [
      '/api/finance/savings-goals/{id}/allocations',
      '/api/finance/savings-goals/{id}/contributions',
    ],
    valid: { savingsGoalId: SAVINGS_GOAL_ID, amount: '300' },
    invalid: { savingsGoalId: SAVINGS_GOAL_ID, amount: '0' },
  },
  {
    capabilityId: 'finance_loan_list',
    method: 'get',
    path: '/api/finance/loans',
    valid: {},
    invalid: { limit: 0 },
  },
  {
    capabilityId: 'finance_loan_schedule',
    method: 'get',
    path: '/api/finance/loans/{id}/schedule',
    valid: { loanId: LOAN_ID },
    invalid: { loanId: 'no-es-un-uuid' },
  },
  {
    capabilityId: 'finance_loan_prepayment_preview',
    method: 'get',
    path: '/api/finance/loans/{id}/prepayments/preview',
    valid: { loanId: LOAN_ID, amount: '5000', mode: 'REDUCE_TERM' },
    invalid: { loanId: LOAN_ID, amount: '0', mode: 'REDUCE_TERM' },
  },
  {
    capabilityId: 'finance_loan_pay_installment',
    method: 'post',
    path: '/api/finance/loans/{id}/pay-next-installment',
    valid: { loanId: LOAN_ID },
    invalid: { loanId: LOAN_ID, amount: 'no-es-un-numero' },
  },
  {
    capabilityId: 'finance_loan_prepay',
    method: 'post',
    path: '/api/finance/loans/{id}/prepayments',
    valid: {
      loanId: LOAN_ID,
      amount: '5000',
      accountId: ACCOUNT_ID,
      mode: 'REDUCE_TERM',
      ...PREVIEW_FIELDS,
    },
    invalid: {
      loanId: LOAN_ID,
      amount: '5000',
      accountId: ACCOUNT_ID,
      mode: 'OTRO',
      ...PREVIEW_FIELDS,
    },
  },
  {
    capabilityId: 'finance_receivable_list',
    method: 'get',
    path: '/api/finance/receivables',
    valid: {},
    invalid: { limit: 0 },
  },
  {
    capabilityId: 'finance_receivable_get',
    method: 'get',
    path: '/api/finance/receivables/{id}',
    valid: { receivableId: RECEIVABLE_ID },
    invalid: { receivableId: 'no-es-un-uuid' },
  },
  {
    capabilityId: 'finance_receivable_payment_record',
    method: 'post',
    path: '/api/finance/receivables/{id}/payments',
    valid: {
      receivableId: RECEIVABLE_ID,
      amount: '500',
      accountId: ACCOUNT_ID,
    },
    invalid: {
      receivableId: RECEIVABLE_ID,
      amount: '0',
      accountId: ACCOUNT_ID,
    },
  },
  {
    capabilityId: 'finance_transaction_link',
    method: 'post',
    path: '/api/finance/transactions/{id}/link',
    valid: {
      transactionId: TRANSACTION_ID,
      kind: 'LOAN_INSTALLMENT',
      loanId: LOAN_ID,
      installmentId: INSTALLMENT_ID,
    },
    invalid: {
      transactionId: TRANSACTION_ID,
      kind: 'LOAN_INSTALLMENT',
      loanId: LOAN_ID,
    },
  },
  {
    capabilityId: 'finance_subscription_list',
    method: 'get',
    path: '/api/finance/subscriptions',
    valid: { status: 'ACTIVE' },
    invalid: { status: 'PAUSADA' },
  },
  {
    capabilityId: 'finance_subscription_summary',
    method: 'get',
    path: '/api/finance/subscriptions/breakdown',
    valid: { by: 'category' },
    invalid: { by: 'semana' },
  },
  {
    capabilityId: 'finance_subscription_upcoming',
    method: 'get',
    path: '/api/finance/subscriptions/upcoming',
    valid: { days: 30 },
    invalid: { days: 0 },
  },
  {
    capabilityId: 'finance_subscription_alert_list',
    method: 'get',
    path: '/api/finance/subscriptions/alerts',
    valid: {},
    invalid: { soloActivas: true },
  },
  {
    capabilityId: 'finance_subscription_alert_dismiss',
    method: 'post',
    path: '/api/finance/subscriptions/alerts/dismiss-all',
    valid: {},
    invalid: { subscriptionId: SUBSCRIPTION_ID },
  },
  {
    capabilityId: 'finance_subscription_pause',
    method: 'post',
    path: '/api/finance/subscriptions/{id}/pause',
    valid: { subscriptionId: SUBSCRIPTION_ID },
    invalid: { subscriptionId: 'no-es-un-uuid' },
  },
  {
    capabilityId: 'finance_subscription_resume',
    method: 'post',
    path: '/api/finance/subscriptions/{id}/resume',
    valid: { subscriptionId: SUBSCRIPTION_ID },
    invalid: { subscriptionId: 42 },
  },
  {
    capabilityId: 'finance_subscription_payment_record',
    method: 'post',
    path: '/api/finance/subscriptions/{id}/payments',
    valid: { subscriptionId: SUBSCRIPTION_ID, amount: '900.00' },
    invalid: { subscriptionId: SUBSCRIPTION_ID, amount: '0' },
  },
  {
    capabilityId: 'finance_recurring_list',
    method: 'get',
    path: '/api/finance/recurring',
    valid: { status: 'CONFIRMED' },
    invalid: { status: 'ACTIVO' },
  },
  {
    capabilityId: 'finance_merchant_list',
    method: 'get',
    path: '/api/finance/merchants',
    valid: { limit: 10 },
    invalid: { limit: 0 },
  },
  {
    capabilityId: 'finance_merchant_create',
    method: 'post',
    path: '/api/finance/merchants',
    valid: { name: 'Uber' },
    invalid: { name: '' },
  },
  {
    capabilityId: 'finance_merchant_duplicate_dismiss',
    method: 'post',
    path: '/api/finance/merchants/{id}/duplicates/{otherId}/dismiss',
    valid: { merchantId: MERCHANT_ID, otherMerchantId: OTHER_MERCHANT_ID },
    invalid: { merchantId: MERCHANT_ID, otherMerchantId: 'otro' },
  },
  {
    capabilityId: 'finance_spending_over_time',
    method: 'get',
    path: '/api/finance/analytics/spending-over-time',
    valid: { groupBy: 'month' },
    invalid: { groupBy: 'trimestre' },
  },
  {
    capabilityId: 'finance_weekly_summary',
    method: 'get',
    path: '/api/finance/analytics/weekly-summary',
    valid: {},
    invalid: { weekStart: '2026-13-01' },
  },
  {
    capabilityId: 'finance_balance_sheet',
    method: 'get',
    path: '/api/finance/balance-sheet',
    valid: {},
    invalid: { asOf: 'ayer' },
  },
  {
    capabilityId: 'finance_bank_charge_list',
    method: 'get',
    path: '/api/finance/bank-charges',
    valid: { groupBy: 'institution' },
    invalid: { groupBy: 'tarjeta' },
  },
  {
    capabilityId: 'finance_card_statement_list',
    method: 'get',
    path: '/api/finance/cards/{id}/statements',
    valid: { cardId: CARD_ID },
    invalid: { cardId: 'no-es-un-uuid' },
  },
  {
    capabilityId: 'finance_card_statement_get',
    method: 'get',
    path: '/api/finance/cards/{id}/statements/{statementId}',
    valid: { cardId: CARD_ID, statementId: STATEMENT_ID },
    invalid: { cardId: CARD_ID },
  },
  {
    capabilityId: 'finance_institution_list',
    method: 'get',
    path: '/api/finance/institutions',
    valid: { limit: 20 },
    invalid: { limit: 500 },
  },
  {
    capabilityId: 'finance_account_get',
    method: 'get',
    path: '/api/finance/accounts/{id}',
    valid: { accountId: ACCOUNT_ID },
    invalid: { accountId: 'no-es-un-uuid' },
  },
  {
    capabilityId: 'finance_account_history',
    method: 'get',
    path: '/api/finance/accounts/{id}/history',
    valid: { accountId: ACCOUNT_ID, limit: 10 },
    invalid: { accountId: ACCOUNT_ID, limit: 0 },
  },
  {
    capabilityId: 'finance_card_get',
    method: 'get',
    path: '/api/finance/cards/{id}',
    valid: { cardId: CARD_ID },
    invalid: { cardId: 'no-es-un-uuid' },
  },
  {
    capabilityId: 'finance_card_history',
    method: 'get',
    path: '/api/finance/cards/{id}/history',
    valid: { cardId: CARD_ID },
    invalid: { cardId: CARD_ID, limit: 0 },
  },
  {
    capabilityId: 'finance_budget_get',
    method: 'get',
    path: '/api/finance/budgets/{id}',
    valid: { budgetId: BUDGET_ID },
    invalid: { budgetId: 'no-es-un-uuid' },
  },
  {
    capabilityId: 'finance_budget_transactions',
    method: 'get',
    path: '/api/finance/budgets/{id}/transactions',
    valid: { budgetId: BUDGET_ID },
    invalid: { budgetId: BUDGET_ID, limit: 0 },
  },
  {
    capabilityId: 'finance_currency_list',
    method: 'get',
    path: '/api/finance/currencies',
    valid: {},
    invalid: { limit: 1 },
  },
  {
    capabilityId: 'finance_entity_lookup',
    method: 'post',
    path: '/api/finance/entities/lookup',
    valid: { refs: [{ type: 'account', id: ACCOUNT_ID }] },
    invalid: { refs: [] },
  },
  {
    capabilityId: 'finance_quick_entry_parse',
    method: 'post',
    path: '/api/finance/quick-entry/parse',
    valid: { text: 'gasté 500 en el súper ayer' },
    invalid: { text: 'x' },
  },
  {
    capabilityId: 'finance_merchant_suggest',
    method: 'get',
    path: '/api/finance/merchants/suggest',
    valid: { merchant: 'Uber' },
    invalid: { merchant: 42 },
  },
  {
    capabilityId: 'finance_merchant_get',
    method: 'get',
    path: '/api/finance/merchants/{id}',
    valid: { merchantId: MERCHANT_ID },
    invalid: { merchantId: 'no-es-un-uuid' },
  },
  {
    capabilityId: 'finance_merchant_duplicates',
    method: 'get',
    path: '/api/finance/merchants/{id}/duplicates',
    valid: { merchantId: MERCHANT_ID },
    invalid: { merchantId: 42 },
  },
  {
    capabilityId: 'finance_loan_get',
    method: 'get',
    path: '/api/finance/loans/{id}',
    valid: { loanId: LOAN_ID },
    invalid: { loanId: 'el-prestamo' },
  },
  {
    capabilityId: 'finance_loan_installments',
    method: 'get',
    path: '/api/finance/loans/{id}/installments',
    valid: { loanId: LOAN_ID, limit: 10 },
    invalid: { loanId: LOAN_ID, limit: 0 },
  },
  {
    capabilityId: 'finance_savings_goal_get',
    method: 'get',
    path: '/api/finance/savings-goals/{id}',
    valid: { savingsGoalId: SAVINGS_GOAL_ID },
    invalid: { savingsGoalId: 'no-es-un-uuid' },
  },
  {
    capabilityId: 'finance_savings_goal_allocations',
    method: 'get',
    path: [
      '/api/finance/savings-goals/{id}/allocations',
      '/api/finance/savings-goals/{id}/contributions',
    ],
    valid: { savingsGoalId: SAVINGS_GOAL_ID, limit: 10 },
    invalid: { savingsGoalId: SAVINGS_GOAL_ID, limit: 0 },
  },
  {
    capabilityId: 'finance_subscription_get',
    method: 'get',
    path: '/api/finance/subscriptions/{id}',
    valid: { subscriptionId: SUBSCRIPTION_ID },
    invalid: { subscriptionId: 42 },
  },
  {
    capabilityId: 'finance_subscription_payments',
    method: 'get',
    path: '/api/finance/subscriptions/{id}/payments',
    valid: { subscriptionId: SUBSCRIPTION_ID, limit: 10 },
    invalid: { subscriptionId: SUBSCRIPTION_ID, limit: 0 },
  },
  {
    capabilityId: 'finance_account_delete',
    method: 'delete',
    path: '/api/finance/accounts/{id}',
    valid: { accountId: ACCOUNT_ID },
    invalid: { accountId: 'no-es-un-uuid' },
  },
  {
    capabilityId: 'finance_card_delete',
    method: 'delete',
    path: '/api/finance/cards/{id}',
    valid: { cardId: CARD_ID },
    invalid: { cardId: 3 },
  },
  {
    capabilityId: 'finance_institution_delete',
    method: 'delete',
    path: '/api/finance/institutions/{id}',
    valid: { institutionId: INSTITUTION_UUID },
    invalid: { institutionId: '' },
  },
  {
    capabilityId: 'finance_loan_delete',
    method: 'delete',
    path: '/api/finance/loans/{id}',
    valid: { loanId: LOAN_ID },
    invalid: { loanId: 'el-prestamo' },
  },
  {
    capabilityId: 'finance_transaction_delete',
    method: 'delete',
    path: '/api/finance/transactions/{id}',
    valid: { transactionId: TRANSACTION_ID },
    invalid: { transactionId: 'el-movimiento' },
  },
  {
    capabilityId: 'finance_recycle_bin_list',
    method: 'get',
    path: '/api/finance/recycle-bin',
    valid: { limit: 10 },
    invalid: { limit: 0 },
  },
  {
    capabilityId: 'finance_recycle_bin_restore',
    method: 'post',
    path: [
      '/api/finance/accounts/{id}/restore',
      '/api/finance/cards/{id}/restore',
      '/api/finance/institutions/{id}/restore',
      '/api/finance/loans/{id}/restore',
      '/api/finance/transactions/{id}/restore',
      '/api/finance/categories/{id}/restore',
      '/api/finance/budgets/{id}/restore',
      '/api/finance/savings-goals/{id}/restore',
      '/api/finance/receivables/{id}/restore',
      '/api/finance/reconciliations/{id}/restore',
    ],
    valid: { kind: 'account', id: ACCOUNT_ID },
    invalid: { kind: 'account' },
  },
  {
    capabilityId: 'finance_transaction_reverse',
    method: 'post',
    path: '/api/finance/transactions/{id}/reverse',
    valid: { transactionId: TRANSACTION_ID },
    invalid: { transactionId: 'reviértelo' },
  },
  {
    capabilityId: 'finance_transfer_reverse',
    method: 'post',
    path: '/api/finance/transfers/{id}/reverse',
    valid: { transactionId: TRANSACTION_ID },
    invalid: { transactionId: 42 },
  },
  {
    capabilityId: 'finance_transaction_merge',
    method: 'post',
    path: '/api/finance/transactions/{id}/merge',
    valid: { transactionId: TRANSACTION_ID, intoId: OTHER_TRANSACTION_ID },
    invalid: { transactionId: TRANSACTION_ID },
  },
  {
    capabilityId: 'finance_transaction_unlink',
    method: 'delete',
    path: '/api/finance/transactions/{id}/link',
    valid: { transactionId: TRANSACTION_ID },
    invalid: { transactionId: 'desvincúlalo' },
  },
  {
    capabilityId: 'finance_statement_import_apply',
    method: 'post',
    path: '/api/finance/statement-imports/{id}/apply',
    valid: { importId: STATEMENT_IMPORT_ID },
    invalid: { importId: 'el-estado' },
  },
  {
    capabilityId: 'finance_merchant_merge',
    method: 'post',
    path: '/api/finance/merchants/{id}/merge',
    valid: { merchantId: MERCHANT_ID, targetId: OTHER_MERCHANT_ID },
    invalid: { merchantId: MERCHANT_ID, targetId: MERCHANT_ID },
  },
  {
    capabilityId: 'finance_subscription_cancel',
    method: 'post',
    path: '/api/finance/subscriptions/{id}/cancel',
    valid: { subscriptionId: SUBSCRIPTION_ID },
    invalid: { subscriptionId: 'cancélala' },
  },
  {
    capabilityId: 'finance_receivable_write_off',
    method: 'post',
    path: '/api/finance/receivables/{id}/write-off',
    valid: { receivableId: RECEIVABLE_ID },
    invalid: { receivableId: RECEIVABLE_ID, amount: '0' },
  },
  {
    capabilityId: 'finance_reconciliation_preview',
    method: 'post',
    path: '/api/finance/reconciliations/preview',
    valid: { accountId: ACCOUNT_ID, realBalance: '1200.00' },
    invalid: { accountId: ACCOUNT_ID, cardId: CARD_ID, realBalance: '1200.00' },
  },
  {
    capabilityId: 'finance_reconciliation_apply',
    method: 'post',
    path: '/api/finance/reconciliations',
    valid: {
      accountId: ACCOUNT_ID,
      realBalance: '1200.00',
      adjustments: [{ kind: 'COMISION', amount: '-200.00' }],
    },
    invalid: { accountId: ACCOUNT_ID, cardId: CARD_ID, realBalance: '1200.00' },
  },
  {
    capabilityId: 'finance_statement_import_get',
    method: 'get',
    path: '/api/finance/statement-imports/{id}',
    valid: { importId: STATEMENT_IMPORT_ID },
    invalid: { importId: 'el-estado' },
  },
  {
    capabilityId: 'finance_import_review_list',
    method: 'get',
    path: '/api/finance/imports/review',
    valid: {},
    invalid: { limit: 10 },
  },
  {
    capabilityId: 'finance_reconciliation_status',
    method: 'get',
    path: '/api/finance/reconciliations/status',
    valid: { month: '2026-12' },
    invalid: { month: '12-2026' },
  },
  {
    capabilityId: 'finance_reconciliation_list',
    method: 'get',
    path: '/api/finance/reconciliations',
    valid: { accountId: ACCOUNT_ID },
    invalid: { accountId: ACCOUNT_ID, cardId: CARD_ID },
  },
  {
    capabilityId: 'finance_reconciliation_get',
    method: 'get',
    path: '/api/finance/reconciliations/{id}',
    valid: { reconciliationId: RECONCILIATION_ID },
    invalid: { reconciliationId: 'la-conciliacion' },
  },
  {
    capabilityId: 'finance_integrity_check',
    method: 'get',
    path: '/api/finance/integrity/check',
    valid: { accountId: ACCOUNT_ID },
    invalid: { accountId: ACCOUNT_ID, cardId: CARD_ID },
  },
  {
    capabilityId: 'brand_search',
    method: 'get',
    path: '/api/brands/search',
    valid: { query: 'netflix' },
    invalid: { query: 'a' },
  },
  {
    capabilityId: 'finance_card_statement_import',
    method: 'post',
    path: '/api/finance/cards/{id}/statements/import',
    valid: { cardId: CARD_ID },
    invalid: { cardId: 'no-es-un-uuid' },
  },
  {
    capabilityId: 'finance_account_statement_import',
    method: 'post',
    path: '/api/finance/accounts/{id}/statements/import',
    valid: { accountId: ACCOUNT_ID },
    invalid: { accountId: 'no-es-un-uuid' },
  },
  {
    capabilityId: 'finance_statement_import_line_update',
    method: 'patch',
    path: '/api/finance/statement-imports/{id}/lines/{lineId}',
    valid: {
      importId: STATEMENT_IMPORT_ID,
      lineId: STATEMENT_LINE_ID,
      decision: 'MATCH',
      transactionId: TRANSACTION_ID,
    },
    invalid: {
      importId: STATEMENT_IMPORT_ID,
      lineId: STATEMENT_LINE_ID,
      decision: 'OTRO',
    },
  },
  {
    capabilityId: 'finance_statement_import_discard',
    method: 'delete',
    path: '/api/finance/statement-imports/{id}',
    valid: { importId: STATEMENT_IMPORT_ID },
    invalid: { importId: 'el-estado' },
  },
  {
    capabilityId: 'finance_card_statement_update',
    method: 'patch',
    path: '/api/finance/cards/{id}/statements/{statementId}',
    valid: {
      cardId: CARD_ID,
      statementId: STATEMENT_ID,
      minimumPayment: '200.00',
    },
    invalid: { cardId: CARD_ID, statementId: STATEMENT_ID },
  },
  {
    capabilityId: 'finance_import_review_resolve',
    method: 'post',
    path: '/api/finance/imports/review/{id}/resolve',
    valid: {
      importId: IMPORT_REVIEW_ID,
      action: 'SET_DATE',
      transactionDate: '2026-11-01T12:00:00.000Z',
    },
    invalid: { importId: IMPORT_REVIEW_ID, action: 'SET_DATE' },
  },
  {
    capabilityId: 'finance_reconciliation_delete',
    method: 'delete',
    path: '/api/finance/reconciliations/{id}',
    valid: { reconciliationId: RECONCILIATION_ID },
    invalid: { reconciliationId: 'la-conciliacion' },
  },
  {
    capabilityId: 'finance_integrity_recalculate',
    method: 'post',
    path: '/api/finance/integrity/recalculate',
    valid: { accountId: ACCOUNT_ID },
    invalid: { cardId: CARD_ID },
  },
  {
    capabilityId: 'finance_institution_logo_set',
    method: 'post',
    path: '/api/finance/institutions/{id}/logo',
    valid: { institutionId: INSTITUTION_UUID, domain: 'bhd.com.do' },
    invalid: { institutionId: INSTITUTION_UUID, domain: 'no es un dominio' },
  },
  {
    capabilityId: 'finance_merchant_logo_set',
    method: 'post',
    path: '/api/finance/merchants/{id}/logo',
    valid: { merchantId: MERCHANT_ID, domain: 'netflix.com' },
    invalid: { merchantId: MERCHANT_ID, domain: '' },
  },
  {
    capabilityId: 'finance_merchant_logo_delete',
    method: 'delete',
    path: '/api/finance/merchants/{id}/logo',
    valid: { merchantId: MERCHANT_ID },
    invalid: { merchantId: 'otro' },
  },
  {
    capabilityId: 'finance_subscription_logo_set',
    method: 'post',
    path: '/api/finance/subscriptions/{id}/logo',
    valid: { subscriptionId: SUBSCRIPTION_ID, domain: 'netflix.com' },
    invalid: { subscriptionId: SUBSCRIPTION_ID },
  },
  {
    capabilityId: 'finance_account_create',
    method: 'post',
    path: '/api/finance/accounts',
    valid: {
      name: 'Ahorro',
      type: 'SAVINGS',
      institutionId: INSTITUTION_UUID,
      accountNumberLast4: '1234',
    },
    invalid: { name: 'Ahorro', type: 'OTHER' },
  },
  {
    capabilityId: 'finance_account_update',
    method: 'patch',
    path: '/api/finance/accounts/{id}',
    valid: { accountId: ACCOUNT_ID, name: 'Ahorro' },
    invalid: { accountId: 'no-es-un-uuid' },
  },
  {
    capabilityId: 'finance_card_create',
    method: 'post',
    path: '/api/finance/cards',
    valid: {
      institutionId: INSTITUTION_UUID,
      name: 'Visa',
      type: 'CREDIT',
      lastFour: '4242',
    },
    invalid: {
      institutionId: INSTITUTION_UUID,
      name: 'Visa',
      type: 'CREDIT',
      lastFour: '12',
    },
  },
  {
    capabilityId: 'finance_card_update',
    method: 'patch',
    path: '/api/finance/cards/{id}',
    valid: { cardId: CARD_ID, name: 'Visa Oro' },
    invalid: { cardId: CARD_ID, statementClosingDay: 40 },
  },
  {
    capabilityId: 'finance_card_balance_update',
    method: 'post',
    path: '/api/finance/cards/{id}/balances',
    valid: {
      cardId: CARD_ID,
      currency: 'DOP',
      balance: '1500.00',
      creditLimit: '5000.00',
    },
    invalid: { cardId: CARD_ID, currency: 'DO', balance: '1500.00' },
  },
  {
    capabilityId: 'finance_card_credit_limit_update',
    method: 'post',
    path: '/api/finance/cards/{id}/balances/credit-limit',
    valid: { cardId: CARD_ID, currency: 'DOP', creditLimit: '6000.00' },
    invalid: { cardId: CARD_ID, currency: 'DOP', creditLimit: '1.234' },
  },
  {
    capabilityId: 'finance_category_update',
    method: 'patch',
    path: '/api/finance/categories/{id}',
    valid: { categoryId: CATEGORY_ID, name: 'Comida' },
    invalid: { categoryId: CATEGORY_ID, type: 'TRANSFER' },
  },
  {
    capabilityId: 'finance_institution_create',
    method: 'post',
    path: '/api/finance/institutions',
    valid: { name: 'Banco Nuevo' },
    invalid: { name: 'Banco', type: 'exchange' },
  },
  {
    capabilityId: 'finance_institution_update',
    method: 'patch',
    path: '/api/finance/institutions/{id}',
    valid: { institutionId: INSTITUTION_UUID, name: 'Banco Popular' },
    invalid: { institutionId: INSTITUTION_UUID, sortOrder: 10000 },
  },
  {
    capabilityId: 'finance_merchant_update',
    method: 'patch',
    path: '/api/finance/merchants/{id}',
    valid: { merchantId: MERCHANT_ID, name: 'Súper' },
    invalid: { merchantId: 'no-es-un-uuid' },
  },
  {
    capabilityId: 'finance_merchant_duplicate_restore',
    method: 'delete',
    path: '/api/finance/merchants/{id}/duplicates/{otherId}/dismiss',
    valid: { merchantId: MERCHANT_ID, otherMerchantId: OTHER_MERCHANT_ID },
    invalid: { merchantId: MERCHANT_ID, otherMerchantId: 'otro' },
  },
  {
    capabilityId: 'finance_budget_update',
    method: 'patch',
    path: '/api/finance/budgets/{id}',
    valid: { budgetId: BUDGET_ID, alertThresholdPct: 85 },
    invalid: { budgetId: BUDGET_ID, periodType: 'WEEKLY' },
  },
  {
    capabilityId: 'finance_loan_create',
    method: 'post',
    path: '/api/finance/loans',
    valid: {
      lenderName: 'Banco Uno',
      originalAmount: '1000',
      currentBalance: '900',
      installmentAmount: '100',
      installmentFreq: 'MONTHLY',
      totalInstallments: 10,
      nextDueDate: '2027-01-05',
    },
    invalid: {
      lenderName: 'Banco Uno',
      originalAmount: '1000',
      currentBalance: '2000',
      installmentAmount: '100',
      installmentFreq: 'MONTHLY',
      totalInstallments: 10,
      nextDueDate: '2027-01-05',
    },
  },
  {
    capabilityId: 'finance_loan_update',
    method: 'patch',
    path: '/api/finance/loans/{id}',
    valid: { loanId: LOAN_ID, currentBalance: '70000' },
    invalid: { loanId: LOAN_ID, installmentFreq: 'DAILY' },
  },
  {
    capabilityId: 'finance_receivable_create',
    method: 'post',
    path: '/api/finance/receivables',
    valid: { debtorName: 'Carlos', description: 'Préstamo', amount: '1500' },
    invalid: { debtorName: 'Carlos', description: 'Préstamo', amount: '-5' },
  },
  {
    capabilityId: 'finance_receivable_update',
    method: 'patch',
    path: '/api/finance/receivables/{id}',
    valid: { receivableId: RECEIVABLE_ID, status: 'PAID' },
    invalid: { receivableId: RECEIVABLE_ID, status: 'PERDIDO' },
  },
  {
    capabilityId: 'finance_recurring_create',
    method: 'post',
    path: '/api/finance/recurring',
    valid: {
      merchant: 'Spotify',
      avgAmount: '300',
      frequency: 30,
      nextExpectedDate: '2026-12-20',
    },
    invalid: {
      merchant: 'Spotify',
      avgAmount: '0',
      frequency: 30,
      nextExpectedDate: '2026-12-20',
    },
  },
  {
    capabilityId: 'finance_recurring_update',
    method: 'patch',
    path: '/api/finance/recurring/{id}',
    valid: { patternId: PATTERN_UUID, status: 'CONFIRMED' },
    invalid: { patternId: PATTERN_UUID, status: 'ACTIVO' },
  },
  {
    capabilityId: 'finance_subscription_create',
    method: 'post',
    path: '/api/finance/subscriptions',
    valid: {
      name: 'Netflix',
      amount: '900',
      billingCycle: 'MONTHLY',
      anchorDate: '2026-12-15',
    },
    invalid: {
      name: 'Netflix',
      amount: '900',
      billingCycle: 'DAILY',
      anchorDate: '2026-12-15',
    },
  },
  {
    capabilityId: 'finance_subscription_update',
    method: 'patch',
    path: '/api/finance/subscriptions/{id}',
    valid: { subscriptionId: SUBSCRIPTION_ID, status: 'PAUSED' },
    invalid: { subscriptionId: SUBSCRIPTION_ID, status: 'ARCHIVED' },
  },
  {
    capabilityId: 'finance_transfer_update',
    method: 'patch',
    path: '/api/finance/transfers/{id}',
    valid: { transferId: TRANSACTION_ID, amount: '1500' },
    invalid: { transferId: TRANSACTION_ID, amount: '0' },
  },
  {
    capabilityId: 'finance_card_payment_update',
    method: 'patch',
    path: '/api/finance/card-payments/{id}',
    valid: { paymentId: TRANSACTION_ID, amount: '500' },
    invalid: { paymentId: TRANSACTION_ID, amount: '-1' },
  },
  {
    capabilityId: 'finance_card_payment_confirm',
    method: 'post',
    path: '/api/finance/card-payments/{id}/confirm',
    valid: { transactionId: TRANSACTION_ID },
    invalid: { transactionId: 'no-es-un-uuid' },
  },
  {
    capabilityId: 'finance_card_payment_unconfirm',
    method: 'post',
    path: '/api/finance/card-payments/{id}/unconfirm',
    valid: { transactionId: TRANSACTION_ID },
    invalid: { transactionId: 'no-es-un-uuid' },
  },
  {
    capabilityId: 'finance_card_payment_delete',
    method: 'delete',
    path: '/api/finance/card-payments/{id}',
    valid: { transactionId: TRANSACTION_ID },
    invalid: { transactionId: 'no-es-un-uuid' },
  },
  {
    capabilityId: 'finance_transaction_unconfirm',
    method: 'post',
    path: '/api/finance/transactions/{id}/unconfirm',
    valid: { transactionId: TRANSACTION_ID },
    invalid: { transactionId: 'no-es-un-uuid' },
  },
  {
    capabilityId: 'finance_transaction_not_duplicate',
    method: 'post',
    path: '/api/finance/transactions/{id}/not-duplicate',
    valid: { transactionId: TRANSACTION_ID },
    invalid: { transactionId: 'no-es-un-uuid' },
  },
  {
    capabilityId: 'finance_transfer_confirm',
    method: 'post',
    path: '/api/finance/transfers/{id}/confirm',
    valid: { transactionId: TRANSACTION_ID },
    invalid: { transactionId: 'no-es-un-uuid' },
  },
  {
    capabilityId: 'finance_transfer_unconfirm',
    method: 'post',
    path: '/api/finance/transfers/{id}/unconfirm',
    valid: { transactionId: TRANSACTION_ID },
    invalid: { transactionId: 'no-es-un-uuid' },
  },
  {
    capabilityId: 'finance_transfer_delete',
    method: 'delete',
    path: '/api/finance/transfers/{id}',
    valid: { transactionId: TRANSACTION_ID },
    invalid: { transactionId: 'no-es-un-uuid' },
  },
  {
    capabilityId: 'finance_card_balance_delete',
    method: 'delete',
    path: '/api/finance/cards/{id}/balances/{currency}',
    valid: { cardId: CARD_ID, currency: 'DOP' },
    invalid: { cardId: CARD_ID, currency: 'dólares' },
  },
  {
    capabilityId: 'finance_category_delete',
    method: 'delete',
    path: '/api/finance/categories/{id}',
    valid: { categoryId: CATEGORY_ID },
    invalid: { categoryId: 'no-es-un-uuid' },
  },
  {
    capabilityId: 'finance_budget_delete',
    method: 'delete',
    path: '/api/finance/budgets/{id}',
    valid: { budgetId: BUDGET_ID },
    invalid: { budgetId: 'no-es-un-uuid' },
  },
  {
    capabilityId: 'finance_merchant_delete',
    method: 'delete',
    path: '/api/finance/merchants/{id}',
    valid: { merchantId: MERCHANT_ID },
    invalid: { merchantId: 'no-es-un-uuid' },
  },
  {
    capabilityId: 'finance_receivable_delete',
    method: 'delete',
    path: '/api/finance/receivables/{id}',
    valid: { receivableId: RECEIVABLE_ID },
    invalid: { receivableId: 'no-es-un-uuid' },
  },
  {
    capabilityId: 'finance_receivable_credit_apply',
    method: 'post',
    path: '/api/finance/receivables/{id}/credit',
    valid: {
      receivableId: RECEIVABLE_ID,
      targetReceivableId: OTHER_RECEIVABLE_ID,
      amount: '500',
    },
    invalid: {
      receivableId: RECEIVABLE_ID,
      targetReceivableId: OTHER_RECEIVABLE_ID,
      amount: '0',
    },
  },
  {
    capabilityId: 'finance_savings_goal_delete',
    method: 'delete',
    path: '/api/finance/savings-goals/{id}',
    valid: { savingsGoalId: SAVINGS_GOAL_ID },
    invalid: { savingsGoalId: 'no-es-un-uuid' },
  },
  {
    capabilityId: 'finance_savings_goal_allocation_delete',
    method: 'delete',
    path: [
      '/api/finance/savings-goals/{id}/allocations/{allocationId}',
      '/api/finance/savings-goals/{id}/contributions/{allocationId}',
    ],
    valid: { savingsGoalId: SAVINGS_GOAL_ID, allocationId: ALLOCATION_ID },
    invalid: { savingsGoalId: SAVINGS_GOAL_ID, allocationId: 'no-es-un-uuid' },
  },
];

const REVERSIBLE_CONFIRMATIONS = [
  'finance_transaction_create',
  'finance_transaction_update',
  'finance_transaction_confirm',
  'finance_transfer_create',
  'finance_card_payment_create',
  'finance_category_create',
  'finance_budget_create',
  'finance_savings_goal_create',
  'finance_savings_goal_update',
  'finance_savings_goal_allocate',
  'finance_transaction_link',
  'finance_subscription_pause',
  'finance_subscription_resume',
  'finance_subscription_alert_dismiss',
  'finance_merchant_create',
  'finance_merchant_duplicate_dismiss',
  'finance_card_statement_import',
  'finance_account_statement_import',
  'finance_institution_logo_set',
  'finance_merchant_logo_set',
  'finance_subscription_logo_set',
  'finance_account_create',
  'finance_account_update',
  'finance_card_create',
  'finance_card_update',
  'finance_card_credit_limit_update',
  'finance_category_update',
  'finance_institution_create',
  'finance_institution_update',
  'finance_merchant_update',
  'finance_merchant_duplicate_restore',
  'finance_budget_update',
  'finance_loan_update',
  'finance_receivable_create',
  'finance_receivable_update',
  'finance_recurring_create',
  'finance_recurring_update',
  'finance_subscription_create',
  'finance_subscription_update',
];

/**
 * Acciones reversibles cuyo deshacer no devuelve el estado anterior: el
 * historial las publica sin botón y no declaran inversa (#639). Crear un
 * comercio salió de esta lista con su papelera (#649).
 */
const REVERSIBLE_WITHOUT_UNDO = [
  'finance_subscription_alert_dismiss',
  'finance_transaction_unlink',
  'finance_card_statement_import',
  'finance_account_statement_import',
  'finance_card_statement_update',
];

const IRREVERSIBLE_CAPABILITIES = [
  'finance_loan_pay_installment',
  'finance_loan_prepay',
  'finance_receivable_payment_record',
  'finance_subscription_payment_record',
  'finance_transaction_reverse',
  'finance_transfer_reverse',
  'finance_transaction_merge',
  'finance_statement_import_apply',
  'finance_merchant_merge',
  'finance_subscription_cancel',
  'finance_receivable_write_off',
  'finance_reconciliation_apply',
  'finance_statement_import_discard',
  'finance_import_review_resolve',
  'finance_reconciliation_delete',
  'finance_integrity_recalculate',
  'finance_merchant_logo_delete',
  'finance_card_balance_update',
  'finance_transfer_update',
  'finance_card_payment_update',
  'finance_loan_create',
  'finance_transaction_not_duplicate',
  'finance_card_balance_delete',
  'finance_receivable_credit_apply',
  'finance_savings_goal_allocation_delete',
];

/**
 * Acciones del lote 5 (#641): todas confirman aunque el dueño apague la
 * preferencia, porque son masivas o destructivas.
 */
const ALWAYS_CONFIRMING_REVERSIBLE = [
  'finance_account_delete',
  'finance_card_delete',
  'finance_institution_delete',
  'finance_loan_delete',
  'finance_transaction_delete',
  'finance_recycle_bin_restore',
  'finance_transaction_unlink',
  'finance_statement_import_line_update',
  'finance_card_statement_update',
  'finance_card_payment_confirm',
  'finance_card_payment_unconfirm',
  'finance_card_payment_delete',
  'finance_transfer_confirm',
  'finance_transfer_unconfirm',
  'finance_transfer_delete',
  'finance_transaction_unconfirm',
  'finance_category_delete',
  'finance_budget_delete',
  'finance_merchant_delete',
  'finance_receivable_delete',
  'finance_savings_goal_delete',
];

/** Las que la autoridad declara con vista previa de lo afectado. */
const PREVIEWED_CAPABILITIES = [
  'finance_account_delete',
  'finance_card_delete',
  'finance_institution_delete',
  'finance_loan_delete',
  'finance_transaction_delete',
  'finance_recycle_bin_restore',
  'finance_transaction_reverse',
  'finance_transfer_reverse',
  'finance_transaction_merge',
  'finance_transaction_unlink',
  'finance_statement_import_apply',
  'finance_merchant_merge',
  'finance_subscription_cancel',
  'finance_receivable_write_off',
  'finance_reconciliation_apply',
  'finance_card_payment_confirm',
  'finance_card_payment_unconfirm',
  'finance_card_payment_delete',
  'finance_transfer_confirm',
  'finance_transfer_unconfirm',
  'finance_transfer_delete',
  'finance_transaction_unconfirm',
  'finance_transaction_not_duplicate',
  'finance_category_delete',
  'finance_budget_delete',
  'finance_merchant_delete',
  'finance_receivable_delete',
  'finance_savings_goal_delete',
  'finance_card_balance_delete',
  'finance_receivable_credit_apply',
  'finance_savings_goal_allocation_delete',
];

/** El movimiento doble del arnés, con lo que leen las capacidades. */
function transactionFixture(): Record<string, unknown> {
  return {
    id: TRANSACTION_ID,
    accountId: ACCOUNT_ID,
    accountName: 'Ahorro',
    cardId: null,
    cardName: null,
    type: 'DEBIT',
    amount: '450',
    currency: 'DOP',
    status: 'CONFIRMED',
    merchant: 'Súper',
    description: null,
    notes: null,
    categoryId: CATEGORY_ID,
    transactionDate: '2026-12-05T14:30:00.000Z',
    transferToAccountName: null,
    transferToCardName: null,
    transferGroupId: null,
    planningLink: null,
  };
}

function createFakeFacade() {
  const transaction = transactionFixture();
  const savingsGoal = {
    id: SAVINGS_GOAL_ID,
    userId: USER_ID,
    name: 'Viaje a Japón',
    description: 'Pasajes y hotel',
    targetAmount: '5000.00',
    currentAmount: '1200.00',
    currency: 'DOP',
    targetDate: new Date('2027-06-30T00:00:00.000Z'),
    accountId: ACCOUNT_ID,
    mode: 'EARMARK',
    spendReducesProgress: true,
    isCompleted: false,
  };
  const loan = {
    id: LOAN_ID,
    name: 'Carro',
    lenderName: 'Banco Uno',
    currency: 'DOP',
    originalAmount: '120000.00',
    currentBalance: '75000.00',
    installmentAmount: '8500.00',
    installmentFreq: 'MONTHLY',
    totalInstallments: 24,
    paidInstallments: 5,
    nextDueDate: new Date('2027-01-05T00:00:00.000Z'),
    interestRate: '0.1800',
    accountId: ACCOUNT_ID,
    account: { id: ACCOUNT_ID, name: 'Ahorro' },
    institution: { id: 'inst-1', name: 'Banco Uno' },
  };
  const installment = {
    id: INSTALLMENT_ID,
    loanId: LOAN_ID,
    installmentNo: 6,
    dueDate: new Date('2027-01-05T00:00:00.000Z'),
    amount: '8500.00',
    principal: '7000.00',
    interest: '1500.00',
    insurance: '0.00',
    fees: '0.00',
    lateFee: '0.00',
    paidAmount: '0.00',
    status: 'PENDING',
    paidAt: null,
    transactionId: null,
  };
  const receivable = {
    id: RECEIVABLE_ID,
    debtorName: 'Carlos',
    description: 'Préstamo personal',
    amount: '1500.00',
    paidAmount: '500.00',
    currency: 'DOP',
    dueDate: new Date('2027-01-15T00:00:00.000Z'),
    status: 'PARTIAL',
    creditBalance: '0.00',
    writtenOffAmount: '0.00',
    notes: null,
  };
  const allocation = {
    id: 'allocation-1',
    goalId: SAVINGS_GOAL_ID,
    amount: '300.00',
    contributedAt: new Date('2026-12-09T14:00:00.000Z'),
    accountId: ACCOUNT_ID,
    destinationAccountId: null,
    transactionId: null,
    kind: 'CONTRIBUTION',
    transferGroupId: null,
    notes: null,
  };
  const receivablePayment = {
    id: 'payment-1',
    receivableId: RECEIVABLE_ID,
    amount: '500.00',
    appliedAmount: '500.00',
    excessAmount: '0.00',
    excessHandling: null,
    paidAt: new Date('2026-12-09T14:00:00.000Z'),
    accountId: ACCOUNT_ID,
    transactionId: null,
    notes: null,
  };
  return {
    getBaseCurrency: jest.fn().mockResolvedValue('DOP'),
    listAccounts: jest.fn().mockResolvedValue([
      {
        id: ACCOUNT_ID,
        name: 'Ahorro',
        institutionName: 'Banco Uno',
        type: 'SAVINGS',
        currency: 'DOP',
        balance: '1000.00',
        freeBalance: '1000.00',
        isActive: true,
      },
    ]),
    listCards: jest.fn().mockResolvedValue([]),
    listCategories: jest.fn().mockResolvedValue([
      {
        id: CATEGORY_ID,
        name: 'Súper',
        type: 'EXPENSE',
        parentId: null,
        isSystem: false,
      },
    ]),
    createTransaction: jest.fn().mockResolvedValue(transaction),
    getTransaction: jest.fn().mockResolvedValue(transaction),
    reverseTransaction: jest
      .fn()
      .mockResolvedValue({ ...transaction, status: 'REVERSED' }),
    unconfirmTransaction: jest
      .fn()
      .mockResolvedValue({ ...transaction, status: 'PENDING' }),
    updateTransaction: jest.fn().mockResolvedValue(transaction),
    confirmTransaction: jest.fn().mockResolvedValue(transaction),
    markTransactionNotDuplicate: jest.fn().mockResolvedValue({ success: true }),
    confirmTransfer: jest.fn().mockResolvedValue(undefined),
    unconfirmTransfer: jest.fn().mockResolvedValue(undefined),
    deleteTransaction: jest
      .fn()
      .mockResolvedValue({ success: true, undoId: 'group-1' }),
    reverseTransfer: jest.fn().mockResolvedValue(undefined),
    createTransferTransaction: jest.fn(),
    createCardPayment: jest.fn(),
    adjustBalance: jest.fn(),
    createCategory: jest.fn(),
    deleteCategory: jest.fn(),
    createBudget: jest.fn(),
    deleteBudget: jest.fn(),
    getBudget: jest.fn(),
    listBudgets: jest.fn().mockResolvedValue([]),
    listSavingsGoals: jest.fn().mockResolvedValue([savingsGoal]),
    getSavingsGoal: jest.fn().mockResolvedValue(savingsGoal),
    createSavingsGoal: jest.fn().mockResolvedValue(savingsGoal),
    updateSavingsGoal: jest.fn().mockResolvedValue(savingsGoal),
    deleteSavingsGoal: jest.fn().mockResolvedValue({ success: true }),
    getSavingsGoalContribution: jest.fn().mockResolvedValue(allocation),
    removeSavingsGoalContribution: jest
      .fn()
      .mockResolvedValue({ success: true }),
    recordSavingsGoalContribution: jest.fn().mockResolvedValue(allocation),
    listLoans: jest.fn().mockResolvedValue([loan]),
    getLoan: jest.fn().mockResolvedValue(loan),
    getLoanSchedule: jest.fn().mockResolvedValue([installment]),
    previewLoanPrepayment: jest.fn().mockResolvedValue({
      newBalance: 70000,
      totalInstallments: 10,
      installmentAmount: 8200,
      interestRemaining: 12000,
      newEndDate: new Date('2027-10-05T00:00:00.000Z'),
    }),
    payNextLoanInstallment: jest.fn().mockResolvedValue({
      installmentNo: 6,
      breakdown: {
        lateFee: 0,
        fees: 0,
        insurance: 0,
        interest: 1500,
        principal: 7000,
        applied: 8500,
      },
      paidAmount: 8500,
      status: 'PAID',
      currentBalance: 66500,
    }),
    prepayLoan: jest.fn().mockResolvedValue({
      prepayment: {
        id: 'prepayment-1',
        loanId: LOAN_ID,
        amount: '5000.00',
        penalty: '0.00',
        mode: 'REDUCE_TERM',
        paidAt: new Date('2026-12-09T14:00:00.000Z'),
        transactionId: 'tx-prepayment',
      },
      loan: {
        ...loan,
        currentBalance: '70000.00',
        totalInstallments: 10,
        installmentAmount: '8200.00',
      },
      schedulePreview: [installment],
    }),
    listReceivables: jest.fn().mockResolvedValue([receivable]),
    getReceivable: jest.fn().mockResolvedValue(receivable),
    listReceivablePayments: jest.fn().mockResolvedValue({
      items: [receivablePayment],
      nextCursor: null,
      hasMore: false,
    }),
    recordReceivablePayment: jest.fn().mockResolvedValue(receivablePayment),
    applyReceivableCredit: jest.fn().mockResolvedValue({ success: true }),
    linkTransaction: jest.fn().mockResolvedValue({
      kind: 'LOAN_INSTALLMENT',
      targetId: INSTALLMENT_ID,
      label: 'Cuota 6: Banco Uno',
    }),
    unlinkTransaction: jest.fn().mockResolvedValue({ success: true }),
    listSubscriptionPage: jest.fn().mockResolvedValue({
      items: [
        {
          id: SUBSCRIPTION_ID,
          name: 'Netflix',
          amount: '900.00',
          currency: 'DOP',
          billingCycle: 'MONTHLY',
          billingInterval: 1,
          nextBillingDate: '2026-12-15',
          status: 'ACTIVE',
          trialEndsAt: null,
          category: { name: 'Streaming' },
          paymentMethod: { name: 'Visa Oro' },
          monthlyEquivalent: '900.00',
          annualEquivalent: '10800.00',
          daysUntil: 5,
          lastChargeMismatch: false,
        },
      ],
      nextCursor: null,
      hasMore: false,
    }),
    getSubscription: jest.fn().mockResolvedValue({
      id: SUBSCRIPTION_ID,
      name: 'Netflix',
      amount: '900.00',
      currency: 'DOP',
      nextBillingDate: '2026-12-15',
      status: 'ACTIVE',
    }),
    pauseSubscription: jest.fn().mockResolvedValue({
      id: SUBSCRIPTION_ID,
      name: 'Netflix',
      amount: '900.00',
      currency: 'DOP',
      nextBillingDate: '2026-12-15',
      status: 'PAUSED',
    }),
    resumeSubscription: jest.fn().mockResolvedValue({
      id: SUBSCRIPTION_ID,
      name: 'Netflix',
      amount: '900.00',
      currency: 'DOP',
      nextBillingDate: '2026-12-15',
      status: 'ACTIVE',
    }),
    dismissAllSubscriptionAlerts: jest.fn().mockResolvedValue({ dismissed: 2 }),
    confirmSubscriptionPayment: jest.fn().mockResolvedValue({
      id: 'payment-1',
      amount: '900.00',
      currency: 'DOP',
      paidAt: '2026-12-10T00:00:00.000Z',
    }),
    getSubscriptionsSummary: jest.fn().mockResolvedValue({
      baseCurrency: 'DOP',
      activeCount: 1,
      monthlyCost: '900.00',
      annualCost: '10800.00',
      previousMonthlyCost: '900.00',
      realSpendThisMonth: '900.00',
      realSpendPreviousMonth: '900.00',
      trend: null,
      cancelledAnnualSavings: '0.00',
      pendingDetectedCount: 0,
      byCurrency: [],
    }),
    getSubscriptionsBreakdown: jest
      .fn()
      .mockResolvedValue({ baseCurrency: 'DOP', by: 'category', items: [] }),
    getUpcomingSubscriptions: jest.fn().mockResolvedValue({
      from: '2026-12-10',
      to: '2027-01-09',
      items: [],
    }),
    getUpcomingRecurring: jest.fn().mockResolvedValue([]),
    getSubscriptionAlerts: jest.fn().mockResolvedValue([]),
    listRecurringPatterns: jest
      .fn()
      .mockResolvedValue({ items: [], nextCursor: null, hasMore: false }),
    listMerchantPage: jest.fn().mockResolvedValue({
      items: [
        {
          id: MERCHANT_ID,
          name: 'Súper Nacional',
          categoryId: CATEGORY_ID,
          aliases: [],
          monthSpend: '4500.00',
          monthMovements: 12,
          possibleDuplicates: 1,
        },
      ],
      nextCursor: null,
      hasMore: false,
    }),
    getMerchant: jest.fn().mockResolvedValue({
      id: MERCHANT_ID,
      name: 'Súper Nacional',
    }),
    deleteMerchant: jest.fn().mockResolvedValue({ success: true }),
    deleteCardBalance: jest.fn().mockResolvedValue({ success: true }),
    createMerchant: jest.fn().mockResolvedValue({
      id: MERCHANT_ID,
      name: 'Uber',
      categoryId: null,
      aliases: [],
    }),
    dismissMerchantDuplicate: jest.fn().mockResolvedValue({ dismissed: true }),
    undoDismissMerchantDuplicate: jest
      .fn()
      .mockResolvedValue({ dismissed: false }),
    dismissedMerchantPairs: jest.fn().mockResolvedValue(new Map()),
    getSpendingOverTime: jest.fn().mockResolvedValue({ points: [] }),
    getWeeklySummary: jest.fn().mockResolvedValue({
      weekStart: '2026-12-07',
      weekEnd: '2026-12-13',
      currency: 'DOP',
      expenses: '0.00',
      averageExpenses: '0.00',
      topCategories: [],
      budgetsAtRisk: [],
      upcomingInstallments: [],
      cardDueDates: [],
      pendingEmails: 0,
    }),
    getBalanceSheet: jest.fn().mockResolvedValue({
      asOf: '2026-12-10',
      rateDate: '2026-12-10',
      baseCurrency: 'DOP',
      global: {
        status: 'COMPLETE',
        assets: { accounts: '0.00', cash: '0.00', receivables: '0.00' },
        liabilities: { creditCards: '0.00', loans: '0.00' },
        totalAssets: '0.00',
        totalLiabilities: '0.00',
        netWorth: '0.00',
        byCurrency: [],
        issues: [],
      },
      institutions: [],
      cash: {},
      breakdown: { byCurrency: [], totals: {} },
    }),
    getBankCharges: jest.fn().mockResolvedValue({
      from: '2026-12-01',
      to: '2026-12-31',
      total: '0.00',
      count: 0,
      byMonth: [],
      byInstitution: [],
      byKind: [],
    }),
    listCardStatementPage: jest
      .fn()
      .mockResolvedValue({ items: [], nextCursor: null, hasMore: false }),
    getCardStatement: jest.fn().mockResolvedValue({
      statement: { id: STATEMENT_ID },
      movements: [],
      payments: [],
    }),
    listInstitutions: jest
      .fn()
      .mockResolvedValue({ items: [], nextCursor: null, hasMore: false }),
    listCurrencies: jest.fn().mockResolvedValue(['DOP', 'USD']),
    getRecycleBin: jest.fn().mockResolvedValue({
      archived: [],
      items: [
        {
          type: 'account',
          id: ACCOUNT_ID,
          label: 'Ahorro',
          logoUrl: null,
          deletedAt: '2026-12-08T12:00:00.000Z',
          sizeBytes: 2048,
        },
        {
          type: 'transaction',
          id: TRANSACTION_ID,
          label: 'Súper',
          logoUrl: null,
          deletedAt: '2026-12-08T12:00:00.000Z',
          sizeBytes: 512,
        },
      ],
      nextCursor: null,
      hasMore: false,
    }),
    pendingDeletions: jest
      .fn()
      .mockImplementation(
        (_userId: string, refs: readonly { kind: string; id: string }[]) =>
          Promise.resolve(
            new Map(
              refs.map((ref) => [
                `${ref.kind}:${ref.id}`,
                {
                  type: ref.kind,
                  id: ref.id,
                  deletedAt: '2026-12-08T12:00:00.000Z',
                  sizeBytes: 1024,
                },
              ]),
            ),
          ),
      ),
    describeDeletion: jest
      .fn()
      .mockImplementation(
        (_userId: string, ref: { kind: string; id: string }) =>
          Promise.resolve({
            kind: ref.kind,
            id: ref.id,
            name: 'Ahorro',
            counts: {
              accounts: 0,
              cards: 1,
              loans: 0,
              transactions: 2,
              installments: 0,
            },
            samples: [{ label: 'Súper', detail: 'DOP 450.00 · 2026-12-05' }],
          }),
      ),
    deleteEntity: jest.fn().mockResolvedValue({ success: true }),
    restoreEntity: jest.fn().mockResolvedValue({ success: true }),
    mergeTransaction: jest.fn().mockResolvedValue({ success: true }),
    mergeMerchants: jest.fn().mockResolvedValue({ id: MERCHANT_ID }),
    merchantMergeImpact: jest.fn().mockResolvedValue({
      sourceId: MERCHANT_ID,
      sourceName: 'Súper Nacional',
      targetId: OTHER_MERCHANT_ID,
      targetName: 'Súper Nacional SA',
      movements: 4,
    }),
    cancelSubscription: jest.fn().mockResolvedValue({
      id: SUBSCRIPTION_ID,
      name: 'Netflix',
      amount: '900.00',
      currency: 'DOP',
      nextBillingDate: '2026-12-15',
      status: 'CANCELLED',
    }),
    writeOffReceivable: jest.fn().mockResolvedValue(undefined),
    getStatementImport: jest.fn().mockResolvedValue({
      id: STATEMENT_IMPORT_ID,
      status: 'READY',
      target: { kind: 'CARD', id: CARD_ID, name: 'Visa Oro', currency: 'DOP' },
      lines: [
        {
          id: 'line-1',
          date: '2026-11-05',
          description: 'Súper Nacional',
          amount: '450.00',
          currency: 'DOP',
          decision: 'CREATE',
        },
      ],
      difference: '1200.00',
    }),
    applyStatementImport: jest.fn().mockResolvedValue({
      id: STATEMENT_IMPORT_ID,
      status: 'APPLIED',
      lines: [],
    }),
    previewReconciliation: jest.fn().mockResolvedValue({
      accountId: ACCOUNT_ID,
      cardId: null,
      currency: 'DOP',
      name: 'Ahorro',
      appBalance: '1000.00',
      realBalance: '1200.00',
      difference: '-200.00',
      suggestedAdjustments: [{ kind: 'COMISION', amount: '-200.00' }],
    }),
    createReconciliation: jest.fn().mockResolvedValue({
      id: 'reconciliation-1',
      currency: 'DOP',
      difference: '-200.00',
      adjustments: [
        { id: 'adjustment-1', kind: 'COMISION', amount: '-200.00' },
      ],
    }),
  };
}

type FakeRepository = {
  repository: AiActionsRepository;
  rows: Map<string, StoredAiAction>;
};

/** Repositorio en memoria: guarda las filas y hace las transiciones de estado. */
function createFakeActionsRepository(): FakeRepository {
  const rows = new Map<string, StoredAiAction>();
  let sequence = 0;

  const repository = {
    create(input: Record<string, unknown>) {
      sequence += 1;
      const action = {
        id: `action-${sequence}`,
        originType: (input.originType as string | undefined) ?? 'AGENT',
        originReference: (input.originReference as string | null) ?? null,
        conversationId: (input.conversationId as string | null) ?? null,
        userId: input.userId as string,
        actionType: input.actionType as string,
        targetModule: input.targetModule as string,
        actionVersion: (input.actionVersion as number | undefined) ?? null,
        groupId: (input.groupId as string | null) ?? null,
        payload: input.payload as Record<string, unknown>,
        preview: (input.preview as Record<string, unknown> | undefined) ?? null,
        policy: input.policy as AiActionPolicy,
        policyVersion: input.policyVersion as string,
        argumentDigest: input.argumentDigest as string,
        status: (input.status as StoredAiAction['status']) ?? 'PENDING',
        result: (input.result as Record<string, unknown> | null) ?? null,
        createdAt: new Date(),
        executedAt: null,
        confirmedAt: null,
        cancelledAt: null,
        undoneAt: null,
        undoPayload: null,
      } as unknown as StoredAiAction;
      rows.set(action.id, action);
      return Promise.resolve(action);
    },
    findById(id: string, userId: string) {
      const action = rows.get(id);
      return Promise.resolve(
        action && action.userId === userId ? action : null,
      );
    },
    findClaimedForExecution(input: { id: string; userId: string }) {
      const action = rows.get(input.id);
      return Promise.resolve(
        action && action.userId === input.userId ? action : null,
      );
    },
    claimForExecution(id: string, userId: string) {
      return Promise.resolve(transition({ id, userId, status: 'RUNNING' }));
    },
    updateStatus(
      id: string,
      userId: string,
      status: StoredAiAction['status'],
      result?: Record<string, unknown>,
    ) {
      const action = rows.get(id);
      if (!action || action.userId !== userId) {
        return Promise.resolve({ count: 0 });
      }
      rows.set(id, {
        ...action,
        status,
        result: result ?? null,
      } as unknown as StoredAiAction);
      return Promise.resolve({ count: 1 });
    },
    replacePreview(input: {
      id: string;
      userId: string;
      preview: Record<string, unknown>;
    }) {
      const action = rows.get(input.id);
      if (
        !action ||
        action.userId !== input.userId ||
        action.status !== 'PENDING'
      ) {
        return Promise.resolve(null);
      }
      const refreshed = { ...action, preview: input.preview };
      rows.set(input.id, refreshed as unknown as StoredAiAction);
      return Promise.resolve(refreshed as unknown as StoredAiAction);
    },
    failPending(input: { id: string; userId: string; error: string }) {
      const action = rows.get(input.id);
      if (
        !action ||
        action.userId !== input.userId ||
        action.status !== 'PENDING'
      ) {
        return Promise.resolve(null);
      }
      const failed = {
        ...action,
        status: 'FAILED',
        result: { ok: false, error: input.error },
      } as unknown as StoredAiAction;
      rows.set(input.id, failed);
      return Promise.resolve(failed);
    },
    markUndone(input: {
      id: string;
      userId: string;
      undoPayload: Record<string, unknown>;
    }) {
      const action = rows.get(input.id);
      if (!action || action.userId !== input.userId || action.undoneAt) {
        return Promise.resolve(null);
      }
      const undone = {
        ...action,
        undoneAt: new Date(),
        undoPayload: input.undoPayload,
      } as unknown as StoredAiAction;
      rows.set(input.id, undone);
      return Promise.resolve(undone);
    },
    listForUser(userId: string) {
      return Promise.resolve(
        [...rows.values()].filter((action) => action.userId === userId),
      );
    },
  };

  function transition({
    id,
    userId,
    status,
  }: {
    id: string;
    userId: string;
    status: StoredAiAction['status'];
  }): StoredAiAction | null {
    const action = rows.get(id);
    if (!action || action.userId !== userId || action.status !== 'PENDING') {
      return null;
    }
    const moved = {
      ...action,
      status,
      executedAt: new Date(),
    } as unknown as StoredAiAction;
    rows.set(id, moved);
    return moved;
  }

  return { repository: repository as unknown as AiActionsRepository, rows };
}

type LoteFiveAction = {
  capabilityId: string;
  args: JsonObject;
  prepare?: (facade: ReturnType<typeof createFakeFacade>) => void;
};

/** Una entrada válida por acción del lote 5 y lo que su vista previa lee. */
function loteFiveActions(): readonly LoteFiveAction[] {
  return [
    { capabilityId: 'finance_account_delete', args: { accountId: ACCOUNT_ID } },
    { capabilityId: 'finance_card_delete', args: { cardId: CARD_ID } },
    {
      capabilityId: 'finance_institution_delete',
      args: { institutionId: INSTITUTION_UUID },
    },
    { capabilityId: 'finance_loan_delete', args: { loanId: LOAN_ID } },
    {
      capabilityId: 'finance_transaction_delete',
      args: { transactionId: TRANSACTION_ID },
    },
    {
      capabilityId: 'finance_recycle_bin_restore',
      args: { kind: 'account', id: ACCOUNT_ID },
    },
    {
      capabilityId: 'finance_transaction_reverse',
      args: { transactionId: TRANSACTION_ID },
    },
    {
      capabilityId: 'finance_transfer_reverse',
      args: { transactionId: TRANSACTION_ID },
      prepare: (facade) =>
        facade.getTransaction.mockResolvedValue({
          ...transactionFixture(),
          transferGroupId: 'group-1',
          transferToAccountName: 'Corriente',
        }),
    },
    {
      capabilityId: 'finance_transaction_merge',
      args: { transactionId: TRANSACTION_ID, intoId: OTHER_TRANSACTION_ID },
    },
    {
      capabilityId: 'finance_transaction_unlink',
      args: { transactionId: TRANSACTION_ID },
      prepare: (facade) =>
        facade.getTransaction.mockResolvedValue({
          ...transactionFixture(),
          planningLink: {
            kind: 'LOAN_INSTALLMENT',
            targetId: INSTALLMENT_ID,
            label: 'Cuota 6: Banco Uno',
          },
        }),
    },
    {
      capabilityId: 'finance_statement_import_apply',
      args: { importId: STATEMENT_IMPORT_ID },
    },
    {
      capabilityId: 'finance_merchant_merge',
      args: { merchantId: MERCHANT_ID, targetId: OTHER_MERCHANT_ID },
    },
    {
      capabilityId: 'finance_subscription_cancel',
      args: { subscriptionId: SUBSCRIPTION_ID },
    },
    {
      capabilityId: 'finance_receivable_write_off',
      args: { receivableId: RECEIVABLE_ID },
    },
    {
      capabilityId: 'finance_reconciliation_apply',
      args: {
        accountId: ACCOUNT_ID,
        realBalance: '1200.00',
        adjustments: [{ kind: 'COMISION', amount: '-200.00' }],
      },
    },
    {
      capabilityId: 'finance_card_payment_confirm',
      args: { transactionId: TRANSACTION_ID },
      prepare: (facade) => {
        facade.listCards.mockResolvedValue([
          {
            id: CARD_ID,
            name: 'Visa Oro',
            type: 'CREDIT',
            balances: [
              {
                currency: 'DOP',
                balance: '500.00',
                creditLimit: '5000.00',
                availableCredit: '4500.00',
              },
            ],
          },
        ] as never);
        facade.getTransaction.mockResolvedValue({
          ...transactionFixture(),
          status: 'PENDING',
          transferGroupId: 'group-1',
          transferToCardId: CARD_ID,
          transferToCardName: 'Visa Oro',
          transferToAmount: '450.00',
          transferToCurrency: 'DOP',
        });
      },
    },
    {
      capabilityId: 'finance_card_payment_unconfirm',
      args: { transactionId: TRANSACTION_ID },
      prepare: (facade) => {
        facade.listCards.mockResolvedValue([
          {
            id: CARD_ID,
            name: 'Visa Oro',
            type: 'CREDIT',
            balances: [
              {
                currency: 'DOP',
                balance: '500.00',
                creditLimit: '5000.00',
                availableCredit: '4500.00',
              },
            ],
          },
        ] as never);
        facade.getTransaction.mockResolvedValue({
          ...transactionFixture(),
          status: 'CONFIRMED',
          transferGroupId: 'group-1',
          transferToCardId: CARD_ID,
          transferToCardName: 'Visa Oro',
          transferToAmount: '450.00',
          transferToCurrency: 'DOP',
        });
      },
    },
    {
      capabilityId: 'finance_card_payment_delete',
      args: { transactionId: TRANSACTION_ID },
      prepare: (facade) => {
        facade.listCards.mockResolvedValue([
          {
            id: CARD_ID,
            name: 'Visa Oro',
            type: 'CREDIT',
            balances: [
              {
                currency: 'DOP',
                balance: '500.00',
                creditLimit: '5000.00',
                availableCredit: '4500.00',
              },
            ],
          },
        ] as never);
        facade.getTransaction.mockResolvedValue({
          ...transactionFixture(),
          status: 'CONFIRMED',
          transferGroupId: 'group-1',
          transferToCardId: CARD_ID,
          transferToCardName: 'Visa Oro',
          transferToAmount: '450.00',
          transferToCurrency: 'DOP',
        });
      },
    },
    {
      capabilityId: 'finance_transfer_confirm',
      args: { transactionId: TRANSACTION_ID },
      prepare: (facade) => {
        prepareTwoAccounts(facade);
        facade.getTransaction.mockResolvedValue({
          ...transactionFixture(),
          status: 'PENDING',
          transferGroupId: 'group-1',
          transferToAccountId: OTHER_ACCOUNT_ID,
          transferToAccountName: 'Corriente',
          transferToAmount: '450.00',
          transferToCurrency: 'DOP',
        });
      },
    },
    {
      capabilityId: 'finance_transfer_unconfirm',
      args: { transactionId: TRANSACTION_ID },
      prepare: (facade) => {
        prepareTwoAccounts(facade);
        facade.getTransaction.mockResolvedValue({
          ...transactionFixture(),
          status: 'CONFIRMED',
          transferGroupId: 'group-1',
          transferToAccountId: OTHER_ACCOUNT_ID,
          transferToAccountName: 'Corriente',
          transferToAmount: '450.00',
          transferToCurrency: 'DOP',
        });
      },
    },
    {
      capabilityId: 'finance_transfer_delete',
      args: { transactionId: TRANSACTION_ID },
      prepare: (facade) => {
        prepareTwoAccounts(facade);
        facade.getTransaction.mockResolvedValue({
          ...transactionFixture(),
          status: 'CONFIRMED',
          transferGroupId: 'group-1',
          transferToAccountId: OTHER_ACCOUNT_ID,
          transferToAccountName: 'Corriente',
          transferToAmount: '450.00',
          transferToCurrency: 'DOP',
        });
      },
    },
    {
      capabilityId: 'finance_transaction_unconfirm',
      args: { transactionId: TRANSACTION_ID },
      prepare: (facade) =>
        facade.getTransaction.mockResolvedValue(transactionFixture()),
    },
    {
      capabilityId: 'finance_transaction_not_duplicate',
      args: { transactionId: TRANSACTION_ID },
      prepare: (facade) =>
        facade.getTransaction.mockResolvedValue({
          ...transactionFixture(),
          possibleDuplicateOfId: OTHER_TRANSACTION_ID,
        }),
    },
    {
      capabilityId: 'finance_category_delete',
      args: { categoryId: CATEGORY_ID },
    },
    {
      capabilityId: 'finance_budget_delete',
      args: { budgetId: BUDGET_ID },
    },
    {
      capabilityId: 'finance_merchant_delete',
      args: { merchantId: MERCHANT_ID },
    },
    {
      capabilityId: 'finance_receivable_delete',
      args: { receivableId: RECEIVABLE_ID },
    },
    {
      capabilityId: 'finance_savings_goal_delete',
      args: { savingsGoalId: SAVINGS_GOAL_ID },
    },
    {
      capabilityId: 'finance_card_balance_delete',
      args: { cardId: CARD_ID, currency: 'DOP' },
      prepare: (facade) =>
        facade.listCards.mockResolvedValue([
          {
            id: CARD_ID,
            name: 'Visa Oro',
            type: 'CREDIT',
            balances: [
              {
                currency: 'DOP',
                balance: '500.00',
                creditLimit: '5000.00',
                availableCredit: '4500.00',
              },
            ],
          },
        ] as never),
    },
    {
      capabilityId: 'finance_receivable_credit_apply',
      args: {
        receivableId: RECEIVABLE_ID,
        targetReceivableId: OTHER_RECEIVABLE_ID,
        amount: '500',
      },
      prepare: (facade) =>
        facade.getReceivable.mockImplementation((_userId: string, id: string) =>
          Promise.resolve(
            id === RECEIVABLE_ID
              ? {
                  id: RECEIVABLE_ID,
                  debtorName: 'Carlos',
                  amount: '1500.00',
                  paidAmount: '500.00',
                  currency: 'DOP',
                  dueDate: '2027-01-15',
                  status: 'PARTIAL',
                  creditBalance: '500.00',
                  writtenOffAmount: '0.00',
                  notes: null,
                }
              : {
                  id: OTHER_RECEIVABLE_ID,
                  debtorName: 'Ana',
                  amount: '1500.00',
                  paidAmount: '500.00',
                  currency: 'DOP',
                  dueDate: '2027-01-15',
                  status: 'PARTIAL',
                  creditBalance: '0.00',
                  writtenOffAmount: '0.00',
                  notes: null,
                },
          ),
        ),
    },
    {
      capabilityId: 'finance_savings_goal_allocation_delete',
      args: {
        savingsGoalId: SAVINGS_GOAL_ID,
        allocationId: ALLOCATION_ID,
      },
      prepare: (facade) =>
        facade.getSavingsGoalContribution.mockResolvedValue({
          id: ALLOCATION_ID,
          goalId: SAVINGS_GOAL_ID,
          amount: '300.00',
          contributedAt: new Date('2026-12-09T14:00:00.000Z'),
          accountId: ACCOUNT_ID,
          destinationAccountId: null,
          transactionId: null,
          kind: 'CONTRIBUTION',
          transferGroupId: null,
          notes: null,
        }),
    },
  ];
}

function prepareTwoAccounts(facade: ReturnType<typeof createFakeFacade>) {
  facade.listAccounts.mockResolvedValue([
    {
      id: ACCOUNT_ID,
      name: 'Ahorro',
      institutionName: 'Banco Uno',
      type: 'SAVINGS',
      currency: 'DOP',
      balance: '1000.00',
      freeBalance: '1000.00',
      isActive: true,
    },
    {
      id: OTHER_ACCOUNT_ID,
      name: 'Corriente',
      institutionName: 'Banco Uno',
      type: 'CHECKING',
      currency: 'DOP',
      balance: '200.00',
      freeBalance: '200.00',
      isActive: true,
    },
  ] as never);
}

function createHarness({
  confirmBeforeActions = true,
}: { confirmBeforeActions?: boolean } = {}) {
  const facade = createFakeFacade();
  const { repository, rows } = createFakeActionsRepository();
  const registry = new AiCapabilityRegistry(repository);
  const provider = new FinanceAiCapabilities(
    { getAnalyticsSummary: jest.fn() } as never,
    {
      userModule: { findFirst: jest.fn().mockResolvedValue({ id: 'um-1' }) },
      user: { findUnique: jest.fn().mockResolvedValue({ timezone: 'UTC' }) },
    } as never,
    { lookup: jest.fn() } as never,
    facade as never,
  );
  registry.register(provider);
  const users = {
    findById: jest.fn().mockResolvedValue({
      preferences: { ai: { confirmBeforeActions } },
      locale: 'es-DO',
      timezone: 'UTC',
    }),
  };

  return {
    registry,
    facade,
    rows,
    policy: new AiActionPolicyService(),
    actions: new AiActionsService(
      repository,
      new AiActionPolicyService(),
      registry,
      { get: () => 3 } as never,
      { forActions: jest.fn().mockResolvedValue(new Map()) } as never,
      users as never,
    ),
    definition: (capabilityId: string): AiCapabilityDefinition => {
      const definition = provider
        .describe()
        .find((candidate) => candidate.id === capabilityId);
      if (!definition) {
        throw new Error(`Finance no declara ${capabilityId}`);
      }
      return definition;
    },
    descriptor: (capabilityId: string): AiCapabilityDescriptor => {
      const descriptor = registry
        .discover('finance')
        .find((candidate) => candidate.id === capabilityId);
      if (!descriptor) {
        throw new Error(`Finance no publica ${capabilityId}`);
      }
      return descriptor;
    },
  };
}

type Harness = ReturnType<typeof createHarness>;

/** El código con el que el registro rechaza una entrada inválida. */
function invalidArgumentsCode({
  harness,
  capabilityId,
  invalid,
}: {
  harness: Harness;
  capabilityId: string;
  invalid: JsonObject;
}): string {
  try {
    harness.registry.validateInput(capabilityId, invalid);
    return 'ACCEPTED';
  } catch (error) {
    return (error as { code?: string }).code ?? 'UNKNOWN';
  }
}

/**
 * Una acción pendiente guardada con el payload inválido, como la que dejó una
 * versión anterior del esquema: la confirmación REST tiene que rechazarla con
 * el mismo motivo que el agente.
 */
function storePendingAction(
  harness: Harness,
  pending: { capabilityId: string; moduleSlug: string; payload: JsonObject },
): StoredAiAction {
  const action = {
    id: `stored-${pending.capabilityId}`,
    originType: 'AGENT_CONVERSATION',
    originReference: 'conversation-1',
    conversationId: 'conversation-1',
    userId: USER_ID,
    actionType: pending.capabilityId,
    targetModule: pending.moduleSlug,
    actionVersion: 1,
    groupId: null,
    payload: pending.payload,
    policy: 'CONFIRM_REQUIRED',
    policyVersion: AI_ACTION_POLICY_VERSION,
    argumentDigest: aiActionArgumentDigest(pending.payload),
    status: 'PENDING',
    result: null,
    createdAt: new Date(),
    executedAt: null,
    confirmedAt: null,
    cancelledAt: null,
    undoneAt: null,
    undoPayload: null,
  } as unknown as StoredAiAction;
  harness.rows.set(action.id, action);
  return action;
}

describe('paridad de las capacidades de Finanzas entre el agente y la API', () => {
  it('publica cada capacidad nueva con la ruta REST que ya existe', () => {
    const spec = JSON.parse(
      readFileSync(join(process.cwd(), 'swagger-spec.json'), 'utf8'),
    ) as { paths: Record<string, Record<string, unknown>> };

    for (const parity of PARITY) {
      const paths =
        typeof parity.path === 'string' ? [parity.path] : parity.path;
      for (const path of paths) {
        expect({
          path,
          hasMethod: Boolean(spec.paths[path]?.[parity.method]),
        }).toEqual({ path, hasMethod: true });
      }
    }
  });

  it('publica en OpenAPI el número de cuenta opcional para inversión y billeteras digitales', () => {
    const spec = JSON.parse(
      readFileSync(join(process.cwd(), 'swagger-spec.json'), 'utf8'),
    ) as {
      components?: {
        schemas?: Record<
          string,
          { properties?: Record<string, Record<string, unknown>> }
        >;
      };
    };

    for (const schemaName of ['CreateAccountDto', 'UpdateAccountDto']) {
      const properties = spec.components?.schemas?.[schemaName]?.properties;
      for (const field of ['accountNumber', 'accountNumberLast4']) {
        const property = properties?.[field];
        expect(property).toMatchObject({ nullable: true });
        expect(String(property?.description)).toContain('INVESTMENT');
        expect(String(property?.description)).toContain('digital_wallet');
        expect(String(property?.description)).toContain('CHECKING and SAVINGS');
      }
    }
  });

  it('declara título, reversibilidad y nivel de confirmación en cada capacidad', () => {
    const harness = createHarness();

    for (const parity of PARITY) {
      const descriptor = harness.descriptor(parity.capabilityId);
      expect(descriptor.title).toBeTruthy();
      if (descriptor.effect === 'READ') {
        expect(descriptor.reversibility).toBeUndefined();
        continue;
      }
      if (IRREVERSIBLE_CAPABILITIES.includes(parity.capabilityId)) {
        expect(descriptor).toMatchObject({
          reversibility: 'IRREVERSIBLE',
          confirmation: 'ALWAYS',
          undoable: false,
        });
        continue;
      }
      expect(descriptor).toMatchObject({
        reversibility: 'REVERSIBLE',
        confirmation: REVERSIBLE_CONFIRMATIONS.includes(parity.capabilityId)
          ? 'USER_PREFERENCE'
          : 'ALWAYS',
        undoable: !REVERSIBLE_WITHOUT_UNDO.includes(parity.capabilityId),
      });
    }
  });

  it('las lecturas nuevas no crean acciones pendientes ni piden confirmación', async () => {
    const harness = createHarness({ confirmBeforeActions: false });
    const readIds = [
      'finance_account_get',
      'finance_account_history',
      'finance_card_get',
      'finance_card_history',
      'finance_budget_get',
      'finance_budget_transactions',
      'finance_currency_list',
      'finance_entity_lookup',
      'finance_quick_entry_parse',
      'finance_merchant_suggest',
      'finance_merchant_get',
      'finance_merchant_duplicates',
      'finance_loan_get',
      'finance_loan_installments',
      'finance_savings_goal_get',
      'finance_savings_goal_allocations',
      'finance_subscription_get',
      'finance_subscription_payments',
    ];

    for (const capabilityId of readIds) {
      const descriptor = harness.descriptor(capabilityId);
      expect({
        capabilityId,
        effect: descriptor.effect,
        hasPolicy: Boolean(descriptor.actionPolicy),
        hasConfirmation: Boolean(descriptor.confirmation),
      }).toEqual({
        capabilityId,
        effect: 'READ',
        hasPolicy: false,
        hasConfirmation: false,
      });
    }

    const executed = await harness.registry.execute(
      CONTEXT,
      'finance_currency_list',
      {},
    );
    expect(executed).toEqual({ currencies: ['DOP', 'USD'] });
    expect(harness.rows.size).toBe(0);
  });

  it('resuelve la confirmación con la preferencia y con el origen correo', () => {
    const harness = createHarness();

    for (const capabilityId of REVERSIBLE_CONFIRMATIONS) {
      const capability = harness.descriptor(capabilityId);
      expect({
        capabilityId,
        asked: harness.policy.decide({
          capability,
          confirmBeforeActions: true,
        }),
      }).toEqual({ capabilityId, asked: 'CONFIRM_REQUIRED' });
      expect({
        capabilityId,
        alone: harness.policy.decide({
          capability,
          confirmBeforeActions: false,
        }),
      }).toEqual({ capabilityId, alone: 'AUTO_ALLOWED' });
      expect({
        capabilityId,
        fromEmail: harness.policy.decide({
          capability,
          confirmBeforeActions: false,
          emailDerived: true,
        }),
      }).toEqual({ capabilityId, fromEmail: 'CONFIRM_REQUIRED' });
    }

    // Ajustar el saldo mueve dinero y siempre confirma, aunque el dueño apague
    // la confirmación de acciones (#618).
    expect(
      harness.policy.decide({
        capability: harness.descriptor('finance_balance_adjust'),
        confirmBeforeActions: false,
      }),
    ).toBe('CONFIRM_REQUIRED');

    // Lo irreversible confirma siempre, también venga de un correo o de una
    // preferencia apagada (#618 y #625).
    for (const capabilityId of IRREVERSIBLE_CAPABILITIES) {
      const capability = harness.descriptor(capabilityId);
      expect({
        capabilityId,
        asked: harness.policy.decide({
          capability,
          confirmBeforeActions: true,
        }),
      }).toEqual({ capabilityId, asked: 'CONFIRM_REQUIRED' });
      expect({
        capabilityId,
        alone: harness.policy.decide({
          capability,
          confirmBeforeActions: false,
        }),
      }).toEqual({ capabilityId, alone: 'CONFIRM_REQUIRED' });
      expect({
        capabilityId,
        fromEmail: harness.policy.decide({
          capability,
          confirmBeforeActions: false,
          emailDerived: true,
        }),
      }).toEqual({ capabilityId, fromEmail: 'CONFIRM_REQUIRED' });
    }
  });

  it('rechaza la misma entrada inválida por el agente y por la confirmación REST', async () => {
    const harness = createHarness();

    for (const parity of PARITY) {
      const capability = harness.descriptor(parity.capabilityId);
      expect(() =>
        harness.registry.validateInput(parity.capabilityId, parity.valid),
      ).not.toThrow();
      expect(
        invalidArgumentsCode({
          harness,
          capabilityId: parity.capabilityId,
          invalid: parity.invalid,
        }),
      ).toBe('CAPABILITY_INVALID_ARGUMENTS');

      // Una lectura no crea acciones: la ruta REST valida con su DTO y el
      // agente con el mismo esquema, sin pasar por la confirmación.
      if (capability.effect === 'READ') {
        continue;
      }

      const proposal = await harness.actions.propose({
        ctx: CONTEXT,
        capability,
        rawArguments: parity.invalid,
        origin: {
          type: 'AGENT_CONVERSATION',
          reference: 'conversation-1:invocation-1:call-1',
          conversationId: 'conversation-1',
        },
      });
      expect({
        capabilityId: parity.capabilityId,
        outcome: proposal.outcome,
        error: proposal.action.result,
      }).toEqual({
        capabilityId: parity.capabilityId,
        outcome: 'FAILED',
        error: { ok: false, error: 'CAPABILITY_INVALID_ARGUMENTS' },
      });

      const pending = storePendingAction(harness, {
        capabilityId: parity.capabilityId,
        moduleSlug: capability.moduleSlug,
        payload: parity.invalid,
      });
      const confirmed = await harness.actions.confirm(USER_ID, pending.id);
      expect({
        capabilityId: parity.capabilityId,
        confirmed: confirmed.action.result,
      }).toEqual({
        capabilityId: parity.capabilityId,
        confirmed: proposal.action.result,
      });
    }
  });

  it('deja pendientes las acciones reversibles del lote 5 con la preferencia apagada', () => {
    const harness = createHarness({ confirmBeforeActions: false });

    for (const capabilityId of ALWAYS_CONFIRMING_REVERSIBLE) {
      expect({
        capabilityId,
        decision: harness.policy.decide({
          capability: harness.descriptor(capabilityId),
          confirmBeforeActions: false,
        }),
      }).toEqual({ capabilityId, decision: 'CONFIRM_REQUIRED' });
    }
  });

  it('calcula la vista previa de cada acción del lote 5 al proponerla', async () => {
    const harness = createHarness({ confirmBeforeActions: false });

    expect(loteFiveActions().map((entry) => entry.capabilityId)).toEqual(
      PREVIEWED_CAPABILITIES,
    );
    for (const entry of loteFiveActions()) {
      entry.prepare?.(harness.facade);
      const capability = harness.descriptor(entry.capabilityId);
      const proposal = await harness.actions.propose({
        ctx: CONTEXT,
        capability,
        rawArguments: entry.args,
        origin: {
          type: 'AGENT_CONVERSATION',
          reference: 'conversation-1:invocation-1:call-1',
          conversationId: 'conversation-1',
        },
      });

      expect({
        capabilityId: entry.capabilityId,
        outcome: proposal.outcome,
      }).toEqual({
        capabilityId: entry.capabilityId,
        outcome: 'PENDING_CONFIRMATION',
      });
      const preview = proposal.action.preview as {
        summary: string;
        total: number;
        examples: readonly unknown[];
        warnings: readonly string[];
      };
      expect({
        capabilityId: entry.capabilityId,
        hasSummary: preview.summary.trim().length > 0,
        boundedExamples: preview.examples.length <= 10,
        total: preview.total >= 0,
      }).toEqual({
        capabilityId: entry.capabilityId,
        hasSummary: true,
        boundedExamples: true,
        total: true,
      });
      if (IRREVERSIBLE_CAPABILITIES.includes(entry.capabilityId)) {
        expect({
          capabilityId: entry.capabilityId,
          warnsIrreversible: preview.warnings.some((warning) =>
            warning.includes('no se puede deshacer'),
          ),
        }).toEqual({
          capabilityId: entry.capabilityId,
          warnsIrreversible: true,
        });
      }
    }
  });

  it('no aplica un borrado si lo afectado cambió desde que se propuso', async () => {
    const harness = createHarness();
    const capability = harness.descriptor('finance_account_delete');
    const proposal = await harness.actions.propose({
      ctx: CONTEXT,
      capability,
      rawArguments: { accountId: ACCOUNT_ID },
      origin: {
        type: 'AGENT_CONVERSATION',
        reference: 'conversation-1:invocation-1:call-1',
        conversationId: 'conversation-1',
      },
    });
    expect(proposal.outcome).toBe('PENDING_CONFIRMATION');
    expect(proposal.action.preview).toMatchObject({ total: 4 });

    harness.facade.describeDeletion.mockResolvedValue({
      kind: 'account',
      id: ACCOUNT_ID,
      name: 'Ahorro',
      counts: {
        accounts: 0,
        cards: 1,
        loans: 0,
        transactions: 5,
        installments: 0,
      },
      samples: [],
    });
    const confirmed = await harness.actions.confirm(
      USER_ID,
      proposal.action.id,
    );

    expect(confirmed.outcome).toBe('PREVIEW_CHANGED');
    expect(confirmed.action.status).toBe('PENDING');
    expect(confirmed.action.preview).toMatchObject({ total: 7 });
    expect(harness.facade.deleteEntity).not.toHaveBeenCalled();
  });

  it('no aplica un borrado de transferencia si los saldos cambiaron', async () => {
    const harness = createHarness();
    harness.facade.getTransaction.mockResolvedValue({
      ...transactionFixture(),
      status: 'CONFIRMED',
      transferGroupId: 'group-1',
      transferToAccountId: OTHER_ACCOUNT_ID,
      transferToAccountName: 'Corriente',
      transferToAmount: '450.00',
      transferToCurrency: 'DOP',
    });
    const capability = harness.descriptor('finance_transfer_delete');
    const proposal = await harness.actions.propose({
      ctx: CONTEXT,
      capability,
      rawArguments: { transactionId: TRANSACTION_ID },
      origin: {
        type: 'AGENT_CONVERSATION',
        reference: 'conversation-1:invocation-1:call-1',
        conversationId: 'conversation-1',
      },
    });
    expect(proposal.outcome).toBe('PENDING_CONFIRMATION');
    expect(proposal.action.preview).toMatchObject({ total: 2 });

    harness.facade.listAccounts.mockResolvedValue([
      {
        id: ACCOUNT_ID,
        name: 'Ahorro',
        institutionName: 'Banco Uno',
        type: 'SAVINGS',
        currency: 'DOP',
        balance: '999.00',
        freeBalance: '999.00',
        isActive: true,
      },
    ] as never);
    const confirmed = await harness.actions.confirm(
      USER_ID,
      proposal.action.id,
    );
    expect(confirmed.outcome).toBe('PREVIEW_CHANGED');
    expect(confirmed.action.status).toBe('PENDING');
    expect(harness.facade.deleteTransaction).not.toHaveBeenCalled();
  });

  it('borra la cuenta confirmada y la restaura al deshacer', async () => {
    const harness = createHarness({ confirmBeforeActions: false });
    const capability = harness.descriptor('finance_account_delete');
    const proposal = await harness.actions.propose({
      ctx: CONTEXT,
      capability,
      rawArguments: { accountId: ACCOUNT_ID },
      origin: {
        type: 'AGENT_CONVERSATION',
        reference: 'conversation-1:invocation-1:call-1',
        conversationId: 'conversation-1',
      },
    });
    expect(proposal.outcome).toBe('PENDING_CONFIRMATION');
    expect(harness.facade.deleteEntity).not.toHaveBeenCalled();

    const confirmed = await harness.actions.confirm(
      USER_ID,
      proposal.action.id,
    );
    expect(confirmed.outcome).toBe('EXECUTED');
    expect(harness.facade.deleteEntity).toHaveBeenCalledWith(USER_ID, {
      kind: 'account',
      id: ACCOUNT_ID,
    });

    const undone = await harness.actions.undo(USER_ID, proposal.action.id);
    expect(undone.outcome).toBe('UNDONE');
    expect(harness.facade.restoreEntity).toHaveBeenCalledWith(USER_ID, {
      kind: 'account',
      id: ACCOUNT_ID,
    });
  });

  it('no declara ninguna capacidad que vacíe los datos o resetee el correo', () => {
    const harness = createHarness();
    const declared = [
      ...harness.registry.discover(),
      ...new AiKnowledgeAiCapabilities({} as never, {} as never, {} as never)
        .describe()
        .map((definition) => definition.id),
    ];

    expect(
      declared.filter((capability) =>
        /(wipe|reset)/.test(
          typeof capability === 'string' ? capability : capability.id,
        ),
      ),
    ).toEqual([]);
    expect(declared).toContain('ai_knowledge_delete');
    return expect(
      harness.registry.execute(CONTEXT, 'finance_data_wipe', {}),
    ).rejects.toMatchObject({ code: 'CAPABILITY_NOT_FOUND' });
  });

  it('marca en el historial una acción irreversible como no deshacible', async () => {
    const harness = createHarness({ confirmBeforeActions: false });
    const capability = harness.descriptor('finance_transaction_reverse');
    const proposal = await harness.actions.propose({
      ctx: CONTEXT,
      capability,
      rawArguments: { transactionId: TRANSACTION_ID },
      origin: {
        type: 'AGENT_CONVERSATION',
        reference: 'conversation-1:invocation-1:call-1',
        conversationId: 'conversation-1',
      },
    });
    await harness.actions.confirm(USER_ID, proposal.action.id);

    const undoError: unknown = await harness.actions
      .undo(USER_ID, proposal.action.id)
      .catch((error: unknown) => error);
    expect(
      (undoError as { getResponse(): unknown }).getResponse(),
    ).toMatchObject({ reason: 'UNDO_IRREVERSIBLE' });
  });

  it('propone, confirma y deshace un gasto sin borrar el original', async () => {
    const harness = createHarness();
    const capability = harness.descriptor('finance_transaction_create');

    const proposal = await harness.actions.propose({
      ctx: CONTEXT,
      capability,
      rawArguments: {
        type: 'DEBIT',
        amount: '450',
        accountId: ACCOUNT_ID,
        merchant: 'Súper',
        categoryId: CATEGORY_ID,
      },
      origin: {
        type: 'AGENT_CONVERSATION',
        reference: 'conversation-1:invocation-1:call-1',
        conversationId: 'conversation-1',
      },
    });
    expect(proposal.outcome).toBe('PENDING_CONFIRMATION');
    expect(harness.facade.createTransaction).not.toHaveBeenCalled();

    const confirmed = await harness.actions.confirm(
      USER_ID,
      proposal.action.id,
    );
    expect(confirmed.outcome).toBe('EXECUTED');
    expect(harness.facade.createTransaction).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({ accountId: ACCOUNT_ID, amount: 450 }),
      'AI',
    );

    const undone = await harness.actions.undo(USER_ID, proposal.action.id);
    expect(undone.outcome).toBe('UNDONE');
    expect(harness.facade.reverseTransaction).toHaveBeenCalledWith(
      USER_ID,
      TRANSACTION_ID,
    );
    // El original se conserva: deshacer reversa, nunca borra.
    expect(harness.facade.deleteTransaction).not.toHaveBeenCalled();
  });

  it('paga la próxima cuota solo con confirmación y sin deshacer', async () => {
    const harness = createHarness({ confirmBeforeActions: false });
    const capability = harness.descriptor('finance_loan_pay_installment');

    const proposal = await harness.actions.propose({
      ctx: CONTEXT,
      capability,
      rawArguments: { loanId: LOAN_ID },
      origin: {
        type: 'AGENT_CONVERSATION',
        reference: 'conversation-1:invocation-1:call-1',
        conversationId: 'conversation-1',
      },
    });
    expect(proposal.outcome).toBe('PENDING_CONFIRMATION');
    expect(harness.facade.payNextLoanInstallment).not.toHaveBeenCalled();

    const confirmed = await harness.actions.confirm(
      USER_ID,
      proposal.action.id,
    );
    expect(confirmed.outcome).toBe('EXECUTED');
    expect(harness.facade.payNextLoanInstallment).toHaveBeenCalledWith(
      USER_ID,
      LOAN_ID,
      {},
    );

    const undoError: unknown = await harness.actions
      .undo(USER_ID, proposal.action.id)
      .catch((error: unknown) => error);
    expect(
      (undoError as { getResponse(): unknown }).getResponse(),
    ).toMatchObject({ reason: 'UNDO_IRREVERSIBLE' });
  });

  it('aparta dinero en una meta y lo deshace eliminando la asignación', async () => {
    const harness = createHarness({ confirmBeforeActions: false });
    const capability = harness.descriptor('finance_savings_goal_allocate');

    const proposal = await harness.actions.propose({
      ctx: CONTEXT,
      capability,
      rawArguments: {
        savingsGoalId: SAVINGS_GOAL_ID,
        amount: '300',
      },
      origin: {
        type: 'AGENT_CONVERSATION',
        reference: 'conversation-1:invocation-1:call-1',
        conversationId: 'conversation-1',
      },
    });
    expect(proposal.outcome).toBe('EXECUTED');
    expect(harness.facade.recordSavingsGoalContribution).toHaveBeenCalled();

    const undone = await harness.actions.undo(USER_ID, proposal.action.id);
    expect(undone.outcome).toBe('UNDONE');
    expect(harness.facade.removeSavingsGoalContribution).toHaveBeenCalledWith(
      USER_ID,
      SAVINGS_GOAL_ID,
      'allocation-1',
    );
  });

  it('une un movimiento con una cuota y lo desune al deshacer', async () => {
    const harness = createHarness({ confirmBeforeActions: false });
    const capability = harness.descriptor('finance_transaction_link');
    harness.facade.getTransaction.mockResolvedValueOnce({
      id: TRANSACTION_ID,
      accountId: ACCOUNT_ID,
      type: 'DEBIT',
      status: 'CONFIRMED',
      transferGroupId: null,
      planningLink: null,
    });

    const proposal = await harness.actions.propose({
      ctx: CONTEXT,
      capability,
      rawArguments: {
        transactionId: TRANSACTION_ID,
        kind: 'LOAN_INSTALLMENT',
        loanId: LOAN_ID,
        installmentId: INSTALLMENT_ID,
      },
      origin: {
        type: 'AGENT_CONVERSATION',
        reference: 'conversation-1:invocation-1:call-1',
        conversationId: 'conversation-1',
      },
    });
    expect(proposal.outcome).toBe('EXECUTED');
    expect(harness.facade.linkTransaction).toHaveBeenCalledWith(
      USER_ID,
      TRANSACTION_ID,
      {
        kind: 'LOAN_INSTALLMENT',
        loanId: LOAN_ID,
        installmentId: INSTALLMENT_ID,
      },
    );

    harness.facade.getTransaction.mockResolvedValue({
      id: TRANSACTION_ID,
      status: 'CONFIRMED',
      planningLink: {
        kind: 'LOAN_INSTALLMENT',
        targetId: INSTALLMENT_ID,
        label: 'Cuota 6: Banco Uno',
      },
    });
    const undone = await harness.actions.undo(USER_ID, proposal.action.id);
    expect(undone.outcome).toBe('UNDONE');
    expect(harness.facade.unlinkTransaction).toHaveBeenCalledWith(
      USER_ID,
      TRANSACTION_ID,
    );
  });

  it('pausa una suscripción y la reanuda al deshacer', async () => {
    const harness = createHarness({ confirmBeforeActions: false });
    const capability = harness.descriptor('finance_subscription_pause');

    const proposal = await harness.actions.propose({
      ctx: CONTEXT,
      capability,
      rawArguments: { subscriptionId: SUBSCRIPTION_ID },
      origin: {
        type: 'AGENT_CONVERSATION',
        reference: 'conversation-1:invocation-1:call-1',
        conversationId: 'conversation-1',
      },
    });
    expect(proposal.outcome).toBe('EXECUTED');
    expect(harness.facade.pauseSubscription).toHaveBeenCalledWith(
      USER_ID,
      SUBSCRIPTION_ID,
    );

    harness.facade.getSubscription.mockResolvedValue({
      id: SUBSCRIPTION_ID,
      status: 'PAUSED',
    });
    const undone = await harness.actions.undo(USER_ID, proposal.action.id);
    expect(undone.outcome).toBe('UNDONE');
    expect(harness.facade.resumeSubscription).toHaveBeenCalledWith(
      USER_ID,
      SUBSCRIPTION_ID,
    );
  });

  it('descarta un duplicado de comercio y lo revierte con el DELETE de la ruta', async () => {
    const harness = createHarness({ confirmBeforeActions: false });
    const capability = harness.descriptor('finance_merchant_duplicate_dismiss');

    const proposal = await harness.actions.propose({
      ctx: CONTEXT,
      capability,
      rawArguments: {
        merchantId: MERCHANT_ID,
        otherMerchantId: OTHER_MERCHANT_ID,
      },
      origin: {
        type: 'AGENT_CONVERSATION',
        reference: 'conversation-1:invocation-1:call-1',
        conversationId: 'conversation-1',
      },
    });
    expect(proposal.outcome).toBe('EXECUTED');
    expect(harness.facade.dismissMerchantDuplicate).toHaveBeenCalledWith(
      USER_ID,
      MERCHANT_ID,
      OTHER_MERCHANT_ID,
    );

    harness.facade.dismissedMerchantPairs.mockResolvedValue(
      new Map([[MERCHANT_ID, new Set([OTHER_MERCHANT_ID])]]),
    );
    const undone = await harness.actions.undo(USER_ID, proposal.action.id);
    expect(undone.outcome).toBe('UNDONE');
    expect(harness.facade.undoDismissMerchantDuplicate).toHaveBeenCalledWith(
      USER_ID,
      MERCHANT_ID,
      OTHER_MERCHANT_ID,
    );
  });

  it('registra el pago de una suscripción solo con confirmación y sin deshacer', async () => {
    const harness = createHarness({ confirmBeforeActions: false });
    const capability = harness.descriptor(
      'finance_subscription_payment_record',
    );

    const proposal = await harness.actions.propose({
      ctx: CONTEXT,
      capability,
      rawArguments: { subscriptionId: SUBSCRIPTION_ID },
      origin: {
        type: 'AGENT_CONVERSATION',
        reference: 'conversation-1:invocation-1:call-1',
        conversationId: 'conversation-1',
      },
    });
    expect(proposal.outcome).toBe('PENDING_CONFIRMATION');
    expect(harness.facade.confirmSubscriptionPayment).not.toHaveBeenCalled();

    const confirmed = await harness.actions.confirm(
      USER_ID,
      proposal.action.id,
    );
    expect(confirmed.outcome).toBe('EXECUTED');
    expect(harness.facade.confirmSubscriptionPayment).toHaveBeenCalledWith(
      USER_ID,
      SUBSCRIPTION_ID,
      {},
    );

    const undoError: unknown = await harness.actions
      .undo(USER_ID, proposal.action.id)
      .catch((error: unknown) => error);
    expect(
      (undoError as { getResponse(): unknown }).getResponse(),
    ).toMatchObject({ reason: 'UNDO_IRREVERSIBLE' });
  });

  it('descartar alertas no deja botón de deshacer en el historial', async () => {
    const harness = createHarness({ confirmBeforeActions: false });
    const capability = harness.descriptor('finance_subscription_alert_dismiss');

    const proposal = await harness.actions.propose({
      ctx: CONTEXT,
      capability,
      rawArguments: {},
      origin: {
        type: 'AGENT_CONVERSATION',
        reference: 'conversation-1:invocation-1:call-1',
        conversationId: 'conversation-1',
      },
    });
    expect(proposal.outcome).toBe('EXECUTED');
    expect(harness.facade.dismissAllSubscriptionAlerts).toHaveBeenCalledWith(
      USER_ID,
    );
    expect(
      harness.descriptor('finance_subscription_alert_dismiss'),
    ).toMatchObject({
      reversibility: 'REVERSIBLE',
      undoable: false,
      confirmation: 'USER_PREFERENCE',
    });
  });
});
