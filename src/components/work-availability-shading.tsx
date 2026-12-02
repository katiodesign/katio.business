"use client";

import { intervalsForDate, type Availability } from "@/lib/work-availability";

type Interval = { start: string; end: string };
const minutes = (value: string) => {
  const [hours, remainder] = value.split(":").map(Number);
  return hours * 60 + remainder;
};

/** Franjas no disponibles dentro de un día; la disponibilidad ausente no se interpreta como jornada cerrada. */
export function unavailableIntervals(availability: Availability | null, day: string): Interval[] {
  if (!availability) return [];
  const available = [...intervalsForDate(availability, day)].sort((a, b) => a.start.localeCompare(b.start));
  const result: Interval[] = [];
  let cursor = 0;
  for (const interval of available) {
    const start = minutes(interval.start), end = minutes(interval.end);
    if (start > cursor) result.push({ start: `${Math.floor(cursor / 60).toString().padStart(2, "0")}:${(cursor % 60).toString().padStart(2, "0")}`, end: interval.start });
    cursor = Math.max(cursor, end);
  }
  if (cursor < 1440) result.push({ start: `${Math.floor(cursor / 60).toString().padStart(2, "0")}:${(cursor % 60).toString().padStart(2, "0")}`, end: "24:00" });
  return result;
}

/** Insertar dentro de la columna horaria posicionada; cada hora ocupa 52px. */
export default function WorkAvailabilityShading({ availability, day }: { availability: Availability | null; day: string }) {
  return <div aria-hidden="true" style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 0 }}>
    {unavailableIntervals(availability, day).map(interval => <div key={`${interval.start}-${interval.end}`} style={{
      position: "absolute", left: 0, right: 0, top: minutes(interval.start) * 52 / 60,
      height: (minutes(interval.end) - minutes(interval.start)) * 52 / 60,
      background: "var(--work-calendar-unavailable, rgba(120, 120, 130, 0.16))",
    }}/>) }
  </div>;
}
