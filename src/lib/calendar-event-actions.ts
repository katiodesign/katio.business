"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/access";
import { canAccess } from "@/lib/permissions";
import type { Prisma } from "@/generated/prisma/client";
import { calendarEventId, calendarOccurrenceIndex, eventOccurrence, eventSettingsSchema, futureEventSettings, originalEventOccurrence, updateEventSettings, type EventSettings } from "@/lib/calendar-event-settings";
import { calendarEventInputSchema, calendarEventOverrideSchema } from "@/lib/calendar-event-input";
import { canSeeCalendar, isFinancialCalendar } from "@/lib/calendar-management-data";
import { calendarEventIntervalRange, calendarEventIntervalsOverlap, calendarEventScheduleWarnings, timedEventIntervals } from "@/lib/calendar-event-conflicts";
import { availabilitySchema } from "@/lib/work-availability";
import type { ScheduleWarning } from "@/lib/work-schedule-warnings";

export type CalendarEventSaveResult = { saved: true; warnings: ScheduleWarning[] } | { saved: false; warnings: ScheduleWarning[] };
type EventTiming = Parameters<typeof timedEventIntervals>[0];
type PreservedOccurrences = { event: EventTiming; settings: EventSettings; excludedIndex?: number };
type OverrideFields = z.output<typeof calendarEventOverrideSchema>;
type Actor = Awaited<ReturnType<typeof requirePermission>>;

const eventMoveSchema = z.object({
  startAt: calendarEventInputSchema.shape.startAt,
  occurrenceIndex: calendarOccurrenceIndex.optional(),
}).strict();

const eventColorSchema = z.object({
  color: calendarEventInputSchema.shape.color,
  occurrenceIndex: calendarOccurrenceIndex.optional(),
}).strict();

export async function createCalendarEvent(input: unknown, confirmed = false) {
  return persistCalendarEvent(input, confirmed);
}

export async function updateCalendarEvent(id: string, input: unknown, confirmed = false) {
  return persistCalendarEvent(input, confirmed, calendarEventId.parse(id));
}

export async function updateCalendarOccurrence(id: string, index: number, scope: "single" | "future", input: unknown, confirmed = false) {
  if (scope !== "single" && scope !== "future") throw new Error("Alcance de edición inválido.");
  return persistCalendarEvent(input, confirmed, calendarEventId.parse(id), {index: calendarOccurrenceIndex.parse(index), scope});
}

async function quickEditTarget(tx: Prisma.TransactionClient, actor: Actor, id: string, index?: number) {
  const event = await tx.calendarEvent.findUniqueOrThrow({ where: { id } });
  const settings = eventSettingsSchema.safeParse(event.recurrence).data;
  if (settings?.endIndexExclusive === 0) throw new Error("La serie está cancelada.");

  const occurrence = settings && index !== undefined ? eventOccurrence(event, settings, index) : null;
  if (index !== undefined && !occurrence) throw new Error("La fecha ya no existe en la serie.");
  const calendarId = occurrence?.fields?.calendarId ?? event.calendarId;
  const calendar = await tx.calendar.findUnique({ where: { id: calendarId }, select: { systemKey: true } });
  if (!calendar || !canSeeCalendar(actor, calendar.systemKey)) {
    throw new Error("El calendario seleccionado no está disponible para este evento.");
  }
  const selection = settings && occurrence && index !== undefined ? { settings, occurrence, index } : undefined;
  return { event, recurring: Boolean(settings?.recurrence), selection };
}

function replaceOccurrenceOverride(settings: EventSettings, index: number, timing: { startAt: string; endAt: string }, inheritsTiming: boolean, fields: OverrideFields) {
  const overrides = settings.overrides.filter(item => item.index !== index);
  if (!inheritsTiming || Object.keys(fields).length) {
    if (overrides.length >= 1000) throw new Error("La serie alcanzó el límite de excepciones.");
    overrides.push({ index, cancelled: false, startAt: timing.startAt, endAt: timing.endAt, ...(inheritsTiming ? { inheritsTiming: true } : {}), fields });
  }
  return { ...settings, overrides };
}

