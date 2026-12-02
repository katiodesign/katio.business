import { z } from "zod";
import { safeExternalNoteLink } from "./note-links";

const instant = z.iso.datetime({ offset: true });
const id = z.string().cuid();
const optionalText = (max: number) => z.string().trim().max(max).nullable();
const reminder = z.number().int().min(0).max(525_600);

/** Datos serializables; validar de nuevo en cada acción del servidor. */
const eventFields = {
  kind: z.enum(["MEETING", "GENERAL"]),
  title: z.string().trim().min(2).max(180),
  description: z.string().trim().max(5000),
  calendarId: id,
  allDay: z.boolean(),
  clientId: id.nullable(),
  participantIds: z.array(id).max(100).refine(ids => new Set(ids).size === ids.length, "No repitas participantes."),
  location: optionalText(300),
  meetingUrl: z.string().max(2048).nullable().transform(value => value?.trim() || null).refine(value => value === null || safeExternalNoteLink(value) !== null, "Usa un enlace http o https válido."),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable(),
  reminderMinutes: z.array(reminder).max(20).refine(values => new Set(values).size === values.length, "No repitas recordatorios."),
};

export const calendarEventOverrideSchema = z.object(eventFields).partial();

export const calendarEventInputSchema = z.object({
  ...eventFields,
  startAt: instant,
  endAt: instant,
  recurrence: z.object({ frequency: z.enum(["DAILY", "WEEKLY", "MONTHLY", "YEARLY"]), interval: z.number().int().min(1).max(365), until: instant.nullable() }).strict().nullable(),
}).strict().superRefine((value, context) => {
  const start = Date.parse(value.startAt), end = Date.parse(value.endAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || end - start > 31 * 86_400_000) {
    context.addIssue({ code: "custom", path: ["endAt"], message: "La finalización debe ser posterior al inicio y durar máximo 31 días." });
  }
  if (value.allDay && ((start - 18_000_000) % 86_400_000 !== 0 || (end - 18_000_000) % 86_400_000 !== 0)) {
    context.addIssue({ code: "custom", path: ["allDay"], message: "Los eventos de día completo deben comenzar y terminar a medianoche en Bogotá." });
  }
  if (value.recurrence?.until && Date.parse(value.recurrence.until) < start) {
    context.addIssue({ code: "custom", path: ["recurrence", "until"], message: "El fin de la repetición debe ser posterior al inicio." });
  }
  const localYear = new Date(start - 18_000_000).getUTCFullYear();
  if (value.recurrence && (localYear < 2000 || localYear > 2099)) {
    context.addIssue({ code: "custom", path: ["startAt"], message: "Las series deben comenzar entre los años 2000 y 2099." });
  }
});
export type CalendarEventInput = z.infer<typeof calendarEventInputSchema>;

/** Los valores del formulario se interpretan en Colombia, no en el equipo del navegador. */
export function bogotaLocalInstant(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) throw new Error("Selecciona una fecha y hora válidas.");
  const iso = `${value}:00-05:00`;
  if (!instant.safeParse(iso).success || !Number.isFinite(Date.parse(iso))) throw new Error("Selecciona una fecha y hora válidas.");
  return new Date(iso).toISOString();
}

/** El día final elegido por la persona es inclusivo; el intervalo guardado es exclusivo. */
export function bogotaAllDayRange(startDate: string, endDate: string) {
  const startAt = bogotaLocalInstant(`${startDate}T00:00`);
  const lastDay = bogotaLocalInstant(`${endDate}T00:00`);
  if (Date.parse(lastDay) < Date.parse(startAt)) throw new Error("La fecha final debe ser igual o posterior a la inicial.");
  return { startAt, endAt: new Date(Date.parse(lastDay) + 86_400_000).toISOString() };
}
