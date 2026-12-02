import { db } from "@/lib/db";
import type { NavigationRole } from "@/lib/navigation";
import { canAccess } from "@/lib/permissions";
import { eventReminderIdentity, eventReminderPrefix, eventReminderSeriesId, eventReminderTarget, type ReminderEvent } from "@/lib/calendar-event-notification";

export function visibleNotificationPrefixes(roles: NavigationRole[], userId: string) {
  return [
    ...(canAccess(roles, "work.read") ? ["work-", eventReminderPrefix(userId)] : []),
    ...(canAccess(roles, "subscriptions.read") ? ["subscription-"] : []),
    ...(canAccess(roles, "quotes.read") ? ["quote-"] : []),
  ];
}

export function visibleNotifications(roles: NavigationRole[], userId: string) {
  return { resolvedAt: null, OR: visibleNotificationPrefixes(roles, userId).map(prefix => ({ dedupeKey: { startsWith: prefix } })) };
}

export async function eventNotificationTargets<T extends { dedupeKey: string }>(rows: readonly T[], userId: string) {
  const keys = rows.flatMap(row => {
    const identity = eventReminderIdentity(row.dedupeKey, userId);
    return identity ? [{ key: row.dedupeKey, identity }] : [];
  });
  const targets = new Map<string, { href: string; title: string }>();
  if (keys.length === 0) return targets;
  const seriesIds = [...new Set(keys.map(item => item.identity.eventId))];
  const events = await db.calendarEvent.findMany({
    where: { OR: [{ id: { in: seriesIds } }, ...seriesIds.map(id => ({ recurrence: { path: ["reminderSeriesId"], equals: id } }))] },
    select: { id: true, title: true, kind: true, startAt: true, endAt: true, recurrence: true },
  });
  const byId = new Map<string, ReminderEvent[]>();
  for (const event of events) {
    const id = eventReminderSeriesId(event);
    const fragments = byId.get(id) ?? [];
    fragments.push(event);
    byId.set(id, fragments);
  }
  for (const { key, identity } of keys) {
    for (const event of byId.get(identity.eventId) ?? []) {
      const target = eventReminderTarget(event, identity, userId);
      if (!target) continue;
      targets.set(key, target);
      break;
    }
  }
  return targets;
}