export async function moveCalendarEvent(rawId: string, input: z.input<typeof eventMoveSchema>, confirmed = false): Promise<CalendarEventSaveResult> {
  await requirePermission("work.read");
  const actor = await requirePermission("work.update");
  const id = calendarEventId.parse(rawId);
  const { startAt, occurrenceIndex } = eventMoveSchema.parse(input);
  const start = new Date(startAt);

  const result = await db.$transaction<CalendarEventSaveResult>(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('katio-work-scheduling'))`;
    const { event, recurring, selection } = await quickEditTarget(tx, actor, id, occurrenceIndex);
    if (recurring && !selection) throw new Error("Selecciona una fecha para moverla.");

    const occurrence = selection?.occurrence;
    const previousStart = occurrence ? Date.parse(occurrence.startAt) : event.startAt.getTime();
    const previousEnd = occurrence ? Date.parse(occurrence.endAt) : event.endAt.getTime();
    if (start.getTime() === previousStart) return { saved: true, warnings: [] };

    const allDay = occurrence?.fields?.allDay ?? event.allDay;
    const duration = previousEnd - previousStart;
    const end = new Date(start.getTime() + duration);
    if (duration <= 0 || !Number.isFinite(end.getTime())) throw new Error("La duración del evento no es válida.");
    if (allDay && ((start.getTime() - 18_000_000) % 86_400_000 !== 0 || (end.getTime() - 18_000_000) % 86_400_000 !== 0)) {
      throw new Error("Los eventos de día completo deben comenzar y terminar a medianoche en Bogotá.");
    }

    const proposed = { id, allDay, startAt: start, endAt: end };
    const preserved = selection && { event, settings: selection.settings, excludedIndex: selection.index };
    const warnings = await eventWarnings(tx, actor.id, proposed, undefined, id, preserved);
    if (warnings.length && confirmed !== true) return { saved: false, warnings };

    if (selection) {
      const { settings, occurrence, index } = selection;
      const original = originalEventOccurrence(event, settings, index);
      if (!original) throw new Error("La fecha ya no existe en la serie.");
      const endAt = calendarEventInputSchema.shape.endAt.parse(end.toISOString());
      const inheritsTiming = start.getTime() === Date.parse(original.startAt) &&
        end.getTime() === Date.parse(original.endAt) && allDay === event.allDay;
      const recurrence = replaceOccurrenceOverride(settings, index, { startAt, endAt }, inheritsTiming, occurrence.fields ?? {});
      await tx.calendarEvent.update({ where: { id }, data: { recurrence } });
    } else {
      await tx.calendarEvent.update({ where: { id }, data: { startAt: start, endAt: end } });
    }
    await tx.auditLog.create({ data: {
      userId: actor.id, action: selection ? "UPDATE_OCCURRENCE" : "UPDATE", entity: "CalendarEvent", entityId: id,
      ...(selection && { metadata: { index: selection.index } }),
    } });
    return { saved: true, warnings };
  }, { isolationLevel: "ReadCommitted" });
  if (result.saved) revalidateCalendarEvent(id);
  return result;
}

export async function changeCalendarEventColor(rawId: string, input: z.input<typeof eventColorSchema>) {
  await requirePermission("work.read");
  const actor = await requirePermission("work.update");
  const id = calendarEventId.parse(rawId);
  const { color, occurrenceIndex } = eventColorSchema.parse(input);
  await db.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('katio-work-scheduling'))`;
    const { event, selection } = await quickEditTarget(tx, actor, id, occurrenceIndex);
    if (selection) {
      const { settings, occurrence, index } = selection;
      const fields = { ...occurrence.fields };
      if (color === (fields.color === undefined ? event.color : fields.color)) return;
      if (color === event.color) delete fields.color;
      else fields.color = color;
      const override = settings.overrides.find(item => item.index === index);
      const inheritsTiming = !override || (!override.cancelled && override.inheritsTiming === true);
      const recurrence = replaceOccurrenceOverride(settings, index, occurrence, inheritsTiming, fields);
      await tx.calendarEvent.update({ where: { id }, data: { recurrence } });
    } else {
      if (event.color === color) return;
      await tx.calendarEvent.update({ where: { id }, data: { color } });
    }
    await tx.auditLog.create({ data: {
      userId: actor.id, action: selection ? "UPDATE_OCCURRENCE" : "UPDATE", entity: "CalendarEvent", entityId: id,
      ...(selection && { metadata: { index: selection.index } }),
    } });
  }, { isolationLevel: "ReadCommitted" });
  revalidateCalendarEvent(id);
}

function revalidateCalendarEvent(id?: string) {
  revalidatePath("/trabajos");
  if (id) revalidatePath(`/trabajos/eventos/${id}`);
}

