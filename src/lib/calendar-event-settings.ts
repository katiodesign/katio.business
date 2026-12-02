import { occurrencesInRange, originalOccurrence } from "./calendar-recurrence";
import { calendarEventOverrideSchema, type CalendarEventInput } from "./calendar-event-input";
import { z } from "zod";

export const calendarEventId = z.string().cuid();
export const calendarOccurrenceIndex = z.number().int().min(0).max(100000);

export function readOccurrenceIndex(value: string | string[] | undefined) {
  if (typeof value !== "string" || !/^\d{1,6}$/.test(value)) return null;
  const index = calendarOccurrenceIndex.safeParse(Number(value));
  return index.success ? index.data : null;
}

export const eventSettingsSchema = z.object({
  participantIds: z.array(calendarEventId).max(100),
  reminderMinutes: z.array(z.number().int().min(0)).max(20),
  endIndexExclusive: z.number().int().min(0).max(100001).optional(),
  anchorDay: z.number().int().min(1).max(31).optional(),
  reminderSeriesId: calendarEventId.optional(),
  reminderIndexOffset: z.number().int().min(0).max(100000).optional(),
  overrides: z.array(z.discriminatedUnion("cancelled", [
    z.object({index: calendarOccurrenceIndex, cancelled: z.literal(true)}),
    z.object({index: calendarOccurrenceIndex, cancelled: z.literal(false), startAt: z.iso.datetime({offset:true}), endAt: z.iso.datetime({offset:true}), inheritsTiming: z.literal(true).optional(), fields: calendarEventOverrideSchema.optional()}),
  ])).max(1000).default([]),
  recurrence: z.object({
    frequency: z.enum(["DAILY", "WEEKLY", "MONTHLY", "YEARLY"]),
    interval: z.number().int().min(1).max(365),
    until: z.iso.datetime({offset: true}).nullable(),
  }).nullable(),
});

export type EventSettings = z.infer<typeof eventSettingsSchema>;
type EventTiming = {id: string; startAt: Date; endAt: Date};

function eventSeries(event: EventTiming, settings: EventSettings) {
  const rule = settings.recurrence;
  return rule && {
    id: event.id, startAt: event.startAt.toISOString(), endAt: event.endAt.toISOString(),
    frequency: rule.frequency, interval: rule.interval, anchorDay: settings.anchorDay,
    endIndexExclusive: settings.endIndexExclusive,
  };
}

export function originalEventOccurrence(event: EventTiming, settings: EventSettings, index: number) {
  const series = eventSeries(event, settings);
  const original = series && originalOccurrence(series, index);
  const until = settings.recurrence?.until;
  return original && (!until || Date.parse(original.startAt) <= Date.parse(until)) ? original : null;
}

export function eventOccurrence(event: EventTiming, settings: EventSettings, index: number) {
  const original = originalEventOccurrence(event, settings, index);
  if (!original) return null;
  const exception = settings.overrides.find(item => item.index === index);
  if (exception?.cancelled) return null;
  const timing = exception?.inheritsTiming ? original : exception ?? original;
  return {startAt: timing.startAt, endAt: timing.endAt, fields: exception?.fields};
}

export function eventOccurrencesInRange(event: EventTiming, settings: EventSettings, start: Date, end: Date) {
  const series = eventSeries(event, settings);
  if (!series) return [];
  const overrides = settings.overrides.filter(item => originalEventOccurrence(event, settings, item.index));
  const byIndex = new Map(overrides.map(item => [item.index, item]));
  const timingOverrides = overrides.filter(item => item.cancelled || !item.inheritsTiming);
  return occurrencesInRange({...series, overrides: timingOverrides}, start.toISOString(), end.toISOString()).flatMap(occurrence => {
    if (!originalEventOccurrence(event, settings, occurrence.index)) return [];
    const exception = byIndex.get(occurrence.index);
    return [{...occurrence, fields: exception?.cancelled === false ? exception.fields : undefined}];
  });
}

function bogotaDay(date: Date | string) {
  return new Date(new Date(date).getTime() - 18_000_000).toISOString().slice(0, 10);
}

function retainedAnchorDay(previous: EventSettings, next: CalendarEventInput["recurrence"], oldStart: Date | string, newStart: string, anchorStart: Date) {
  if ((next?.frequency !== "MONTHLY" && next?.frequency !== "YEARLY") ||
      next.frequency !== previous.recurrence?.frequency || bogotaDay(oldStart) !== bogotaDay(newStart)) return undefined;
  return previous.anchorDay ?? Number(bogotaDay(anchorStart).slice(-2));
}

function preserveOverrideDayType(item: EventSettings["overrides"][number], oldAllDay: boolean, newAllDay: boolean) {
  if (item.cancelled || item.inheritsTiming || item.fields?.allDay !== undefined || oldAllDay === newAllDay) return item;
  return {...item, fields: {...item.fields, allDay: oldAllDay}};
}

export function updateEventSettings(previous: EventSettings | undefined, event: (EventTiming & {allDay: boolean}) | null, input: CalendarEventInput): EventSettings {
  const {participantIds, reminderMinutes, recurrence} = input;
  const anchorDay = previous && event ? retainedAnchorDay(previous, recurrence, event.startAt, input.startAt, event.startAt) : undefined;
  return {
    participantIds, reminderMinutes, recurrence,
    overrides: event ? previous?.overrides.map(item => preserveOverrideDayType(item, event.allDay, input.allDay)) ?? [] : [],
    ...(anchorDay !== undefined && {anchorDay}),
    ...(previous?.endIndexExclusive !== undefined && {endIndexExclusive: previous.endIndexExclusive}),
    ...(previous?.reminderSeriesId && {reminderSeriesId: previous.reminderSeriesId, reminderIndexOffset: previous.reminderIndexOffset ?? 0}),
  };
}

/** Rebase the future segment while keeping the original monthly or yearly day after a short month. */
export function futureEventSettings(event: EventTiming & {allDay: boolean}, previous: EventSettings, index: number, input: CalendarEventInput): EventSettings {
  const original = originalEventOccurrence(event, previous, index);
  if (!original) throw new Error("La fecha ya no existe en la serie.");
  const {participantIds, reminderMinutes, recurrence} = input;
  const identity = {reminderSeriesId: previous.reminderSeriesId ?? event.id, reminderIndexOffset: (previous.reminderIndexOffset ?? 0) + index};
  const endIndexExclusive = (previous.endIndexExclusive ?? 100001) - index;
  if (!recurrence) return {...identity, participantIds, reminderMinutes, recurrence, endIndexExclusive, overrides: []};
  const anchorDay = retainedAnchorDay(previous, recurrence, original.startAt, input.startAt, event.startAt);
  const timingChanged = Date.parse(input.startAt) !== Date.parse(original.startAt) || Date.parse(input.endAt) !== Date.parse(original.endAt);
  const overrides = previous.overrides
    .filter(item => item.index >= index && originalEventOccurrence(event, previous, item.index))
    .map(item => {
      const next = {...preserveOverrideDayType(item, event.allDay, input.allDay), index: item.index - index};
      if (next.index !== 0 || next.cancelled || !timingChanged) return next;
      const fields = {...next.fields};
      delete fields.allDay;
      return {...next, inheritsTiming: true as const, fields};
    });
  return {
    ...identity, participantIds, reminderMinutes, recurrence, overrides, endIndexExclusive,
    ...(anchorDay !== undefined && {anchorDay}),
  };
}
