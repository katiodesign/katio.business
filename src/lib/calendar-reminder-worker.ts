import { db } from "@/lib/db";
import { canAccess } from "@/lib/permissions";
import { Prisma } from "@/generated/prisma/client";
import { eventReminderMaxMinutes, eventReminderRows, planEventReminders, type ReminderEvent } from "@/lib/calendar-event-notification";

const batchSize = 100;
const intervalMs = 30_000;

export async function deliverDueEventReminders(now = new Date()) {
  const horizon = new Date(now.getTime() + eventReminderMaxMinutes * 60_000);
  let cursor = "";
  for (;;) {
    const events = await db.$queryRaw<ReminderEvent[]>`
      SELECT "id", "kind", "title", "startAt", "endAt", "recurrence" FROM "CalendarEvent"
      WHERE "id" > ${cursor} AND "kind" IN ('MEETING', 'GENERAL')
        AND (jsonb_path_exists("recurrence", '$.reminderMinutes[*]')
          OR jsonb_path_exists("recurrence", '$.overrides[*].fields.reminderMinutes[*]'))
        AND (("startAt" <= ${horizon} AND "endAt" > ${now})
          OR "recurrence" -> 'recurrence' ->> 'frequency' IN ('DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'))
      ORDER BY "id" LIMIT ${batchSize}
    `;
    for (const event of events) {
      if (planEventReminders(event, now).length === 0) continue;
      await db.$transaction(async tx => {
        // Read the latest configuration under the same lock used by event writes.
        const [current] = await tx.$queryRaw<ReminderEvent[]>`
          SELECT "id", "kind", "title", "startAt", "endAt", "recurrence" FROM "CalendarEvent"
          WHERE "id" = ${event.id} FOR SHARE
        `;
        if (!current) return;
        const reminders = planEventReminders(current, now);
        if (!reminders.length) return;
        const participantIds = [...new Set(reminders.flatMap(reminder => reminder.participants))];
        // User changes update these rows before they can commit activation or role changes.
        const activeUsers = await tx.$queryRaw<{ id: string }[]>`
          SELECT "id" FROM "User" WHERE "active" = true AND "id" IN (${Prisma.join(participantIds)})
          ORDER BY "id" FOR SHARE
        `;
        if (!activeUsers.length) return;
        const participants = await tx.user.findMany({
          where: { id: { in: activeUsers.map(user => user.id) } },
          select: { id: true, roles: { select: { role: { select: { name: true, permissions: { select: { permission: { select: { key: true } } } } } } } } },
        });
        const recipients = participants.filter(user => canAccess(user.roles.map(role => role.role), "work.read"));
        const rows = eventReminderRows(reminders, recipients.map(user => user.id));
        // A series with many eligible occurrences must stay within the database's parameter limit.
        for (let start = 0; start < rows.length; start += 1000) {
          await tx.notification.createMany({ data: rows.slice(start, start + 1000), skipDuplicates: true });
        }
      });
    }
    if (events.length < batchSize) return;
    cursor = events[events.length - 1].id;
  }
}

export function startCalendarReminderWorker() {
  const state = globalThis as typeof globalThis & { calendarReminderWorkerStarted?: boolean };
  if (state.calendarReminderWorkerStarted) return;
  state.calendarReminderWorkerStarted = true;
  async function tick() {
    try {
      await deliverDueEventReminders();
    } catch (error) {
      console.error("No fue posible entregar los recordatorios del calendario.", error);
    } finally {
      // Await delivery before scheduling the next pass, including after database errors.
      setTimeout(() => void tick(), intervalMs).unref();
    }
  }
  void tick();
}
