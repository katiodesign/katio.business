/** Cálculos puros para recordatorios. La entrega y la deduplicación duradera requieren persistencia. */
import { z } from "zod";
export type ReminderCandidate = {
  eventId: string;
  occurrenceId: string;
  userId: string;
  startsAt: string;
  offsetMinutes: number;
};

export type ScheduledReminder = ReminderCandidate & { dueAt: string; deliveryKey: string };

const instantPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;
const maxOffsetMinutes = 5 * 366 * 24 * 60;

/** La identidad de ocurrencia debe permanecer estable ante reprogramaciones de una misma ocurrencia. */
export function reminderDeliveryKey(eventId: string, occurrenceId: string, userId: string, offsetMinutes: number): string {
  if ([eventId, occurrenceId, userId].some(value => typeof value !== "string" || !value.trim() || value.length > 200)) throw new Error("La identidad del recordatorio no es válida.");
  if (!Number.isSafeInteger(offsetMinutes) || offsetMinutes < 0 || offsetMinutes > maxOffsetMinutes) throw new Error("La anticipación no es válida.");
  // JSON evita colisiones de separadores incluidos en los identificadores.
  return JSON.stringify(["reminder-v1", eventId, occurrenceId, userId, offsetMinutes]);
}

export function scheduleReminder(candidate: ReminderCandidate): ScheduledReminder {
  const deliveryKey = reminderDeliveryKey(candidate.eventId, candidate.occurrenceId, candidate.userId, candidate.offsetMinutes);
  if (typeof candidate.startsAt !== "string" || !instantPattern.test(candidate.startsAt) || !z.iso.datetime({ offset: true }).safeParse(candidate.startsAt).success) throw new Error("La fecha debe ser válida e incluir una zona horaria explícita.");
  const start = Date.parse(candidate.startsAt);
  if (!Number.isFinite(start)) throw new Error("La fecha de inicio no es válida.");
  const due = start - candidate.offsetMinutes * 60000;
  if (!Number.isFinite(due)) throw new Error("La fecha del recordatorio no es válida.");
  return { ...candidate, startsAt: new Date(start).toISOString(), dueAt: new Date(due).toISOString(), deliveryKey };
}

/** Filtra por ventana [desde, hasta), omite claves ya entregadas y deduplica candidatos repetidos. */
export function remindersDue(candidates: readonly ReminderCandidate[], from: Date, to: Date, deliveredKeys: ReadonlySet<string>): ScheduledReminder[] {
  const start = from.getTime(), end = to.getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) throw new Error("La ventana de recordatorios no es válida.");
  const seen = new Set(deliveredKeys);
  const scheduledByKey = new Map<string, string>();
  const due: ScheduledReminder[] = [];
  for (const candidate of candidates) {
    const reminder = scheduleReminder(candidate), instant = Date.parse(reminder.dueAt);
    const previous = scheduledByKey.get(reminder.deliveryKey);
    if (previous && previous !== reminder.startsAt) throw new Error("La misma ocurrencia tiene fechas de inicio contradictorias.");
    scheduledByKey.set(reminder.deliveryKey, reminder.startsAt);
    if (seen.has(reminder.deliveryKey) || instant < start || instant >= end) continue;
    seen.add(reminder.deliveryKey);
    due.push(reminder);
  }
  return due.sort((a, b) => a.dueAt.localeCompare(b.dueAt) || a.deliveryKey.localeCompare(b.deliveryKey));
}
