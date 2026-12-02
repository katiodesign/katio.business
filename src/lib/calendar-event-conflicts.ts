import { occurrencesInRange } from "./calendar-recurrence";
import { originalEventOccurrence, type EventSettings } from "./calendar-event-settings";
import { isWithinAvailability, type Availability } from "./work-availability";
import { scheduleWarnings, type ScheduleWarning } from "./work-schedule-warnings";

type Interval = { startAt: Date; endAt: Date };
type EventTiming = Interval & { id: string; allDay: boolean };

const yearInMs = 365 * 86_400_000;
const recurrenceStart = new Date("2000-01-01T00:00:00-05:00");
const recurrenceEnd = new Date("2100-12-31T23:59:59.999-05:00");

export function timedEventIntervals(event: EventTiming, settings?: EventSettings, range?: Interval, excludedIndex?: number): Interval[] {
  const intersectsRange = (interval: Interval) => !range || (interval.startAt < range.endAt && interval.endAt > range.startAt);
  if (!settings?.recurrence) return !event.allDay && intersectsRange(event) ? [event] : [];
  if (settings.endIndexExclusive === 0 || (event.allDay && !settings.overrides.some(override => !override.cancelled && override.fields?.allDay === false))) return [];

  const duration = event.endAt.getTime() - event.startAt.getTime();
  const lastIndex = settings.endIndexExclusive === undefined ? undefined : settings.endIndexExclusive - 1;
  const last = lastIndex === undefined ? null : originalEventOccurrence(event, settings, lastIndex);
  const until = settings.recurrence.until ? Date.parse(settings.recurrence.until) : Infinity;
  const lastEnd = last ? Date.parse(last.endAt) : Infinity;
  const rangeStart = range ? range.startAt.getTime() - duration : -Infinity;
  const start = Math.max(recurrenceStart.getTime(), event.startAt.getTime(), rangeStart);
  const end = Math.min(recurrenceEnd.getTime(), lastEnd, until + duration, range?.endAt.getTime() ?? Infinity);

  const intervals = new Map<number, Interval>();
  const overrides = new Map(settings.overrides.map(override => [override.index, override]));
  const series = {
    id: event.id, startAt: event.startAt.toISOString(), endAt: event.endAt.toISOString(),
    frequency: settings.recurrence.frequency, interval: settings.recurrence.interval,
    anchorDay: settings.anchorDay, endIndexExclusive: settings.endIndexExclusive,
  };

  // The recurrence engine accepts ranges of at most 400 days per query.
  for (let from = start; from < end; from += yearInMs) {
    const to = Math.min(from + yearInMs, end);
    for (const item of occurrencesInRange(series, new Date(from).toISOString(), new Date(to).toISOString())) {
      const override = overrides.get(item.index);
      if (override?.cancelled || (override && !override.inheritsTiming)) continue;
      const interval = { startAt: new Date(item.startAt), endAt: new Date(item.endAt) };
      if (!(override?.fields?.allDay ?? event.allDay) && interval.startAt.getTime() <= until && intersectsRange(interval)) {
        intervals.set(item.index, interval);
      }
    }
  }

  // Rescheduled exceptions can sit outside the regular dates of their series.
  for (const override of settings.overrides) {
    if (override.cancelled || override.inheritsTiming) continue;
    if ((override.fields?.allDay ?? event.allDay) || !originalEventOccurrence(event, settings, override.index)) continue;
    const interval = { startAt: new Date(override.startAt), endAt: new Date(override.endAt) };
    if (intersectsRange(interval)) intervals.set(override.index, interval);
  }

  if (excludedIndex !== undefined) intervals.delete(excludedIndex);
  return [...intervals.values()].sort((left, right) => left.startAt.getTime() - right.startAt.getTime());
}

export function calendarEventIntervalRange(intervals: readonly Interval[]): Interval {
  const startAt = intervals[0].startAt;
  const endAt = intervals.reduce((end, interval) => interval.endAt > end ? interval.endAt : end, intervals[0].endAt);
  return { startAt, endAt };
}

export function calendarEventIntervalsOverlap(candidate: readonly Interval[], existing: readonly Interval[]) {
  let index = 0;
  for (const interval of existing) {
    while (index < candidate.length && candidate[index].endAt <= interval.startAt) index++;
    if (index < candidate.length && candidate[index].startAt < interval.endAt) return true;
  }
  return false;
}

export function calendarEventScheduleWarnings(intervals: readonly Interval[], availability: Availability | null, overlap: boolean): ScheduleWarning[] {
  if (!intervals.length) return [];
  const occurrencesOverlap = intervals.some((interval, index) => index > 0 && intervals[index - 1].endAt > interval.startAt);
  const isAvailable = availability && intervals.every(interval => isWithinAvailability(availability, interval.startAt, interval.endAt));
  return scheduleWarnings({ ...intervals[0], availability: isAvailable, overlap: overlap || occurrencesOverlap, dueAt: null, allDay: false });
}
