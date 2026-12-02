/** Days are calendar dates in America/Bogota. endDay is exclusive. */
export function calendarRange(startDay: string, endDay: string) {
  const parse = (day: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("Fecha inválida.");
    const date = new Date(`${day}T00:00:00Z`);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== day) throw new Error("Fecha inválida.");
    return date.getTime();
  };
  const startDayUtc = parse(startDay), endDayUtc = parse(endDay);
  const days = (endDayUtc - startDayUtc) / 86_400_000;
  if (days < 1 || days > 62) throw new Error("El intervalo debe tener entre 1 y 62 días.");
  // Bogotá is UTC-05:00 for the supported modern business calendar dates.
  return { start: new Date(startDayUtc + 18_000_000), end: new Date(endDayUtc + 18_000_000) };
}
