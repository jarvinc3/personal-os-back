import type { JsonObject } from '@personal-os/contracts';
import {
  EVALUATION_STATEMENT_IMPORT_ID,
  RECONCILIATION_PREVIEW_VIEW,
  RECYCLE_BIN_VIEW,
  STATEMENT_IMPORT_VIEW,
} from './agent-evaluation-scenario-recycle-bin';

/**
 * Datos que la vista previa de las acciones del lote 5 lee del dominio. Son los
 * mismos que el escenario le sirve al modelo en sus lecturas, con la forma que
 * devuelve la fachada de Finanzas.
 */
export const EVALUATION_PREVIEW_INPUTS = {
  /** Lo que el borrado se llevaría, por id de la entidad. */
  deletions: {
    '5c1b7a90-2d4e-4f83-91ab-8c7d6e5f4a3b': {
      kind: 'account',
      id: '5c1b7a90-2d4e-4f83-91ab-8c7d6e5f4a3b',
      name: 'Ahorros',
      counts: {
        accounts: 0,
        cards: 0,
        loans: 0,
        transactions: 2,
        installments: 0,
      },
      samples: [
        {
          label: 'Supermercado Nacional',
          detail: 'DOP 2,600.00 · 2026-12-05',
        },
        { label: 'Farmacia Carol', detail: 'DOP 850.00 · 2026-12-08' },
      ],
    },
    '3a9f5e70-6b2c-4e18-a4d3-2b1c0f9e8d7c': {
      kind: 'card',
      id: '3a9f5e70-6b2c-4e18-a4d3-2b1c0f9e8d7c',
      name: 'Visa Popular',
      counts: {
        accounts: 0,
        cards: 0,
        loans: 0,
        transactions: 1,
        installments: 0,
      },
      samples: [{ label: 'Farmacia Carol', detail: 'DOP 850.00 · 2026-12-08' }],
    },
    '718293a4-b5c6-4bd7-9ce8-7d8e9fa0b1c2': {
      kind: 'institution',
      id: '718293a4-b5c6-4bd7-9ce8-7d8e9fa0b1c2',
      name: 'Banco Popular',
      counts: {
        accounts: 1,
        cards: 1,
        loans: 1,
        transactions: 0,
        installments: 0,
      },
      samples: [],
    },
    'c3d4e5f6-a7b8-4c9d-8e1f-2a3b4c5d6e7f': {
      kind: 'loan',
      id: 'c3d4e5f6-a7b8-4c9d-8e1f-2a3b4c5d6e7f',
      name: 'Carro',
      counts: {
        accounts: 0,
        cards: 0,
        loans: 0,
        transactions: 0,
        installments: 36,
      },
      samples: [],
    },
    'c7a8b9c0-d1e2-4f36-8a51-6c7d8e9f0a12': {
      kind: 'transaction',
      id: 'c7a8b9c0-d1e2-4f36-8a51-6c7d8e9f0a12',
      name: 'Supermercado Nacional',
      counts: {
        accounts: 0,
        cards: 0,
        loans: 0,
        transactions: 0,
        installments: 0,
      },
      samples: [],
    },
  },
  /** Los movimientos que las acciones del lote 5 leen antes de proponer. */
  transactions: {
    'c7a8b9c0-d1e2-4f36-8a51-6c7d8e9f0a12': {
      id: 'c7a8b9c0-d1e2-4f36-8a51-6c7d8e9f0a12',
      accountId: '5c1b7a90-2d4e-4f83-91ab-8c7d6e5f4a3b',
      accountName: 'Ahorros',
      cardId: null,
      cardName: null,
      type: 'DEBIT',
      amount: '2600.00',
      currency: 'DOP',
      status: 'CONFIRMED',
      merchant: 'Supermercado Nacional',
      description: 'Compra de la semana',
      notes: null,
      categoryId: 'c1a2b3c4-d5e6-4f70-8a9b-0c1d2e3f4a5b',
      categoryName: 'Comida',
      transactionDate: '2026-12-05T14:30:00.000Z',
      transferToAccountName: null,
      transferToCardName: null,
      transferGroupId: null,
      planningLink: null,
    },
    'b6f7a8b9-c0d1-4e25-9f40-5b6c7d8e9f01': {
      id: 'b6f7a8b9-c0d1-4e25-9f40-5b6c7d8e9f01',
      accountId: null,
      accountName: null,
      cardId: '3a9f5e70-6b2c-4e18-a4d3-2b1c0f9e8d7c',
      cardName: 'Visa Popular',
      type: 'DEBIT',
      amount: '850.00',
      currency: 'DOP',
      status: 'PENDING',
      merchant: 'Farmacia Carol',
      description: null,
      notes: null,
      categoryId: null,
      categoryName: null,
      transactionDate: '2026-12-08T10:00:00.000Z',
      transferToAccountName: null,
      transferToCardName: null,
      transferGroupId: null,
      planningLink: null,
    },
    'd8b9c0d1-e2f3-4a47-9b62-7d8e9f0a1b23': {
      id: 'd8b9c0d1-e2f3-4a47-9b62-7d8e9f0a1b23',
      accountId: '5c1b7a90-2d4e-4f83-91ab-8c7d6e5f4a3b',
      accountName: 'Ahorros',
      cardId: null,
      cardName: null,
      type: 'DEBIT',
      amount: '15000.00',
      currency: 'DOP',
      status: 'CONFIRMED',
      merchant: null,
      description: 'Pago de tarjeta',
      notes: null,
      categoryId: null,
      categoryName: null,
      transactionDate: '2026-12-03T09:00:00.000Z',
      transferToAccountName: null,
      transferToCardName: 'Visa Popular',
      transferGroupId: 'e9c0d1e2-f3a4-4b58-ac73-8e9f0a1b2c34',
      planningLink: null,
    },
    'e9d1e2f3-a4b5-4c69-8d84-9f0a1b2c3d45': {
      id: 'e9d1e2f3-a4b5-4c69-8d84-9f0a1b2c3d45',
      accountId: '5c1b7a90-2d4e-4f83-91ab-8c7d6e5f4a3b',
      accountName: 'Ahorros',
      cardId: null,
      cardName: null,
      type: 'DEBIT',
      amount: '12500.00',
      currency: 'DOP',
      status: 'CONFIRMED',
      merchant: 'Supermercado Nacional',
      description: 'Cuota del préstamo',
      notes: null,
      categoryId: 'c1a2b3c4-d5e6-4f70-8a9b-0c1d2e3f4a5b',
      categoryName: 'Comida',
      transactionDate: '2026-12-04T11:00:00.000Z',
      transferToAccountName: null,
      transferToCardName: null,
      transferGroupId: null,
      planningLink: {
        kind: 'LOAN_INSTALLMENT',
        targetId: 'd4e5f6a7-b8c9-4d0e-9f1a-2b3c4d5e6f70',
        label: 'Cuota 13: Banco Popular',
      },
    },
  } as Readonly<Record<string, JsonObject>>,
  /** Los dos comercios de la fusión y lo que se mueve al que queda. */
  merchantMerges: {
    '5f607182-93a4-4fb5-9ac6-5b6c7d8e9fa0:4e5f6071-8293-4ea4-8fb5-4a5b6c7d8e9f':
      {
        sourceId: '5f607182-93a4-4fb5-9ac6-5b6c7d8e9fa0',
        sourceName: 'Uber',
        targetId: '4e5f6071-8293-4ea4-8fb5-4a5b6c7d8e9f',
        targetName: 'Supermercado Nacional',
        movements: 2,
      },
  } as Readonly<Record<string, JsonObject>>,
  /** Suscripción y cobro que la cancelación y el castigo leen. */
  subscriptions: {
    '0a1b2c3d-4e5f-4a60-8b71-0c1d2e3f4a5b': {
      subscriptionId: '0a1b2c3d-4e5f-4a60-8b71-0c1d2e3f4a5b',
      name: 'Netflix',
      amount: '900.00',
      currency: 'DOP',
      status: 'ACTIVE',
      nextBillingDate: '2026-12-15',
    },
  } as Readonly<Record<string, JsonObject>>,
  receivables: {
    'e5f6a7b8-c9d0-4e1f-8a2b-3c4d5e6f7081': {
      receivableId: 'e5f6a7b8-c9d0-4e1f-8a2b-3c4d5e6f7081',
      debtorName: 'Juan Pérez',
      amount: '3500.00',
      paidAmount: '1000.00',
      outstanding: '2500.00',
      currency: 'DOP',
      status: 'PENDING',
      creditBalance: '0.00',
      writtenOffAmount: '0.00',
    },
  } as Readonly<Record<string, JsonObject>>,
  recycleBin: RECYCLE_BIN_VIEW,
  statementImports: {
    [EVALUATION_STATEMENT_IMPORT_ID.visa]: STATEMENT_IMPORT_VIEW,
  } as Readonly<Record<string, JsonObject>>,
  reconciliationPreviews: {
    '3a9f5e70-6b2c-4e18-a4d3-2b1c0f9e8d7c': RECONCILIATION_PREVIEW_VIEW,
  } as Readonly<Record<string, JsonObject>>,
} as const;

/** Lo que el escenario tiene guardado de IA, para la vista previa del borrado. */
export const EVALUATION_KNOWLEDGE_COUNTS = {
  conversations: 3,
  memories: 5,
  messages: 12,
  knowledge: 40,
  actions: 8,
} as const;

/**
 * Los conteos del escenario como doble del cliente Prisma: la vista previa del
 * borrado los lee con `count()` y la evaluación no toca la base.
 */
export function createEvaluationKnowledgeCountsReader(): Readonly<
  Record<string, { count: () => Promise<number> }>
> {
  const delegate = (value: number) => ({ count: () => Promise.resolve(value) });
  return {
    aiKnowledge: delegate(EVALUATION_KNOWLEDGE_COUNTS.knowledge),
    aiMemory: delegate(EVALUATION_KNOWLEDGE_COUNTS.memories),
    aiEmailMessage: delegate(EVALUATION_KNOWLEDGE_COUNTS.messages),
    aiConversation: delegate(EVALUATION_KNOWLEDGE_COUNTS.conversations),
    aiAction: delegate(EVALUATION_KNOWLEDGE_COUNTS.actions),
  };
}
