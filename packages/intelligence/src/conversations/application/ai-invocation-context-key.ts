import { createHash } from 'node:crypto';
import type { AiInvocationContext } from '@personal-os/core';

/**
 * Vista canónica de una conversación: ruta, vista o hoja y entidad. Los filtros
 * quedan fuera a propósito, para que cambiar el mes o una búsqueda no fragmente
 * el historial (decisión del owner, 2 dic 2026).
 */
export type AiInvocationContextView = {
  route: string;
  view?: string;
  sheet?: string;
  entityRef?: { type: string; id: string };
};

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
        .map(([key, item]) => [key, canonicalize(item)]),
    );
  }
  return value;
}

export function aiInvocationContextView(
  context: AiInvocationContext,
): AiInvocationContextView {
  return {
    route: context.route,
    ...(context.view ? { view: context.view } : {}),
    ...(context.sheet ? { sheet: context.sheet } : {}),
    ...(context.entityRef
      ? {
          entityRef: {
            type: context.entityRef.type,
            id: context.entityRef.id.toLowerCase(),
          },
        }
      : {}),
  };
}

/** Clave de equivalencia de vista; el dueño se comprueba siempre aparte. */
export function aiInvocationContextKey(context: AiInvocationContext): string {
  return createHash('sha256')
    .update(JSON.stringify(canonicalize(aiInvocationContextView(context))))
    .digest('hex');
}

/**
 * Lee un contexto persistido sin confiar en su forma. La entidad se valida
 * contra el usuario cuando se resuelve, no aquí.
 */
export function readInvocationContext(
  value: unknown,
): AiInvocationContext | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  const candidate = value as {
    route?: unknown;
    view?: unknown;
    sheet?: unknown;
    entityRef?: unknown;
  };
  if (typeof candidate.route !== 'string' || !candidate.route) {
    return null;
  }
  const entityRef = readEntityRef(candidate.entityRef);
  return {
    route: candidate.route,
    ...(typeof candidate.view === 'string' && candidate.view
      ? { view: candidate.view }
      : {}),
    ...(typeof candidate.sheet === 'string' && candidate.sheet
      ? { sheet: candidate.sheet }
      : {}),
    ...(entityRef ? { entityRef } : {}),
  };
}

function readEntityRef(
  value: unknown,
): AiInvocationContext['entityRef'] | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }
  const candidate = value as { type?: unknown; id?: unknown };
  if (typeof candidate.type !== 'string' || typeof candidate.id !== 'string') {
    return undefined;
  }
  return {
    type: candidate.type as NonNullable<
      AiInvocationContext['entityRef']
    >['type'],
    id: candidate.id,
  };
}
