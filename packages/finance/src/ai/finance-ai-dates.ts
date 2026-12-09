const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Mes local `AAAA-MM` de `now`, con el que se leen las vistas acotadas. */
export function currentMonth(timeZone: string, now: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
  }).format(now);
}

/** Si el texto es un mes local `AAAA-MM`. */
export function isLocalMonth(value: string): boolean {
  return MONTH_PATTERN.test(value);
}

/** Una fecha del calendario local del usuario y la zona en la que se lee. */
type LocalDateParts = {
  year: number;
  monthIndex: number;
  day: number;
  timeZone: string;
};

/**
 * Medianoche UTC de una fecha del calendario local del usuario. Se resuelve con
 * la zona para que el primero del mes no se corra al día anterior.
 */
function localDateToUtc({
  year,
  monthIndex,
  day,
  timeZone,
}: LocalDateParts): Date {
  const target = Date.UTC(year, monthIndex, day);
  let candidate = target;
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = Object.fromEntries(
      formatter
        .formatToParts(new Date(candidate))
        .filter((part) => part.type !== 'literal')
        .map((part) => [part.type, Number(part.value)]),
    ) as Record<string, number>;
    const asUtc = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
    );
    const adjustment = target - asUtc;
    candidate += adjustment;
    if (!adjustment) {
      break;
    }
  }
  return new Date(candidate);
}

/** Ventana local de un mes, en ISO, para las lecturas de un periodo. */
export function monthWindow({
  month,
  timeZone,
}: {
  month: string;
  timeZone: string;
}): { from: string; to: string } {
  const [year, monthNumber] = month.split('-').map(Number);
  const from = localDateToUtc({
    year,
    monthIndex: monthNumber - 1,
    day: 1,
    timeZone,
  });
  const nextMonth = localDateToUtc({
    year,
    monthIndex: monthNumber,
    day: 1,
    timeZone,
  });
  return {
    from: from.toISOString(),
    to: new Date(nextMonth.getTime() - 1).toISOString(),
  };
}

/** El mes local `AAAA-MM` desplazado los meses que se pidan. */
export function shiftMonth(month: string, delta: number): string {
  const [year, monthNumber] = month.split('-').map(Number);
  return new Date(Date.UTC(year, monthNumber - 1 + delta, 1))
    .toISOString()
    .slice(0, 7);
}

/**
 * Ventana de los últimos `months` meses locales, contando el actual. Es el
 * rango por defecto de las lecturas que el agente no acota por su cuenta.
 */
export function monthsWindow({
  months,
  timeZone,
  now,
}: {
  months: number;
  timeZone: string;
  now: Date;
}): { from: string; to: string } {
  const current = currentMonth(timeZone, now);
  const first = monthWindow({
    month: shiftMonth(current, -(months - 1)),
    timeZone,
  });
  const last = monthWindow({ month: current, timeZone });
  return { from: first.from, to: last.to };
}

/** Primer instante del día local pedido, en ISO. */
export function localDayStartOf({
  day,
  timeZone,
}: {
  day: string;
  timeZone: string;
}): string {
  const [year, monthNumber, dayNumber] = day.split('-').map(Number);
  return localDateToUtc({
    year,
    monthIndex: monthNumber - 1,
    day: dayNumber,
    timeZone,
  }).toISOString();
}

/**
 * Último instante del día local pedido, en ISO. Un día elegido por el usuario
 * incluye todo ese día: sin esto, un rango «hasta el 15» dejaría fuera el 15.
 */
export function localDayEndOf({
  day,
  timeZone,
}: {
  day: string;
  timeZone: string;
}): string {
  const [year, monthNumber, dayNumber] = day.split('-').map(Number);
  const nextDay = localDateToUtc({
    year,
    monthIndex: monthNumber - 1,
    day: dayNumber + 1,
    timeZone,
  });
  return new Date(nextDay.getTime() - 1).toISOString();
}