async function eventWarnings(tx: Prisma.TransactionClient, userId: string, proposed: EventTiming, settings?: EventSettings, previousId?: string, preserved?: PreservedOccurrences) {
  const intervals = timedEventIntervals(proposed, settings);
  if (!intervals.length) return [];

  const range = calendarEventIntervalRange(intervals);
  const overlap = { startAt: { lt: range.endAt }, endAt: { gt: range.startAt } };
  const [availability, blocks, events] = await Promise.all([
    tx.workAvailability.findUnique({ where: { userId }, select: { weekly: true, exceptions: true } }),
    tx.workBlock.findMany({
      where: { ...overlap, allDay: false, workItem: { status: { not: "FINISHED" } } },
      orderBy: { startAt: "asc" }, select: { startAt: true, endAt: true },
    }),
    tx.calendarEvent.findMany({
      where: {
        ...(previousId && { id: { not: previousId } }),
        OR: [overlap, ...["DAILY", "WEEKLY", "MONTHLY", "YEARLY"].map(frequency => ({ recurrence: { path: ["recurrence", "frequency"], equals: frequency } }))],
      },
      select: { id: true, allDay: true, startAt: true, endAt: true, recurrence: true },
    }),
  ]);
  const conflictingEvent = () => events.some(event => {
    const parsed = eventSettingsSchema.safeParse(event.recurrence);
    return calendarEventIntervalsOverlap(intervals, timedEventIntervals(event, parsed.data, range));
  });
  const conflictingSibling = () => preserved && calendarEventIntervalsOverlap(
    intervals, timedEventIntervals(preserved.event, preserved.settings, range, preserved.excludedIndex),
  );
  const hasOverlap = calendarEventIntervalsOverlap(intervals, blocks) || conflictingSibling() || conflictingEvent();
  return calendarEventScheduleWarnings(intervals, availability ? availabilitySchema.parse(availability) : null, hasOverlap);
}

async function persistCalendarEvent(input: unknown, confirmed: boolean, id?: string, selection?: {index: number; scope: "single" | "future"}): Promise<CalendarEventSaveResult> {
  await requirePermission("work.read");
  const actor = await requirePermission("work.update");
  const event = calendarEventInputSchema.parse(input);
  const canReadClients = canAccess(actor.roles.map(r => r.role), "clients.read");
  const result = await db.$transaction<CalendarEventSaveResult>(async tx => {
    // The work-block actions take the same lock before reading or writing the schedule.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('katio-work-scheduling'))`;
    const previous = id ? await tx.calendarEvent.findUniqueOrThrow({where: {id}}) : null;
    const parsed = eventSettingsSchema.safeParse(previous?.recurrence);
    const settings = parsed.success ? parsed.data : undefined;
    const occurrence = previous && settings && selection ? eventOccurrence(previous, settings, selection.index) : null;
    if (selection && !occurrence) throw new Error("La fecha ya no existe en la serie.");
    if (settings?.recurrence && settings.endIndexExclusive === 0) throw new Error("La serie está cancelada.");
    const { participantIds, reminderMinutes, recurrence, startAt, endAt, ...fields } = event;
    const calendar = await tx.calendar.findUnique({ where: { id: fields.calendarId }, select: { systemKey: true } });
    const previousCalendarId = selection?.scope === "single"
      ? occurrence?.fields?.calendarId ?? previous?.calendarId : previous?.calendarId;
    if (!calendar || !canSeeCalendar(actor, calendar.systemKey) ||
      (isFinancialCalendar(calendar.systemKey) && fields.calendarId !== previousCalendarId)) {
      throw new Error("El calendario seleccionado no está disponible para este evento.");
    }
    const previousClient = selection?.scope === "single" && occurrence?.fields?.clientId !== undefined
      ? occurrence.fields.clientId : previous?.clientId ?? null;
    if ((fields.clientId && !canReadClients) || (fields.clientId && fields.clientId !== previousClient &&
      !await tx.client.findFirst({ where: { id: fields.clientId, archivedAt: null }, select: { id: true } }))) {
      throw new Error("El cliente seleccionado no está disponible.");
    }
    if (!canReadClients) fields.clientId = previousClient;
    const previousParticipants = (selection?.scope === "single" ? occurrence?.fields?.participantIds : undefined) ?? settings?.participantIds ?? [];
    const previousReminders = (selection?.scope === "single" ? occurrence?.fields?.reminderMinutes : undefined) ?? settings?.reminderMinutes ?? [];
    if (reminderMinutes.length && !participantIds.length &&
      (previousParticipants.length || reminderMinutes.some(minutes => !previousReminders.includes(minutes)))) {
      throw new Error("Selecciona al menos un participante para recibir los recordatorios.");
    }
    const addedParticipants = participantIds.filter(participant => !previousParticipants.includes(participant));
    const active = await tx.user.count({where: {id: {in: addedParticipants}, active: true}});
    if (active !== addedParticipants.length) throw new Error("Algún participante ya no está disponible.");

    const proposed = { id: id ?? "new-event", allDay: fields.allDay, startAt: new Date(startAt), endAt: new Date(endAt) };

    if (previous && settings && selection?.scope === "single") {
      if (recurrence) throw new Error("Una fecha individual no puede repetirse.");
      const {index} = selection;
      const original = originalEventOccurrence(previous, settings, index);
      if (!original) throw new Error("La fecha ya no existe en la serie.");
      const changed = calendarEventOverrideSchema.parse(Object.fromEntries(
        Object.entries(fields).filter(([key, value]) => value !== previous[key as keyof typeof fields]),
      ));
      if (participantIds.length !== settings.participantIds.length || participantIds.some(id => !settings.participantIds.includes(id))) {
        changed.participantIds = participantIds;
      }
      if (reminderMinutes.length !== settings.reminderMinutes.length || reminderMinutes.some(minutes => !settings.reminderMinutes.includes(minutes))) {
        changed.reminderMinutes = reminderMinutes;
      }
      const inheritsTiming = Date.parse(startAt) === Date.parse(original.startAt) && Date.parse(endAt) === Date.parse(original.endAt) && fields.allDay === previous.allDay;
      const next = replaceOccurrenceOverride(settings, index, { startAt, endAt }, inheritsTiming, changed);
      const warnings = await eventWarnings(tx, actor.id, proposed, undefined, previous.id, { event: previous, settings, excludedIndex: index });
      if (warnings.length && confirmed !== true) return { saved: false, warnings };
      await tx.calendarEvent.update({where: {id: previous.id}, data: {recurrence: next}});
      await tx.auditLog.create({data: {userId: actor.id, action: "UPDATE_OCCURRENCE", entity: "CalendarEvent", entityId: previous.id, metadata: {index}}});
      return { saved: true, warnings };
    }

    const data = {...fields, startAt: proposed.startAt, endAt: proposed.endAt, recurrence: updateEventSettings(settings, previous, event)};
    if (previous && settings && selection?.scope === "future") {
      const {index} = selection;
      const futureSettings = futureEventSettings(previous, settings, index, event);
      const retainedSettings = {...settings, endIndexExclusive: index};
      const warnings = await eventWarnings(tx, actor.id, proposed, futureSettings, previous.id, { event: previous, settings: retainedSettings });
      if (warnings.length && confirmed !== true) return { saved: false, warnings };
      const future = await tx.calendarEvent.create({data: {...data, recurrence: futureSettings}});
      await tx.calendarEvent.update({where: {id: previous.id}, data: {recurrence: retainedSettings}});
      await tx.auditLog.create({data: {userId: actor.id, action: "SPLIT_SERIES", entity: "CalendarEvent", entityId: previous.id, metadata: {index, futureId: future.id}}});
      return { saved: true, warnings };
    }
    const warnings = await eventWarnings(tx, actor.id, proposed, data.recurrence, id);
    if (warnings.length && confirmed !== true) return { saved: false, warnings };
    const created = id ? await tx.calendarEvent.update({where: {id}, data}) : await tx.calendarEvent.create({data});
    await tx.auditLog.create({ data: { userId: actor.id, action: id ? "UPDATE" : "CREATE", entity: "CalendarEvent", entityId: created.id } });
    return { saved: true, warnings };
  }, {isolationLevel: "ReadCommitted"});
  if (result.saved) revalidateCalendarEvent(id);
  return result;
}

