import { ConflictException, NotFoundException } from '@nestjs/common';
import type {
  EmailProductProposalDraft,
  EmailProductProposalCatalogPort,
} from '@personal-os/contracts';
import type { PrismaService } from '@personal-os/database';
import { AiSignalConsumerRegistry } from '../signals/ai-signal-consumer.registry';
import { AiSignalsService } from '../signals/ai-signals.service';
import { EmailProductProposalCatalogRegistry } from './email-product-proposal-catalog.registry';
import { EmailProductProposalsService } from './email-product-proposals.service';
import { INSTITUTION_CATALOG_FIXTURE } from '../../../../test/helpers/institution-catalog.fixture';

function draft(): EmailProductProposalDraft {
  return {
    productType: 'ACCOUNT',
    name: 'Cuenta BHD ****0016',
    lastFour: '0016',
    currency: 'DOP',
    accountType: null,
    cardType: null,
    network: null,
    accountId: null,
    institution: {
      name: 'BHD',
      type: 'bank',
      domain: 'bhd.com.do',
      country: 'DO',
    },
    accountNumberCiphertext: null,
    accountNumberHash: null,
  };
}

function storedSignal(id: string, lastFour = '0016') {
  return {
    id: `signal-${id}`,
    userId: 'user-1',
    type: 'FINANCE.TRANSACTION_DETECTED',
    domain: 'FINANCE',
    sourceType: 'EMAIL_MESSAGE',
    sourceId: id,
    payload: {
      transaction: { movementClass: 'TRANSFER_OUT' },
    },
    occurredAt: new Date('2026-11-06T15:12:00.000Z'),
    detectedAt: new Date('2026-11-06T15:13:00.000Z'),
    emailMessage: {
      id,
      fromDomain: 'bhd.com.do',
      subject: 'Transacciones entre mis productos',
      receivedAt: new Date('2026-11-06T15:12:58.000Z'),
      content: {
        sanitizedBody: `Producto origen: XXXXXXX${lastFour} Producto destino: XXXXXXX0024 Beneficiario: CTA DE AHORRO MÓVIL`,
      },
    },
  };
}

function popularSignal(
  id: string,
  overrides: {
    fromDomain?: string;
    subject?: string;
    body?: string;
    transaction?: Record<string, unknown>;
  } = {},
) {
  return {
    id: `signal-${id}`,
    userId: 'user-1',
    type: 'FINANCE.TRANSACTION_DETECTED',
    domain: 'FINANCE',
    sourceType: 'EMAIL_MESSAGE',
    sourceId: id,
    payload: {
      transaction: {
        movementClass: 'ATM_WITHDRAWAL',
        last4: '5089',
        currency: 'DOP',
        ...overrides.transaction,
      },
    },
    occurredAt: new Date('2026-12-18T15:12:00.000Z'),
    detectedAt: new Date('2026-12-18T15:13:00.000Z'),
    emailMessage: {
      id,
      fromDomain: overrides.fromDomain ?? 'popularenlinea.com',
      subject: overrides.subject ?? 'Notificación de Retiro',
      receivedAt: new Date('2026-12-18T15:12:58.000Z'),
      content: {
        sanitizedBody:
          overrides.body ??
          'Gracias por utilizar su Tarjeta Visa Débito Clásica, terminada en 5089. RD$500.00 Aprobada',
      },
    },
  };
}

function maskedIbanSignal(id: string, accountNumberLast4: string) {
  const row = storedSignal(id);
  return {
    ...row,
    payload: {
      transaction: { movementClass: 'TRANSFER_OUT', accountNumberLast4 },
    },
    emailMessage: {
      ...row.emailMessage,
      content: {
        sanitizedBody: [
          'Producto origen: DO26BCBH000000000XXXXXXX0016',
          'Producto destino: DO04BCBH000000000XXXXXXX0024',
          'Beneficiario: CTA DE AHORRO MÓVIL',
        ].join(' '),
      },
    },
  };
}

function linkableProduct(overrides: Record<string, unknown> = {}) {
  return {
    productId: 'account-1',
    productType: 'ACCOUNT',
    lastFour: '0016',
    isActive: true,
    institutionId: 'institution-bhd',
    institutionIsSystem: false,
    ...overrides,
  };
}

