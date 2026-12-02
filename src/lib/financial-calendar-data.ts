import { db } from "@/lib/db";
import { requirePermission } from "@/lib/access";
import { bogotaRange } from "@/lib/date-range";
import { financialCalendarReminders } from "@/lib/financial-calendar";

/** Dates are inclusive calendar days in Bogotá; the query is bounded and read-only. */
export async function getFinancialCalendarReminders(from: string, to: string) {
  await requirePermission("subscriptions.read");
  const range = bogotaRange(from, to);
  if (!range?.gte || !range.lt || range.gte >= range.lt || range.lt.getTime() - range.gte.getTime() > 370 * 86400000) {
    throw new Error("Selecciona un rango válido de hasta 370 días.");
  }
  const subscriptions = await db.subscription.findMany({
    where: { status: { notIn: ["CANCELLED", "PAUSED"] }, nextDueAt: range },
    select: { id: true, name: true, status: true, paymentStatus: true, periodicity: true, nextDueAt: true, price: true, client: { select: { name: true } } },
    orderBy: [{ nextDueAt: "asc" }, { id: "asc" }],
  });
  return financialCalendarReminders(subscriptions);
}
