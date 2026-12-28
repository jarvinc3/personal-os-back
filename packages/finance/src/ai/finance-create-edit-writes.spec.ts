import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { NotFoundException } from '@nestjs/common';
import type {
  AiAction as StoredAiAction,
  AiActionPolicy,
} from '@personal-os/database';
import type {
  AiCapabilityDefinition,
  AiExecutionContext,
  JsonObject,
} from '@personal-os/contracts';
import {
  AiActionPolicyService,
  AiActionsRepository,
  AiActionsService,
  AiCapabilityRegistry,
} from '@personal-os/intelligence';
import { FinanceAiCapabilities } from './finance-ai-capabilities';
import {
  ACCOUNT_ID,
  BUDGET_ID,
  CARD_ID,
  CATEGORY_ID,
  INSTITUTION_UUID,
  LOAN_ID,
  MERCHANT_ID,
  OTHER_ACCOUNT_ID,
  OTHER_MERCHANT_ID,
  PATTERN_UUID,
  RECEIVABLE_ID,
  SUBSCRIPTION_ID,
  TRANSACTION_ID,
  UNKNOWN_ID,
  asFacade,
  createFakeFacade,
  type FakeFacade,
  fakeAccount,
  fakeBudgetView,
  fakeCardDetail,
  fakeCardPaymentOperation,
  fakeInstitution,
  fakeTransferOperation,
} from './finance-ai-spec-helpers';
import { CreateAccountDto } from '../catalog/presentation/dto/create-account.dto';
import { UpdateAccountDto } from '../catalog/presentation/dto/update-account.dto';
import { CreateCardDto } from '../catalog/presentation/dto/create-card.dto';
import { UpdateCardDto } from '../catalog/presentation/dto/update-card.dto';
import { UpdateCardBalanceDto } from '../catalog/presentation/dto/update-card-balance.dto';
import { UpdateCardCreditLimitDto } from '../catalog/presentation/dto/update-card-credit-limit.dto';
import { UpdateCategoryDto } from '../catalog/presentation/dto/update-category.dto';
import { CreateInstitutionDto } from '../catalog/presentation/dto/create-institution.dto';
import { UpdateInstitutionDto } from '../catalog/presentation/dto/update-institution.dto';
import { UpdateMerchantDto } from '../merchants/presentation/dto/update-merchant.dto';
import { UpdateBudgetDto } from '../planning/presentation/dto/update-budget.dto';
import { CreateLoanDto } from '../planning/presentation/dto/create-loan.dto';
import { UpdateLoanDto } from '../planning/presentation/dto/update-loan.dto';
import { CreateReceivableDto } from '../planning/presentation/dto/create-receivable.dto';
import { UpdateReceivableDto } from '../planning/presentation/dto/update-receivable.dto';
import { CreateRecurringDto } from '../recurring/presentation/dto/create-recurring.dto';
import { UpdateRecurringDto } from '../recurring/presentation/dto/update-recurring.dto';
import { CreateSubscriptionDto } from '../subscriptions/presentation/dto/create-subscription.dto';
import { UpdateSubscriptionDto } from '../subscriptions/presentation/dto/update-subscription.dto';
import { UpdateTransferDto } from '../ledger/presentation/dto/create-transfer.dto';
import { UpdateCardPaymentDto } from '../ledger/presentation/dto/create-card-payment.dto';

const USER_ID = 'user-1';
const CONTEXT: AiExecutionContext = {
  userId: USER_ID,
  invocationId: 'invocation-1',
  correlationId: 'conversation-1',
};
const ORIGIN = {
  type: 'AGENT_CONVERSATION' as const,
  reference: 'conversation-1:invocation-1:call-1',
  conversationId: 'conversation-1',
};

const REVERSIBLE_ACTIONS = [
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
] as const;

const IRREVERSIBLE_ACTIONS = [
  'finance_card_balance_update',
  'finance_loan_create',
  'finance_transfer_update',
  'finance_card_payment_update',
] as const;

const ALL_ACTIONS = [...REVERSIBLE_ACTIONS, ...IRREVERSIBLE_ACTIONS];

