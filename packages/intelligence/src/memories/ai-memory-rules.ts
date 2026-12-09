/** Un dato recordado es una frase corta: lo que no cabe se rechaza. */
export const MAX_MEMORY_CHARS = 280;

/** Tope de memorias confirmadas por usuario. */
export const MAX_CONFIRMED_MEMORIES = 100;

/** Cuántas memorias entran al contexto del modelo. */
export const MEMORY_CONTEXT_LIMIT = 12;

/** Recorte total del bloque de memorias dentro del prompt. */
export const MEMORY_CONTEXT_CHARS = 1_200;

const SENSITIVE_PATTERNS: readonly { pattern: RegExp; reason: string }[] = [
  {
    pattern: /\b\d{12,19}\b/,
    reason: 'No guardo números de cuenta ni de tarjeta.',
  },
  {
    pattern: /\b(?:cvv|cvc|nip|pin)\b\s*[:=]?\s*\d{3,6}\b/i,
    reason: 'No guardo códigos de seguridad.',
  },
  {
    pattern: /\b(?:contrase[ñn]a|password|passwd|clave)\b/i,
    reason: 'No guardo contraseñas.',
  },
  {
    pattern: /\b(?:token|api[_-]?key|secret|secreto)\b/i,
    reason: 'No guardo tokens ni claves.',
  },
];

/** Una sola línea, sin espacios de sobra. */
export function normalizeMemoryContent(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

/** Motivo en español cuando el dato no se puede guardar; null si es válido. */
export function memoryContentError(value: string): string | null {
  const content = normalizeMemoryContent(value);
  if (!content) {
    return 'Escribe el dato que quieres recordar.';
  }
  if (content.length > MAX_MEMORY_CHARS) {
    return `El dato no puede pasar de ${MAX_MEMORY_CHARS} caracteres.`;
  }
  const sensitive = SENSITIVE_PATTERNS.find(({ pattern }) =>
    pattern.test(content),
  );
  return sensitive?.reason ?? null;
}

/** Módulo del contexto de invocación: la primera parte de la ruta. */
export function memoryModuleFromRoute(
  route: string | null | undefined,
): string | null {
  if (typeof route !== 'string') {
    return null;
  }
  const [segment] = route.split('/').filter(Boolean);
  return segment ?? null;
}

/** El bloque de memorias para el prompt, recortado por cantidad y caracteres. */
export function memoryContextLines(
  contents: readonly string[],
): readonly string[] {
  const lines: string[] = [];
  let used = 0;
  for (const content of contents.slice(0, MEMORY_CONTEXT_LIMIT)) {
    const line = `- ${content}`;
    if (used + line.length > MEMORY_CONTEXT_CHARS) {
      break;
    }
    lines.push(line);
    used += line.length;
  }
  return lines;
}
