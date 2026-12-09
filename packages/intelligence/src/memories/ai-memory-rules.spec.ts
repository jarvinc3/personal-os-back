import {
  isMemoryUnused,
  MAX_MEMORY_CHARS,
  MEMORY_CONTEXT_CHARS,
  MEMORY_CONTEXT_LIMIT,
  MEMORY_UNUSED_MONTHS,
  memoryContentError,
  memoryContextLines,
  memoryModuleFromRoute,
  normalizeMemoryContent,
} from './ai-memory-rules';
import { shiftUtcMonths } from '../shared/utc-months';

describe('normalizeMemoryContent', () => {
  it('deja una sola línea sin espacios de sobra', () => {
    expect(normalizeMemoryContent('  El café   va en\nComida  ')).toBe(
      'El café va en Comida',
    );
  });
});

describe('memoryContentError', () => {
  it('exige un dato', () => {
    expect(memoryContentError('   ')).toBe(
      'Escribe el dato que quieres recordar.',
    );
  });

  it('rechaza un dato demasiado largo', () => {
    expect(memoryContentError('a'.repeat(MAX_MEMORY_CHARS + 1))).toBe(
      `El dato no puede pasar de ${MAX_MEMORY_CHARS} caracteres.`,
    );
  });

  it('rechaza números de cuenta y de tarjeta', () => {
    expect(memoryContentError('Mi cuenta es 1234567890123456')).toBe(
      'No guardo números de cuenta ni de tarjeta.',
    );
  });

  it('rechaza contraseñas, tokens y códigos de seguridad', () => {
    expect(memoryContentError('Mi contraseña es hola')).toBe(
      'No guardo contraseñas.',
    );
    expect(memoryContentError('El token del banco es abc')).toBe(
      'No guardo tokens ni claves.',
    );
    expect(memoryContentError('CVV 123')).toBe(
      'No guardo códigos de seguridad.',
    );
  });

  it('acepta un dato normal', () => {
    expect(memoryContentError('El café va en Comida')).toBeNull();
  });
});

describe('memoryModuleFromRoute', () => {
  it('toma el primer segmento de la ruta', () => {
    expect(memoryModuleFromRoute('/finance/transactions')).toBe('finance');
    expect(memoryModuleFromRoute('/finance')).toBe('finance');
  });

  it('sin ruta no hay módulo', () => {
    expect(memoryModuleFromRoute(undefined)).toBeNull();
    expect(memoryModuleFromRoute('')).toBeNull();
    expect(memoryModuleFromRoute('/')).toBeNull();
  });
});

describe('isMemoryUnused', () => {
  const now = new Date('2026-12-09T10:00:00.000Z');

  it('marca la memoria sin uso durante 6 meses o más', () => {
    expect(
      isMemoryUnused(
        {
          lastUsedAt: shiftUtcMonths(now, -MEMORY_UNUSED_MONTHS),
          createdAt: now,
        },
        now,
      ),
    ).toBe(true);
  });

  it('no marca la memoria usada hace menos de 6 meses', () => {
    expect(
      isMemoryUnused(
        { lastUsedAt: shiftUtcMonths(now, -5), createdAt: now },
        now,
      ),
    ).toBe(false);
  });

  it('sin uso registrado cuenta desde la creación', () => {
    expect(
      isMemoryUnused(
        { lastUsedAt: null, createdAt: shiftUtcMonths(now, -7) },
        now,
      ),
    ).toBe(true);
    expect(isMemoryUnused({ lastUsedAt: null, createdAt: now }, now)).toBe(
      false,
    );
  });

  it('ajusta el día al último del mes de destino', () => {
    const endOfAugust = new Date('2026-08-31T00:00:00.000Z');

    expect(
      isMemoryUnused(
        { lastUsedAt: new Date('2026-02-27T00:00:00.000Z'), createdAt: now },
        endOfAugust,
      ),
    ).toBe(true);
    expect(
      isMemoryUnused(
        { lastUsedAt: new Date('2026-03-01T00:00:00.000Z'), createdAt: now },
        endOfAugust,
      ),
    ).toBe(false);
  });
});

describe('memoryContextLines', () => {
  it('numera las memorias y respeta la cantidad', () => {
    const lines = memoryContextLines(
      Array.from(
        { length: MEMORY_CONTEXT_LIMIT + 5 },
        (_, index) => `dato ${index}`,
      ),
    );

    expect(lines).toHaveLength(MEMORY_CONTEXT_LIMIT);
    expect(lines[0]).toBe('- dato 0');
  });

  it('corta cuando el bloque pasa el máximo de caracteres', () => {
    const lines = memoryContextLines([
      'a'.repeat(MEMORY_CONTEXT_CHARS - 2),
      'otro dato',
    ]);

    expect(lines).toEqual([`- ${'a'.repeat(MEMORY_CONTEXT_CHARS - 2)}`]);
  });
});