/** Argumentos válidos para proponer cada herramienta de la tanda 2. */
function validArguments(): Record<string, JsonObject> {
  return {
    finance_account_create: {
      name: 'Ahorro',
      type: 'SAVINGS',
      institutionId: INSTITUTION_UUID,
      accountNumberLast4: '1234',
    },
    finance_account_update: { accountId: ACCOUNT_ID, name: 'Ahorro viaje' },
    finance_card_create: {
      institutionId: INSTITUTION_UUID,
      name: 'Visa Oro',
      type: 'CREDIT',
      lastFour: '4242',
    },
    finance_card_update: { cardId: CARD_ID, paymentDueDay: 20 },
    finance_card_balance_update: {
      cardId: CARD_ID,
      currency: 'DOP',
      balance: '1500.00',
      creditLimit: '5000.00',
    },
    finance_card_credit_limit_update: {
      cardId: CARD_ID,
      currency: 'DOP',
      creditLimit: '6000.00',
    },
    finance_category_update: { categoryId: CATEGORY_ID, name: 'Comida' },
    finance_institution_create: {
      name: 'Banco Nuevo',
      domain: 'banco.com.do',
    },
    finance_institution_update: {
      institutionId: INSTITUTION_UUID,
      shortName: 'BU',
    },
    finance_merchant_update: { merchantId: MERCHANT_ID, name: 'Súper Uno' },
    finance_merchant_duplicate_restore: {
      merchantId: MERCHANT_ID,
      otherMerchantId: OTHER_MERCHANT_ID,
    },
    finance_budget_update: {
      budgetId: BUDGET_ID,
      alertThresholdPct: 90,
    },
    finance_loan_create: {
      lenderName: 'Banco Uno',
      originalAmount: '1000.00',
      currentBalance: '900.00',
      installmentAmount: '100.00',
      installmentFreq: 'MONTHLY',
      totalInstallments: 10,
      nextDueDate: '2027-01-05',
      disbursementAccountId: ACCOUNT_ID,
    },
    finance_loan_update: { loanId: LOAN_ID, currentBalance: '70000.00' },
    finance_receivable_create: {
      debtorName: 'Carlos',
      description: 'Préstamo personal',
      amount: '1500.00',
    },
    finance_receivable_update: {
      receivableId: RECEIVABLE_ID,
      amount: '2000.00',
    },
    finance_recurring_create: {
      merchant: 'Spotify',
      avgAmount: '300.00',
      frequency: 30,
      nextExpectedDate: '2026-12-20',
    },
    finance_recurring_update: {
      patternId: PATTERN_UUID,
      status: 'CONFIRMED',
    },
    finance_subscription_create: {
      name: 'Netflix',
      amount: '900.00',
      billingCycle: 'MONTHLY',
      anchorDate: '2026-12-15',
    },
    finance_subscription_update: {
      subscriptionId: SUBSCRIPTION_ID,
      amount: '1000.00',
    },
    finance_transfer_update: {
      transferId: TRANSACTION_ID,
      amount: '1500.00',
    },
    finance_card_payment_update: {
      paymentId: TRANSACTION_ID,
      amount: '500.00',
    },
  };
}

type FakeRepository = {
  repository: AiActionsRepository;
  rows: Map<string, StoredAiAction>;
};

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
        executedAt: new Date(),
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
      confirmedAt: new Date(),
    } as unknown as StoredAiAction;
    rows.set(id, moved);
    return moved;
  }

  return { repository: repository as unknown as AiActionsRepository, rows };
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
    asFacade(facade),
  );
  registry.register(provider);

  const actions = new AiActionsService(
    repository,
    new AiActionPolicyService(),
    registry,
    { get: () => 3 } as never,
    { forActions: jest.fn().mockResolvedValue(new Map()) } as never,
    {
      findById: jest.fn().mockResolvedValue({
        preferences: { ai: { confirmBeforeActions } },
        locale: 'es-DO',
        timezone: 'UTC',
      }),
    } as never,
  );

  return {
    facade,
    registry,
    actions,
    rows,
    provider,
    definition: (capabilityId: string): AiCapabilityDefinition => {
      const definition = provider
        .describe()
        .find((candidate) => candidate.id === capabilityId);
      if (!definition) {
        throw new Error(`Finance no declara ${capabilityId}`);
      }
      return definition;
    },
    descriptor: (capabilityId: string) =>
      registry.discover('finance').find((item) => item.id === capabilityId)!,
  };
}

type Harness = ReturnType<typeof createHarness>;

type FacadeFixture = (facade: FakeFacade) => void;

function prepareCategoryList(facade: FakeFacade): void {
  facade.listCategories.mockResolvedValue([
    {
      id: CATEGORY_ID,
      name: 'Súper',
      type: 'EXPENSE',
      parentId: null,
      icon: null,
      color: null,
      isSystem: false,
    },
  ]);
}

function prepareMerchantView(facade: FakeFacade): void {
  facade.getMerchant.mockResolvedValue({
    id: MERCHANT_ID,
    name: 'Súper Nacional',
    categoryId: CATEGORY_ID,
    aliases: ['Super Nacional'],
    domain: null,
  });
}

function prepareRecurringView(facade: FakeFacade): void {
  facade.getRecurringPattern.mockResolvedValue({
    id: PATTERN_UUID,
    merchantId: MERCHANT_ID,
    merchant: 'Spotify',
    merchantName: 'Spotify',
    categoryId: CATEGORY_ID,
    avgAmount: '300.00',
    currency: 'DOP',
    frequency: 30,
    nextExpectedDate: '2026-12-20',
    status: 'SUGGESTED',
    kind: 'SUBSCRIPTION',
    amountTolerancePct: 5,
    monthlyEquivalent: '300.00',
    annualEquivalent: '3600.00',
    daysUntil: 10,
  });
}

function prepareLoanView(facade: FakeFacade): void {
  facade.getLoan.mockResolvedValue({
    ...fakeLoanRecord(),
    currentBalance: '75000.00',
    nextDueDate: new Date('2027-01-05T00:00:00.000Z'),
    interestRate: '0.1800',
    disbursementDate: null,
  });
}

function prepareReceivableView(facade: FakeFacade): void {
  facade.getReceivable.mockResolvedValue({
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
  });
}

function prepareTransferPreview(facade: FakeFacade): void {
  facade.getOperationLegs.mockResolvedValue(fakeTransferOperation());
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
      balance: '2000.00',
      freeBalance: '2000.00',
      isActive: true,
    },
  ]);
}