function createService(overrides?: {
  signals?: unknown[];
  findSignalMany?: jest.Mock;
  proposal?: Record<string, unknown>;
  catalog?: Partial<EmailProductProposalCatalogPort>;
}) {
  const proposals = new Map<string, Record<string, any>>();
  const evidence = new Map<string, Record<string, any>>();
  const messages = new Map<string, any>();
  const proposal = overrides?.proposal;
  if (proposal) {
    proposals.set(String(proposal.id), { ...proposal });
  }

  const prisma = {
    aiSignal: {
      findMany:
        overrides?.findSignalMany ??
        jest.fn().mockResolvedValue(overrides?.signals ?? []),
    },
    aiEmailProductProposal: {
      upsert: jest.fn(({ where, create }: any) => {
        const key = `${where.userId_deduplicationKey.userId}:${where.userId_deduplicationKey.deduplicationKey}`;
        const previous = [...proposals.values()].find(
          (item) => item.key === key,
        );
        if (previous) {
          return { id: previous.id };
        }
        const value = {
          id: `proposal-${proposals.size + 1}`,
          key,
          status: 'PENDING',
          approvedProductId: null,
          createdAt: new Date('2026-11-06T16:00:00.000Z'),
          ...create,
        };
        proposals.set(value.id, value);
        return { id: value.id };
      }),
      findUnique: jest.fn(({ where }: any) => {
        const key = `${where.userId_deduplicationKey.userId}:${where.userId_deduplicationKey.deduplicationKey}`;
        const value = [...proposals.values()].find((item) => item.key === key);
        return value ? { id: value.id, status: value.status } : null;
      }),
      findMany: jest.fn(({ where }: any) =>
        [...proposals.values()]
          .filter(
            (item) =>
              item.userId === where.userId &&
              (!where.status || item.status === where.status),
          )
          .map((item) => ({ ...item, evidence: evidenceFor(item.id) })),
      ),
      findFirst: jest.fn(({ where }: any) => {
        const value = proposals.get(where.id);
        return value?.userId === where.userId
          ? { ...value, evidence: evidenceFor(value.id) }
          : null;
      }),
      updateMany: jest.fn(({ where, data }: any) => {
        const value = proposals.get(where.id);
        if (
          !value ||
          value.userId !== where.userId ||
          (where.status && value.status !== where.status)
        ) {
          return { count: 0 };
        }
        Object.assign(value, data);
        return { count: 1 };
      }),
    },
    aiEmailProductProposalEvidence: {
      createMany: jest.fn(({ data }: any) => {
        let count = 0;
        for (const item of data) {
          const key = `${item.proposalId}:${item.messageId}`;
          if (!evidence.has(key)) {
            evidence.set(key, item);
            count += 1;
          }
        }
        return { count };
      }),
      findMany: jest.fn(({ where }: any) =>
        [...evidence.values()].filter(
          (item) =>
            item.userId === where.userId &&
            item.proposalId === where.proposalId,
        ),
      ),
    },
  };

  function evidenceFor(proposalId: string) {
    return [...evidence.values()]
      .filter((item) => item.proposalId === proposalId)
      .map((item) => ({
        ...item,
        createdAt: new Date('2026-11-06T16:01:00.000Z'),
        message: messages.get(item.messageId) ?? {
          id: item.messageId,
          fromDomain: 'bhd.com.do',
          subject: 'Transacciones entre mis productos',
          receivedAt: new Date('2026-11-06T15:12:58.000Z'),
        },
      }));
  }

  const originalUpsert = prisma.aiEmailProductProposal.upsert;
  prisma.aiEmailProductProposal.upsert = jest.fn((args: any) => {
    const result = originalUpsert(args);
    const row = proposals.get(result.id)!;
    row.userId = args.create.userId;
    return result;
  });

  for (const signal of overrides?.signals ?? []) {
    const message = (signal as any).emailMessage;
    if (message) {
      messages.set(message.id, message);
    }
  }

  const financeConsumer = {
    preview: jest.fn().mockResolvedValue({
      outcome: 'REVIEW_REQUIRED',
      reviewReasons: ['NO_LEDGER_TARGET'],
    }),
    consume: jest.fn().mockResolvedValue({
      outcome: 'APPLIED',
      domainReferences: [{ type: 'account', id: 'account-1' }],
    }),
  };
  const consumers = { get: jest.fn(() => financeConsumer) };
  const signals = {
    recordConsumerOutcome: jest.fn().mockResolvedValue(undefined),
  };
  const catalog: Partial<EmailProductProposalCatalogPort> = {
    listInstitutionCatalog: jest
      .fn()
      .mockResolvedValue(INSTITUTION_CATALOG_FIXTURE),
    prepareAccountNumber: jest.fn().mockResolvedValue({
      ciphertext: 'encrypted-account-number',
      hash: 'blind-index',
      lastFour: '0016',
    }),
    findExisting: jest.fn().mockResolvedValue(null),
    createOrReuse: jest.fn().mockResolvedValue({
      productId: 'account-1',
      duplicate: false,
    }),
    findProductForLink: jest.fn().mockResolvedValue(null),
    listInstitutions: jest.fn().mockResolvedValue([]),
    findProductMatches: jest.fn().mockResolvedValue([]),
    ...overrides?.catalog,
  };
  const catalogRegistry = { get: jest.fn(() => catalog) };
  const service = new EmailProductProposalsService(
    prisma as unknown as PrismaService,
    consumers as unknown as AiSignalConsumerRegistry,
    signals as unknown as AiSignalsService,
    catalogRegistry as unknown as EmailProductProposalCatalogRegistry,
  );
  return {
    service,
    prisma,
    proposals,
    evidence,
    catalog,
    financeConsumer,
    signals,
  };
}

