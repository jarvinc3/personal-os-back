import {
  RAW_BODY_RETENTION_DAYS,
  purgeableRawBodyFilter,
  rawBodyRetentionCutoff,
  rawBodyRetentionExpiresAt,
} from './ai-email-retention';

describe('rawBodyRetentionExpiresAt', () => {
  it('vence 7 días después de importar el correo', () => {
    expect(RAW_BODY_RETENTION_DAYS).toBe(7);
    expect(
      rawBodyRetentionExpiresAt(new Date('2026-12-01T00:00:00.000Z')),
    ).toEqual(new Date('2026-12-08T00:00:00.000Z'));
  });
});

describe('rawBodyRetentionCutoff', () => {
  it('retrocede 7 días desde el momento de la purga', () => {
    expect(
      rawBodyRetentionCutoff(new Date('2026-12-09T02:00:00.000Z')),
    ).toEqual(new Date('2026-12-02T02:00:00.000Z'));
  });
});

describe('purgeableRawBodyFilter', () => {
  const now = new Date('2026-12-09T02:00:00.000Z');

  it('toma solo los cuerpos con contenido importado antes del corte', () => {
    expect(purgeableRawBodyFilter({ now, reviewedMessageIds: [] })).toEqual({
      rawBody: { not: null },
      message: {
        createdAt: { lte: new Date('2026-12-02T02:00:00.000Z') },
        NOT: {
          processingStatus: { notIn: ['PROCESSED', 'DISCARDED'] },
        },
      },
    });
  });

  it('excluye los correos que ya tienen verificación humana', () => {
    expect(
      purgeableRawBodyFilter({
        now,
        reviewedMessageIds: ['message-1', 'message-2'],
      }),
    ).toEqual({
      rawBody: { not: null },
      message: {
        createdAt: { lte: new Date('2026-12-02T02:00:00.000Z') },
        NOT: {
          processingStatus: { notIn: ['PROCESSED', 'DISCARDED'] },
          id: { notIn: ['message-1', 'message-2'] },
        },
      },
    });
  });
});
