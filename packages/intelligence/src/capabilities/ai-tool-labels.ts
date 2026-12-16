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

const RELEASE_VERSION_PATTERN = /^\d+\.\d+\.\d+$/;

function releaseVersionName(value: unknown): string | null {
  return typeof value === 'string' && RELEASE_VERSION_PATTERN.test(value)
    ? value
    : null;
}

/** La moneda como texto legible: ISO en mayúsculas o nada. */
function currencyName(value: unknown): string | null {
  return typeof value === 'string' && /^[A-Z]{3}$/.test(value) ? value : null;
}

const WEEKDAY_NAMES = [
  'domingo',
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
] as const;

function weekdayName(value: unknown): string {
  return typeof value === 'number' && WEEKDAY_NAMES[value]
    ? WEEKDAY_NAMES[value]
    : 'el día elegido';
}

/** El slug de un módulo, solo si es un texto corto y presentable. */
function moduleSlugName(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= CATEGORY_MAX_CHARS
    ? trimmed
    : null;
}

function movementAmountLabel(
  payload: JsonObject,
  appliedResult: JsonObject | null,
): string | null {
  return moneyLabel(appliedResult?.amount ?? payload.amount);
}

/** «Gasto», «Ingreso» o el texto genérico, según el tipo del movimiento. */
function movementKind(value: unknown): string {
  return value === 'CREDIT' ? 'Ingreso' : 'Gasto';
}

/**
 * Una etiqueta por capacidad registrada, con el efecto que declara. La prueba
 * de arquitectura compara este registro con el de capacidades: una capacidad
 * sin etiqueta rompe la suite.
 */
