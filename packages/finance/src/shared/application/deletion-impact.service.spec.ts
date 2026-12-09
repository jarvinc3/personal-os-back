import { PrismaService } from '@personal-os/database';
import { DELETION_IMPACT_KIND } from '../domain/deletion-impact';
import { DeletionImpactService } from './deletion-impact.service';

const USER_ID = 'user-1';
const ACCOUNT_ID = '11111111-1111-4111-8111-111111111111';
const CARD_ID = '22222222-2222-4222-8222-222222222222';
const INSTITUTION_ID = '33333333-3333-4333-8333-333333333333';
const LOAN_ID = '44444444-4444-4444-8444-444444444444';
const TRANSACTION_ID = '55555555-5555-4555-8555-555555555555';

function movementRow(overrides: Record<string, unknown> = {}) {
  return {
    merchant: 'Súper',
    description: null,
    amount: '450.00',
    currency: 'DOP',
    transactionDate: new Date('2026-12-05T14:30:00.000Z'),
    ...overrides,
  };
}

function createService() {
  const prisma = {
    finAccount: {
      findFirst: jest.fn().mockResolvedValue({ name: 'Ahorro' }),
      findMany: jest.fn().mockResolvedValue([{ id: ACCOUNT_ID }]),
      count: jest.fn().mockResolvedValue(0),
    },
    finCard: {
      findFirst: jest.fn().mockResolvedValue({ name: 'Visa Oro' }),
      findMany: jest.fn().mockResolvedValue([{ id: CARD_ID }]),
      count: jest.fn().mockResolvedValue(2),
    },
    finInstitution: {
      findFirst: jest.fn().mockResolvedValue({ name: 'Banco Uno' }),
    },
    finLoan: {
      findFirst: jest.fn().mockResolvedValue({ lenderName: 'Banco Uno' }),
      count: jest.fn().mockResolvedValue(1),
    },
    finLoanInstallment: { count: jest.fn().mockResolvedValue(24) },
    finTransaction: {
      findFirst: jest.fn().mockResolvedValue(movementRow()),
      findMany: jest.fn().mockResolvedValue([movementRow()]),
      count: jest.fn().mockResolvedValue(142),
    },
  };
  const service = new DeletionImpactService(prisma as unknown as PrismaService);
  return { service, prisma };
}

describe('DeletionImpactService', () => {
  it('cuenta los movimientos y las tarjetas que se lleva una cuenta', async () => {
    const { service } = createService();

    const impact = await service.describe({
      userId: USER_ID,
      kind: DELETION_IMPACT_KIND.account,
      id: ACCOUNT_ID,
    });

    expect(impact).toMatchObject({
      kind: 'account',
      id: ACCOUNT_ID,
      name: 'Ahorro',
      counts: { accounts: 0, cards: 2, loans: 0, transactions: 142 },
    });
    expect(impact?.samples[0]).toEqual({
      label: 'Súper',
      detail: 'DOP 450.00 · 2026-12-05',
    });
  });

  it('junta las cuentas, tarjetas y préstamos de una institución', async () => {
    const { service } = createService();

    const impact = await service.describe({
      userId: USER_ID,
      kind: DELETION_IMPACT_KIND.institution,
      id: INSTITUTION_ID,
    });

    expect(impact?.counts).toEqual({
      accounts: 1,
      cards: 1,
      loans: 1,
      transactions: 142,
      installments: 0,
    });
  });

  it('cuenta las cuotas de un préstamo y no enumera movimientos', async () => {
    const { service } = createService();

    const impact = await service.describe({
      userId: USER_ID,
      kind: DELETION_IMPACT_KIND.loan,
      id: LOAN_ID,
    });

    expect(impact).toMatchObject({
      name: 'Banco Uno',
      counts: { installments: 24, transactions: 0 },
      samples: [],
    });
  });

  it('un movimiento se lleva solo su fila', async () => {
    const { service } = createService();

    const impact = await service.describe({
      userId: USER_ID,
      kind: DELETION_IMPACT_KIND.transaction,
      id: TRANSACTION_ID,
    });

    expect(impact).toMatchObject({
      name: 'Súper',
      counts: { transactions: 0 },
    });
    expect(impact?.samples).toHaveLength(1);
  });

  it('responde null cuando la entidad no es del usuario', async () => {
    const { service, prisma } = createService();
    prisma.finCard.findFirst.mockResolvedValue(null);

    await expect(
      service.describe({
        userId: USER_ID,
        kind: DELETION_IMPACT_KIND.card,
        id: CARD_ID,
      }),
    ).resolves.toBeNull();
  });

  it('una institución sin productos no cuenta movimientos', async () => {
    const { service, prisma } = createService();
    prisma.finAccount.findMany.mockResolvedValue([]);
    prisma.finCard.findMany.mockResolvedValue([]);

    const impact = await service.describe({
      userId: USER_ID,
      kind: DELETION_IMPACT_KIND.institution,
      id: INSTITUTION_ID,
    });

    expect(impact?.counts.transactions).toBe(0);
    expect(prisma.finTransaction.findMany).not.toHaveBeenCalled();
  });
});
