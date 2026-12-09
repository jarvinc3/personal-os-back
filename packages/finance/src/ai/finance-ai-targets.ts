import { NotFoundException } from '@nestjs/common';
import {
  AiCapabilityError,
  type AiActionUndoInput,
  type AiDomainErrorCode,
} from '@personal-os/contracts';
import type { FinanceFacade } from '../finance.facade';

/** Una cuenta propia con su saldo actual, o el rechazo de una ajena. */
export type OwnedAccount = Awaited<
  ReturnType<FinanceFacade['listAccounts']>
>[number];

/** Una tarjeta propia con sus saldos por moneda. */
export type OwnedCard = Awaited<ReturnType<FinanceFacade['listCards']>>[number];

/**
 * El 404 del dominio se publica con el código de la capacidad, para que el
 * cliente sepa qué no encontró sin leer el mensaje.
 */
export async function withDomainNotFound<T>({
  code,
  run,
}: {
  code: AiDomainErrorCode;
  run: () => Promise<T>;
}): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof NotFoundException) {
      throw new AiCapabilityError(code, `Not found: ${code}`, { code });
    }
    throw error;
  }
}

/** Un id ajeno o inexistente nunca llega al caso de uso: responde no encontrado. */
export async function requireOwnedAccount({
  facade,
  userId,
  accountId,
}: {
  facade: FinanceFacade;
  userId: string;
  accountId: string;
}): Promise<OwnedAccount> {
  const accounts = await facade.listAccounts(userId);
  const account = accounts.find((candidate) => candidate.id === accountId);
  if (!account) {
    throw notFound('ACCOUNT_OR_CARD_NOT_FOUND', { accountId });
  }
  return account;
}

export async function requireOwnedCard({
  facade,
  userId,
  cardId,
}: {
  facade: FinanceFacade;
  userId: string;
  cardId: string;
}): Promise<OwnedCard> {
  const cards = await facade.listCards(userId);
  const card = cards.find((candidate) => candidate.id === cardId);
  if (!card) {
    throw notFound('ACCOUNT_OR_CARD_NOT_FOUND', { cardId });
  }
  return card;
}

export async function requireOwnedTransaction({
  facade,
  userId,
  transactionId,
}: {
  facade: FinanceFacade;
  userId: string;
  transactionId: string;
}): Promise<Awaited<ReturnType<FinanceFacade['getTransaction']>>> {
  return withDomainNotFound({
    code: 'TRANSACTION_NOT_FOUND',
    run: () => facade.getTransaction(userId, transactionId),
  });
}

export async function requireOwnedSavingsGoal({
  facade,
  userId,
  savingsGoalId,
}: {
  facade: FinanceFacade;
  userId: string;
  savingsGoalId: string;
}): Promise<Awaited<ReturnType<FinanceFacade['getSavingsGoal']>>> {
  return withDomainNotFound({
    code: 'SAVINGS_GOAL_NOT_FOUND',
    run: () => facade.getSavingsGoal(userId, savingsGoalId),
  });
}

/** La misma lectura, sin lanzar: `null` cuando la meta no existe. */
export async function findSavingsGoal({
  facade,
  userId,
  savingsGoalId,
}: {
  facade: FinanceFacade;
  userId: string;
  savingsGoalId: string;
}): Promise<Awaited<ReturnType<FinanceFacade['getSavingsGoal']>> | null> {
  return facade
    .getSavingsGoal(userId, savingsGoalId)
    .catch((error: unknown) => {
      if (error instanceof NotFoundException) {
        return null;
      }
      throw error;
    });
}

export async function requireOwnedLoan({
  facade,
  userId,
  loanId,
}: {
  facade: FinanceFacade;
  userId: string;
  loanId: string;
}): Promise<Awaited<ReturnType<FinanceFacade['getLoan']>>> {
  return withDomainNotFound({
    code: 'LOAN_NOT_FOUND',
    run: () => facade.getLoan(userId, loanId),
  });
}

export async function requireOwnedReceivable({
  facade,
  userId,
  receivableId,
}: {
  facade: FinanceFacade;
  userId: string;
  receivableId: string;
}): Promise<Awaited<ReturnType<FinanceFacade['getReceivable']>>> {
  return withDomainNotFound({
    code: 'RECEIVABLE_NOT_FOUND',
    run: () => facade.getReceivable(userId, receivableId),
  });
}

export async function requireOwnedSubscription({
  facade,
  userId,
  subscriptionId,
}: {
  facade: FinanceFacade;
  userId: string;
  subscriptionId: string;
}): Promise<Awaited<ReturnType<FinanceFacade['getSubscription']>>> {
  return withDomainNotFound({
    code: 'SUBSCRIPTION_NOT_FOUND',
    run: () => facade.getSubscription(userId, subscriptionId),
  });
}

/** La misma lectura, sin lanzar: `null` cuando la suscripción no existe. */
export async function findSubscription({
  facade,
  userId,
  subscriptionId,
}: {
  facade: FinanceFacade;
  userId: string;
  subscriptionId: string;
}): Promise<Awaited<ReturnType<FinanceFacade['getSubscription']>> | null> {
  return facade
    .getSubscription(userId, subscriptionId)
    .catch((error: unknown) => {
      if (error instanceof NotFoundException) {
        return null;
      }
      throw error;
    });
}

export async function requireOwnedMerchant({
  facade,
  userId,
  merchantId,
}: {
  facade: FinanceFacade;
  userId: string;
  merchantId: string;
}): Promise<Awaited<ReturnType<FinanceFacade['getMerchant']>>> {
  return withDomainNotFound({
    code: 'MERCHANT_NOT_FOUND',
    run: () => facade.getMerchant(userId, merchantId),
  });
}

/** La misma lectura, sin lanzar: `null` cuando el movimiento no es del usuario. */
export async function findTransaction({
  facade,
  userId,
  transactionId,
}: {
  facade: FinanceFacade;
  userId: string;
  transactionId: string;
}): Promise<Awaited<ReturnType<FinanceFacade['getTransaction']>> | null> {
  return facade
    .getTransaction(userId, transactionId)
    .catch((error: unknown) => {
      if (error instanceof NotFoundException) {
        return null;
      }
      throw error;
    });
}

/** Una categoría propia o del sistema; una ajena responde no encontrada. */
export async function requireOwnedCategory({
  facade,
  userId,
  categoryId,
}: {
  facade: FinanceFacade;
  userId: string;
  categoryId: string;
}): Promise<Awaited<ReturnType<FinanceFacade['listCategories']>>[number]> {
  const categories = await facade.listCategories(userId);
  const category = categories.find((candidate) => candidate.id === categoryId);
  if (!category) {
    throw notFound('CATEGORY_NOT_FOUND', { categoryId });
  }
  return category;
}

export function notFound(
  code: AiDomainErrorCode,
  details: Readonly<Record<string, unknown>>,
): AiCapabilityError {
  return new AiCapabilityError(code, `Not found: ${code}`, details);
}

/**
 * El movimiento que tocó la acción aplicada. Las acciones que crean el
 * movimiento no lo traen en el payload: lo dejó su resultado.
 */
export function appliedTransactionId({
  payload,
  appliedResult,
}: AiActionUndoInput): string {
  const transactionId = appliedResult?.transactionId ?? payload.transactionId;
  if (typeof transactionId === 'string' && transactionId) {
    return transactionId;
  }
  throw new AiCapabilityError(
    'CAPABILITY_INVALID_ARGUMENTS',
    'The stored action has no transactionId',
    {},
  );
}
