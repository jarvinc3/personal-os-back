import type {
  AiCapabilityDescriptor,
  JsonObject,
} from '@personal-os/contracts';

type AiCapabilityEffect = AiCapabilityDescriptor['effect'];

/** Textos de una herramienta: en curso, terminada y fallida. */
export type AiToolLabels = {
  start: string;
  end: string;
  failure: string;
  summary: string;
};

/** Lo que la etiqueta puede leer de los argumentos: nada crudo. */
type ToolLabelBuilder = {
  effect: AiCapabilityEffect;
  subject: (args: JsonObject) => string;
  summary: string;
  /** Texto de la acción ya aplicada, con sus números y sin datos crudos. */
  applied: (payload: JsonObject, appliedResult: JsonObject | null) => string;
};

const MONTH_NAMES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
] as const;

const CATEGORY_MAX_CHARS = 40;
const MONEY_FORMAT = new Intl.NumberFormat('es-DO', {
  maximumFractionDigits: 2,
});

/** Un importe decimal del back como texto legible; null si no lo es. */
function moneyLabel(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d+(\.\d{1,2})?$/.test(value)) {
    return null;
  }
  const amount = Number(value);
  return Number.isFinite(amount) ? MONEY_FORMAT.format(amount) : null;
}
const GENERIC_LABELS: AiToolLabels = {
  start: 'Consultando tus datos…',
  end: 'Consulté tus datos',
  failure: 'No pude completar esa consulta',
  summary: 'Consulta',
};

/**
 * Un `AAAA-MM` válido se lee por su mes; cualquier otra cosa cae al texto
 * genérico. La etiqueta nunca repite el valor crudo del argumento.
 */
function monthName(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const match = /^\d{4}-(0[1-9]|1[0-2])$/.exec(value);
  return match ? (MONTH_NAMES[Number(match[1]) - 1] ?? null) : null;
}

function categoryName(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= CATEGORY_MAX_CHARS
    ? trimmed
    : null;
}

/**
 * Una etiqueta por capacidad registrada, con el efecto que declara. La prueba
 * de arquitectura compara este registro con el de capacidades: una capacidad
 * sin etiqueta rompe la suite.
 */
const TOOL_LABELS: Record<string, ToolLabelBuilder> = {
  finance_monthly_summary: {
    effect: 'READ',
    subject: (args) => {
      const month = monthName(args.month);
      return month ? `el resumen de ${month}` : 'el resumen del mes';
    },
    summary: 'Resumen del mes',
    applied: (payload) => {
      const month = monthName(payload.month);
      return month ? `Resumen de ${month}` : 'Resumen del mes';
    },
  },
  finance_budget_overview: {
    effect: 'READ',
    subject: (args) => {
      const month = monthName(args.month);
      return month
        ? `los presupuestos de ${month}`
        : 'los presupuestos del mes';
    },
    summary: 'Presupuestos del mes',
    applied: (payload) => {
      const month = monthName(payload.month);
      return month ? `Presupuestos de ${month}` : 'Presupuestos del mes';
    },
  },
  finance_budget_update_limit: {
    effect: 'WRITE',
    subject: (args) => {
      const category = categoryName(args.categoryName);
      return category ? `el tope de ${category}` : 'el tope del presupuesto';
    },
    summary: 'Cambio de tope',
    applied: (payload, appliedResult) => {
      const category = categoryName(payload.categoryName);
      const subject = `Tope de ${category ?? 'presupuesto'}`;
      const from = moneyLabel(payload.currentLimit);
      const to = moneyLabel(
        appliedResult?.limitAmount ?? payload.proposedLimit,
      );
      // Sin los dos importes, la etiqueta nombra el cambio y no inventa cifras.
      return from && to ? `${subject} ${from} → ${to}` : subject;
    },
  },
};

/** Texto legible de una acción ya aplicada, o null si no hay etiqueta. */
export function appliedActionLabel({
  capabilityId,
  payload,
  appliedResult,
}: {
  capabilityId: string;
  payload: JsonObject;
  appliedResult: JsonObject | null;
}): string | null {
  const label = TOOL_LABELS[capabilityId];
  return label ? label.applied(payload, appliedResult) : null;
}

/** Las capacidades con etiqueta, para la prueba de arquitectura. */
export function labelledCapabilities(): readonly {
  capabilityId: string;
  effect: AiCapabilityEffect;
}[] {
  return Object.entries(TOOL_LABELS).map(([capabilityId, label]) => ({
    capabilityId,
    effect: label.effect,
  }));
}

/**
 * Etiquetas en español para una llamada. Solo se derivan del nombre de la
 * capacidad y de los dos argumentos que ya se muestran en la app; el resto de
 * los argumentos y cualquier resultado quedan fuera.
 */
export function aiToolLabels({
  capabilityId,
  arguments: args,
}: {
  capabilityId: string;
  arguments: JsonObject;
}): AiToolLabels | null {
  const label = TOOL_LABELS[capabilityId];
  if (!label) {
    return null;
  }
  const subject = label.subject(args);
  return label.effect === 'WRITE'
    ? {
        start: `Preparando ${subject}…`,
        end: `Dejé ${subject} para confirmar`,
        failure: `No pude preparar ${subject}`,
        summary: label.summary,
      }
    : {
        start: `Consultando ${subject}…`,
        end: `Consulté ${subject}`,
        failure: `No pude leer ${subject}`,
        summary: label.summary,
      };
}

/** Etiqueta final de una llamada, o los textos genéricos si no hay registro. */
export function toolCallLabel({
  capabilityId,
  arguments: args,
  ok,
}: {
  capabilityId: string;
  arguments: JsonObject;
  ok: boolean;
}): string {
  const labels = aiToolLabels({ capabilityId, arguments: args });
  if (!labels) {
    return ok ? GENERIC_LABELS.end : GENERIC_LABELS.failure;
  }
  return ok ? labels.end : labels.failure;
}

/** Textos del arranque, para el evento `tool_start`. */
export function toolStartLabel({
  capabilityId,
  arguments: args,
}: {
  capabilityId: string;
  arguments: JsonObject;
}): string {
  return (
    aiToolLabels({ capabilityId, arguments: args })?.start ??
    GENERIC_LABELS.start
  );
}

/** Resumen corto y seguro, para el evento `tool_end` y el historial. */
export function toolSummary({
  capabilityId,
  arguments: args,
}: {
  capabilityId: string;
  arguments: JsonObject;
}): string {
  return (
    aiToolLabels({ capabilityId, arguments: args })?.summary ??
    GENERIC_LABELS.summary
  );
}

/** Efecto declarado por la etiqueta; una capacidad desconocida se lee como lectura. */
export function toolCallEffect(capabilityId: string): AiCapabilityEffect {
  return TOOL_LABELS[capabilityId]?.effect ?? 'READ';
}
