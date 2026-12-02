import { z } from "zod";

export const calendarStatusLabels = {
  PENDING: "Sin iniciar",
  IN_PROGRESS: "En curso",
  SENT_TO_CLIENT: "Enviado al cliente",
  IN_CORRECTION: "En corrección",
  APPROVED: "Aprobado",
  FINISHED: "Completado",
} as const;

export const calendarStatusFilter = z.enum(["ALL", "PENDING", "IN_PROGRESS", "SENT_TO_CLIENT", "IN_CORRECTION", "APPROVED", "FINISHED"]);
export const calendarActivityLabels = { WORK: "Trabajo puntual", MEETING: "Reunión", GENERAL: "Evento general", FINANCIAL: "Recordatorio de contrato" } as const;
export const calendarActivityFilter = z.enum(["ALL", "WORK", "MEETING", "GENERAL", "FINANCIAL"]);

const calendarFiltersSchema = z.object({
  assignee: z.union([z.string().cuid(), z.literal("ALL"), z.literal("UNASSIGNED")]).default("ALL"),
  status: calendarStatusFilter.default("ALL"),
  activity: calendarActivityFilter.default("ALL"),
  independentWorkIds: z.array(z.string().cuid()).default([]),
});

export const workCalendarPreferences = z.object({
  view: z.enum(["day", "week", "month"]).default("week"),
  filters: calendarFiltersSchema.default(() => calendarFiltersSchema.parse({})),
  showCompleted: z.boolean().default(true),
  sidebarCollapsed: z.boolean().default(false),
});

export type WorkCalendarPreferences = z.infer<typeof workCalendarPreferences>;
export const defaultWorkCalendarPreferences = workCalendarPreferences.parse({});

export function readWorkCalendarPreferences(row: { view: string; filters: unknown; showCompleted: boolean; sidebarCollapsed: boolean } | null): WorkCalendarPreferences {
  const parsed = workCalendarPreferences.safeParse(row ?? {});
  return parsed.success ? parsed.data : defaultWorkCalendarPreferences;
}