function prepareDuplicateRestore(facade: FakeFacade): void {
  prepareMerchantView(facade);
  facade.dismissedMerchantPairs.mockResolvedValue(new Map());
}

/** Lecturas dobles que cada herramienta de la tanda 2 necesita antes de correr. */
const FACADE_FIXTURES: Record<string, FacadeFixture> = {
  finance_category_update: prepareCategoryList,
  finance_merchant_update: prepareMerchantView,
  finance_merchant_duplicate_restore: prepareDuplicateRestore,
  finance_recurring_update: prepareRecurringView,
  finance_budget_update: (facade) =>
    facade.getBudget.mockResolvedValue(fakeBudgetView()),
  finance_account_update: (facade) =>
    facade.getAccount.mockResolvedValue(fakeAccount()),
  finance_card_update: (facade) =>
    facade.getCard.mockResolvedValue(fakeCardDetail()),
  finance_institution_update: (facade) =>
    facade.getInstitution.mockResolvedValue(fakeInstitution()),
  finance_loan_update: prepareLoanView,
  finance_receivable_update: prepareReceivableView,
  finance_transfer_update: prepareTransferPreview,
  finance_card_payment_update: (facade) =>
    facade.getOperationLegs.mockResolvedValue(fakeCardPaymentOperation()),
};

function prepareFacadeFor(harness: Harness, capabilityId: string): void {
  FACADE_FIXTURES[capabilityId]?.(harness.facade);
}

function fakeLoanRecord(): Record<string, unknown> {
  return {
    id: LOAN_ID,
    name: 'Carro',
    lenderName: 'Banco Uno',
    institutionId: INSTITUTION_UUID,
    accountId: ACCOUNT_ID,
    originalAmount: '120000.00',
    currentBalance: '75000.00',
    currency: 'DOP',
    installmentAmount: '8500.00',
    installmentFreq: 'MONTHLY',
    totalInstallments: 24,
    paidInstallments: 5,
    nextDueDate: new Date('2027-01-05T00:00:00.000Z'),
    interestRate: '0.1800',
    notes: null,
    rateType: 'FIXED',
    insuranceAmount: null,
    prepaymentPenaltyPct: null,
    disbursementDate: null,
    disbursementAccountId: null,
    disbursementTransactionId: null,
    isActive: true,
    account: { name: 'Ahorro' },
    institution: { name: 'Banco Uno' },
  };
}

