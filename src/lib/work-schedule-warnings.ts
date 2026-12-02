export type ScheduleWarning = "NO_AVAILABILITY" | "OUTSIDE_AVAILABILITY" | "OVERLAP" | "AFTER_DUE_DATE";

const bogotaDay = (date: Date) => new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit",
}).format(date);

/** Availability null means not configured; dueAt stores a client delivery day, not a scheduled time. */
export function scheduleWarnings(input: {
  availability: boolean | null; overlap: boolean; startAt: Date; endAt: Date; dueAt: Date | null; allDay: boolean;
}): ScheduleWarning[] {
  if (!Number.isFinite(input.startAt.getTime()) || !Number.isFinite(input.endAt.getTime()) || input.endAt <= input.startAt) {
    throw new Error("El intervalo de programación no es válido.");
  }
  const warnings: ScheduleWarning[] = [];
  if (!input.allDay && input.availability === null) warnings.push("NO_AVAILABILITY");
  if (!input.allDay && input.availability === false) warnings.push("OUTSIDE_AVAILABILITY");
  if (!input.allDay && input.overlap) warnings.push("OVERLAP");
  // End is exclusive; a block ending at midnight belongs to the preceding day.
  if (input.dueAt && bogotaDay(new Date(input.endAt.getTime() - 1)) > bogotaDay(input.dueAt)) warnings.push("AFTER_DUE_DATE");
  return warnings;
}

export function requiresConfirmation(warnings: ScheduleWarning[], confirmed: { availability: boolean; overlap: boolean }) {
  return ((!confirmed.availability && warnings.some(w => w === "NO_AVAILABILITY" || w === "OUTSIDE_AVAILABILITY")) ||
    (!confirmed.overlap && warnings.includes("OVERLAP")));
}
