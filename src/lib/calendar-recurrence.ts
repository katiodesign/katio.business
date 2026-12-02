/** Pure recurrence calculations for the modern America/Bogota calendar.
 * Event identity is the original occurrence index, even after rescheduling.
 * This module does not persist series or deliver notifications.
 */
export type RecurrenceFrequency = "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
export type RecurrenceOverride =
  | { index: number; cancelled: true }
  | { index: number; cancelled: false; startAt: string; endAt: string };
export type RecurringSeries = {
  id: string;
  startAt: string;
  endAt: string;
  frequency: RecurrenceFrequency;
  interval: number;
  anchorDay?: number;
  firstIndex?: number;
  endIndexExclusive?: number;
  overrides?: RecurrenceOverride[];
};
export type RecurrenceOccurrence = { seriesId: string; index: number; startAt: string; endAt: string; modified: boolean };

const DAY = 86_400_000;
const BOGOTA_OFFSET = 5 * 60 * 60_000;
const parseInstant = (value: string) => {
  const match = /^(\d{4})-(\d\d)-(\d\d)T\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?(?:Z|[+-]\d\d:\d\d)$/.exec(value);
  if (!match) throw new Error("La fecha debe incluir zona horaria.");
  const [year, month, day] = match.slice(1).map(Number);
  const calendarDay = new Date(Date.UTC(year, month - 1, day));
  if (calendarDay.getUTCFullYear() !== year || calendarDay.getUTCMonth() !== month - 1 || calendarDay.getUTCDate() !== day) throw new Error("Fecha de recurrencia inválida.");
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) throw new Error("Fecha de recurrencia inválida.");
  return parsed;
};
const validIndex = (index: number) => Number.isSafeInteger(index) && index >= 0 && index <= 100_000;

function validate(series: RecurringSeries) {
  const start = parseInstant(series.startAt), end = parseInstant(series.endAt);
  const localYear = new Date(start - BOGOTA_OFFSET).getUTCFullYear();
  if (!series.id || localYear < 2000 || localYear > 2099 || end <= start || end - start > 31 * DAY) throw new Error("Serie o duración inválida.");
  if (!(["DAILY", "WEEKLY", "MONTHLY", "YEARLY"] as string[]).includes(series.frequency) || !Number.isInteger(series.interval) || series.interval < 1 || series.interval > 365) throw new Error("Regla de recurrencia inválida.");
  if (series.anchorDay !== undefined && (!Number.isInteger(series.anchorDay) || series.anchorDay < 1 || series.anchorDay > 31)) throw new Error("Día de recurrencia inválido.");
  const first = series.firstIndex ?? 0, last = series.endIndexExclusive ?? 100_001;
  if (!validIndex(first) || !Number.isSafeInteger(last) || last < first || last > 100_001) throw new Error("Límites de serie inválidos.");
  const overrides = new Map<number, RecurrenceOverride>();
  if ((series.overrides?.length ?? 0) > 1000) throw new Error("Demasiadas excepciones.");
  for (const item of series.overrides ?? []) {
    if (!validIndex(item.index) || item.index < first || item.index >= last || overrides.has(item.index)) throw new Error("Excepción de recurrencia inválida.");
    if (!item.cancelled) {
      const a = parseInstant(item.startAt), b = parseInstant(item.endAt);
      if (b <= a || b - a > 31 * DAY) throw new Error("Duración de excepción inválida.");
    }
    overrides.set(item.index, item);
  }
  return { start, end, first, last, overrides };
}

/** Calculate each month from the original day, avoiding drift after February. */
function occurrenceStart(start: number, frequency: RecurrenceFrequency, interval: number, index: number, anchorDay?: number) {
  if (frequency === "DAILY" || frequency === "WEEKLY") return start + index * interval * (frequency === "WEEKLY" ? 7 : 1) * DAY;
  const base = new Date(start - BOGOTA_OFFSET);
  const months = index * interval * (frequency === "YEARLY" ? 12 : 1);
  const first = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + months, 1, base.getUTCHours(), base.getUTCMinutes(), base.getUTCSeconds(), base.getUTCMilliseconds()));
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(anchorDay ?? base.getUTCDate(), lastDay));
  return first.getTime() + BOGOTA_OFFSET;
}

/** Returns occurrences intersecting [rangeStart, rangeEnd), including moved exceptions. */
export function occurrencesInRange(series: RecurringSeries, rangeStart: string, rangeEnd: string): RecurrenceOccurrence[] {
  const { start, end, first, last, overrides } = validate(series);
  const from = parseInstant(rangeStart), to = parseInstant(rangeEnd);
  if (to <= from || to - from > 400 * DAY || new Date(from - BOGOTA_OFFSET).getUTCFullYear() < 2000 || new Date(to - BOGOTA_OFFSET).getUTCFullYear() > 2100) throw new Error("Rango de consulta inválido.");
  const duration = end - start;
  const output: RecurrenceOccurrence[] = [];
  const append = (index: number, a: number, b: number, modified: boolean) => {
    if (a < to && b > from) output.push({ seriesId: series.id, index, startAt: new Date(a).toISOString(), endAt: new Date(b).toISOString(), modified });
  };
  // Starting near the requested range avoids iterating through historical events.
  const roughPeriod = series.interval * (series.frequency === "DAILY" ? DAY : series.frequency === "WEEKLY" ? 7 * DAY : series.frequency === "MONTHLY" ? 31 * DAY : 366 * DAY);
  const estimate = Math.max(first, Math.floor((from - duration - start) / roughPeriod) - 2);
  for (let index = Math.max(0, estimate); index < last; index++) {
    const a = occurrenceStart(start, series.frequency, series.interval, index, series.anchorDay);
    if (a >= to) break;
    if (!overrides.has(index)) append(index, a, a + duration, false);
  }
  // A moved occurrence may originate outside the requested range.
  for (const item of overrides.values()) if (!item.cancelled) append(item.index, parseInstant(item.startAt), parseInstant(item.endAt), true);
  return output.sort((a, b) => a.startAt.localeCompare(b.startAt) || a.index - b.index);
}

/** Split before the selected occurrence; existing exceptions stay on their side. */
export function splitFuture(series: RecurringSeries, index: number, newSeriesId: string): { previous: RecurringSeries; future: RecurringSeries } {
  const { first, last } = validate(series);
  if (!validIndex(index) || index <= first || index >= last || !newSeriesId || newSeriesId === series.id) throw new Error("Punto de división inválido.");
  return {
    previous: { ...series, endIndexExclusive: index, overrides: (series.overrides ?? []).filter(item => item.index < index) },
    future: { ...series, id: newSeriesId, firstIndex: index, overrides: (series.overrides ?? []).filter(item => item.index >= index) },
  };
}
export function originalOccurrence(series: RecurringSeries, index: number) {
  const {start, end, first, last} = validate(series);
  if (!validIndex(index) || index < first || index >= last) return null;
  const time = occurrenceStart(start, series.frequency, series.interval, index, series.anchorDay);
  if (!Number.isFinite(time) || new Date(time - BOGOTA_OFFSET).getUTCFullYear() > 2100) return null;
  return {startAt: new Date(time).toISOString(), endAt: new Date(time + end - start).toISOString()};
}
