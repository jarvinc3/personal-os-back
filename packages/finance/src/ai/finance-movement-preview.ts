import type { AiActionPreviewExample } from '@personal-os/contracts';
import type { FinanceFacade } from '../finance.facade';
import { cardPaymentDelta, signedAmount } from '../shared/domain/ledger-rules';
import { normalizeCurrencyCode, toMoney } from '../shared/domain/money';
import type { FinTransactionTypeValue } from '../shared/domain/transaction-status';
import { previewDay, previewMoney } from './finance-ai-preview';

type TransactionView = Awaited<ReturnType<FinanceFacade['getTransaction']>>;
type AccountView = Awaited<ReturnType<FinanceFacade['listAccounts']>>[number];
type CardView = Awaited<ReturnType<FinanceFacade['listCards']>>[number];
type BudgetView = Awaited<ReturnType<FinanceFacade['listBudgets']>>[number];

export type PreviewLines = {
  examples: AiActionPreviewExample[];
  parts: string[];
};

type Books = { accounts: readonly AccountView[]; cards: readonly CardView[] };

/** El texto legible de un movimiento: comercio, descripción o genérico. */
export function movementLabel(transaction: TransactionView): string {
  return (
    transaction.merchant?.trim() ||
    transaction.description?.trim() ||
    'el movimiento'
  );
}

export function movementExample(
  transaction: TransactionView,
): AiActionPreviewExample {
  return {
    label: movementLabel(transaction),
    detail: `${previewMoney(transaction.amount, transaction.currency)} · ${previewDay(transaction.transactionDate)}`,
  };
}

/** Las dos patas de una transferencia o de un pago de tarjeta, con su fecha. */
export function groupMovementExamples(
  transaction: TransactionView,
): AiActionPreviewExample[] {
  const sourceName =
    transaction.accountName ?? transaction.cardName ?? 'Origen';
  const destinationName =
    transaction.transferToAccountName ??
    transaction.transferToCardName ??
    'Destino';
  const destinationCurrency =
    transaction.transferToCurrency ?? transaction.currency;
  const destinationAmount = transaction.transferToAmount ?? transaction.amount;
  return [
    {
      label: sourceName,
      detail: `${previewMoney(transaction.amount, transaction.currency)} · ${previewDay(transaction.transactionDate)} · ${transaction.status}`,
    },
    {
      label: destinationName,
      detail: `${previewMoney(destinationAmount, destinationCurrency)} · ${previewDay(transaction.transactionDate)}`,
    },
  ];
}

async function loadBooks({
  facade,
  userId,
}: {
  facade: FinanceFacade;
  userId: string;
}): Promise<Books> {
  const [accounts, cards] = await Promise.all([
    facade.listAccounts(userId),
    facade.listCards(userId),
  ]);
  return { accounts, cards };
}

function findAccount(
  books: Books,
  id?: string | null,
  name?: string | null,
): AccountView | null {
  if (id) {
    const found = books.accounts.find((account) => account.id === id);
    if (found) {
      return found;
    }
  }
  if (name) {
    return (
      books.accounts.find((account) => account.name === name) ??
      books.accounts.find((account) => account.name === name.trim()) ??
      null
    );
  }
  return null;
}

function findCard(
  books: Books,
  id?: string | null,
  name?: string | null,
): CardView | null {
  if (id) {
    const found = books.cards.find((card) => card.id === id);
    if (found) {
      return found;
    }
  }
  if (name) {
    return (
      books.cards.find((card) => card.name === name) ??
      books.cards.find((card) => card.name === name.trim()) ??
      null
    );
  }
  return null;
}

function cardBalance(
  card: CardView,
  currency: string,
): { currency: string; balance: string } {
  const normalized = normalizeCurrencyCode(currency);
  const row = card.balances.find(
    (balance) => normalizeCurrencyCode(balance.currency) === normalized,
  );
  return {
    currency: normalized,
    balance: row?.balance ?? '0.00',
  };
}

function balanceLine({
  label,
  currency,
  before,
  delta,
}: {
  label: string;
  currency: string;
  before: string;
  delta: number;
}): { example: AiActionPreviewExample; part: string } {
  const after = toMoney(before).plus(delta).toFixed(2);
  return {
    example: {
      label: `${label} (saldo)`,
      detail: `${previewMoney(before, currency)} → ${previewMoney(after, currency)}`,
    },
    part: `${label} ${previewMoney(before, currency)} → ${previewMoney(after, currency)}`,
  };
}

