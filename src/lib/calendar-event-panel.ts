"use server";

import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/access";
import { db } from "@/lib/db";
import { canAccess } from "@/lib/permissions";
import { canSeeCalendar } from "@/lib/calendar-management-data";
import { calendarEventId, calendarOccurrenceIndex, eventOccurrence, eventSettingsSchema } from "@/lib/calendar-event-settings";
import { safeExternalNoteLink } from "@/lib/note-links";

export async function getCalendarEventPanel(rawId: string, rawIndex?: number) {
  const actor = await requirePermission("work.read");
  const id = calendarEventId.parse(rawId);
  const index = rawIndex === undefined ? undefined : calendarOccurrenceIndex.parse(rawIndex);
  const event = await db.calendarEvent.findUnique({ where: { id } });
  if (!event) notFound();
  const settings = eventSettingsSchema.safeParse(event.recurrence).data;
  const occurrence = settings && index !== undefined ? eventOccurrence(event, settings, index) : null;
  if (settings?.endIndexExclusive === 0 || (index !== undefined && !occurrence)) notFound();

  const details = { ...event, ...occurrence?.fields };
  const participants = occurrence?.fields?.participantIds ?? settings?.participantIds ?? [];
  const roles = actor.roles.map(({ role }) => role);
  const calendar = await db.calendar.findUnique({ where: { id: details.calendarId }, select: { name: true, color: true, systemKey: true } });
  if (!calendar || !canSeeCalendar(actor, calendar.systemKey)) notFound();
  const [users, client] = await Promise.all([
    db.user.findMany({ where: { id: { in: participants } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    details.clientId && canAccess(roles, "clients.read") ? db.client.findUnique({
      where: { id: details.clientId }, select: { id: true, name: true },
    }) : null,
  ]);

  return {
    title: details.title, kind: details.kind, color: details.color, calendar, client,
    description: details.description, location: details.location, participants: users,
    meetingUrl: details.meetingUrl ? safeExternalNoteLink(details.meetingUrl) : null,
    startAt: occurrence?.startAt ?? event.startAt.toISOString(), endAt: occurrence?.endAt ?? event.endAt.toISOString(),
    allDay: details.allDay, recurrence: settings?.recurrence ?? null,
    reminders: occurrence?.fields?.reminderMinutes ?? settings?.reminderMinutes ?? [],
    canEdit: canAccess(roles, "work.update"),
  };
}
