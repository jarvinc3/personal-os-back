import { Prisma, type PrismaService } from '@personal-os/database';
import { PrismaUnusualExpenseRepository } from './prisma-unusual-expense.repository';

function createRepository() {
  const prisma = {
    finTransaction: {
      findFirst: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
    },
  };

  return {
    prisma,
    repository: new PrismaUnusualExpenseRepository(
      prisma as unknown as PrismaService,
    ),
  };
}

const DECEMBER = new Date('2026-12-09T15:00:00.000Z');

describe('PrismaUnusualExpenseRepository', () => {
  it('solo busca un gasto DEBIT confirmado con categoría y sin pata de operación', async () => {
    const { prisma, repository } = createRepository();

    await repository.findExpense('user-1', 'tx-1');

    expect(prisma.finTransaction.findFirst.mock.calls[0][0].where).toEqual({
      type: 'DEBIT',
      status: 'CONFIRMED',
      transferGroupId: null,
      legRole: null,
      id: 'tx-1',
      userId: 'user-1',
      categoryId: { not: null },
    });
  });

  it('devuelve el gasto con su categoría y el monto en moneda base', async () => {
    const { prisma, repository } = createRepository();
    prisma.finTransaction.findFirst.mockResolvedValue({
      id: 'tx-1',
      categoryId: 'cat-1',
      transactionDate: DECEMBER,
      amountBaseCurrency: new Prisma.Decimal('4200.00'),
      category: { name: 'Comida' },
    });

    await expect(repository.findExpense('user-1', 'tx-1')).resolves.toEqual({
      transactionId: 'tx-1',
      categoryId: 'cat-1',
      categoryName: 'Comida',
      amountBaseCurrency: 4200,
      transactionDate: DECEMBER,
    });
  });

  it('descarta el movimiento que no trae categoría', async () => {
    const { prisma, repository } = createRepository();
    prisma.finTransaction.findFirst.mockResolvedValue({
      id: 'tx-1',
      categoryId: null,
      transactionDate: DECEMBER,
      amountBaseCurrency: new Prisma.Decimal('4200.00'),
      category: null,
    });

    await expect(repository.findExpense('user-1', 'tx-1')).resolves.toBeNull();
  });

  it('lee el historial de la categoría sin el gasto evaluado y en los últimos seis meses', async () => {
    const { prisma, repository } = createRepository();
    prisma.finTransaction.findMany.mockResolvedValue([
      { amountBaseCurrency: new Prisma.Decimal('100.00') },
      { amountBaseCurrency: new Prisma.Decimal('250.50') },
    ]);

    const amounts = await repository.previousAmounts({
      userId: 'user-1',
      categoryId: 'cat-1',
      transactionId: 'tx-1',
      transactionDate: DECEMBER,
    });

    const { where } = prisma.finTransaction.findMany.mock.calls[0][0];
    expect(where).toMatchObject({
      userId: 'user-1',
      categoryId: 'cat-1',
      type: 'DEBIT',
      status: 'CONFIRMED',
      transferGroupId: null,
      legRole: null,
      id: { not: 'tx-1' },
    });
    expect(where.transactionDate.gte.toISOString()).toBe(
      '2026-06-09T15:00:00.000Z',
    );
    expect(where.transactionDate.lte).toBe(DECEMBER);
    expect(amounts).toEqual([100, 250.5]);
  });
});
