import { SECOND_MS } from '@personal-os/contracts';

/**
 * Borrar, restaurar o fusionar una institución, cuenta, tarjeta, categoría o
 * comercio serializa el snapshot del diario y revierte saldo y presupuesto
 * dentro de una sola transacción, con tantas filas como movimientos tenga el
 * producto. El trabajo no tiene techo, así que la ruta necesita más margen que
 * los 5 s del interceptor global para no cortar una transacción que sí termina.
 */
export const CASCADE_TIMEOUT_MS = 30 * SECOND_MS;

/**
 * Borrar o restaurar un movimiento, una transferencia o su duplicado toca una
 * o dos filas del ledger más su entrada del diario: el trabajo es acotado y el
 * margen se queda en un cuarto del de una cascada.
 */
export const MOVEMENT_TIMEOUT_MS = 15 * SECOND_MS;
