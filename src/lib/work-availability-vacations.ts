import { z } from "zod";
import type { Availability } from "@/lib/work-availability";

/** Crea días inhabilitados de forma inclusiva sin sobrescribir excepciones previas. */
export function vacationExceptions(start: string, end: string, current: Availability["exceptions"]) {
  z.iso.date().parse(start);
  z.iso.date().parse(end);
  const first = Date.parse(`${start}T00:00:00Z`), last = Date.parse(`${end}T00:00:00Z`);
  const days = (last - first) / 86_400_000 + 1;
  if (!Number.isInteger(days) || days < 1 || days > 366) throw new Error("El período debe abarcar entre 1 y 366 días.");
  if (current.length + days > 3660) throw new Error("No se pueden guardar más excepciones.");
  const dates = Array.from({ length: days }, (_, index) => new Date(first + index * 86_400_000).toISOString().slice(0, 10));
  const existing = new Set(current.map(item => item.date));
  if (dates.some(day => existing.has(day))) throw new Error("El período incluye una fecha que ya tiene una excepción.");
  return dates.map(date => ({ date, label: "Vacaciones", enabled: false, intervals: [] }));
}