describe('EmailProductProposalsService', () => {
  it('proposes the account from the trailing four of a masked IBAN', async () => {
    const { service, proposals, evidence } = createService({
      signals: [maskedIbanSignal('message-iban', '0016')],
    });

    const discovery = await service.discover({ userId: 'user-1', limit: 20 });

    expect(discovery.created).toBe(1);
    const [proposal] = [...proposals.values()];
    expect(proposal.draft).toMatchObject({
      name: 'Cuenta BHD ****0016',
      lastFour: '0016',
    });
    expect([...evidence.values()][0].evidence).toMatchObject({
      label: 'Producto origen',
      side: 'SOURCE',
      lastFour: '0016',
    });
  });

  it('proposes a Popular debit card and its associated account from one email', async () => {
    const { service, proposals, evidence } = createService({
      signals: [
        popularSignal('popular-1', {
          fromDomain: 'alertas.popularenlinea.com',
          transaction: {
            movementClass: 'ATM_WITHDRAWAL',
            last4: '5089',
            accountNumberLast4: '3447',
          },
        }),
      ],
    });

    const result = await service.discover({ userId: 'user-1', limit: 20 });

    expect(result.created).toBe(2);
    const drafts = [...proposals.values()].map((item) => item.draft);
    expect(drafts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          productType: 'CARD',
          name: 'Visa Débito Clásica',
          lastFour: '5089',
          cardType: 'DEBIT',
          network: 'VISA',
          institution: {
            name: 'Popular',
            type: 'bank',
            domain: 'popularenlinea.com',
            country: 'DO',
          },
        }),
        expect.objectContaining({
          productType: 'ACCOUNT',
          name: 'Cuenta Popular ****3447',
          lastFour: '3447',
        }),
      ]),
    );
    expect(evidence.size).toBe(2);
  });

  it('proposes a Popular payroll account and ignores a non-bank sender', async () => {
    const { service, proposals } = createService({
      signals: [
        popularSignal('popular-payroll', {
          subject: 'Notificación Depósito de Nómina',
          body: 'Le informamos que ha sido acreditado el pago de su nómina en su cuenta terminada en 3447.',
          transaction: {
            movementClass: 'PAYROLL',
            last4: null,
            accountNumberLast4: '3447',
          },
        }),
        popularSignal('not-bank', {
          fromDomain: 'example.com',
          transaction: { movementClass: 'PURCHASE', last4: '1234' },
        }),
      ],
    });

    const result = await service.discover({ userId: 'user-1', limit: 20 });

    expect(result.created).toBe(1);
    expect(result.ignored).toBe(1);
    expect([...proposals.values()][0].draft).toMatchObject({
      productType: 'ACCOUNT',
      name: 'Cuenta Popular ****3447',
      lastFour: '3447',
    });
  });

  it('proposes Qik, APAP and Banco Santa Cruz cards and ignores statement notices', async () => {
    const { service, proposals } = createService({
      signals: [
        popularSignal('qik-card', {
          fromDomain: 'qik.do',
          subject: 'Usaste tu tarjeta de crédito Qik',
          body: 'Se hizo una transacción de RD$ 150.00 en KASA con tu tarjeta crédito Qik que termina en 53*************9876.',
          transaction: {
            movementClass: 'PURCHASE',
            last4: '9876',
            accountNumberLast4: null,
            currency: 'DOP',
          },
        }),
        popularSignal('apap-card', {
          fromDomain: 'apap.com.do',
          subject: 'APAP, Notificaciones',
          body: 'Tu tarjeta de Crédito Visa Gold APAP terminada en 4021 presenta una transacción. Moneda: USD.',
          transaction: {
            movementClass: 'PURCHASE',
            last4: '4021',
            accountNumberLast4: null,
            currency: 'USD',
          },
        }),
        popularSignal('bsc-card', {
          fromDomain: 'bsc.com.do',
          subject: 'Notificación, Banco Santa Cruz',
          body: 'Te notificamos que desde tu tarjeta de Crédito Clásica terminada en 4821 fue realizada una transacción.',
          transaction: {
            movementClass: 'PURCHASE',
            last4: '4821',
            accountNumberLast4: null,
            currency: 'DOP',
          },
        }),
        popularSignal('bsc-statement', {
          fromDomain: 'santacruz.com.do',
          subject: 'Banco Santa Cruz - Estado Tarjeta de Credito (4821)',
          body: 'Adjunto te remitimos el estado de cuenta de tu Tarjeta de Crédito BSC.',
          transaction: {
            movementClass: null,
            last4: '4821',
            accountNumberLast4: null,
            currency: null,
          },
        }),
      ],
    });

    const result = await service.discover({ userId: 'user-1', limit: 20 });

    expect(result.created).toBe(3);
    expect(result.ignored).toBe(1);
    const drafts = [...proposals.values()].map((item) => item.draft);
    expect(drafts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          productType: 'CARD',
          lastFour: '9876',
          institution: {
            name: 'Qik',
            type: 'bank',
            domain: 'qik.do',
            country: 'DO',
          },
        }),
        expect.objectContaining({
          productType: 'CARD',
          lastFour: '4021',
          currency: 'USD',
          cardType: 'CREDIT',
          institution: {
            name: 'APAP',
            type: 'bank',
            domain: 'apap.com.do',
            country: 'DO',
          },
        }),
        expect.objectContaining({
          productType: 'CARD',
          lastFour: '4821',
          institution: {
            name: 'Santa Cruz',
            type: 'bank',
            domain: 'bsc.com.do',
            country: 'DO',
          },
        }),
      ]),
    );
    expect([...proposals.values()].map((item) => item.key).sort()).toEqual([
      'user-1:apap.com.do:CARD:4021',
      'user-1:bsc.com.do:CARD:4821',
      'user-1:qik.do:CARD:9876',
    ]);
  });

  it('proposes Qik destination accounts from ACH and Toke under the same key domain', async () => {
    const { service, proposals, evidence } = createService({
      signals: [
        popularSignal('qik-ach', {
          fromDomain: 'mail.qik.com.do',
          subject:
            'Titular de Prueba, has recibido un depósito a tu cuenta Qik.',
          body: 'Has recibido un depósito en tu cuenta Qik. XXXXXXX3695 Método de envío ACH.',
          transaction: {
            movementClass: 'TRANSFER_IN',
            last4: null,
            accountNumberLast4: '3695',
            currency: null,
          },
        }),
        popularSignal('qik-toke', {
          fromDomain: 'qik.com.do',
          subject: 'Te han enviado un Toke',
          body: 'Has recibido RD$ 100.00 por parte de REMITENTE DE PRUEBA en tu Cuenta en pesos *2581.',
          transaction: {
            movementClass: 'TRANSFER_IN',
            last4: null,
            accountNumberLast4: '2581',
            currency: 'DOP',
          },
        }),
      ],
    });

    const result = await service.discover({ userId: 'user-1', limit: 20 });

    expect(result.created).toBe(2);
    const drafts = [...proposals.values()].map((item) => item.draft);
    expect(drafts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          productType: 'ACCOUNT',
          name: 'Cuenta Qik ****3695',
          lastFour: '3695',
          institution: expect.objectContaining({ domain: 'qik.do' }),
        }),
        expect.objectContaining({
          productType: 'ACCOUNT',
          name: 'Cuenta Qik ****2581',
          lastFour: '2581',
          institution: expect.objectContaining({ domain: 'qik.do' }),
        }),
      ]),
    );
    expect([...evidence.values()].map((item) => item.evidence.side)).toEqual([
      'DESTINATION',
      'DESTINATION',
    ]);
  });

  it('derives the institution of an unlisted bank during discovery', async () => {
    const { service, proposals } = createService({
      signals: [
        popularSignal('generic-bank', {
          fromDomain: 'notificaciones.banco-ejemplo.com.do',
          subject: 'Notificación de consumo',
          body: 'Se realizó un consumo con tu tarjeta terminada en 4455.',
          transaction: {
            movementClass: 'PURCHASE',
            last4: '4455',
            accountNumberLast4: null,
            currency: 'DOP',
          },
        }),
      ],
    });

    const result = await service.discover({ userId: 'user-1', limit: 20 });

    expect(result.created).toBe(1);
    expect([...proposals.values()][0].draft).toMatchObject({
      productType: 'CARD',
      name: 'Tarjeta Banco Ejemplo ****4455',
      institution: {
        name: 'Banco Ejemplo',
        type: 'bank',
        domain: 'banco-ejemplo.com.do',
        country: 'DO',
      },
    });
  });

  it('does not let subdomain bank-like noise consume the discovery limit', async () => {
    const noise = Array.from({ length: 200 }, (_, index) =>
      popularSignal(`noise-${index}`, {
        fromDomain: `noticias-${index}.banco.example.com`,
        body: 'Se realizó un consumo con tu tarjeta terminada en 1234.',
        transaction: {
          movementClass: 'PURCHASE',
          last4: '1234',
          accountNumberLast4: null,
          currency: 'DOP',
        },
      }),
    );
    const unlistedBank = popularSignal('unlisted-bank', {
      fromDomain: 'notificaciones.banco-ejemplo.com.do',
      subject: 'Notificación de consumo',
      body: 'Se realizó un consumo con tu tarjeta terminada en 4455.',
      transaction: {
        movementClass: 'PURCHASE',
        last4: '4455',
        accountNumberLast4: null,
        currency: 'DOP',
      },
    });
    const findSignalMany = jest
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(noise)
      .mockResolvedValueOnce([unlistedBank]);
    const { service, proposals } = createService({ findSignalMany });

    const result = await service.discover({ userId: 'user-1', limit: 1 });

    expect(result.scanned).toBe(1);
    expect(result.created).toBe(1);
    expect(result.limitReached).toBe(true);
    expect(proposals.size).toBe(1);
    expect([...proposals.values()][0].draft).toMatchObject({
      productType: 'CARD',
      lastFour: '4455',
      institution: {
        name: 'Banco Ejemplo',
        type: 'bank',
        domain: 'banco-ejemplo.com.do',
        country: 'DO',
      },
    });
    expect(findSignalMany).toHaveBeenCalledTimes(3);
  });

  it('keeps new bank discovery idempotent on repeated manual searches', async () => {
    const { service, proposals, evidence } = createService({
      signals: [
        popularSignal('qik-card', {
          fromDomain: 'qik.do',
          subject: 'Usaste tu tarjeta de crédito Qik',
          body: 'Se hizo una transacción con tu tarjeta crédito Qik que termina en 53*************9876.',
          transaction: {
            movementClass: 'PURCHASE',
            last4: '9876',
            accountNumberLast4: null,
            currency: 'DOP',
          },
        }),
        popularSignal('apap-card', {
          fromDomain: 'apap.com.do',
          subject: 'APAP, Notificaciones',
          body: 'Tu tarjeta de Crédito Visa Gold APAP terminada en 4021 presenta una transacción.',
          transaction: {
            movementClass: 'PURCHASE',
            last4: '4021',
            accountNumberLast4: null,
            currency: 'USD',
          },
        }),
        popularSignal('bsc-card', {
          fromDomain: 'bsc.com.do',
          subject: 'Notificación, Banco Santa Cruz',
          body: 'Te notificamos que desde tu tarjeta de Crédito Clásica terminada en 4821 fue realizada una transacción.',
          transaction: {
            movementClass: 'PURCHASE',
            last4: '4821',
            accountNumberLast4: null,
            currency: 'DOP',
          },
        }),
      ],
    });

    const first = await service.discover({ userId: 'user-1', limit: 20 });
    const second = await service.discover({ userId: 'user-1', limit: 20 });

    expect(first.created).toBe(3);
    expect(first.evidenceAdded).toBe(3);
    expect(second.created).toBe(0);
    expect(second.evidenceAdded).toBe(0);
    expect(proposals.size).toBe(3);
    expect(evidence.size).toBe(3);
  });

  it.each([
    {
      bank: 'Qik',
      id: 'qik-auto',
      fromDomain: 'qik.do',
      subject: 'Usaste tu tarjeta de crédito Qik',
      body: 'Se hizo una transacción con tu tarjeta crédito Qik que termina en 53*************9876.',
      transaction: {
        movementClass: 'PURCHASE',
        last4: '9876',
        currency: 'DOP',
      },
      expectedDomain: 'qik.do',
      expectedLastFour: '9876',
    },
    {
      bank: 'APAP',
      id: 'apap-auto',
      fromDomain: 'apap.com.do',
      subject: 'APAP, Notificaciones',
      body: 'Tu tarjeta de Crédito Visa Gold APAP terminada en 4021 presenta una transacción.',
      transaction: {
        movementClass: 'PURCHASE',
        last4: '4021',
        currency: 'USD',
      },
      expectedDomain: 'apap.com.do',
      expectedLastFour: '4021',
    },
    {
      bank: 'Banco Santa Cruz',
      id: 'bsc-auto',
      fromDomain: 'bsc.com.do',
      subject: 'Notificación, Banco Santa Cruz',
      body: 'Te notificamos que desde tu tarjeta de Crédito Clásica terminada en 4821 fue realizada una transacción.',
      transaction: {
        movementClass: 'PURCHASE',
        last4: '4821',
        currency: 'DOP',
      },
      expectedDomain: 'bsc.com.do',
      expectedLastFour: '4821',
    },
  ])(
    'finds $bank through the automatic message trigger and manual search with the same draft',
    async ({
      id,
      fromDomain,
      subject,
      body,
      transaction,
      expectedDomain,
      expectedLastFour,
    }) => {
      const signal = popularSignal(id, {
        fromDomain,
        subject,
        body,
        transaction: { ...transaction, accountNumberLast4: null },
      });
      const automatic = createService({ signals: [signal] });
      const manual = createService({ signals: [signal] });

      const automaticResult = await automatic.service.discoverForMessage(
        'user-1',
        id,
      );
      const manualResult = await manual.service.discover({
        userId: 'user-1',
        limit: 20,
      });

      expect(automaticResult.created).toBe(1);
      expect(manualResult.created).toBe(1);
      const automaticDraft = [...automatic.proposals.values()][0].draft;
      expect(automaticDraft).toEqual([...manual.proposals.values()][0].draft);
      expect(automaticDraft).toMatchObject({
        productType: 'CARD',
        lastFour: expectedLastFour,
        institution: expect.objectContaining({ domain: expectedDomain }),
      });
    },
  );

  it('does not create a new bank proposal when the product already exists', async () => {
    const { service, proposals, catalog } = createService({
      signals: [
        popularSignal('qik-existing', {
          fromDomain: 'qik.do',
          subject: 'Usaste tu tarjeta de crédito Qik',
          body: 'Se hizo una transacción con tu tarjeta crédito Qik que termina en 53*************9876.',
          transaction: {
            movementClass: 'PURCHASE',
            last4: '9876',
            accountNumberLast4: null,
            currency: 'DOP',
          },
        }),
      ],
      catalog: {
        findExisting: jest.fn().mockResolvedValue({
          productId: 'existing-qik-card',
          ambiguous: false,
        }),
      },
    });

    const result = await service.discover({ userId: 'user-1', limit: 20 });

    expect(result.created).toBe(0);
    expect(result.alreadyExists).toBe(1);
    expect(proposals.size).toBe(0);
    expect(catalog.findExisting).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        productType: 'CARD',
        lastFour: '9876',
        institution: expect.objectContaining({
          name: 'Qik',
          domain: 'qik.do',
        }),
      }),
    );
  });

  it('does not recreate an APAP proposal that was discarded', async () => {
    const row = {
      id: 'proposal-apap-discarded',
      userId: 'user-1',
      productType: 'CARD',
      status: 'DISCARDED',
      draft: draft(),
      approvedProductId: null,
      createdAt: new Date('2026-11-06T16:00:00.000Z'),
    };
    const { service, proposals, evidence } = createService({
      signals: [
        popularSignal('apap-discarded', {
          fromDomain: 'apap.com.do',
          subject: 'APAP, Notificaciones',
          body: 'Tu tarjeta de Crédito Visa Gold APAP terminada en 4021 presenta una transacción.',
          transaction: {
            movementClass: 'PURCHASE',
            last4: '4021',
            accountNumberLast4: null,
            currency: 'USD',
          },
        }),
      ],
      proposal: {
        ...row,
        key: 'user-1:apap.com.do:CARD:4021',
      },
    });

    const result = await service.discover({ userId: 'user-1', limit: 20 });

    expect(result.created).toBe(0);
    expect(result.evidenceAdded).toBe(0);
    expect(result.ignored).toBe(1);
    expect(proposals.size).toBe(1);
    expect(proposals.get('proposal-apap-discarded')?.status).toBe('DISCARDED');
    expect(evidence.size).toBe(0);
  });

  it('does not recreate or add evidence to a discarded proposal', async () => {
    const row = {
      id: 'proposal-discarded',
      userId: 'user-1',
      productType: 'ACCOUNT',
      status: 'DISCARDED',
      draft: draft(),
      approvedProductId: null,
      createdAt: new Date('2026-11-06T16:00:00.000Z'),
    };
    const { service, proposals, evidence } = createService({
      signals: [
        popularSignal('popular-payroll', {
          subject: 'Notificación Depósito de Nómina',
          body: 'Le informamos que ha sido acreditado el pago de su nómina en su cuenta terminada en 3447.',
          transaction: {
            movementClass: 'PAYROLL',
            last4: null,
            accountNumberLast4: '3447',
          },
        }),
      ],
      proposal: {
        ...row,
        key: 'user-1:popularenlinea.com:ACCOUNT:3447',
      },
    });

    const result = await service.discover({ userId: 'user-1', limit: 20 });

    expect(result.created).toBe(0);
    expect(result.evidenceAdded).toBe(0);
    expect(result.ignored).toBe(1);
    expect(proposals.size).toBe(1);
    expect(proposals.get('proposal-discarded')?.status).toBe('DISCARDED');
    expect(evidence.size).toBe(0);
  });

  it('keeps automatic detection idempotent for the same message', async () => {
    const { service, proposals, evidence } = createService({
      signals: [popularSignal('popular-auto')],
    });

    const first = await service.discoverForMessage('user-1', 'popular-auto');
    const second = await service.discoverForMessage('user-1', 'popular-auto');

    expect(first.created).toBe(1);
    expect(first.evidenceAdded).toBe(1);
    expect(second.created).toBe(0);
    expect(second.evidenceAdded).toBe(0);
    expect(proposals.size).toBe(1);
    expect(evidence.size).toBe(1);
  });

  it('skips the proposal when the IBAN does not match the signal account', async () => {
    const { service, proposals } = createService({
      signals: [maskedIbanSignal('message-iban-mismatch', '0099')],
    });

    const discovery = await service.discover({ userId: 'user-1', limit: 20 });

    expect(discovery.created).toBe(0);
    expect(proposals.size).toBe(0);
  });

  it('deduplicates repeated product detections and preserves separate evidence', async () => {
    const rows = [storedSignal('message-1'), storedSignal('message-2')];
    const { service, proposals, evidence } = createService({ signals: rows });

    const result = await service.discover({ userId: 'user-1', limit: 20 });

    expect(result.created).toBe(1);
    expect(result.evidenceAdded).toBe(2);
    expect(proposals.size).toBe(1);
    expect(evidence.size).toBe(2);
  });

  it('keeps the edited suffix and encrypts an optional full number before approval', async () => {
    const row = {
      id: 'proposal-1',
      userId: 'user-1',
      productType: 'ACCOUNT',
      status: 'PENDING',
      draft: draft(),
      approvedProductId: null,
      createdAt: new Date('2026-11-06T16:00:00.000Z'),
    };
    const { service, proposals, catalog, financeConsumer, signals } =
      createService({
        proposal: row,
        signals: [
          {
            ...storedSignal('message-1'),
            emailMessage: undefined,
          },
        ],
      });
    const prisma = (service as any).prisma;
    prisma.aiEmailProductProposalEvidence.createMany({
      data: [
        {
          userId: 'user-1',
          proposalId: 'proposal-1',
          messageId: 'message-1',
          evidence: {
            label: 'Producto origen',
            lastFour: '0016',
            side: 'SOURCE',
          },
        },
      ],
    });

    await service.update('user-1', 'proposal-1', {
      name: 'Ahorros BHD',
      accountType: 'SAVINGS',
      accountNumber: '0000000016',
    });
    financeConsumer.preview.mockResolvedValue({ outcome: 'APPLIED' });
    const result = await service.approve({
      userId: 'user-1',
      proposalId: 'proposal-1',
    });
    const secondApproval = await service.approve({
      userId: 'user-1',
      proposalId: 'proposal-1',
    });

    expect(catalog.prepareAccountNumber).toHaveBeenCalledWith({
      accountNumber: '0000000016',
    });
    expect(catalog.createOrReuse).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        name: 'Ahorros BHD',
        accountType: 'SAVINGS',
        lastFour: '0016',
        accountNumberCiphertext: 'encrypted-account-number',
        accountNumberHash: 'blind-index',
      }),
    );
    expect(result.draft).not.toHaveProperty('accountNumberCiphertext');
    expect(result.draft).not.toHaveProperty('accountNumberHash');
    expect(result.draft.accountNumberProvided).toBe(true);
    expect(result.status).toBe('APPROVED');
    expect(secondApproval.status).toBe('APPROVED');
    expect(catalog.createOrReuse).toHaveBeenCalledTimes(1);
    expect(financeConsumer.consume).toHaveBeenCalledTimes(1);
    expect(signals.recordConsumerOutcome).toHaveBeenCalledTimes(1);
    expect(proposals.get('proposal-1')?.approvedProductId).toBe('account-1');
  });

  it('consumes and records the remaining review after the product blocker is resolved', async () => {
    const row = {
      id: 'proposal-1',
      userId: 'user-1',
      productType: 'ACCOUNT',
      status: 'PENDING',
      draft: draft(),
      approvedProductId: null,
      createdAt: new Date('2026-11-06T16:00:00.000Z'),
    };
    const { service, prisma, financeConsumer, signals } = createService({
      proposal: row,
      signals: [storedSignal('message-1')],
    });
    prisma.aiEmailProductProposalEvidence.createMany({
      data: [
        {
          userId: 'user-1',
          proposalId: 'proposal-1',
          messageId: 'message-1',
          evidence: {
            label: 'Producto origen',
            lastFour: '0016',
            side: 'SOURCE',
          },
        },
      ],
    });
    financeConsumer.preview.mockResolvedValue({
      outcome: 'REVIEW_REQUIRED',
      reason: 'TRANSFER_DIRECTION_AMBIGUOUS',
      reviewReasons: ['TRANSFER_DIRECTION_AMBIGUOUS'],
    });
    financeConsumer.consume.mockResolvedValue({
      outcome: 'REVIEW_REQUIRED',
      reason: 'TRANSFER_DIRECTION_AMBIGUOUS',
      domainReferences: [],
    });

    const result = await service.approve({
      userId: 'user-1',
      proposalId: 'proposal-1',
    });

    expect(financeConsumer.consume).toHaveBeenCalledTimes(1);
    expect(signals.recordConsumerOutcome).toHaveBeenCalledWith(
      'user-1',
      'signal-message-1',
      expect.objectContaining({
        outcome: 'REVIEW_REQUIRED',
        reason: 'TRANSFER_DIRECTION_AMBIGUOUS',
      }),
    );
    expect(result.approval.reevaluatedSignals).toBe(1);
  });

  it('does not create a proposal when Finance already has the matching product', async () => {
    const { service, proposals } = createService({
      signals: [storedSignal('message-1')],
      catalog: {
        findExisting: jest.fn().mockResolvedValue({
          productId: 'existing-account',
          ambiguous: false,
        }),
      },
    });

    const result = await service.discover({ userId: 'user-1' });

    expect(result.created).toBe(0);
    expect(result.alreadyExists).toBe(1);
    expect(proposals.size).toBe(0);
  });

  it('reports ambiguous compatible products without creating a proposal', async () => {
    const { service, proposals } = createService({
      signals: [storedSignal('message-1')],
      catalog: {
        findExisting: jest.fn().mockResolvedValue({
          productId: 'existing-account',
          ambiguous: true,
        }),
      },
    });

    const result = await service.discover({ userId: 'user-1' });

    expect(result.created).toBe(0);
    expect(result.ambiguous).toBe(1);
    expect(result.alreadyExists).toBe(0);
    expect(proposals.size).toBe(0);
  });

  it('keeps collecting evidence in a pending proposal when the product appears later', async () => {
    const row = {
      id: 'proposal-1',
      userId: 'user-1',
      productType: 'ACCOUNT',
      status: 'PENDING',
      draft: draft(),
      approvedProductId: null,
      createdAt: new Date('2026-11-06T16:00:00.000Z'),
    };
    const { service, proposals, evidence } = createService({
      signals: [storedSignal('message-1')],
      proposal: { ...row, key: 'user-1:bhd.com.do:ACCOUNT:0016' },
      catalog: {
        findExisting: jest.fn().mockResolvedValue({
          productId: 'existing-account',
          ambiguous: false,
        }),
      },
    });

    const result = await service.discover({ userId: 'user-1' });

    expect(result.created).toBe(0);
    expect(result.alreadyExists).toBe(0);
    expect(proposals.size).toBe(1);
    expect(evidence.size).toBe(1);
  });

  it('marks the compatible institution and the active product of a pending proposal', async () => {
    const row = {
      id: 'proposal-1',
      userId: 'user-1',
      productType: 'ACCOUNT',
      status: 'PENDING',
      draft: draft(),
      approvedProductId: null,
      createdAt: new Date('2026-11-06T16:00:00.000Z'),
    };
    const { service } = createService({
      proposal: row,
      catalog: {
        listInstitutions: jest.fn().mockResolvedValue([
          { id: 'institution-bhd', name: 'BHD', domain: 'bhd.com.do' },
          {
            id: 'institution-other',
            name: 'Banreservas',
            domain: 'banreservas.com',
          },
        ]),
        findProductMatches: jest.fn().mockResolvedValue([['account-existing']]),
      },
    });

    const [proposal] = await service.list('user-1', 'PENDING');

    expect(proposal.draft.institution.matchedInstitutionId).toBe(
      'institution-bhd',
    );
    expect(proposal.draft.institution.matchedInstitutionIds).toEqual([
      'institution-bhd',
    ]);
    expect(proposal.matchedProductId).toBe('account-existing');
    expect(proposal.matchedProductIds).toEqual(['account-existing']);
  });

  it('does not pick one product when several are compatible', async () => {
    const row = {
      id: 'proposal-1',
      userId: 'user-1',
      productType: 'ACCOUNT',
      status: 'PENDING',
      draft: draft(),
      approvedProductId: null,
      createdAt: new Date('2026-11-06T16:00:00.000Z'),
    };
    const { service } = createService({
      proposal: row,
      catalog: {
        findProductMatches: jest
          .fn()
          .mockResolvedValue([['account-a', 'account-b']]),
      },
    });

    const [proposal] = await service.list('user-1', 'PENDING');

    expect(proposal.matchedProductId).toBeNull();
    expect(proposal.matchedProductIds).toEqual(['account-a', 'account-b']);
  });

  it('reports several compatible institutions as ambiguous', async () => {
    const row = {
      id: 'proposal-1',
      userId: 'user-1',
      productType: 'ACCOUNT',
      status: 'PENDING',
      draft: draft(),
      approvedProductId: null,
      createdAt: new Date('2026-11-06T16:00:00.000Z'),
    };
    const { service } = createService({
      proposal: row,
      catalog: {
        listInstitutions: jest.fn().mockResolvedValue([
          { id: 'institution-a', name: 'BHD', domain: 'bhd.com.do' },
          { id: 'institution-b', name: 'Banco BHD', domain: 'BHD.com.do' },
        ]),
      },
    });

    const [proposal] = await service.list('user-1', 'PENDING');

    expect(proposal.draft.institution.matchedInstitutionId).toBeNull();
    expect(proposal.draft.institution.matchedInstitutionIds).toEqual([
      'institution-a',
      'institution-b',
    ]);
  });

  it('reports no compatible institution when none matches', async () => {
    const row = {
      id: 'proposal-1',
      userId: 'user-1',
      productType: 'ACCOUNT',
      status: 'PENDING',
      draft: draft(),
      approvedProductId: null,
      createdAt: new Date('2026-11-06T16:00:00.000Z'),
    };
    const { service } = createService({
      proposal: row,
      catalog: {
        listInstitutions: jest.fn().mockResolvedValue([
          {
            id: 'institution-other',
            name: 'Banreservas',
            domain: 'banreservas.com',
          },
        ]),
      },
    });

    const [proposal] = await service.list('user-1', 'PENDING');

    expect(proposal.draft.institution.matchedInstitutionId).toBeNull();
    expect(proposal.draft.institution.matchedInstitutionIds).toEqual([]);
    expect(proposal.matchedProductId).toBeNull();
  });

  it('links an existing product, keeps the evidence and reevaluates the signals', async () => {
    const row = {
      id: 'proposal-1',
      userId: 'user-1',
      productType: 'ACCOUNT',
      status: 'PENDING',
      draft: draft(),
      approvedProductId: null,
      createdAt: new Date('2026-11-06T16:00:00.000Z'),
    };
    const { service, prisma, proposals, catalog, financeConsumer, signals } =
      createService({
        proposal: row,
        signals: [storedSignal('message-1')],
        catalog: {
          findProductForLink: jest.fn().mockResolvedValue(linkableProduct()),
        },
      });
    prisma.aiEmailProductProposalEvidence.createMany({
      data: [
        {
          userId: 'user-1',
          proposalId: 'proposal-1',
          messageId: 'message-1',
          evidence: {},
        },
      ],
    });
    financeConsumer.preview.mockResolvedValue({ outcome: 'APPLIED' });

    const approval = await service.approve({
      userId: 'user-1',
      proposalId: 'proposal-1',
      productId: 'account-1',
    });

    expect(catalog.createOrReuse).not.toHaveBeenCalled();
    expect(catalog.prepareAccountNumber).not.toHaveBeenCalled();
    expect(proposals.get('proposal-1')?.approvedProductId).toBe('account-1');
    expect(approval.status).toBe('APPROVED');
    expect(approval.approval).toEqual({
      duplicate: false,
      productId: 'account-1',
      reevaluatedSignals: 1,
    });
    expect(financeConsumer.consume).toHaveBeenCalledTimes(1);
    expect(signals.recordConsumerOutcome).toHaveBeenCalledTimes(1);
  });

  it('records the last four of the product created with the native form', async () => {
    const row = {
      id: 'proposal-1',
      userId: 'user-1',
      productType: 'ACCOUNT',
      status: 'PENDING',
      draft: draft(),
      approvedProductId: null,
      createdAt: new Date('2026-11-06T16:00:00.000Z'),
    };
    const { service, proposals } = createService({
      proposal: row,
      catalog: {
        findProductForLink: jest
          .fn()
          .mockResolvedValue(linkableProduct({ lastFour: '9999' })),
      },
    });

    const approvedProposal = await service.approve({
      userId: 'user-1',
      proposalId: 'proposal-1',
      productId: 'account-1',
    });

    expect(approvedProposal.draft.lastFour).toBe('9999');
    expect(proposals.get('proposal-1')?.draft.lastFour).toBe('9999');
  });

  it('approves again with the same product without reevaluating twice', async () => {
    const row = {
      id: 'proposal-1',
      userId: 'user-1',
      productType: 'ACCOUNT',
      status: 'APPROVED',
      draft: draft(),
      approvedProductId: 'account-1',
      createdAt: new Date('2026-11-06T16:00:00.000Z'),
    };
    const { service, catalog, financeConsumer } = createService({
      proposal: row,
      signals: [storedSignal('message-1')],
    });

    const repeatedApproval = await service.approve({
      userId: 'user-1',
      proposalId: 'proposal-1',
      productId: 'account-1',
    });

    expect(repeatedApproval.status).toBe('APPROVED');
    expect(repeatedApproval).not.toHaveProperty('approval');
    expect(catalog.findProductForLink).not.toHaveBeenCalled();
    expect(financeConsumer.consume).not.toHaveBeenCalled();
  });

  it('rejects a proposal already approved with another product', async () => {
    const row = {
      id: 'proposal-1',
      userId: 'user-1',
      productType: 'ACCOUNT',
      status: 'APPROVED',
      draft: draft(),
      approvedProductId: 'account-1',
      createdAt: new Date('2026-11-06T16:00:00.000Z'),
    };
    const { service } = createService({ proposal: row });

    await expect(
      service.approve({
        userId: 'user-1',
        proposalId: 'proposal-1',
        productId: 'account-2',
      }),
    ).rejects.toThrow('La propuesta ya está aprobada con otro producto');
  });

  it('rejects a discarded proposal', async () => {
    const row = {
      id: 'proposal-1',
      userId: 'user-1',
      productType: 'ACCOUNT',
      status: 'DISCARDED',
      draft: draft(),
      approvedProductId: null,
      createdAt: new Date('2026-11-06T16:00:00.000Z'),
    };
    const { service, catalog } = createService({ proposal: row });

    await expect(
      service.approve({
        userId: 'user-1',
        proposalId: 'proposal-1',
        productId: 'account-1',
      }),
    ).rejects.toThrow('La propuesta no está pendiente de aprobación');
    expect(catalog.findProductForLink).not.toHaveBeenCalled();
  });

  it('rejects a product that does not exist for the user', async () => {
    const row = {
      id: 'proposal-1',
      userId: 'user-1',
      productType: 'ACCOUNT',
      status: 'PENDING',
      draft: draft(),
      approvedProductId: null,
      createdAt: new Date('2026-11-06T16:00:00.000Z'),
    };
    const { service } = createService({ proposal: row });

    await expect(
      service.approve({
        userId: 'user-1',
        proposalId: 'proposal-1',
        productId: 'missing',
      }),
    ).rejects.toThrow('Producto no encontrado');
  });

  it('rejects an archived product', async () => {
    const row = {
      id: 'proposal-1',
      userId: 'user-1',
      productType: 'ACCOUNT',
      status: 'PENDING',
      draft: draft(),
      approvedProductId: null,
      createdAt: new Date('2026-11-06T16:00:00.000Z'),
    };
    const { service } = createService({
      proposal: row,
      catalog: {
        findProductForLink: jest
          .fn()
          .mockResolvedValue(linkableProduct({ isActive: false })),
      },
    });

    await expect(
      service.approve({
        userId: 'user-1',
        proposalId: 'proposal-1',
        productId: 'account-1',
      }),
    ).rejects.toThrow('El producto está archivado; desarchívalo o elige otro');
  });

  it('rejects a product of another type', async () => {
    const row = {
      id: 'proposal-1',
      userId: 'user-1',
      productType: 'ACCOUNT',
      status: 'PENDING',
      draft: draft(),
      approvedProductId: null,
      createdAt: new Date('2026-11-06T16:00:00.000Z'),
    };
    const { service } = createService({
      proposal: row,
      catalog: {
        findProductForLink: jest
          .fn()
          .mockResolvedValue(linkableProduct({ productType: 'CARD' })),
      },
    });

    await expect(
      service.approve({
        userId: 'user-1',
        proposalId: 'proposal-1',
        productId: 'account-1',
      }),
    ).rejects.toThrow('La propuesta es de cuenta y el producto es de tarjeta');
  });

  it('rejects a product without last four digits', async () => {
    const row = {
      id: 'proposal-1',
      userId: 'user-1',
      productType: 'ACCOUNT',
      status: 'PENDING',
      draft: draft(),
      approvedProductId: null,
      createdAt: new Date('2026-11-06T16:00:00.000Z'),
    };
    const { service } = createService({
      proposal: row,
      catalog: {
        findProductForLink: jest
          .fn()
          .mockResolvedValue(linkableProduct({ lastFour: null })),
      },
    });

    await expect(
      service.approve({
        userId: 'user-1',
        proposalId: 'proposal-1',
        productId: 'account-1',
      }),
    ).rejects.toThrow(
      'El producto no tiene últimos 4 dígitos; no se puede verificar la propuesta',
    );
  });

  it('rejects a cash product', async () => {
    const row = {
      id: 'proposal-1',
      userId: 'user-1',
      productType: 'ACCOUNT',
      status: 'PENDING',
      draft: draft(),
      approvedProductId: null,
      createdAt: new Date('2026-11-06T16:00:00.000Z'),
    };
    const { service } = createService({
      proposal: row,
      catalog: {
        findProductForLink: jest
          .fn()
          .mockResolvedValue(linkableProduct({ institutionId: null })),
      },
    });

    await expect(
      service.approve({
        userId: 'user-1',
        proposalId: 'proposal-1',
        productId: 'account-1',
      }),
    ).rejects.toThrow('Vincula un producto de una institución, no de Efectivo');
  });

  it('answers 404 when approving a proposal that does not exist', async () => {
    const { service } = createService();

    await expect(
      service.approve({ userId: 'user-1', proposalId: 'proposal-1' }),
    ).rejects.toThrow(NotFoundException);
  });
});

