import { db } from "@/lib/db";
import { syncNotifications } from "@/lib/notifications";
import { eventReminderPrefix } from "@/lib/calendar-event-notification";
import { eventNotificationTargets, visibleNotifications } from "@/lib/notification-visibility";
import type { NavigationRole } from "@/lib/navigation";

export type AlertView = { id: string; title: string; href: string; read: boolean; createdAt: string; category: string };

export async function notificationView(userId: string, roles: NavigationRole[]): Promise<AlertView[]> {
  const where = visibleNotifications(roles, userId);
  if (!where.OR.length) return [];
  const alerts = await syncNotifications(roles);
  const links = new Map(alerts.map(alert => [alert.dedupeKey, alert.href]));
  const visible: AlertView[] = [];
  const limit = 100;
  let cursor: string | undefined;
  while (visible.length < limit) {
    const rows = await db.notification.findMany({
      where, include: { reads: { where: { userId } } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: limit,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const targets = await eventNotificationTargets(rows, userId);
    for (const row of rows) {
      const reminder = row.dedupeKey.startsWith(eventReminderPrefix(userId));
      const event = targets.get(row.dedupeKey);
      if (reminder && !event) continue;
      const category = reminder ? "Recordatorios" : row.dedupeKey.startsWith("subscription-due-") ? "Renovaciones" : row.dedupeKey.startsWith("payment-") ? "Pagos" : "Vencimientos";
      visible.push({ id: row.id, title: event?.title ?? row.title, href: event?.href ?? links.get(row.dedupeKey) ?? "/inicio",
        read: row.reads.length > 0, createdAt: row.createdAt.toISOString(), category });
    }
    if (rows.length < limit) break;
    cursor = rows[rows.length - 1].id;
  }
  return visible.slice(0, limit);
}
