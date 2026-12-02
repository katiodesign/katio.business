import { z } from "zod";

const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const date = z.iso.date();
const interval = z.object({ start: time, end: z.union([time, z.literal("24:00")]) }).strict()
  .refine(x => x.end > x.start, "La hora final debe ser posterior a la inicial.");
const intervals = z.array(interval).max(24).superRefine((items, ctx) => {
  const sorted = [...items].sort((a, b) => a.start.localeCompare(b.start));
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].start < sorted[i - 1].end) {
      ctx.addIssue({ code: "custom", message: "Las franjas no deben superponerse." });
      break;
    }
  }
});
// Día 0 = domingo. Una pausa se representa como espacio entre dos franjas.
const dayBase = z.object({ enabled: z.boolean(), intervals }).strict();
const checkDay = (value: z.infer<typeof dayBase>, ctx: z.RefinementCtx) => {
  if (value.enabled && value.intervals.length === 0) {
    ctx.addIssue({ code: "custom", message: "Un día habilitado necesita al menos una franja." });
  }
  if (!value.enabled && value.intervals.length !== 0) {
    ctx.addIssue({ code: "custom", message: "Un día deshabilitado no puede tener franjas." });
  }
};
const day = dayBase.superRefine(checkDay);
export const availabilitySchema = z.object({
  weekly: z.tuple([day, day, day, day, day, day, day]),
  // Las vacaciones y festivos pueden expresarse como una excepción por fecha.
  exceptions: z.array(dayBase.extend({ date, label: z.string().trim().max(120) }).strict().superRefine(checkDay)).max(3660)
    .superRefine((items, ctx) => {
      if (new Set(items.map(item => item.date)).size !== items.length) {
        ctx.addIssue({ code: "custom", message: "Solo se permite una excepción por fecha." });
      }
    }),
}).strict();
export type Availability = z.infer<typeof availabilitySchema>;

/** Consulta de sombreado y validación. La excepción sustituye el horario semanal. */
export function intervalsForDate(value: Availability, dateText: string) {
  date.parse(dateText);
  const exception = value.exceptions.find(item => item.date === dateText);
  const dayIndex = new Date(`${dateText}T12:00:00Z`).getUTCDay();
  const current = exception ?? value.weekly[dayIndex];
  return current.enabled ? current.intervals : [];
}

/** Valida el rango completo en hora de Bogotá; no altera programación ni vencimientos. */
export function isWithinAvailability(value: Availability, startAt: Date, endAt: Date): boolean {
  if (!Number.isFinite(startAt.getTime()) || !Number.isFinite(endAt.getTime()) || endAt <= startAt) return false;
  // Colombia utiliza UTC-05:00 sin horario de verano en la operación actual.
  const offsetMs = 5 * 60 * 60 * 1000;
  let cursor = startAt.getTime();
  const end = endAt.getTime();
  while (cursor < end) {
    const local = new Date(cursor - offsetMs);
    const dateText = local.toISOString().slice(0, 10);
    const midnightUtc = Date.parse(`${dateText}T00:00:00Z`) + offsetMs;
    const dayEnd = midnightUtc + 24 * 60 * 60 * 1000;
    const segmentEnd = Math.min(dayEnd, end);
    // Adjacent intervals represent uninterrupted availability, regardless of
    // their input order; a genuine gap still makes the segment unavailable.
    let coveredUntil = cursor;
    for (const slot of [...intervalsForDate(value, dateText)].sort((a, b) => a.start.localeCompare(b.start))) {
      const [sh, sm] = slot.start.split(":").map(Number);
      const [eh, em] = slot.end.split(":").map(Number);
      const slotStart = midnightUtc + (sh * 60 + sm) * 60000;
      const slotEnd = midnightUtc + (eh * 60 + em) * 60000;
      if (slotEnd <= coveredUntil) continue;
      if (slotStart > coveredUntil) break;
      coveredUntil = slotEnd;
      if (coveredUntil >= segmentEnd) break;
    }
    if (coveredUntil < segmentEnd) return false;
    cursor = segmentEnd;
  }
  return true;
}

