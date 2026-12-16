import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AiEvidenceService } from './ai-evidence.service';

const reclassification = {
  reclassifyAfterMessageVerification: jest
    .fn()
    .mockResolvedValue({ requeued: 0 }),
  reclassifyAfterReviewGroupVerification: jest
    .fn()
    .mockResolvedValue({ requeued: 0 }),
};

type StoredMessage = {
  id: string;
  userId: string;
  fromAddress: string;
  subject: string;
  templateFingerprint: string | null;
  receivedAt: Date;
};

type StoredItem = {
  sourceId: string;
  partition: 'TRAIN' | 'VALIDATION' | 'HOLDOUT';
};

function makePrisma({
  messages,
  items,
  verifiedIds = [],
}: {
  messages: StoredMessage[];
  items: StoredItem[];
  verifiedIds?: string[];
}) {
  const prisma = {
    aiDataset: {
      upsert: jest
        .fn()
        .mockResolvedValue({ id: 'dataset-1', name: 'EMAIL_V1' }),
    },
    aiDatasetItem: {
      findMany: jest.fn(
        ({ where }: { where?: { sourceId?: { in?: string[] } } }) => {
          const requested = where?.sourceId?.in;
          return Promise.resolve(
            items
              .filter((item) => !requested || requested.includes(item.sourceId))
              .map((item) => ({ ...item, userId: 'user-1' })),
          );
        },
      ),
      findFirst: jest.fn(({ where }: { where: { sourceId?: string } }) =>
        Promise.resolve(
          items.some((item) => item.sourceId === where.sourceId)
            ? { partition: 'TRAIN' }
            : null,
        ),
      ),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    aiEmailMessage: {
      findMany: jest.fn(
        (command: {
          where?: {
            id?: string | { in?: string[] };
            fromAddress?: string;
            templateFingerprint?: string | null;
            userId?: string;
          };
          select?: Record<string, boolean>;
        }) => {
          const where = command.where ?? {};
          const matched = messages.filter((message) => {
            const idMatches =
              where.id === undefined ||
              (typeof where.id === 'string'
                ? message.id === where.id
                : (where.id.in?.includes(message.id) ?? true));
            return (
              (where.userId === undefined || message.userId === where.userId) &&
              idMatches &&
              (where.fromAddress === undefined ||
                message.fromAddress === where.fromAddress) &&
              (where.templateFingerprint === undefined ||
                message.templateFingerprint === where.templateFingerprint)
            );
          });
          return Promise.resolve(
            matched.map((message) =>
              command.select?.subject
                ? {
                    id: message.id,
                    subject: message.subject,
                    fromAddress: message.fromAddress,
                  }
                : { id: message.id },
            ),
          );
        },
      ),
      findFirst: jest.fn(
        (command: {
          where?: { id?: string; userId?: string };
          select?: Record<string, boolean>;
        }) => {
          const where = command.where ?? {};
          const message = messages.find(
            (candidate) =>
              (where.id === undefined || candidate.id === where.id) &&
              (where.userId === undefined || candidate.userId === where.userId),
          );
          return Promise.resolve(
            message
              ? {
                  id: message.id,
                  subject: message.subject,
                  fromAddress: message.fromAddress,
                }
              : null,
          );
        },
      ),
    },
    aiHumanVerification: {
      findMany: jest.fn(
        ({ where }: { where: { targetId?: { in?: string[] } } }) =>
          Promise.resolve(
            (where.targetId?.in ?? [])
              .filter((id) => verifiedIds.includes(id))
              .map((targetId) => ({ targetId })),
          ),
      ),
    },
  };
  const service = new AiEvidenceService(
    prisma as never,
    reclassification as never,
  );
  return { service, prisma };
}

const bankMessages: StoredMessage[] = [
  {
    id: 'm-1',
    userId: 'user-1',
    fromAddress: 'avisos@banco.com',
    subject: 'Consumo aprobado',
    templateFingerprint: 'fp-banco',
    receivedAt: new Date('2026-12-09T10:00:00.000Z'),
  },
  {
    id: 'm-2',
    userId: 'user-1',
    fromAddress: 'avisos@banco.com',
    subject: 'Consumo rechazado',
    templateFingerprint: 'fp-banco',
    receivedAt: new Date('2026-12-09T11:00:00.000Z'),
  },
  {
    id: 'm-3',
    userId: 'user-1',
    fromAddress: 'avisos@banco.com',
    subject: 'Consumo verificable',
    templateFingerprint: 'fp-banco',
    receivedAt: new Date('2026-12-09T12:00:00.000Z'),
  },
];

const bankItems: StoredItem[] = [
  { sourceId: 'm-1', partition: 'TRAIN' },
  { sourceId: 'm-2', partition: 'HOLDOUT' },
  { sourceId: 'm-3', partition: 'TRAIN' },
];

describe('AiEvidenceService vistas previas de verificación', () => {
  it('cuenta los pendientes del grupo, excluye HOLDOUT y no repite ya verificados', async () => {
    const { service } = makePrisma({
      messages: bankMessages,
      items: bankItems,
      verifiedIds: ['m-3'],
    });

    const preview = await service.previewReviewGroupVerification('user-1', {
      fromAddress: 'avisos@banco.com',
      templateFingerprint: 'fp-banco',
      verdict: 'CONFIRMED',
      relevance: true,
    });

    expect(preview).toEqual({
      fromAddress: 'avisos@banco.com',
      templateFingerprint: 'fp-banco',
      pending: 1,
      holdoutExcluded: 1,
      alreadyVerified: 1,
      samples: [
        {
          id: 'm-1',
          subject: 'Consumo aprobado',
          fromAddress: 'avisos@banco.com',
        },
      ],
    });
  });

  it('responde no encontrado si el grupo no tiene correos propios', async () => {
    const { service } = makePrisma({
      messages: bankMessages,
      items: bankItems,
    });

    await expect(
      service.previewReviewGroupVerification('user-1', {
        fromAddress: 'otro@banco.com',
        verdict: 'CONFIRMED',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rechaza etiquetas inválidas antes de calcular la vista previa', async () => {
    const { service } = makePrisma({
      messages: bankMessages,
      items: bankItems,
    });

    await expect(
      service.previewReviewGroupVerification('user-1', {
        fromAddress: 'avisos@banco.com',
        verdict: 'CORRECTED',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('resume la selección en el orden pedido y exige todos los correos propios', async () => {
    const { service } = makePrisma({
      messages: bankMessages,
      items: bankItems,
    });

    const preview = await service.previewReviewSelectionVerification('user-1', {
      messageIds: ['m-2', 'm-1'],
      verdict: 'CONFIRMED',
    });

    expect(preview).toEqual({
      total: 2,
      samples: [
        {
          id: 'm-2',
          subject: 'Consumo rechazado',
          fromAddress: 'avisos@banco.com',
        },
        {
          id: 'm-1',
          subject: 'Consumo aprobado',
          fromAddress: 'avisos@banco.com',
        },
      ],
    });

    await expect(
      service.previewReviewSelectionVerification('user-1', {
        messageIds: ['m-1', 'm-ajeno'],
        verdict: 'CONFIRMED',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('revisa un correo propio y responde no encontrado si es ajeno', async () => {
    const { service } = makePrisma({
      messages: bankMessages,
      items: bankItems,
    });

    await expect(
      service.previewMessageVerification('user-1', 'm-1', {
        verdict: 'CORRECTED',
        relevance: true,
      }),
    ).resolves.toEqual({
      id: 'm-1',
      subject: 'Consumo aprobado',
      fromAddress: 'avisos@banco.com',
    });

    await expect(
      service.previewMessageVerification('user-1', 'm-ajeno', {
        verdict: 'CONFIRMED',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
