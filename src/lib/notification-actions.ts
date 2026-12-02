"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission, requireUser } from "@/lib/access";
import { eventReminderPrefix } from "@/lib/calendar-event-notification";
import { eventNotificationTargets, visibleNotifications } from "@/lib/notification-visibility";
import { syncNotifications } from "@/lib/notifications";
import type { NavigationRole } from "@/lib/navigation";

async function getVisibleItems(ids: string[], userId: string, roles: NavigationRole[]) {
  const where = visibleNotifications(roles, userId);
  if (!where.OR.length) return [];
  const rows = await db.notification.findMany({ where: { ...where, id: { in: ids } }, select: { id: true, dedupeKey: true } });
  const eventTargets = await eventNotificationTargets(rows, userId);
  return rows.flatMap(row => {
    const target = eventTargets.get(row.dedupeKey);
    if (row.dedupeKey.startsWith(eventReminderPrefix(userId)) && !target) return [];
    return [{ ...row, eventHref: target?.href }];
  });
}

async function saveReads(ids: string[], userId: string) {
  if (ids.length) await db.notificationRead.createMany({ data: ids.map(notificationId => ({ userId, notificationId })), skipDuplicates: true });
}

export async function readAlerts(ids: string[]) {
  const actor = await requireUser();
  const items = await getVisibleItems(z.array(z.cuid()).max(100).parse(ids), actor.id, actor.roles.map(role => role.role));
  await saveReads(items.map(item => item.id), actor.id);
  revalidatePath("/", "layout");
}

export async function markNotificationRead(id: string) {
  const actor = await requirePermission("dashboard.read");
  const [item] = await getVisibleItems([z.cuid().parse(id)], actor.id, actor.roles.map(role => role.role));
  if (!item) throw new Error("No tienes acceso a esta alerta.");
  await saveReads([item.id], actor.id);
  redirect("/notificaciones");
}

export async function openNotification(id: string) {
  const actor = await requirePermission("dashboard.read");
  const roles = actor.roles.map(item => item.role);
  const [item] = await getVisibleItems([z.cuid().parse(id)], actor.id, roles);
  if (!item) throw new Error("No tienes acceso a esta alerta.");
  const target = item.eventHref ?? (await syncNotifications(roles)).find(alert => alert.dedupeKey === item.dedupeKey)?.href;
  if (!target) redirect("/notificaciones");
  await saveReads([item.id], actor.id);
  redirect(target);
}