export async function cancelCalendarEventForm() {
  await requirePermission("work.read");
  redirect("/trabajos");
}

export async function cancelCalendarOccurrence(rawId: string, rawIndex: number, scope: "single" | "future" | "all") {
  await requirePermission("work.read");
  const actor = await requirePermission("work.update");
  const id = calendarEventId.parse(rawId);
  const index = calendarOccurrenceIndex.parse(rawIndex);
  if (scope !== "single" && scope !== "future" && scope !== "all") throw new Error("Alcance de cancelación inválido.");
  await db.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('katio-work-scheduling'))`;
    const event = await tx.calendarEvent.findUniqueOrThrow({where:{id}});
    const settings = eventSettingsSchema.parse(event.recurrence);
    if (!eventOccurrence(event, settings, index)) throw new Error("La fecha ya no está activa.");
    let next = settings;
    if (scope === "single") {
      const overrides = settings.overrides.filter(item => item.index !== index);
      if (overrides.length >= 1000) throw new Error("La serie alcanzó el límite de excepciones.");
      overrides.push({index, cancelled:true});
      next = {...settings, overrides};
    } else {
      next = {...settings, endIndexExclusive: scope === "all" ? 0 : index};
    }
    await tx.calendarEvent.update({where:{id}, data:{recurrence:next}});
    const action = {single: "CANCEL_OCCURRENCE", future: "END_SERIES", all: "CANCEL_SERIES"}[scope];
    await tx.auditLog.create({data:{userId:actor.id, action, entity:"CalendarEvent", entityId:id, metadata:{index}}});
  }, {isolationLevel:"ReadCommitted"});
  revalidateCalendarEvent(id);
  redirect("/trabajos");
}
