import type { AiActionConfirmation } from '@personal-os/contracts';

/**
 * Nivel de confirmación de las escrituras que mueven saldo y se deshacen con la
 * reversión del dominio: registrar un gasto o ingreso, transferir y pagar una
 * tarjeta. El reporte de paridad (#619) las declara reversibles, así que siguen
 * `ai.confirmBeforeActions`: con `true` quedan pendientes y con `false` se
 * aplican y se registran. Si el owner decide que siempre confirmen, se cambia
 * este valor y las tres cambian juntas.
 *
 * Ajustar un saldo no está en este valor: ese siempre confirma (#618).
 */
export const REVERSIBLE_WRITE_CONFIRMATION =
  'USER_PREFERENCE' satisfies AiActionConfirmation;

/** Lo que mueve saldo sin forma de deshacerlo: siempre pide confirmación. */
export const ALWAYS_CONFIRM: AiActionConfirmation = 'ALWAYS';
