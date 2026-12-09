import {
  MAX_MEMORY_CHARS,
  MEMORY_CONTEXT_CHARS,
  MEMORY_CONTEXT_LIMIT,
  memoryContentError,
  memoryContextLines,
  memoryModuleFromRoute,
  normalizeMemoryContent,
} from './ai-memory-rules';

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
