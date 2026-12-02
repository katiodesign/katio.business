import { db } from "@/lib/db";
import { canAccess } from "@/lib/permissions";
import type { requireUser } from "@/lib/access";

const systemCalendars = [
  { systemKey: "work-items", name: "Trabajos puntuales", color: "#7956d8" },
  { systemKey: "meetings", name: "Reuniones", color: "#296ccd" },
  { systemKey: "general-events", name: "Tareas generales", color: "#16836d" },
  { systemKey: "monthly", name: "Mensualidades", color: "#6f54bc" },
  { systemKey: "quarterly", name: "Trimestralidades", color: "#046d79" },
  { systemKey: "yearly", name: "Anualidades", color: "#9c631a" },
  { systemKey: "renewals", name: "Renovaciones y vencimientos", color: "#b04f6a" },
];

const financialKeys = new Set(["monthly", "quarterly", "yearly", "renewals"]);
type Actor = Awaited<ReturnType<typeof requireUser>>;

export type ManagedCalendar = {
  id: string;
  systemKey: string | null;
  name: string;
  color: string;
  visible: boolean;
};

export function isFinancialCalendar(systemKey: string | null) {
  return systemKey !== null && financialKeys.has(systemKey);
}

export function canSeeCalendar(actor: Actor, systemKey: string | null) {
  return !isFinancialCalendar(systemKey) || canAccess(actor.roles.map(role => role.role), "subscriptions.read");
}

/** Provision system calendars on first use without changing any saved customizations. */
export async function getCalendarCatalog(actor: Actor): Promise<ManagedCalendar[]> {
  const load = () => db.calendar.findMany({
    select: {
      id: true, systemKey: true, name: true, color: true,
      preferences: { where: { userId: actor.id }, select: { visible: true } },
    },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
  let rows = await load();
  const existingKeys = new Set(rows.map(row => row.systemKey));
  const missing = systemCalendars.filter(calendar => !existingKeys.has(calendar.systemKey));
  if (missing.length) {
    await db.calendar.createMany({ data: missing, skipDuplicates: true });
    rows = await load();
  }

  const order = new Map(systemCalendars.map((calendar, position) => [calendar.systemKey, position]));
  return rows
    .filter(row => canSeeCalendar(actor, row.systemKey))
    .sort((a, b) => (order.get(a.systemKey ?? "") ?? systemCalendars.length) - (order.get(b.systemKey ?? "") ?? systemCalendars.length))
    .map(({ preferences, ...calendar }) => ({ ...calendar, visible: preferences[0]?.visible ?? true }));
}
