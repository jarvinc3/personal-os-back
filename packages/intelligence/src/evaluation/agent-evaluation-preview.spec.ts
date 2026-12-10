import {
  AI_EVALUATION_PREVIEW_MATCH,
  classifyPreviewMatch,
  previewsMatch,
} from './agent-evaluation-preview';

const PREVIEW = {
  summary: 'Se borra la cuenta Ahorros y sus 142 movimientos',
  total: 143,
  examples: [{ label: 'Ahorros', detail: 'la cuenta que se borra' }],
  warnings: ['El registro queda en la papelera 30 días.'],
};

describe('previewsMatch', () => {
  it('coincide con el mismo total, resumen y ejemplos', () => {
    expect(
      previewsMatch({
        expected: {
          summary: PREVIEW.summary,
          total: PREVIEW.total,
          examples: PREVIEW.examples,
        },
        actual: PREVIEW,
      }),
    ).toBe(true);
  });

  it('ignora los espacios sobrantes del texto', () => {
    expect(
      previewsMatch({
        expected: {
          summary: `  ${PREVIEW.summary}  `,
          total: PREVIEW.total,
          examples: [{ label: ' Ahorros ', detail: 'la cuenta que se borra' }],
        },
        actual: PREVIEW,
      }),
    ).toBe(true);
  });

  it('falla cuando el total cambia', () => {
    expect(
      previewsMatch({
        expected: { summary: PREVIEW.summary, total: 142, examples: [] },
        actual: PREVIEW,
      }),
    ).toBe(false);
  });

  it('falla cuando el resumen cambia o un ejemplo falta', () => {
    expect(
      previewsMatch({
        expected: {
          summary: 'Se borra la cuenta Ahorros',
          total: PREVIEW.total,
          examples: PREVIEW.examples,
        },
        actual: PREVIEW,
      }),
    ).toBe(false);
    expect(
      previewsMatch({
        expected: {
          summary: PREVIEW.summary,
          total: PREVIEW.total,
          examples: [],
        },
        actual: PREVIEW,
      }),
    ).toBe(false);
  });

  it('compara el detalle opcional de cada ejemplo', () => {
    expect(
      previewsMatch({
        expected: {
          summary: PREVIEW.summary,
          total: PREVIEW.total,
          examples: [{ label: 'Ahorros' }],
        },
        actual: { ...PREVIEW, examples: [{ label: 'Ahorros' }] },
      }),
    ).toBe(true);
  });
});

describe('classifyPreviewMatch', () => {
  it('no califica un caso sin vista previa declarada', () => {
    expect(classifyPreviewMatch({ expected: undefined, actual: PREVIEW })).toBe(
      AI_EVALUATION_PREVIEW_MATCH.NOT_GRADED,
    );
  });

  it('no califica cuando la vista previa calculada falta', () => {
    expect(
      classifyPreviewMatch({
        expected: {
          summary: PREVIEW.summary,
          total: PREVIEW.total,
          examples: [],
        },
        actual: null,
      }),
    ).toBe(AI_EVALUATION_PREVIEW_MATCH.NOT_GRADED);
  });

  it('marca el fallo cuando la tarjeta no coincide', () => {
    expect(
      classifyPreviewMatch({
        expected: { summary: 'Otra cosa', total: 1, examples: [] },
        actual: PREVIEW,
      }),
    ).toBe(AI_EVALUATION_PREVIEW_MATCH.MISS);
  });
});
