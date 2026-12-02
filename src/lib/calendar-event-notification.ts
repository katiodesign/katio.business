import { z } from "zod";
import type { CalendarEvent } from "@/generated/prisma/client";
import { calendarEventId, eventOccurrence, eventOccurrencesInRange, eventSettingsSchema, type EventSettings } from "@/lib/calendar-event-settings";
import { reminderDeliveryKey } from "@/lib/calendar-reminder-schedule";

export const eventReminderMaxMinutes = 525_600;
const retryWindowMs = 86_400_000;
export type ReminderEvent = Pick<CalendarEvent, "id" | "kind" | "title" | "startAt" | "endAt" | "recurrence">;
type OccurrenceFields = NonNullable<ReturnType<typeof eventOccurrence>>["fields"];
type PlannedReminder = ReminderIdentity & { participants: string[]; title: string };
const reminderOffset = z.number().int().min(0).max(eventReminderMaxMinutes);
const reminderIdentity = z.tuple([z.literal("reminder-v1"), calendarEventId, z.string().regex(/^(0|[1-9]\d{0,5})$/), calendarEventId, reminderOffset]);
type ReminderIdentity = { eventId: string; index: number; offset: number };

export const eventReminderPrefix = (userId: string) => `calendar-event-reminder:${userId}:`;

export function eventReminderIdentity(key: string, userId: string): ReminderIdentity | null {
  const prefix = eventReminderPrefix(userId);
  if (!key.startsWith(prefix)) return null;
  try {
    const [, eventId, occurrence, recipient, offset] = reminderIdentity.parse(JSON.parse(key.slice(prefix.length)));
    return recipient === userId && Number(occurrence) <= 100_000 ? { eventId, index: Number(occurrence), offset } : null;
  } catch {
    return null;
  }
}

function eventSettings(event: ReminderEvent) {
  if (event.kind !== "MEETING" && event.kind !== "GENERAL") return null;
  const settings = eventSettingsSchema.safeParse(event.recurrence);
  return settings.success ? settings.data : null;
}

export function eventReminderSeriesId(event: ReminderEvent) {
  return eventSettings(event)?.reminderSeriesId ?? event.id;
}

function reminderFields(event: ReminderEvent, settings: EventSettings, fields?: OccurrenceFields) {
  const kind = fields?.kind ?? event.kind;
  return {
    title: `${kind === "MEETING" ? "Reunión" : "Evento"}: ${fields?.title ?? event.title}`,
    participants: fields?.participantIds ?? settings.participantIds,
    offsets: fields?.reminderMinutes ?? settings.reminderMinutes,
  };
}

export function eventReminderTarget(event: ReminderEvent, identity: ReminderIdentity, userId: string) {
  const settings = eventSettings(event);
  if (!settings || identity.eventId !== (settings.reminderSeriesId ?? event.id)) return null;
  const index = identity.index - (settings.reminderIndexOffset ?? 0);
  if (index < 0) return null;
  try {
    const occurrence = settings.recurrence && eventOccurrence(event, settings, index);
    if (settings.recurrence ? !occurrence : index !== 0) return null;
    const fields = reminderFields(event, settings, occurrence ? occurrence.fields : undefined);
    if (!fields.participants.includes(userId) || !fields.offsets.includes(identity.offset)) return null;
    return { title: fields.title, href: `/trabajos/eventos/${event.id}${occurrence ? `?fecha=${index}` : ""}` };
  } catch {
    return null;
  }
}

export function planEventReminders(event: ReminderEvent, now: Date): PlannedReminder[] {
  const settings = eventSettings(event);
  if (!settings) return [];
  const eventId = settings.reminderSeriesId ?? event.id;
  const indexOffset = settings.reminderIndexOffset ?? 0;
  const offsets = new Set(settings.reminderMinutes);
  for (const override of settings.overrides) {
    if (!override.cancelled) override.fields?.reminderMinutes?.forEach(offset => offsets.add(offset));
  }
  const validOffsets = [...offsets].filter(offset => reminderOffset.safeParse(offset).success);
  if (validOffsets.length === 0) return [];
  const currentTime = now.getTime();
  const retryFrom = currentTime - retryWindowMs;
  const horizon = new Date(currentTime + Math.max(...validOffsets) * 60_000 + 1);
  let occurrences: { index: number; startAt: string; endAt: string; fields?: OccurrenceFields }[];
  try {
    occurrences = settings.recurrence ? eventOccurrencesInRange(event, settings, now, horizon)
      : [{ index: 0, startAt: event.startAt.toISOString(), endAt: event.endAt.toISOString() }];
  } catch {
    // A malformed legacy series must not interrupt the other reminders.
    return [];
  }
  return occurrences.flatMap(occurrence => {
    const start = Date.parse(occurrence.startAt), end = Date.parse(occurrence.endAt);
    if (end <= currentTime) return [];
    const { title, participants, offsets } = reminderFields(event, settings, occurrence.fields);
    if (!participants.length) return [];
    return [...new Set(offsets)].filter(offset => {
      const dueAt = start - offset * 60_000;
      return reminderOffset.safeParse(offset).success && dueAt >= retryFrom && dueAt <= currentTime;
    }).map(offset => ({ eventId, index: indexOffset + occurrence.index, offset, participants, title }));
  });
}

export function eventReminderRows(reminders: readonly PlannedReminder[], recipients: readonly string[]) {
  const allowed = new Set(recipients);
  return reminders.flatMap(({ eventId, index, offset, participants, title }) => [...new Set(participants)].filter(userId => allowed.has(userId)).map(userId => ({
    dedupeKey: eventReminderPrefix(userId) + reminderDeliveryKey(eventId, String(index), userId, offset), title,
  })));
}