describe('EmailProductProposalsService discard', () => {
  function proposalRow(
    overrides?: Record<string, unknown>,
  ): Record<string, unknown> {
    return {
      id: 'proposal-1',
      userId: 'user-1',
      productType: 'ACCOUNT',
      status: 'PENDING',
      draft: draft(),
      approvedProductId: null,
      createdAt: new Date('2026-11-06T16:00:00.000Z'),
      ...overrides,
    };
  }

  it('marks a pending proposal as discarded', async () => {
    const { service } = createService({ proposal: proposalRow() });

    const discarded = await service.discard('user-1', 'proposal-1');

    expect(discarded.status).toBe('DISCARDED');
  });

  it('answers 404 for a proposal that does not exist', async () => {
    const { service } = createService();

    await expect(service.discard('user-1', 'proposal-1')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('answers 404 for a proposal of another user', async () => {
    const { service } = createService({
      proposal: proposalRow({ userId: 'user-2' }),
    });

    await expect(service.discard('user-1', 'proposal-1')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('answers 409 for a proposal that is no longer pending', async () => {
    const { service } = createService({
      proposal: proposalRow({ status: 'DISCARDED' }),
    });

    await expect(service.discard('user-1', 'proposal-1')).rejects.toThrow(
      ConflictException,
    );
  });

  it('answers 409 when another write resolved the proposal first', async () => {
    const { service, prisma, proposals } = createService({
      proposal: proposalRow(),
    });
    prisma.aiEmailProductProposal.updateMany.mockImplementationOnce(() => {
      proposals.get('proposal-1')!.status = 'APPROVED';
      return Promise.resolve({ count: 0 });
    });

    await expect(service.discard('user-1', 'proposal-1')).rejects.toThrow(
      ConflictException,
    );
  });

  it('answers 404 when the proposal disappears during the discard', async () => {
    const { service, prisma, proposals } = createService({
      proposal: proposalRow(),
    });
    prisma.aiEmailProductProposal.updateMany.mockImplementationOnce(() => {
      proposals.delete('proposal-1');
      return Promise.resolve({ count: 0 });
    });

    await expect(service.discard('user-1', 'proposal-1')).rejects.toThrow(
      NotFoundException,
    );
  });
});

describe('EmailProductProposalsService fund account proposals', () => {
  function fundSignal(id: string) {
    return {
      id: `signal-${id}`,
      userId: 'user-1',
      type: 'FINANCE.TRANSACTION_DETECTED',
      domain: 'FINANCE',
      sourceType: 'EMAIL_MESSAGE',
      sourceId: id,
      payload: {
        transaction: {
          movementClass: 'OTHER',
          accountNumberLast4: '1001',
          merchant: 'FONDO DE PENSIONES T-3',
          serviceProvider: 'FONDO DE PENSIONES T-3',
          serviceName: 'Aporte Alcanza',
        },
      },
      occurredAt: new Date('2026-12-11T11:55:00.000Z'),
      detectedAt: new Date('2026-12-11T11:55:00.000Z'),
      emailMessage: {
        id,
        fromDomain: 'bhd.com.do',
        subject: 'Pago de servicio recurrente satisfactorio',
        receivedAt: new Date('2026-12-11T11:55:00.000Z'),
        content: {
          sanitizedBody:
            'Producto origen: DO00BCBH000000000XXXXXXX1001 Monto: 500.00 Proveedor del servicio: FONDO DE PENSIONES T-3 Servicio: Aporte Alcanza',
        },
      },
    };
  }

  it('proposes an investment account without number when Finance reports the fund account missing', async () => {
    const { service, proposals, financeConsumer, catalog } = createService({
      signals: [fundSignal('fund-message-1')],
    });
    financeConsumer.preview.mockResolvedValue({
      outcome: 'REVIEW_REQUIRED',
      reason: 'TRANSFER_FUND_ACCOUNT_NOT_FOUND',
      reviewReasons: ['TRANSFER_FUND_ACCOUNT_NOT_FOUND'],
    });

    const result = await service.discoverForMessage('user-1', 'fund-message-1');

    expect(result.created).toBe(1);
    const proposal = [...proposals.values()][0];
    expect(proposal.draft).toMatchObject({
      productType: 'ACCOUNT',
      name: 'Cuenta Alcanza',
      lastFour: null,
      accountType: 'INVESTMENT',
      currency: 'DOP',
      institution: {
        name: 'Alcanza',
        type: 'broker',
        domain: 'alcanza.com.do',
        country: 'DO',
      },
    });
    expect(proposal.deduplicationKey).toBe(
      'alcanza.com.do:ACCOUNT:INVESTMENT:alcanza',
    );
    expect(catalog.listInstitutions).toHaveBeenCalledWith('user-1');
  });

  it('approves the fund account proposal without number and reevaluates its signal', async () => {
    const row = {
      id: 'proposal-fund-1',
      userId: 'user-1',
      productType: 'ACCOUNT',
      status: 'PENDING',
      draft: {
        productType: 'ACCOUNT',
        name: 'Cuenta Alcanza',
        lastFour: null,
        currency: 'DOP',
        accountType: 'INVESTMENT',
        cardType: null,
        network: null,
        accountId: null,
        institution: {
          name: 'Alcanza',
          type: 'broker',
          domain: 'alcanza.com.do',
          country: 'DO',
        },
        accountNumberCiphertext: null,
        accountNumberHash: null,
      },
      approvedProductId: null,
      createdAt: new Date('2026-12-11T12:00:00.000Z'),
    };
    const { service, prisma, catalog, financeConsumer, signals } =
      createService({
        proposal: row,
        signals: [fundSignal('fund-message-2')],
      });
    prisma.aiEmailProductProposalEvidence.createMany({
      data: [
        {
          userId: 'user-1',
          proposalId: 'proposal-fund-1',
          messageId: 'fund-message-2',
          evidence: { label: 'Fondo', lastFour: null, side: 'DESTINATION' },
        },
      ],
    });
    financeConsumer.preview.mockResolvedValue({ outcome: 'APPLIED' });
    financeConsumer.consume.mockResolvedValue({
      outcome: 'APPLIED',
      domainReferences: [{ type: 'FinTransaction', id: 'transfer-1' }],
    });

    const approved = await service.approve({
      userId: 'user-1',
      proposalId: 'proposal-fund-1',
    });

    expect(catalog.createOrReuse).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        productType: 'ACCOUNT',
        lastFour: null,
        accountType: 'INVESTMENT',
      }),
    );
    expect(approved.status).toBe('APPROVED');
    expect(approved.approval?.reevaluatedSignals).toBe(1);
    expect(financeConsumer.consume).toHaveBeenCalledTimes(1);
    expect(signals.recordConsumerOutcome).toHaveBeenCalledTimes(1);
  });
});
