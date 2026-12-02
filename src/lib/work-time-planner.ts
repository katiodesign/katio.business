import { intervalsForDate, type Availability } from "./work-availability";

type Range = { startAt: Date; endAt: Date };
type WorkRange = Range & { id: string };
type Direction = 1 | -1;
const dayMs = 86_400_000;
export const workPlanningDays = 366;
const maxBlocks = 512;

function* freeWorkRanges(start: Date, availability: Availability | null, busy: Range[], direction: Direction, horizonDays: number) {
  const pivot = start.getTime();
  const firstDay = Date.parse(new Date(pivot - 18_000_000 + Math.min(direction, 0)).toISOString().slice(0, 10));
  const occupied = [...busy].sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
  for (let day = 0; day < horizonDays; day++) {
    const date = new Date(firstDay + day * dayMs * direction).toISOString().slice(0, 10);
    const midnight = Date.parse(`${date}T00:00:00-05:00`);
    const slots = availability ? [...intervalsForDate(availability, date)].sort((a, b) => a.start.localeCompare(b.start)) : [{ start: "00:00", end: "24:00" }];
    const time = (value: string) => {
      const [hours, minutes] = value.split(":").map(Number);
      return midnight + (hours * 60 + minutes) * 60_000;
    };
    const free: { start: number; end: number }[] = [];
    for (const slot of slots) {
      let cursor = direction === 1 ? Math.max(pivot, time(slot.start)) : time(slot.start);
      const end = direction === -1 ? Math.min(pivot, time(slot.end)) : time(slot.end);
      for (const conflict of occupied) {
        if (cursor >= end || conflict.startAt.getTime() >= end) break;
        if (conflict.endAt.getTime() <= cursor) continue;
        if (conflict.startAt.getTime() > cursor) free.push({ start: cursor, end: conflict.startAt.getTime() });
        cursor = conflict.endAt.getTime();
      }
      if (cursor < end) free.push({ start: cursor, end });
    }
    yield* direction === 1 ? free : free.reverse();
  }
}

function planDuration(start: Date, duration: number, availability: Availability | null, busy: Range[], direction: Direction, horizonDays: number): Range[] {
  if (!Number.isFinite(+start) || !Number.isSafeInteger(duration) || duration <= 0) {
    throw new Error("Indica una duración de trabajo válida.");
  }
  const ranges: Range[] = [];
  let remaining = duration;
  for (const slot of freeWorkRanges(start, availability, busy, direction, horizonDays)) {
    const length = Math.min(slot.end - slot.start, remaining);
    const from = direction === 1 ? slot.start : slot.end - length;
    const to = from + length;
    const previous = ranges.at(-1);
    if (direction === 1 && previous?.endAt.getTime() === from) previous.endAt = new Date(to);
    else if (direction === -1 && previous?.startAt.getTime() === to) previous.startAt = new Date(from);
    else ranges.push({ startAt: new Date(from), endAt: new Date(to) });
    if (ranges.length > maxBlocks) throw new Error("El trabajo requiere demasiados bloques. Revisa su duración.");
    remaining -= length;
    if (remaining === 0) return direction === 1 ? ranges : ranges.reverse();
  }
  throw new Error("No hay suficiente tiempo disponible en el calendario. Revisa las horas y la disponibilidad laboral.");
}

export function planWorkTime(start: Date, minutes: number, availability: Availability, busy: Range[], horizonDays = workPlanningDays): Range[] {
  if (!Number.isSafeInteger(minutes)) throw new Error("Indica una duración de trabajo válida.");
  return planDuration(start, minutes * 60_000, availability, busy, 1, horizonDays);
}

export function planWorkGroup(blocks: WorkRange[], blockId: string, start: Date, end: Date, operation: "move" | "resize", availability: Availability | null, busy: Range[]) {
  const selected = blocks.findIndex(block => block.id === blockId);
  if (selected < 0) throw new Error("El bloque ya no forma parte de esta tarea.");
  const before = blocks.slice(0, selected);
  const duration = (block: Range) => +block.endAt - +block.startAt;
  const totalDuration = (parts: Range[]) => parts.reduce((total, part) => total + duration(part), 0);
  const resizing = operation === "resize";
  const earlier = !resizing && before.length
    ? planDuration(start, totalDuration(before), availability, busy, -1, workPlanningDays)
    : before;
  const remaining = resizing
    ? +end - +start + totalDuration(blocks.slice(selected + 1))
    : totalDuration(blocks.slice(selected));
  const later = planDuration(start, remaining, availability, resizing ? [...busy, ...before] : busy, 1, workPlanningDays);

  // The drop point anchors the selected part, but it does not create a calendar boundary.
  const anchor = later[0].startAt;
  const result: (Range & { id?: string })[] = [];
  for (const part of [...earlier, ...later]) {
    const previous = result.at(-1);
    if (previous && +previous.endAt === +part.startAt) previous.endAt = part.endAt;
    else result.push({ ...part });
  }
  const anchorRange = result.find(part => part.startAt <= anchor && part.endAt > anchor)!;
  anchorRange.id = blockId;
  if (result.length > maxBlocks) throw new Error("El trabajo requiere demasiados bloques. Revisa su duración.");
  return result;
}