describe('tanda 2 del agente: crear y editar el catálogo y la planificación', () => {
  it('declara las 22 herramientas con nivel, reversibilidad, vista previa y deshacer', () => {
    const harness = createHarness();

    for (const capabilityId of ALL_ACTIONS) {
      const definition = harness.definition(capabilityId);
      expect({
        capabilityId,
        effect: definition.effect,
        hasPreview: typeof definition.preview === 'function',
      }).toEqual({ capabilityId, effect: 'WRITE', hasPreview: true });
      const irreversible = (IRREVERSIBLE_ACTIONS as readonly string[]).includes(
        capabilityId,
      );
      expect({
        capabilityId,
        reversibility: definition.reversibility,
        confirmation: definition.confirmation,
      }).toEqual({
        capabilityId,
        reversibility: irreversible ? 'IRREVERSIBLE' : 'REVERSIBLE',
        confirmation: irreversible ? 'ALWAYS' : 'USER_PREFERENCE',
      });
      if (irreversible) {
        expect(definition.undo).toBeUndefined();
        expect(definition.undoCheck).toBeUndefined();
      } else {
        expect(typeof definition.undo).toBe('function');
        expect(typeof definition.undoCheck).toBe('function');
      }
    }
  });

  it('con confirmación activada toda escritura queda pendiente y solo se aplica al confirmar', async () => {
    for (const capabilityId of ALL_ACTIONS) {
      const harness = createHarness({ confirmBeforeActions: true });
      prepareFacadeFor(harness, capabilityId);
      const proposal = await harness.actions.propose({
        ctx: CONTEXT,
        capability: harness.descriptor(capabilityId),
        rawArguments: validArguments()[capabilityId],
        origin: ORIGIN,
      });

      expect({
        capabilityId,
        outcome: proposal.outcome,
      }).toEqual({ capabilityId, outcome: 'PENDING_CONFIRMATION' });
      const preview = proposal.action.preview as {
        summary: string;
        total: number;
        examples: readonly unknown[];
        warnings: readonly string[];
      };
      expect({
        capabilityId,
        hasSummary: preview.summary.trim().length > 0,
        boundedExamples: preview.examples.length <= 10,
      }).toEqual({ capabilityId, hasSummary: true, boundedExamples: true });

      const confirmed = await harness.actions.confirm(
        USER_ID,
        proposal.action.id,
      );
      expect({ capabilityId, outcome: confirmed.outcome }).toEqual({
        capabilityId,
        outcome: 'EXECUTED',
      });
    }
  });

  it('con la preferencia apagada las reversibles se aplican y las que mueven saldo siguen pendientes', async () => {
    for (const capabilityId of REVERSIBLE_ACTIONS) {
      const harness = createHarness({ confirmBeforeActions: false });
      prepareFacadeFor(harness, capabilityId);
      const proposal = await harness.actions.propose({
        ctx: CONTEXT,
        capability: harness.descriptor(capabilityId),
        rawArguments: validArguments()[capabilityId],
        origin: ORIGIN,
      });
      expect({ capabilityId, outcome: proposal.outcome }).toEqual({
        capabilityId,
        outcome: 'EXECUTED',
      });
    }

    for (const capabilityId of IRREVERSIBLE_ACTIONS) {
      const harness = createHarness({ confirmBeforeActions: false });
      prepareFacadeFor(harness, capabilityId);
      const proposal = await harness.actions.propose({
        ctx: CONTEXT,
        capability: harness.descriptor(capabilityId),
        rawArguments: validArguments()[capabilityId],
        origin: ORIGIN,
      });
      expect({ capabilityId, outcome: proposal.outcome }).toEqual({
        capabilityId,
        outcome: 'PENDING_CONFIRMATION',
      });
    }
  });

  it('una acción con origen en un correo siempre queda pendiente', async () => {
    const emailHarness = createHarness({ confirmBeforeActions: false });
    prepareFacadeFor(emailHarness, 'finance_account_update');
    const proposal = await emailHarness.actions.propose({
      ctx: CONTEXT,
      capability: emailHarness.descriptor('finance_account_update'),
      rawArguments: validArguments().finance_account_update,
      origin: {
        type: 'AGENT_EMAIL',
        reference: 'message-1',
        conversationId: 'conversation-1',
      },
    });
    expect(proposal.outcome).toBe('PENDING_CONFIRMATION');
    expect(emailHarness.facade.updateAccount).not.toHaveBeenCalled();
  });

  it('las acciones que mueven saldo avisan que no se puede deshacer y muestran el antes y el después', async () => {
    for (const capabilityId of IRREVERSIBLE_ACTIONS) {
      const harness = createHarness({ confirmBeforeActions: false });
      prepareFacadeFor(harness, capabilityId);
      const proposal = await harness.actions.propose({
        ctx: CONTEXT,
        capability: harness.descriptor(capabilityId),
        rawArguments: validArguments()[capabilityId],
        origin: ORIGIN,
      });
      const preview = proposal.action.preview as {
        summary: string;
        examples: readonly { label: string; detail?: string }[];
        warnings: readonly string[];
      };
      expect({
        capabilityId,
        warnsIrreversible: preview.warnings.some((warning) =>
          warning.startsWith('Esta acción no se puede deshacer'),
        ),
      }).toEqual({ capabilityId, warnsIrreversible: true });
      expect({
        capabilityId,
        showsBeforeAfter: preview.examples.some((example) =>
          (example.detail ?? '').includes('→'),
        ),
      }).toEqual({ capabilityId, showsBeforeAfter: true });
    }
  });

  it('cambiar el saldo de una tarjeta no se aplica si el saldo cambió desde que se propuso', async () => {
    const harness = createHarness();
    prepareFacadeFor(harness, 'finance_card_balance_update');
    const proposal = await harness.actions.propose({
      ctx: CONTEXT,
      capability: harness.descriptor('finance_card_balance_update'),
      rawArguments: validArguments().finance_card_balance_update,
      origin: ORIGIN,
    });
    expect(proposal.outcome).toBe('PENDING_CONFIRMATION');
    harness.facade.getCard.mockResolvedValue(
      fakeCardDetail({
        balances: [
          {
            id: 'balance-1',
            currency: 'DOP',
            balance: '900.00',
            creditLimit: '5000.00',
            availableCredit: '4100.00',
          },
        ],
      }),
    );
    const confirmed = await harness.actions.confirm(
      USER_ID,
      proposal.action.id,
    );
    expect(confirmed.outcome).toBe('PREVIEW_CHANGED');
    expect(harness.facade.updateCardBalance).not.toHaveBeenCalled();
  });

  it('un id ajeno responde como no encontrado y no toca el dominio', async () => {
    const isolationCases: readonly {
      capabilityId: string;
      args: JsonObject;
      mutate: (harness: Harness) => void;
      untouchedMethod: keyof FakeFacade;
      expectedCode: string;
    }[] = [
      {
        capabilityId: 'finance_account_update',
        args: { accountId: UNKNOWN_ID, name: 'Ajeno' },
        mutate: (harness) =>
          harness.facade.getAccount.mockRejectedValue(
            new NotFoundException('Cuenta no encontrada'),
          ),
        untouchedMethod: 'updateAccount',
        expectedCode: 'ACCOUNT_OR_CARD_NOT_FOUND',
      },
      {
        capabilityId: 'finance_card_update',
        args: { cardId: UNKNOWN_ID, name: 'Ajena' },
        mutate: (harness) =>
          harness.facade.getCard.mockRejectedValue(
            new NotFoundException('Tarjeta no encontrada'),
          ),
        untouchedMethod: 'updateCard',
        expectedCode: 'ACCOUNT_OR_CARD_NOT_FOUND',
      },
      {
        capabilityId: 'finance_institution_update',
        args: { institutionId: UNKNOWN_ID, name: 'Ajena' },
        mutate: (harness) =>
          harness.facade.getInstitution.mockRejectedValue(
            new NotFoundException('Institución no encontrada'),
          ),
        untouchedMethod: 'updateInstitution',
        expectedCode: 'INSTITUTION_NOT_FOUND',
      },
      {
        capabilityId: 'finance_budget_update',
        args: { budgetId: UNKNOWN_ID, alertThresholdPct: 90 },
        mutate: (harness) =>
          harness.facade.getBudget.mockRejectedValue(
            new NotFoundException('Presupuesto no encontrado'),
          ),
        untouchedMethod: 'updateBudget',
        expectedCode: 'BUDGET_NOT_FOUND',
      },
      {
        capabilityId: 'finance_loan_update',
        args: { loanId: UNKNOWN_ID, currentBalance: '100.00' },
        mutate: (harness) =>
          harness.facade.getLoan.mockRejectedValue(
            new NotFoundException('Préstamo no encontrado'),
          ),
        untouchedMethod: 'updateLoan',
        expectedCode: 'LOAN_NOT_FOUND',
      },
      {
        capabilityId: 'finance_receivable_update',
        args: { receivableId: UNKNOWN_ID, amount: '100.00' },
        mutate: (harness) =>
          harness.facade.getReceivable.mockRejectedValue(
            new NotFoundException('Cobro no encontrado'),
          ),
        untouchedMethod: 'updateReceivable',
        expectedCode: 'RECEIVABLE_NOT_FOUND',
      },
      {
        capabilityId: 'finance_subscription_update',
        args: { subscriptionId: UNKNOWN_ID, amount: '100.00' },
        mutate: (harness) => {
          harness.facade.getSubscription.mockRejectedValue(
            new NotFoundException('Suscripción no encontrada'),
          );
        },
        untouchedMethod: 'updateSubscription',
        expectedCode: 'SUBSCRIPTION_NOT_FOUND',
      },
      {
        capabilityId: 'finance_recurring_create',
        args: {
          merchantId: UNKNOWN_ID,
          avgAmount: '300.00',
          frequency: 30,
          nextExpectedDate: '2026-12-20',
        },
        mutate: (harness) =>
          harness.facade.getMerchant.mockRejectedValue(
            new NotFoundException('Comercio no encontrado'),
          ),
        untouchedMethod: 'createRecurring',
        expectedCode: 'MERCHANT_NOT_FOUND',
      },
      {
        capabilityId: 'finance_recurring_update',
        args: { patternId: UNKNOWN_ID, status: 'CONFIRMED' },
        mutate: (harness) =>
          harness.facade.getRecurringPattern.mockResolvedValue(null),
        untouchedMethod: 'updateRecurring',
        expectedCode: 'RECURRING_NOT_FOUND',
      },
      {
        capabilityId: 'finance_merchant_duplicate_restore',
        args: {
          merchantId: UNKNOWN_ID,
          otherMerchantId: OTHER_MERCHANT_ID,
        },
        mutate: (harness) =>
          harness.facade.getMerchant.mockRejectedValue(
            new NotFoundException('Comercio no encontrado'),
          ),
        untouchedMethod: 'undoDismissMerchantDuplicate',
        expectedCode: 'MERCHANT_NOT_FOUND',
      },
      {
        capabilityId: 'finance_transfer_update',
        args: { transferId: UNKNOWN_ID, amount: '100.00' },
        mutate: (harness) =>
          harness.facade.getOperationLegs.mockRejectedValue(
            new NotFoundException('Transacción no encontrada'),
          ),
        untouchedMethod: 'updateTransfer',
        expectedCode: 'TRANSFER_NOT_FOUND',
      },
      {
        capabilityId: 'finance_card_payment_update',
        args: { paymentId: UNKNOWN_ID, amount: '100.00' },
        mutate: (harness) =>
          harness.facade.getOperationLegs.mockRejectedValue(
            new NotFoundException('Transacción no encontrada'),
          ),
        untouchedMethod: 'updateCardPayment',
        expectedCode: 'TRANSFER_NOT_FOUND',
      },
    ];

    for (const isolationCase of isolationCases) {
      const harness = createHarness({ confirmBeforeActions: false });
      isolationCase.mutate(harness);
      const definition = harness.definition(isolationCase.capabilityId);
      const thrown: unknown = await definition.handler!(
        CONTEXT,
        isolationCase.args,
      ).catch((error: unknown) => error);
      expect({
        capabilityId: isolationCase.capabilityId,
        rejected: thrown instanceof Error,
      }).toEqual({ capabilityId: isolationCase.capabilityId, rejected: true });
      expect((thrown as { code?: string }).code).toBe(
        isolationCase.expectedCode,
      );
      expect(
        harness.facade[isolationCase.untouchedMethod],
      ).not.toHaveBeenCalled();
    }
  });

  it('crear una cuenta se deshace mandándola a la papelera y editar deshace los campos', async () => {
    const harness = createHarness({ confirmBeforeActions: false });
    const createdAccount = await harness.definition('finance_account_create')
      .handler!(CONTEXT, validArguments().finance_account_create);
    expect(harness.facade.createAccount).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({
        name: 'Ahorro',
        type: 'SAVINGS',
        institutionId: INSTITUTION_UUID,
        accountNumberLast4: '1234',
      }),
    );
    const createDefinition = harness.definition('finance_account_create');
    await createDefinition.undo!(CONTEXT, {
      payload: validArguments().finance_account_create,
      appliedResult: createdAccount as JsonObject,
      executedAt: new Date(),
    });
    expect(harness.facade.deleteEntity).toHaveBeenCalledWith(USER_ID, {
      kind: 'account',
      id: ACCOUNT_ID,
    });

    prepareFacadeFor(harness, 'finance_account_update');
    const updatedAccount = await harness.definition('finance_account_update')
      .handler!(CONTEXT, { accountId: ACCOUNT_ID, name: 'Ahorro viaje' });
    expect(updatedAccount).toMatchObject({
      changed: ['name'],
      previous: { name: 'Ahorro' },
    });
    await harness.definition('finance_account_update').undo!(CONTEXT, {
      payload: { accountId: ACCOUNT_ID, name: 'Ahorro viaje' },
      appliedResult: updatedAccount as JsonObject,
      executedAt: new Date(),
    });
    expect(harness.facade.updateAccount).toHaveBeenLastCalledWith(
      USER_ID,
      ACCOUNT_ID,
      { name: 'Ahorro' },
    );
  });

  it('crea una cuenta de inversión sin últimos cuatro y quita el número al editar', async () => {
    const harness = createHarness({ confirmBeforeActions: false });
    harness.facade.createAccount.mockResolvedValue(
      fakeAccount({ type: 'INVESTMENT', accountNumberLast4: null }),
    );

    const created = await harness.definition('finance_account_create').handler!(
      CONTEXT,
      {
        name: 'Fondo Alcanza',
        type: 'INVESTMENT',
        institutionId: INSTITUTION_UUID,
      },
    );

    expect(harness.facade.createAccount).toHaveBeenCalledWith(USER_ID, {
      name: 'Fondo Alcanza',
      type: 'INVESTMENT',
      institutionId: INSTITUTION_UUID,
    });
    expect(created.accountNumberLast4).toBeNull();

    prepareFacadeFor(harness, 'finance_account_update');
    harness.facade.getAccount.mockResolvedValue(
      fakeAccount({ type: 'INVESTMENT', accountNumberLast4: '1234' }),
    );
    harness.facade.updateAccount.mockResolvedValue(
      fakeAccount({ type: 'INVESTMENT', accountNumberLast4: null }),
    );
    const clearedArgs = {
      accountId: ACCOUNT_ID,
      accountNumberLast4: null,
    };
    const cleared = await harness.definition('finance_account_update').handler!(
      CONTEXT,
      clearedArgs,
    );

    expect(harness.facade.updateAccount).toHaveBeenLastCalledWith(
      USER_ID,
      ACCOUNT_ID,
      { accountNumberLast4: null },
    );
    expect(cleared).toMatchObject({
      accountNumberLast4: null,
      changed: ['accountNumberLast4'],
      previous: { accountNumberLast4: '1234' },
    });
    await harness.definition('finance_account_update').undo!(CONTEXT, {
      payload: clearedArgs,
      appliedResult: cleared as JsonObject,
      executedAt: new Date(),
    });
    expect(harness.facade.updateAccount).toHaveBeenLastCalledWith(
      USER_ID,
      ACCOUNT_ID,
      { accountNumberLast4: '1234' },
    );

    harness.facade.getAccount.mockResolvedValue(
      fakeAccount({ type: 'INVESTMENT', accountNumberLast4: null }),
    );
    harness.facade.updateAccount.mockResolvedValue(
      fakeAccount({ type: 'INVESTMENT', accountNumberLast4: '5678' }),
    );
    const addedArgs = { accountId: ACCOUNT_ID, accountNumberLast4: '5678' };
    const added = await harness.definition('finance_account_update').handler!(
      CONTEXT,
      addedArgs,
    );
    expect(added).toMatchObject({
      accountNumberLast4: '5678',
      previous: { accountNumberLast4: null },
    });
    await harness.definition('finance_account_update').undo!(CONTEXT, {
      payload: addedArgs,
      appliedResult: added as JsonObject,
      executedAt: new Date(),
    });
    expect(harness.facade.updateAccount).toHaveBeenLastCalledWith(
      USER_ID,
      ACCOUNT_ID,
      { accountNumberLast4: null },
    );
  });

  it('editar un presupuesto cambia campos distintos del tope y se deshace', async () => {
    const harness = createHarness({ confirmBeforeActions: false });
    prepareFacadeFor(harness, 'finance_budget_update');
    const updatedBudget = await harness.definition('finance_budget_update')
      .handler!(CONTEXT, {
      budgetId: BUDGET_ID,
      alertThresholdPct: 90,
      name: 'Comida del mes',
    });
    expect(harness.facade.updateBudget).toHaveBeenCalledWith(
      USER_ID,
      BUDGET_ID,
      { alertThresholdPct: 90, name: 'Comida del mes' },
    );
    expect(updatedBudget).toMatchObject({
      changed: ['name', 'alertThresholdPct'],
      previous: { alertThresholdPct: 80, name: null },
    });
    await harness.definition('finance_budget_update').undo!(CONTEXT, {
      payload: { budgetId: BUDGET_ID, alertThresholdPct: 90 },
      appliedResult: updatedBudget as JsonObject,
      executedAt: new Date(),
    });
    expect(harness.facade.updateBudget).toHaveBeenLastCalledWith(
      USER_ID,
      BUDGET_ID,
      { name: null, alertThresholdPct: 80 },
    );
  });

  it('restaurar un duplicado descartado se deshace descartándolo otra vez', async () => {
    const harness = createHarness({ confirmBeforeActions: false });
    prepareFacadeFor(harness, 'finance_merchant_duplicate_restore');
    const definition = harness.definition('finance_merchant_duplicate_restore');
    const restoredPair = await definition.handler!(
      CONTEXT,
      validArguments().finance_merchant_duplicate_restore,
    );
    expect(harness.facade.undoDismissMerchantDuplicate).toHaveBeenCalledWith(
      USER_ID,
      MERCHANT_ID,
      OTHER_MERCHANT_ID,
    );
    expect(
      await definition.undoCheck!(CONTEXT, {
        payload: validArguments().finance_merchant_duplicate_restore,
        appliedResult: restoredPair as JsonObject,
        executedAt: new Date(),
      }),
    ).toBeNull();
    await definition.undo!(CONTEXT, {
      payload: validArguments().finance_merchant_duplicate_restore,
      appliedResult: restoredPair as JsonObject,
      executedAt: new Date(),
    });
    expect(harness.facade.dismissMerchantDuplicate).toHaveBeenCalledWith(
      USER_ID,
      MERCHANT_ID,
      OTHER_MERCHANT_ID,
    );
  });

  it('cambiar el límite de una tarjeta se deshace devolviendo el límite anterior', async () => {
    const harness = createHarness({ confirmBeforeActions: false });
    const definition = harness.definition('finance_card_credit_limit_update');
    const limitChange = await definition.handler!(
      CONTEXT,
      validArguments().finance_card_credit_limit_update,
    );
    expect(limitChange).toMatchObject({
      creditLimit: '6000.00',
      previousCreditLimit: '5000.00',
    });
    await definition.undo!(CONTEXT, {
      payload: validArguments().finance_card_credit_limit_update,
      appliedResult: limitChange as JsonObject,
      executedAt: new Date(),
    });
    expect(harness.facade.updateCardCreditLimit).toHaveBeenLastCalledWith(
      USER_ID,
      CARD_ID,
      { currency: 'DOP', creditLimit: 5000 },
    );
  });

  it('crea un cobro y lo manda a la papelera al deshacer, y edita deshaciendo sus campos', async () => {
    const harness = createHarness({ confirmBeforeActions: false });
    const created = await harness.definition('finance_receivable_create')
      .handler!(CONTEXT, validArguments().finance_receivable_create);
    await harness.definition('finance_receivable_create').undo!(CONTEXT, {
      payload: validArguments().finance_receivable_create,
      appliedResult: created as JsonObject,
      executedAt: new Date(),
    });
    expect(harness.facade.deleteEntity).toHaveBeenCalledWith(USER_ID, {
      kind: 'receivable',
      id: RECEIVABLE_ID,
    });

    prepareFacadeFor(harness, 'finance_receivable_update');
    const updated = await harness.definition('finance_receivable_update')
      .handler!(CONTEXT, validArguments().finance_receivable_update);
    await harness.definition('finance_receivable_update').undo!(CONTEXT, {
      payload: validArguments().finance_receivable_update,
      appliedResult: updated as JsonObject,
      executedAt: new Date(),
    });
    expect(harness.facade.updateReceivable).toHaveBeenLastCalledWith(
      USER_ID,
      RECEIVABLE_ID,
      { amount: 1500 },
    );
  });

  it('rechaza por el agente la misma entrada inválida que rechaza el DTO de la ruta REST', async () => {
    const parityCases: readonly {
      capabilityId: string;
      dto: new (...args: never[]) => object;
      restBody: Record<string, unknown>;
      agentInvalid: JsonObject;
    }[] = [
      {
        capabilityId: 'finance_account_create',
        dto: CreateAccountDto,
        restBody: { name: 'Ahorro', type: 'OTHER' },
        agentInvalid: { name: 'Ahorro', type: 'OTHER' },
      },
      {
        capabilityId: 'finance_account_update',
        dto: UpdateAccountDto,
        restBody: { institutionId: 'no-es-un-uuid' },
        agentInvalid: { accountId: ACCOUNT_ID, institutionId: 'no-es-un-uuid' },
      },
      {
        capabilityId: 'finance_card_create',
        dto: CreateCardDto,
        restBody: {
          institutionId: INSTITUTION_UUID,
          name: 'Visa',
          type: 'CREDIT',
          lastFour: '12',
        },
        agentInvalid: {
          institutionId: INSTITUTION_UUID,
          name: 'Visa',
          type: 'CREDIT',
          lastFour: '12',
        },
      },
      {
        capabilityId: 'finance_card_update',
        dto: UpdateCardDto,
        restBody: { statementClosingDay: 40 },
        agentInvalid: { cardId: CARD_ID, statementClosingDay: 40 },
      },
      {
        capabilityId: 'finance_card_balance_update',
        dto: UpdateCardBalanceDto,
        restBody: { currency: 'DO', balance: 100 },
        agentInvalid: { cardId: CARD_ID, currency: 'DO', balance: '100' },
      },
      {
        capabilityId: 'finance_card_credit_limit_update',
        dto: UpdateCardCreditLimitDto,
        restBody: { currency: 'DOP', creditLimit: 1.234 },
        agentInvalid: {
          cardId: CARD_ID,
          currency: 'DOP',
          creditLimit: '1.234',
        },
      },
      {
        capabilityId: 'finance_category_update',
        dto: UpdateCategoryDto,
        restBody: { type: 'OTRO' },
        agentInvalid: { categoryId: CATEGORY_ID, type: 'OTRO' },
      },
      {
        capabilityId: 'finance_institution_create',
        dto: CreateInstitutionDto,
        restBody: { name: 'Banco', type: 'exchange' },
        agentInvalid: { name: 'Banco', type: 'exchange' },
      },
      {
        capabilityId: 'finance_institution_update',
        dto: UpdateInstitutionDto,
        restBody: { sortOrder: 10000 },
        agentInvalid: { institutionId: INSTITUTION_UUID, sortOrder: 10000 },
      },
      {
        capabilityId: 'finance_merchant_update',
        dto: UpdateMerchantDto,
        restBody: { aliases: 'no-es-lista' },
        agentInvalid: { merchantId: MERCHANT_ID, aliases: 'no-es-lista' },
      },
      {
        capabilityId: 'finance_budget_update',
        dto: UpdateBudgetDto,
        restBody: { periodType: 'WEEKLY' },
        agentInvalid: { budgetId: BUDGET_ID, periodType: 'WEEKLY' },
      },
      {
        capabilityId: 'finance_loan_create',
        dto: CreateLoanDto,
        restBody: {
          lenderName: 'Banco Uno',
          originalAmount: 1000,
          currentBalance: 2000,
          installmentAmount: 100,
          installmentFreq: 'MONTHLY',
          totalInstallments: 10,
          nextDueDate: '2027-01-05',
        },
        agentInvalid: {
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
        dto: UpdateLoanDto,
        restBody: { installmentFreq: 'DAILY' },
        agentInvalid: { loanId: LOAN_ID, installmentFreq: 'DAILY' },
      },
      {
        capabilityId: 'finance_receivable_create',
        dto: CreateReceivableDto,
        restBody: { debtorName: 'Carlos', description: 'Préstamo', amount: -5 },
        agentInvalid: {
          debtorName: 'Carlos',
          description: 'Préstamo',
          amount: '-5',
        },
      },
      {
        capabilityId: 'finance_receivable_update',
        dto: UpdateReceivableDto,
        restBody: { status: 'PERDIDO' },
        agentInvalid: { receivableId: RECEIVABLE_ID, status: 'PERDIDO' },
      },
      {
        capabilityId: 'finance_recurring_create',
        dto: CreateRecurringDto,
        restBody: {
          merchant: 'Spotify',
          avgAmount: 0,
          frequency: 30,
          nextExpectedDate: '2026-12-20',
        },
        agentInvalid: {
          merchant: 'Spotify',
          avgAmount: '0',
          frequency: 30,
          nextExpectedDate: '2026-12-20',
        },
      },
      {
        capabilityId: 'finance_recurring_update',
        dto: UpdateRecurringDto,
        restBody: { status: 'ACTIVO' },
        agentInvalid: { patternId: PATTERN_UUID, status: 'ACTIVO' },
      },
      {
        capabilityId: 'finance_subscription_create',
        dto: CreateSubscriptionDto,
        restBody: {
          name: 'Netflix',
          amount: 900,
          billingCycle: 'DAILY',
          anchorDate: '2026-12-15',
        },
        agentInvalid: {
          name: 'Netflix',
          amount: '900',
          billingCycle: 'DAILY',
          anchorDate: '2026-12-15',
        },
      },
      {
        capabilityId: 'finance_subscription_update',
        dto: UpdateSubscriptionDto,
        restBody: { status: 'ARCHIVED' },
        agentInvalid: { subscriptionId: SUBSCRIPTION_ID, status: 'ARCHIVED' },
      },
      {
        capabilityId: 'finance_transfer_update',
        dto: UpdateTransferDto,
        restBody: { currency: 'DO' },
        agentInvalid: { transferId: TRANSACTION_ID, currency: 'DO' },
      },
      {
        capabilityId: 'finance_card_payment_update',
        dto: UpdateCardPaymentDto,
        restBody: { currency: 'DO' },
        agentInvalid: { paymentId: TRANSACTION_ID, currency: 'DO' },
      },
    ];

    const harness = createHarness();
    for (const parityCase of parityCases) {
      const restInput = plainToInstance(parityCase.dto, parityCase.restBody);
      const restErrors = await validate(restInput as object);
      expect({
        capabilityId: parityCase.capabilityId,
        restRejected: restErrors.length > 0,
      }).toEqual({ capabilityId: parityCase.capabilityId, restRejected: true });
      let agentCode = 'ACCEPTED';
      try {
        harness.registry.validateInput(
          parityCase.capabilityId,
          parityCase.agentInvalid,
        );
      } catch (error) {
        agentCode = (error as { code?: string }).code ?? 'UNKNOWN';
      }
      expect({ capabilityId: parityCase.capabilityId, agentCode }).toEqual({
        capabilityId: parityCase.capabilityId,
        agentCode: 'CAPABILITY_INVALID_ARGUMENTS',
      });
    }
  });

  it('no expone el número completo de cuenta ni el vaciado de datos', () => {
    const harness = createHarness();
    expect(
      harness.registry
        .discover()
        .filter((item) => /(wipe|data_branches|reset)/.test(item.id)),
    ).toEqual([]);
    const fields = Object.keys(
      harness.definition('finance_account_create').inputSchema
        .properties as Record<string, unknown>,
    );
    expect(fields).not.toContain('accountNumber');
  });
});