function accountLine({
  account,
  currency,
  delta,
}: {
  account: AccountView;
  currency: string;
  delta: number;
}): { example: AiActionPreviewExample; part: string } {
  return balanceLine({
    label: account.name,
    currency,
    before: account.balance,
    delta,
  });
}

function cardLine({
  card,
  currency,
  delta,
}: {
  card: CardView;
  currency: string;
  delta: number;
}): { example: AiActionPreviewExample; part: string } {
  const current = cardBalance(card, currency);
  return balanceLine({
    label: card.name,
    currency: current.currency,
    before: current.balance,
    delta,
  });
}

/**
 * Lo que las dos patas de una transferencia o pago mueven: la cuenta/caja de
 * origen resta y la cuenta/tarjeta de destino suma. `direction` es 1 al
 * confirmar y -1 al devolver a pendiente o borrar una operación confirmada.
 */
export async function groupBalanceLines({
  facade,
  userId,
  transaction,
  direction,
}: {
  facade: FinanceFacade;
  userId: string;
  transaction: TransactionView;
  direction: number;
}): Promise<PreviewLines> {
  const books = await loadBooks({ facade, userId });
  const examples: AiActionPreviewExample[] = [];
  const parts: string[] = [];
  const add = (line: { example: AiActionPreviewExample; part: string }) => {
    examples.push(line.example);
    parts.push(line.part);
  };

  const sourceCurrency = transaction.ledgerCurrency ?? transaction.currency;
  const sourceAmount = Number(transaction.ledgerAmount ?? transaction.amount);
  const sourceCard = transaction.cardId
    ? findCard(books, transaction.cardId, transaction.cardName)
    : null;
  if (sourceCard && (sourceCard.type !== 'DEBIT' || !sourceCard.accountId)) {
    add(
      cardLine({
        card: sourceCard,
        currency: sourceCurrency,
        delta: -Math.abs(sourceAmount) * direction,
      }),
    );
  } else {
    const sourceAccount =
      (sourceCard?.accountId
        ? findAccount(books, sourceCard.accountId)
        : null) ??
      findAccount(books, transaction.accountId, transaction.accountName);
    if (sourceAccount) {
      add(
        accountLine({
          account: sourceAccount,
          currency: sourceCurrency,
          delta: -Math.abs(sourceAmount) * direction,
        }),
      );
    }
  }

  const destinationCurrency =
    transaction.transferToCurrency ?? transaction.currency;
  const destinationAmount = Number(
    transaction.transferToAmount ?? transaction.amount,
  );
  const destinationCard =
    transaction.transferToCardId || transaction.transferToCardName
      ? findCard(
          books,
          transaction.transferToCardId,
          transaction.transferToCardName,
        )
      : null;
  if (destinationCard) {
    add(
      cardLine({
        card: destinationCard,
        currency: destinationCurrency,
        delta: Math.abs(destinationAmount) * direction,
      }),
    );
  } else {
    const destinationAccount = findAccount(
      books,
      transaction.transferToAccountId,
      transaction.transferToAccountName,
    );
    if (destinationAccount) {
      add(
        accountLine({
          account: destinationAccount,
          currency: destinationCurrency,
          delta: Math.abs(destinationAmount) * direction,
        }),
      );
    }
  }
  return { examples, parts };
}

/**
 * El saldo que mueve un movimiento suelto. `direction` -1 revierte su efecto
 * confirmado y 1 lo aplica; 0 no cambia nada.
 */
export async function singleBalanceLines({
  facade,
  userId,
  transaction,
  direction,
}: {
  facade: FinanceFacade;
  userId: string;
  transaction: TransactionView;
  direction: number;
}): Promise<PreviewLines> {
  const books = await loadBooks({ facade, userId });
  const amount = Number(transaction.ledgerAmount ?? transaction.amount);
  const currency = transaction.ledgerCurrency ?? transaction.currency;
  const baseDelta =
    transaction.type === 'CARD_PAYMENT'
      ? cardPaymentDelta(amount, Boolean(transaction.cardId))
      : signedAmount(transaction.type as FinTransactionTypeValue, amount);
  const delta = baseDelta * direction;
  const card = transaction.cardId
    ? findCard(books, transaction.cardId, transaction.cardName)
    : null;
  if (card && (card.type !== 'DEBIT' || !card.accountId)) {
    const line = cardLine({ card, currency, delta });
    return { examples: [line.example], parts: [line.part] };
  }
  const account =
    (card?.accountId ? findAccount(books, card.accountId) : null) ??
    findAccount(books, transaction.accountId, transaction.accountName);
  if (!account) {
    return { examples: [], parts: [] };
  }
  const line = accountLine({ account, currency, delta });
  return { examples: [line.example], parts: [line.part] };
}