/** La etiqueta de un borrado: dice qué entidad se fue a la papelera. */
function deletionLabel(subject: string, applied: string): ToolLabelBuilder {
  return {
    effect: 'WRITE',
    subject: () => subject,
    summary: 'Borrar',
    applied: (_payload, appliedResult) => {
      const name = categoryName(appliedResult?.name);
      return name ? `${applied}: ${name}` : applied;
    },
  };
}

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
  finance_transaction_list: {
    effect: 'READ',
    subject: (args) => {
      const month = monthName(args.month);
      return month ? `los movimientos de ${month}` : 'tus movimientos';
    },
    summary: 'Movimientos',
    applied: (payload) => {
      const month = monthName(payload.month);
      return month ? `Movimientos de ${month}` : 'Movimientos';
    },
  },
  finance_transaction_get: {
    effect: 'READ',
    subject: () => 'el movimiento',
    summary: 'Movimiento',
    applied: () => 'Movimiento',
  },
  finance_account_list: {
    effect: 'READ',
    subject: () => 'tus cuentas',
    summary: 'Cuentas',
    applied: () => 'Cuentas',
  },
  finance_card_list: {
    effect: 'READ',
    subject: () => 'tus tarjetas',
    summary: 'Tarjetas',
    applied: () => 'Tarjetas',
  },
  finance_category_list: {
    effect: 'READ',
    subject: () => 'tus categorías',
    summary: 'Categorías',
    applied: () => 'Categorías',
  },
  finance_spending_by_category: {
    effect: 'READ',
    subject: (args) => {
      const month = monthName(args.month);
      return month
        ? `el gasto por categoría de ${month}`
        : 'el gasto por categoría';
    },
    summary: 'Gasto por categoría',
    applied: (payload) => {
      const month = monthName(payload.month);
      return month ? `Gasto de ${month}` : 'Gasto por categoría';
    },
  },
  finance_transaction_create: {
    effect: 'WRITE',
    subject: (args) => {
      const merchant = categoryName(args.merchant);
      const kind = movementKind(args.type).toLowerCase();
      return merchant ? `el ${kind} en ${merchant}` : `el ${kind}`;
    },
    summary: 'Registro de movimiento',
    applied: (payload, appliedResult) => {
      const kind = movementKind(payload.type);
      const merchant = categoryName(payload.merchant);
      const amount = movementAmountLabel(payload, appliedResult);
      if (!amount) {
        return merchant ? `${kind} en ${merchant}` : kind;
      }
      return merchant
        ? `${kind} de ${amount} en ${merchant}`
        : `${kind} de ${amount}`;
    },
  },
  finance_transaction_update: {
    effect: 'WRITE',
    subject: () => 'el movimiento',
    summary: 'Cambio de movimiento',
    applied: () => 'Movimiento actualizado',
  },
  finance_transaction_confirm: {
    effect: 'WRITE',
    subject: () => 'el movimiento pendiente',
    summary: 'Confirmar movimiento',
    applied: () => 'Movimiento confirmado',
  },
  finance_transfer_create: {
    effect: 'WRITE',
    subject: () => 'la transferencia',
    summary: 'Transferencia',
    applied: (payload, appliedResult) => {
      const amount = movementAmountLabel(payload, appliedResult);
      return amount ? `Transferencia de ${amount}` : 'Transferencia';
    },
  },
  finance_card_payment_create: {
    effect: 'WRITE',
    subject: () => 'el pago de tarjeta',
    summary: 'Pago de tarjeta',
    applied: (payload, appliedResult) => {
      const amount = movementAmountLabel(payload, appliedResult);
      return amount ? `Pago de tarjeta de ${amount}` : 'Pago de tarjeta';
    },
  },
  finance_balance_adjust: {
    effect: 'WRITE',
    subject: () => 'el saldo',
    summary: 'Ajuste de saldo',
    applied: (payload, appliedResult) => {
      const amount = moneyLabel(appliedResult?.balance ?? payload.balance);
      return amount ? `Saldo de ${amount}` : 'Ajuste de saldo';
    },
  },
  finance_category_create: {
    effect: 'WRITE',
    subject: () => 'la categoría',
    summary: 'Nueva categoría',
    applied: (payload, appliedResult) => {
      const name = categoryName(appliedResult?.name ?? payload.name);
      return name ? `Categoría ${name}` : 'Categoría nueva';
    },
  },
  finance_budget_create: {
    effect: 'WRITE',
    subject: () => 'el presupuesto',
    summary: 'Nuevo presupuesto',
    applied: (payload, appliedResult) => {
      const name = categoryName(appliedResult?.categoryName ?? payload.name);
      const amount = moneyLabel(
        appliedResult?.amountLimit ?? payload.amountLimit,
      );
      if (!amount) {
        return name ? `Presupuesto de ${name}` : 'Presupuesto nuevo';
      }
      return name
        ? `Presupuesto de ${name}: ${amount}`
        : `Presupuesto de ${amount}`;
    },
  },
  finance_savings_goal_list: {
    effect: 'READ',
    subject: () => 'tus metas de ahorro',
    summary: 'Metas de ahorro',
    applied: () => 'Metas de ahorro',
  },
  finance_savings_goal_create: {
    effect: 'WRITE',
    subject: () => 'la meta de ahorro',
    summary: 'Nueva meta',
    applied: (payload, appliedResult) => {
      const name = categoryName(appliedResult?.name ?? payload.name);
      return name ? `Meta ${name}` : 'Meta nueva';
    },
  },
  finance_savings_goal_update: {
    effect: 'WRITE',
    subject: () => 'la meta de ahorro',
    summary: 'Cambio de meta',
    applied: (payload, appliedResult) => {
      const name = categoryName(appliedResult?.name ?? payload.name);
      return name ? `Meta ${name}` : 'Meta actualizada';
    },
  },
  finance_savings_goal_allocate: {
    effect: 'WRITE',
    subject: () => 'el apartado de la meta',
    summary: 'Aporte a la meta',
    applied: (payload, appliedResult) => {
      const amount = movementAmountLabel(payload, appliedResult);
      return amount ? `Aporte de ${amount}` : 'Aporte a la meta';
    },
  },
  finance_loan_list: {
    effect: 'READ',
    subject: () => 'tus préstamos',
    summary: 'Préstamos',
    applied: () => 'Préstamos',
  },
  finance_loan_schedule: {
    effect: 'READ',
    subject: () => 'el plan de cuotas',
    summary: 'Plan de cuotas',
    applied: () => 'Plan de cuotas',
  },
  finance_loan_prepayment_preview: {
    effect: 'READ',
    subject: () => 'la vista previa del prepago',
    summary: 'Vista previa del prepago',
    applied: () => 'Vista previa del prepago',
  },
  finance_loan_pay_installment: {
    effect: 'WRITE',
    subject: () => 'el pago de la cuota',
    summary: 'Pago de cuota',
    applied: (payload, appliedResult) => {
      const amount = moneyLabel(appliedResult?.paidAmount ?? payload.amount);
      return amount ? `Cuota de ${amount}` : 'Cuota pagada';
    },
  },
  finance_loan_prepay: {
    effect: 'WRITE',
    subject: () => 'el prepago',
    summary: 'Prepago',
    applied: (payload, appliedResult) => {
      const amount = movementAmountLabel(payload, appliedResult);
      return amount ? `Prepago de ${amount}` : 'Prepago';
    },
  },
  finance_receivable_list: {
    effect: 'READ',
    subject: () => 'tus cobros',
    summary: 'Cobros',
    applied: () => 'Cobros',
  },
  finance_receivable_get: {
    effect: 'READ',
    subject: () => 'el cobro',
    summary: 'Cobro',
    applied: () => 'Cobro',
  },
  finance_receivable_payment_record: {
    effect: 'WRITE',
    subject: () => 'el pago del cobro',
    summary: 'Pago de cobro',
    applied: (payload, appliedResult) => {
      const amount = movementAmountLabel(payload, appliedResult);
      return amount ? `Cobro de ${amount}` : 'Cobro registrado';
    },
  },
  finance_transaction_link: {
    effect: 'WRITE',
    subject: () => 'el vínculo del movimiento',
    summary: 'Vínculo',
    applied: (_payload, appliedResult) => {
      const label = categoryName(appliedResult?.label);
      return label ? `Movimiento ligado a ${label}` : 'Movimiento ligado';
    },
  },
  finance_subscription_list: {
    effect: 'READ',
    subject: () => 'tus suscripciones',
    summary: 'Suscripciones',
    applied: () => 'Suscripciones',
  },
  finance_subscription_summary: {
    effect: 'READ',
    subject: () => 'el resumen de tus suscripciones',
    summary: 'Resumen de suscripciones',
    applied: () => 'Resumen de suscripciones',
  },
  finance_subscription_upcoming: {
    effect: 'READ',
    subject: () => 'tus próximos cobros',
    summary: 'Próximos cobros',
    applied: () => 'Próximos cobros',
  },
  finance_subscription_alert_list: {
    effect: 'READ',
    subject: () => 'las alertas de tus suscripciones',
    summary: 'Alertas de suscripciones',
    applied: () => 'Alertas de suscripciones',
  },
  finance_subscription_pause: {
    effect: 'WRITE',
    subject: () => 'la pausa de la suscripción',
    summary: 'Pausa de suscripción',
    applied: (_payload, appliedResult) => {
      const name = categoryName(appliedResult?.name);
      return name ? `Suscripción pausada: ${name}` : 'Suscripción pausada';
    },
  },
  finance_subscription_resume: {
    effect: 'WRITE',
    subject: () => 'la reanudación de la suscripción',
    summary: 'Reanudar suscripción',
    applied: (_payload, appliedResult) => {
      const name = categoryName(appliedResult?.name);
      return name ? `Suscripción reanudada: ${name}` : 'Suscripción reanudada';
    },
  },
  finance_subscription_alert_dismiss: {
    effect: 'WRITE',
    subject: () => 'las alertas de suscripciones',
    summary: 'Descartar alertas',
    applied: (_payload, appliedResult) => {
      const dismissed = appliedResult?.dismissed;
      return typeof dismissed === 'number' && dismissed > 0
        ? `Alertas descartadas: ${dismissed}`
        : 'Alertas descartadas';
    },
  },
  finance_subscription_payment_record: {
    effect: 'WRITE',
    subject: () => 'el pago de la suscripción',
    summary: 'Pago de suscripción',
    applied: (payload, appliedResult) => {
      const amount = movementAmountLabel(payload, appliedResult);
      return amount ? `Suscripción de ${amount}` : 'Pago de suscripción';
    },
  },
  finance_recurring_list: {
    effect: 'READ',
    subject: () => 'tus pagos recurrentes',
    summary: 'Pagos recurrentes',
    applied: () => 'Pagos recurrentes',
  },
  finance_merchant_list: {
    effect: 'READ',
    subject: () => 'tus comercios',
    summary: 'Comercios',
    applied: () => 'Comercios',
  },
  finance_merchant_create: {
    effect: 'WRITE',
    subject: () => 'el comercio',
    summary: 'Comercio',
    applied: (payload, appliedResult) => {
      const name = categoryName(appliedResult?.name ?? payload.name);
      return name ? `Comercio ${name}` : 'Comercio creado';
    },
  },
  finance_merchant_duplicate_dismiss: {
    effect: 'WRITE',
    subject: () => 'el duplicado del comercio',
    summary: 'Duplicado descartado',
    applied: () => 'No es un duplicado',
  },
  finance_spending_over_time: {
    effect: 'READ',
    subject: () => 'tu gasto en el tiempo',
    summary: 'Gasto en el tiempo',
    applied: () => 'Gasto en el tiempo',
  },
  finance_weekly_summary: {
    effect: 'READ',
    subject: () => 'el resumen de la semana',
    summary: 'Resumen semanal',
    applied: () => 'Resumen semanal',
  },
  finance_balance_sheet: {
    effect: 'READ',
    subject: () => 'tu patrimonio',
    summary: 'Patrimonio',
    applied: () => 'Patrimonio',
  },
  finance_bank_charge_list: {
    effect: 'READ',
    subject: () => 'los cargos del banco',
    summary: 'Cargos bancarios',
    applied: () => 'Cargos bancarios',
  },
  finance_card_statement_list: {
    effect: 'READ',
    subject: () => 'los estados de cuenta',
    summary: 'Estados de cuenta',
    applied: () => 'Estados de cuenta',
  },
  finance_card_statement_get: {
    effect: 'READ',
    subject: () => 'el estado de cuenta',
    summary: 'Estado de cuenta',
    applied: () => 'Estado de cuenta',
  },
  finance_institution_list: {
    effect: 'READ',
    subject: () => 'tus instituciones',
    summary: 'Instituciones',
    applied: () => 'Instituciones',
  },
  finance_base_currency_update: {
    effect: 'WRITE',
    subject: () => 'la moneda base',
    summary: 'Moneda base',
    applied: (_payload, appliedResult) => {
      const next = currencyName(appliedResult?.baseCurrency);
      return next ? `Moneda base ${next}` : 'Moneda base cambiada';
    },
  },
  finance_exchange_rate_list: {
    effect: 'READ',
    subject: () => 'los tipos de cambio',
    summary: 'Tipos de cambio',
    applied: () => 'Tipos de cambio',
  },
  finance_notification_preferences_update: {
    effect: 'WRITE',
    subject: () => 'los avisos de Finanzas',
    summary: 'Avisos de Finanzas',
    applied: () => 'Avisos de Finanzas',
  },
  user_profile_get: {
    effect: 'READ',
    subject: () => 'tu perfil',
    summary: 'Perfil',
    applied: () => 'Perfil',
  },
  user_profile_update: {
    effect: 'WRITE',
    subject: () => 'tu perfil',
    summary: 'Perfil',
    applied: (_payload, appliedResult) => {
      const locale = categoryName(appliedResult?.locale);
      return locale ? `Perfil (${locale})` : 'Perfil actualizado';
    },
  },
  user_week_start_update: {
    effect: 'WRITE',
    subject: () => 'el inicio de semana',
    summary: 'Inicio de semana',
    applied: (_payload, appliedResult) =>
      appliedResult?.weekStartsOn === undefined
        ? 'Inicio de semana'
        : `Semana desde ${weekdayName(appliedResult.weekStartsOn)}`,
  },
  user_release_notes_seen_mark: {
    effect: 'WRITE',
    subject: (args) => {
      const version = releaseVersionName(args.version);
      return version
        ? `la versión ${version} de Novedades`
        : 'la versión de Novedades';
    },
    summary: 'Novedades vistas',
    applied: (payload, appliedResult) => {
      const version = releaseVersionName(
        appliedResult?.version ?? payload.version,
      );
      return version
        ? `Versión de Novedades vista: ${version}`
        : 'Novedades vistas';
    },
  },
  user_module_toggle: {
    effect: 'WRITE',
    subject: (args) => {
      const slug = moduleSlugName(args.slug);
      return slug ? `el módulo ${slug}` : 'un módulo';
    },
    summary: 'Módulo',
    applied: (payload, appliedResult) => {
      const slug = moduleSlugName(appliedResult?.slug ?? payload.slug);
      const state =
        appliedResult?.isEnabled === false ? 'apagado' : 'encendido';
      return slug ? `Módulo ${slug} ${state}` : `Módulo ${state}`;
    },
  },
  user_module_settings_update: {
    effect: 'WRITE',
    subject: (args) => {
      const slug = moduleSlugName(args.slug);
      return slug ? `los ajustes de ${slug}` : 'los ajustes del módulo';
    },
    summary: 'Ajustes del módulo',
    applied: (payload, appliedResult) => {
      const slug = moduleSlugName(appliedResult?.slug ?? payload.slug);
      return slug ? `Ajustes de ${slug}` : 'Ajustes del módulo';
    },
  },
  notification_preferences_update: {
    effect: 'WRITE',
    subject: () => 'tus preferencias de notificaciones',
    summary: 'Notificaciones',
    applied: () => 'Preferencias de notificaciones',
  },
  notification_list: {
    effect: 'READ',
    subject: () => 'tus notificaciones',
    summary: 'Notificaciones',
    applied: () => 'Notificaciones',
  },
  notification_unread_count: {
    effect: 'READ',
    subject: () => 'tus notificaciones sin leer',
    summary: 'Notificaciones sin leer',
    applied: () => 'Notificaciones sin leer',
  },
  notification_create: {
    effect: 'WRITE',
    subject: (args) => {
      const title = categoryName(args.title);
      return title ? `el aviso ${title}` : 'el aviso';
    },
    summary: 'Nuevo aviso',
    applied: (payload, appliedResult) => {
      const title = categoryName(appliedResult?.title ?? payload.title);
      return title ? `Aviso ${title}` : 'Aviso creado';
    },
  },
  notification_mark_read: {
    effect: 'WRITE',
    subject: () => 'las notificaciones',
    summary: 'Notificaciones leídas',
    applied: (_payload, appliedResult) => {
      const updated = appliedResult?.updated;
      return typeof updated === 'number' && updated > 0
        ? `Notificaciones leídas: ${updated}`
        : 'Notificaciones leídas';
    },
  },
  finance_account_delete: deletionLabel('la cuenta', 'Cuenta borrada'),
  finance_card_delete: deletionLabel('la tarjeta', 'Tarjeta borrada'),
  finance_institution_delete: deletionLabel(
    'la institución',
    'Institución borrada',
  ),
  finance_loan_delete: deletionLabel('el préstamo', 'Préstamo borrado'),
  finance_transaction_delete: deletionLabel(
    'el movimiento',
    'Movimiento borrado',
  ),
  finance_category_delete: deletionLabel('la categoría', 'Categoría borrada'),
  finance_budget_delete: deletionLabel('el presupuesto', 'Presupuesto borrado'),
  finance_merchant_delete: deletionLabel('el comercio', 'Comercio borrado'),
  finance_receivable_delete: deletionLabel('el cobro', 'Cobro borrado'),
  finance_savings_goal_delete: deletionLabel(
    'la meta de ahorro',
    'Meta borrada',
  ),
  finance_recycle_bin_list: {
    effect: 'READ',
    subject: () => 'la papelera',
    summary: 'Papelera',
    applied: () => 'Papelera',
  },
  finance_recycle_bin_restore: {
    effect: 'WRITE',
    subject: () => 'el registro de la papelera',
    summary: 'Restaurar',
    applied: (_payload, appliedResult) => {
      const label = categoryName(appliedResult?.label);
      return label ? `Restaurado ${label}` : 'Restaurado desde la papelera';
    },
  },
  finance_transaction_reverse: {
    effect: 'WRITE',
    subject: () => 'la reversión del movimiento',
    summary: 'Reversión',
    applied: () => 'Movimiento reversado',
  },
  finance_transfer_reverse: {
    effect: 'WRITE',
    subject: () => 'la reversión de la transferencia',
    summary: 'Reversión',
    applied: () => 'Transferencia reversada',
  },
  finance_transaction_merge: {
    effect: 'WRITE',
    subject: () => 'la unión de los movimientos',
    summary: 'Unir duplicados',
    applied: () => 'Duplicado unido',
  },
  finance_transaction_unlink: {
    effect: 'WRITE',
    subject: () => 'el vínculo del movimiento',
    summary: 'Desvincular',
    applied: (_payload, appliedResult) => {
      const label = categoryName(appliedResult?.label);
      return label
        ? `Movimiento desvinculado de ${label}`
        : 'Movimiento desvinculado';
    },
  },
  finance_statement_import_apply: {
    effect: 'WRITE',
    subject: () => 'el estado de cuenta',
    summary: 'Estado de cuenta',
    applied: (_payload, appliedResult) => {
      const created = appliedResult?.created;
      return typeof created === 'number'
        ? `Estado de cuenta aplicado: ${created} movimientos`
        : 'Estado de cuenta aplicado';
    },
  },
  finance_merchant_merge: {
    effect: 'WRITE',
    subject: () => 'la fusión de comercios',
    summary: 'Fusionar comercios',
    applied: (_payload, appliedResult) => {
      const name = categoryName(appliedResult?.targetName);
      return name ? `Comercios fusionados en ${name}` : 'Comercios fusionados';
    },
  },
  finance_subscription_cancel: {
    effect: 'WRITE',
    subject: () => 'la cancelación',
    summary: 'Cancelar suscripción',
    applied: (_payload, appliedResult) => {
      const name = categoryName(appliedResult?.name);
      return name ? `Suscripción ${name} cancelada` : 'Suscripción cancelada';
    },
  },
  finance_receivable_write_off: {
    effect: 'WRITE',
    subject: () => 'el castigo del cobro',
    summary: 'Castigar cobro',
    applied: (_payload, appliedResult) => {
      const amount = moneyLabel(appliedResult?.writtenOffAmount);
      return amount ? `Cobro castigado: ${amount}` : 'Cobro castigado';
    },
  },
  finance_reconciliation_preview: {
    effect: 'READ',
    subject: () => 'la conciliación',
    summary: 'Conciliación',
    applied: () => 'Conciliación',
  },
  finance_reconciliation_apply: {
    effect: 'WRITE',
    subject: () => 'la conciliación',
    summary: 'Conciliar',
    applied: (_payload, appliedResult) => {
      const difference = moneyLabel(appliedResult?.difference);
      return difference ? `Conciliado: ${difference}` : 'Conciliado';
    },
  },
  finance_account_create: {
    effect: 'WRITE',
    subject: () => 'la cuenta',
    summary: 'Cuenta nueva',
    applied: (payload, appliedResult) => {
      const name = categoryName(appliedResult?.name ?? payload.name);
      return name ? `Cuenta ${name}` : 'Cuenta nueva';
    },
  },
  finance_account_update: {
    effect: 'WRITE',
    subject: () => 'la cuenta',
    summary: 'Cambio de cuenta',
    applied: (payload, appliedResult) => {
      const name = categoryName(appliedResult?.name ?? payload.name);
      return name ? `Cuenta ${name}` : 'Cuenta actualizada';
    },
  },
  finance_card_create: {
    effect: 'WRITE',
    subject: () => 'la tarjeta',
    summary: 'Tarjeta nueva',
    applied: (payload, appliedResult) => {
      const name = categoryName(appliedResult?.name ?? payload.name);
      return name ? `Tarjeta ${name}` : 'Tarjeta nueva';
    },
  },
  finance_card_update: {
    effect: 'WRITE',
    subject: () => 'la tarjeta',
    summary: 'Cambio de tarjeta',
    applied: (payload, appliedResult) => {
      const name = categoryName(appliedResult?.name ?? payload.name);
      return name ? `Tarjeta ${name}` : 'Tarjeta actualizada';
    },
  },
  finance_card_balance_update: {
    effect: 'WRITE',
    subject: () => 'el saldo de la tarjeta',
    summary: 'Saldo de tarjeta',
    applied: (payload, appliedResult) => {
      const amount = moneyLabel(appliedResult?.balance ?? payload.balance);
      return amount ? `Saldo de tarjeta ${amount}` : 'Saldo de tarjeta';
    },
  },
  finance_card_credit_limit_update: {
    effect: 'WRITE',
    subject: () => 'el límite de la tarjeta',
    summary: 'Límite de tarjeta',
    applied: (payload, appliedResult) => {
      const amount = moneyLabel(
        appliedResult?.creditLimit ?? payload.creditLimit,
      );
      return amount ? `Límite de tarjeta ${amount}` : 'Límite de tarjeta';
    },
  },
  finance_category_update: {
    effect: 'WRITE',
    subject: () => 'la categoría',
    summary: 'Cambio de categoría',
    applied: (payload, appliedResult) => {
      const name = categoryName(appliedResult?.name ?? payload.name);
      return name ? `Categoría ${name}` : 'Categoría actualizada';
    },
  },
  finance_institution_create: {
    effect: 'WRITE',
    subject: () => 'la institución',
    summary: 'Institución nueva',
    applied: (payload, appliedResult) => {
      const name = categoryName(appliedResult?.name ?? payload.name);
      return name ? `Institución ${name}` : 'Institución nueva';
    },
  },
  finance_institution_update: {
    effect: 'WRITE',
    subject: () => 'la institución',
    summary: 'Cambio de institución',
    applied: (payload, appliedResult) => {
      const name = categoryName(appliedResult?.name ?? payload.name);
      return name ? `Institución ${name}` : 'Institución actualizada';
    },
  },
  finance_merchant_update: {
    effect: 'WRITE',
    subject: () => 'el comercio',
    summary: 'Cambio de comercio',
    applied: (payload, appliedResult) => {
      const name = categoryName(appliedResult?.name ?? payload.name);
      return name ? `Comercio ${name}` : 'Comercio actualizado';
    },
  },
  finance_merchant_duplicate_restore: {
    effect: 'WRITE',
    subject: () => 'el duplicado descartado',
    summary: 'Duplicado recuperado',
    applied: () => 'Par recuperado',
  },
  finance_budget_update: {
    effect: 'WRITE',
    subject: () => 'el presupuesto',
    summary: 'Cambio de presupuesto',
    applied: (payload, appliedResult) => {
      const name = categoryName(appliedResult?.categoryName ?? payload.name);
      return name ? `Presupuesto de ${name}` : 'Presupuesto actualizado';
    },
  },
  finance_loan_create: {
    effect: 'WRITE',
    subject: () => 'el préstamo',
    summary: 'Préstamo nuevo',
    applied: (payload, appliedResult) => {
      const name = categoryName(
        appliedResult?.name ?? appliedResult?.lenderName ?? payload.lenderName,
      );
      return name ? `Préstamo ${name}` : 'Préstamo nuevo';
    },
  },
  finance_loan_update: {
    effect: 'WRITE',
    subject: () => 'el préstamo',
    summary: 'Cambio de préstamo',
    applied: (payload, appliedResult) => {
      const name = categoryName(
        appliedResult?.name ?? appliedResult?.lenderName ?? payload.lenderName,
      );
      return name ? `Préstamo ${name}` : 'Préstamo actualizado';
    },
  },
  finance_receivable_create: {
    effect: 'WRITE',
    subject: () => 'el cobro',
    summary: 'Cobro nuevo',
    applied: (payload, appliedResult) => {
      const name = categoryName(
        appliedResult?.debtorName ?? payload.debtorName,
      );
      return name ? `Cobro de ${name}` : 'Cobro nuevo';
    },
  },
  finance_receivable_update: {
    effect: 'WRITE',
    subject: () => 'el cobro',
    summary: 'Cambio de cobro',
    applied: (payload, appliedResult) => {
      const name = categoryName(
        appliedResult?.debtorName ?? payload.debtorName,
      );
      return name ? `Cobro de ${name}` : 'Cobro actualizado';
    },
  },
  finance_recurring_create: {
    effect: 'WRITE',
    subject: () => 'el pago recurrente',
    summary: 'Recurrente nuevo',
    applied: (payload, appliedResult) => {
      const name = categoryName(
        appliedResult?.merchantName ?? payload.merchant,
      );
      return name ? `Recurrente de ${name}` : 'Recurrente nuevo';
    },
  },
  finance_recurring_update: {
    effect: 'WRITE',
    subject: () => 'el pago recurrente',
    summary: 'Cambio de recurrente',
    applied: (payload, appliedResult) => {
      const name = categoryName(
        appliedResult?.merchantName ?? payload.merchant,
      );
      return name ? `Recurrente de ${name}` : 'Recurrente actualizado';
    },
  },
  finance_subscription_create: {
    effect: 'WRITE',
    subject: () => 'la suscripción',
    summary: 'Suscripción nueva',
    applied: (payload, appliedResult) => {
      const name = categoryName(appliedResult?.name ?? payload.name);
      return name ? `Suscripción ${name}` : 'Suscripción nueva';
    },
  },
  finance_subscription_update: {
    effect: 'WRITE',
    subject: () => 'la suscripción',
    summary: 'Cambio de suscripción',
    applied: (payload, appliedResult) => {
      const name = categoryName(appliedResult?.name ?? payload.name);
      return name ? `Suscripción ${name}` : 'Suscripción actualizada';
    },
  },
  finance_transfer_update: {
    effect: 'WRITE',
    subject: () => 'la transferencia',
    summary: 'Cambio de transferencia',
    applied: (payload, appliedResult) => {
      const amount = movementAmountLabel(payload, appliedResult);
      return amount
        ? `Transferencia de ${amount}`
        : 'Transferencia actualizada';
    },
  },
  finance_card_payment_update: {
    effect: 'WRITE',
    subject: () => 'el pago de tarjeta',
    summary: 'Cambio de pago de tarjeta',
    applied: (payload, appliedResult) => {
      const amount = movementAmountLabel(payload, appliedResult);
      return amount
        ? `Pago de tarjeta de ${amount}`
        : 'Pago de tarjeta actualizado';
    },
  },
  finance_card_payment_confirm: {
    effect: 'WRITE',
    subject: () => 'el pago de tarjeta',
    summary: 'Confirmar pago de tarjeta',
    applied: () => 'Pago de tarjeta confirmado',
  },
  finance_card_payment_unconfirm: {
    effect: 'WRITE',
    subject: () => 'el pago de tarjeta',
    summary: 'Devolver pago a pendiente',
    applied: () => 'Pago de tarjeta pendiente',
  },
  finance_card_payment_delete: {
    effect: 'WRITE',
    subject: () => 'el pago de tarjeta',
    summary: 'Borrar pago de tarjeta',
    applied: () => 'Pago de tarjeta borrado',
  },
  finance_transfer_confirm: {
    effect: 'WRITE',
    subject: () => 'la transferencia',
    summary: 'Confirmar transferencia',
    applied: () => 'Transferencia confirmada',
  },
  finance_transfer_unconfirm: {
    effect: 'WRITE',
    subject: () => 'la transferencia',
    summary: 'Devolver transferencia a pendiente',
    applied: () => 'Transferencia pendiente',
  },
  finance_transfer_delete: {
    effect: 'WRITE',
    subject: () => 'la transferencia',
    summary: 'Borrar transferencia',
    applied: () => 'Transferencia borrada',
  },
  finance_transaction_unconfirm: {
    effect: 'WRITE',
    subject: () => 'el movimiento',
    summary: 'Devolver a pendiente',
    applied: () => 'Movimiento pendiente',
  },
  finance_transaction_not_duplicate: {
    effect: 'WRITE',
    subject: () => 'la marca de duplicado',
    summary: 'Quitar duplicado',
    applied: () => 'Marca de duplicado quitada',
  },
  finance_card_balance_delete: {
    effect: 'WRITE',
    subject: () => 'la moneda de la tarjeta',
    summary: 'Borrar saldo de tarjeta',
    applied: (_payload, appliedResult) => {
      const currency = currencyName(appliedResult?.currency);
      return currency
        ? `Saldo de tarjeta borrado: ${currency}`
        : 'Saldo de tarjeta borrado';
    },
  },
  finance_receivable_credit_apply: {
    effect: 'WRITE',
    subject: () => 'el saldo a favor del cobro',
    summary: 'Aplicar saldo a favor',
    applied: (_payload, appliedResult) => {
      const amount = moneyLabel(appliedResult?.amount);
      return amount
        ? `Saldo a favor aplicado: ${amount}`
        : 'Saldo a favor aplicado';
    },
  },
  finance_savings_goal_allocation_delete: {
    effect: 'WRITE',
    subject: () => 'la asignación de la meta',
    summary: 'Quitar asignación',
    applied: () => 'Asignación eliminada',
  },
  finance_account_get: {
    effect: 'READ',
    subject: () => 'el detalle de la cuenta',
    summary: 'Detalle de cuenta',
    applied: () => 'Detalle de cuenta',
  },
  finance_account_history: {
    effect: 'READ',
    subject: () => 'el historial de la cuenta',
    summary: 'Historial de cuenta',
    applied: () => 'Historial de cuenta',
  },
  finance_card_get: {
    effect: 'READ',
    subject: () => 'el detalle de la tarjeta',
    summary: 'Detalle de tarjeta',
    applied: () => 'Detalle de tarjeta',
  },
  finance_card_history: {
    effect: 'READ',
    subject: () => 'el historial de la tarjeta',
    summary: 'Historial de tarjeta',
    applied: () => 'Historial de tarjeta',
  },
  finance_budget_get: {
    effect: 'READ',
    subject: () => 'el detalle del presupuesto',
    summary: 'Detalle de presupuesto',
    applied: () => 'Detalle de presupuesto',
  },
  finance_budget_transactions: {
    effect: 'READ',
    subject: () => 'los movimientos del presupuesto',
    summary: 'Movimientos del presupuesto',
    applied: () => 'Movimientos del presupuesto',
  },
  finance_currency_list: {
    effect: 'READ',
    subject: () => 'las monedas disponibles',
    summary: 'Monedas',
    applied: () => 'Monedas',
  },
  finance_entity_lookup: {
    effect: 'READ',
    subject: () => 'las entidades de Finanzas',
    summary: 'Entidades de Finanzas',
    applied: () => 'Entidades de Finanzas',
  },
  finance_quick_entry_parse: {
    effect: 'READ',
    subject: () => 'el borrador de la entrada rápida',
    summary: 'Entrada rápida',
    applied: () => 'Entrada rápida',
  },
  finance_merchant_suggest: {
    effect: 'READ',
    subject: () => 'la sugerencia de comercio',
    summary: 'Sugerencia de comercio',
    applied: () => 'Sugerencia de comercio',
  },
  finance_merchant_get: {
    effect: 'READ',
    subject: () => 'el detalle del comercio',
    summary: 'Detalle de comercio',
    applied: () => 'Detalle de comercio',
  },
  finance_merchant_duplicates: {
    effect: 'READ',
    subject: () => 'los duplicados del comercio',
    summary: 'Duplicados de comercio',
    applied: () => 'Duplicados de comercio',
  },
  finance_loan_get: {
    effect: 'READ',
    subject: () => 'el detalle del préstamo',
    summary: 'Detalle de préstamo',
    applied: () => 'Detalle de préstamo',
  },
  finance_loan_installments: {
    effect: 'READ',
    subject: () => 'las cuotas del préstamo',
    summary: 'Cuotas del préstamo',
    applied: () => 'Cuotas del préstamo',
  },
  finance_savings_goal_get: {
    effect: 'READ',
    subject: () => 'el detalle de la meta de ahorro',
    summary: 'Detalle de meta de ahorro',
    applied: () => 'Detalle de meta de ahorro',
  },
  finance_savings_goal_allocations: {
    effect: 'READ',
    subject: () => 'las asignaciones de la meta de ahorro',
    summary: 'Asignaciones de meta de ahorro',
    applied: () => 'Asignaciones de meta de ahorro',
  },
  finance_subscription_get: {
    effect: 'READ',
    subject: () => 'el detalle de la suscripción',
    summary: 'Detalle de suscripción',
    applied: () => 'Detalle de suscripción',
  },
  finance_subscription_payments: {
    effect: 'READ',
    subject: () => 'los pagos de la suscripción',
    summary: 'Pagos de suscripción',
    applied: () => 'Pagos de suscripción',
  },
  finance_statement_import_get: {
    effect: 'READ',
    subject: () => 'la importación del estado de cuenta',
    summary: 'Estado de cuenta importado',
    applied: () => 'Estado de cuenta importado',
  },
  finance_import_review_list: {
    effect: 'READ',
    subject: () => 'los imports por revisar',
    summary: 'Imports por revisar',
    applied: () => 'Imports por revisar',
  },
  finance_reconciliation_status: {
    effect: 'READ',
    subject: () => 'el estado de las conciliaciones',
    summary: 'Estado de conciliaciones',
    applied: () => 'Estado de conciliaciones',
  },
  finance_reconciliation_list: {
    effect: 'READ',
    subject: () => 'el historial de conciliaciones',
    summary: 'Historial de conciliaciones',
    applied: () => 'Historial de conciliaciones',
  },
  finance_reconciliation_get: {
    effect: 'READ',
    subject: () => 'la conciliación',
    summary: 'Conciliación',
    applied: () => 'Conciliación',
  },
  finance_integrity_check: {
    effect: 'READ',
    subject: () => 'la integridad de los saldos',
    summary: 'Integridad de saldos',
    applied: () => 'Integridad de saldos',
  },
  brand_search: {
    effect: 'READ',
    subject: () => 'las marcas',
    summary: 'Búsqueda de marcas',
    applied: () => 'Búsqueda de marcas',
  },
  finance_card_statement_import: {
    effect: 'WRITE',
    subject: () => 'el estado de cuenta de la tarjeta',
    summary: 'Importar estado de cuenta',
    applied: () => 'Estado de cuenta importado',
  },
  finance_account_statement_import: {
    effect: 'WRITE',
    subject: () => 'el estado de cuenta de la cuenta',
    summary: 'Importar estado de cuenta',
    applied: () => 'Estado de cuenta importado',
  },
  finance_statement_import_line_update: {
    effect: 'WRITE',
    subject: () => 'la línea de la importación',
    summary: 'Decisión de la línea',
    applied: () => 'Línea de la importación actualizada',
  },
  finance_statement_import_discard: {
    effect: 'WRITE',
    subject: () => 'la importación del estado de cuenta',
    summary: 'Descartar importación',
    applied: () => 'Importación descartada',
  },
  finance_card_statement_update: {
    effect: 'WRITE',
    subject: () => 'el estado de cuenta',
    summary: 'Editar estado de cuenta',
    applied: () => 'Estado de cuenta actualizado',
  },
  finance_import_review_resolve: {
    effect: 'WRITE',
    subject: () => 'el import en revisión',
    summary: 'Resolver import',
    applied: (_payload, appliedResult) => {
      const outcome = categoryName(appliedResult?.outcome);
      return outcome ? `Import resuelto: ${outcome}` : 'Import resuelto';
    },
  },
  finance_reconciliation_delete: {
    effect: 'WRITE',
    subject: () => 'la conciliación',
    summary: 'Borrar conciliación',
    applied: () => 'Conciliación borrada',
  },
  finance_integrity_recalculate: {
    effect: 'WRITE',
    subject: () => 'el saldo desviado',
    summary: 'Recalcular saldo',
    applied: (_payload, appliedResult) => {
      const balance = moneyLabel(appliedResult?.balance);
      return balance ? `Saldo recalculado: ${balance}` : 'Saldo recalculado';
    },
  },
  finance_institution_logo_set: {
    effect: 'WRITE',
    subject: () => 'el logo de la institución',
    summary: 'Logo de institución',
    applied: (_payload, appliedResult) => {
      const name = categoryName(appliedResult?.name);
      return name ? `Logo de ${name} actualizado` : 'Logo actualizado';
    },
  },
  finance_merchant_logo_set: {
    effect: 'WRITE',
    subject: () => 'el logo del comercio',
    summary: 'Logo del comercio',
    applied: (_payload, appliedResult) => {
      const name = categoryName(appliedResult?.name);
      return name ? `Logo de ${name} actualizado` : 'Logo actualizado';
    },
  },
  finance_merchant_logo_delete: {
    effect: 'WRITE',
    subject: () => 'el logo del comercio',
    summary: 'Quitar logo',
    applied: (_payload, appliedResult) => {
      const name = categoryName(appliedResult?.name);
      return name ? `Logo propio de ${name} quitado` : 'Logo propio quitado';
    },
  },
  finance_subscription_logo_set: {
    effect: 'WRITE',
    subject: () => 'el logo de la suscripción',
    summary: 'Logo de suscripción',
    applied: (_payload, appliedResult) => {
      const name = categoryName(appliedResult?.name);
      return name ? `Logo de ${name} actualizado` : 'Logo actualizado';
    },
  },
  ai_knowledge_delete: {
    effect: 'WRITE',
    subject: () => 'tus datos de IA',
    summary: 'Datos de IA',
    applied: () => 'Datos de IA borrados',
  },
  ai_email_dashboard_get: {
    effect: 'READ',
    subject: () => 'el estado de tu correo',
    summary: 'Correo',
    applied: () => 'Estado del correo',
  },
  ai_email_message_list: {
    effect: 'READ',
    subject: () => 'tus correos procesados',
    summary: 'Correos',
    applied: () => 'Correos',
  },
  ai_email_message_get: {
    effect: 'READ',
    subject: () => 'el correo',
    summary: 'Correo',
    applied: () => 'Correo',
  },
  ai_email_usage_get: {
    effect: 'READ',
    subject: () => 'el uso de clasificación de correo',
    summary: 'Uso del correo',
    applied: () => 'Uso del correo',
  },
  ai_email_dataset_get: {
    effect: 'READ',
    subject: () => 'el conjunto de correos',
    summary: 'Conjunto de correos',
    applied: () => 'Conjunto de correos',
  },
  ai_email_connection_diagnostics: {
    effect: 'READ',
    subject: () => 'el diagnóstico de la conexión de correo',
    summary: 'Diagnóstico de correo',
    applied: () => 'Diagnóstico de correo',
  },
  ai_email_connect_link: {
    effect: 'READ',
    subject: () => 'el enlace para conectar tu correo',
    summary: 'Conectar correo',
    applied: () => 'Enlace de conexión',
  },
  ai_product_proposal_list: {
    effect: 'READ',
    subject: () => 'las propuestas de producto',
    summary: 'Propuestas',
    applied: () => 'Propuestas',
  },
  ai_email_sample_import_status: {
    effect: 'READ',
    subject: () => 'el avance de la muestra de correos',
    summary: 'Muestra de correos',
    applied: () => 'Muestra de correos',
  },
  ai_email_sync: {
    effect: 'WRITE',
    subject: () => 'la sincronización del correo',
    summary: 'Sincronizar correo',
    applied: () => 'Correo sincronizado',
  },
  ai_email_sync_bhd: {
    effect: 'WRITE',
    subject: () => 'la sincronización acotada de BHD',
    summary: 'Sincronizar BHD',
    applied: () => 'Sincronización BHD',
  },
  ai_email_sample_import_start: {
    effect: 'WRITE',
    subject: () => 'la importación de muestra de correos',
    summary: 'Muestra de correos',
    applied: () => 'Muestra de correos iniciada',
  },
  ai_product_proposal_discover: {
    effect: 'WRITE',
    subject: () => 'la búsqueda de propuestas de producto',
    summary: 'Buscar propuestas',
    applied: () => 'Propuestas buscadas',
  },
  ai_product_proposal_update: {
    effect: 'WRITE',
    subject: () => 'la propuesta de producto',
    summary: 'Editar propuesta',
    applied: () => 'Propuesta actualizada',
  },
  ai_product_proposal_approve: {
    effect: 'WRITE',
    subject: () => 'la aprobación de la propuesta',
    summary: 'Aprobar propuesta',
    applied: (_payload, appliedResult) => {
      const proposal = appliedResult?.proposal as
        { draft?: { name?: unknown } } | undefined;
      const name = categoryName(proposal?.draft?.name);
      return name ? `Propuesta aprobada: ${name}` : 'Propuesta aprobada';
    },
  },
  ai_product_proposal_discard: {
    effect: 'WRITE',
    subject: () => 'el descarte de la propuesta',
    summary: 'Descartar propuesta',
    applied: () => 'Propuesta descartada',
  },
  finance_email_product_create: {
    effect: 'WRITE',
    subject: () => 'el producto de la propuesta de correo',
    summary: 'Crear producto',
    applied: (_payload, appliedResult) =>
      appliedResult?.duplicate === true
        ? 'Producto existente reutilizado'
        : 'Producto creado',
  },
  ai_review_queue_list: {
    effect: 'READ',
    subject: () => 'la cola de revisión',
    summary: 'Cola de revisión',
    applied: () => 'Cola de revisión',
  },
  ai_review_group_list: {
    effect: 'READ',
    subject: () => 'los grupos de revisión',
    summary: 'Grupos de revisión',
    applied: () => 'Grupos de revisión',
  },
  ai_run_list: {
    effect: 'READ',
    subject: () => 'las corridas de evaluación',
    summary: 'Corridas de evaluación',
    applied: () => 'Corridas de evaluación',
  },
  ai_knowledge_list: {
    effect: 'READ',
    subject: () => 'tu conocimiento de IA',
    summary: 'Conocimiento de IA',
    applied: () => 'Conocimiento de IA',
  },
  ai_knowledge_export: {
    effect: 'READ',
    subject: () => 'tu exportación de datos de IA',
    summary: 'Exportación de datos de IA',
    applied: () => 'Exportación de datos de IA',
  },
  ai_memory_list: {
    effect: 'READ',
    subject: () => 'tus memorias',
    summary: 'Memorias',
    applied: () => 'Memorias',
  },
  ai_signal_list: {
    effect: 'READ',
    subject: () => 'tus señales',
    summary: 'Señales',
    applied: () => 'Señales',
  },
  ai_signal_get: {
    effect: 'READ',
    subject: () => 'la señal',
    summary: 'Señal',
    applied: () => 'Señal',
  },
  ai_review_group_verify: {
    effect: 'WRITE',
    subject: () => 'la verificación del grupo',
    summary: 'Verificar grupo',
    applied: (_payload, appliedResult) => {
      const verified = appliedResult?.verified;
      return typeof verified === 'number'
        ? `Correos verificados: ${verified}`
        : 'Grupo verificado';
    },
  },
  ai_message_verify_batch: {
    effect: 'WRITE',
    subject: () => 'la verificación de correos',
    summary: 'Verificar correos',
    applied: (_payload, appliedResult) => {
      const verified = appliedResult?.verified;
      return typeof verified === 'number'
        ? `Correos verificados: ${verified}`
        : 'Correos verificados';
    },
  },
  ai_message_verify: {
    effect: 'WRITE',
    subject: () => 'la verificación del correo',
    summary: 'Verificar correo',
    applied: (_payload, appliedResult) =>
      appliedResult?.verdict === 'REJECTED'
        ? 'Correo rechazado'
        : 'Correo verificado',
  },
  ai_run_evaluate: {
    effect: 'WRITE',
    subject: () => 'la evaluación de corridas',
    summary: 'Evaluar corridas',
    applied: () => 'Corrida evaluada',
  },
  ai_run_compare: {
    effect: 'WRITE',
    subject: () => 'la comparación de corridas',
    summary: 'Comparar corridas',
    applied: () => 'Corridas comparadas',
  },
  ai_memory_update: {
    effect: 'WRITE',
    subject: () => 'la memoria',
    summary: 'Editar memoria',
    applied: (payload, appliedResult) => {
      const content = categoryName(appliedResult?.content ?? payload.content);
      return content ? `Memoria editada: ${content}` : 'Memoria actualizada';
    },
  },
  ai_memory_confirm: {
    effect: 'WRITE',
    subject: () => 'la memoria',
    summary: 'Confirmar memoria',
    applied: () => 'Memoria confirmada',
  },
  ai_memory_discard: {
    effect: 'WRITE',
    subject: () => 'la memoria',
    summary: 'Descartar memoria',
    applied: () => 'Memoria descartada',
  },
  ai_memory_delete: {
    effect: 'WRITE',
    subject: () => 'la memoria',
    summary: 'Borrar memoria',
    applied: () => 'Memoria borrada',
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