function dayText(value: unknown): string | null {
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === 'string' && value.length >= 10) {
    return value.slice(0, 10);
  }
  return null;
}

function inBudgetPeriod(budget: BudgetView, day: string): boolean {
  const start = dayText(budget.periodStart);
  const end = dayText(budget.periodEnd);
  return Boolean(start && end && start <= day && day <= end);
}

type BudgetWithCategories = BudgetView & {
  categoryId?: string | null;
  category?: { name?: string } | null;
  categories?: readonly {
    id?: string;
    categoryId?: string;
    name?: string;
  }[];
  includeChildren?: boolean;
};

function budgetCategoryIds(budget: BudgetWithCategories): Set<string> {
  const ids = new Set<string>();
  if (budget.categoryId) {
    ids.add(budget.categoryId);
  }
  for (const entry of budget.categories ?? []) {
    const id = entry.id ?? entry.categoryId;
    if (id) {
      ids.add(id);
    }
  }
  return ids;
}

function budgetName(budget: BudgetWithCategories): string {
  return (
    budget.category?.name ??
    budget.categories?.[0]?.name ??
    budget.name ??
    'Presupuesto'
  );
}

function budgetMatchesCategory({
  budget,
  categoryId,
  categoriesById,
}: {
  budget: BudgetWithCategories;
  categoryId: string;
  categoriesById: ReadonlyMap<string, { parentId: string | null }>;
}): boolean {
  const ids = budgetCategoryIds(budget);
  if (ids.has(categoryId)) {
    return true;
  }
  if (!budget.includeChildren) {
    return false;
  }
  let current = categoriesById.get(categoryId)?.parentId ?? null;
  for (let depth = 0; current && depth < 10; depth += 1) {
    if (ids.has(current)) {
      return true;
    }
    current = categoriesById.get(current)?.parentId ?? null;
  }
  return false;
}

/** El avance de los presupuestos que el movimiento confirmado cambia. */
export async function budgetProgressLines({
  facade,
  userId,
  transaction,
  direction,
}: {
  facade: FinanceFacade;
  userId: string;
  transaction: TransactionView;
  direction: number;
}): Promise<PreviewLines> {
  if (transaction.type !== 'DEBIT' || !transaction.categoryId) {
    return { examples: [], parts: [] };
  }
  const amountBase = Number(
    transaction.amountBaseCurrency ?? transaction.amount,
  );
  if (!Number.isFinite(amountBase) || amountBase === 0) {
    return { examples: [], parts: [] };
  }
  const [budgets, categories, baseCurrency] = await Promise.all([
    facade.listBudgets(userId),
    facade.listCategories(userId),
    facade.getBaseCurrency(userId),
  ]);
  const categoriesById = new Map(
    categories.map((category) => [
      category.id,
      { parentId: category.parentId },
    ]),
  );
  const day = previewDay(transaction.transactionDate);
  const examples: AiActionPreviewExample[] = [];
  const parts: string[] = [];
  for (const rawBudget of budgets) {
    const budget = rawBudget;
    if (!inBudgetPeriod(rawBudget, day)) {
      continue;
    }
    if (
      !budgetMatchesCategory({
        budget,
        categoryId: transaction.categoryId,
        categoriesById,
      })
    ) {
      continue;
    }
    const before = toMoney(budget.amountSpent);
    const afterRaw = before.plus(toMoney(amountBase).times(direction));
    const after = afterRaw.isNegative() ? toMoney(0) : afterRaw;
    const name = budgetName(budget);
    const beforeText = before.toFixed(2);
    const afterText = after.toFixed(2);
    examples.push({
      label: `Presupuesto ${name}`,
      detail: `Gastado ${previewMoney(beforeText, baseCurrency)} → ${previewMoney(afterText, baseCurrency)}`,
    });
    parts.push(
      `el presupuesto ${name} pasa de ${previewMoney(beforeText, baseCurrency)} a ${previewMoney(afterText, baseCurrency)}`,
    );
  }
  return { examples, parts };
}

/** El nombre legible de un presupuesto o categoría para una vista previa. */
export function categoryLabel(
  category: { name: string } | undefined,
  fallback = 'la categoría',
): string {
  return category?.name?.trim() || fallback;
}
