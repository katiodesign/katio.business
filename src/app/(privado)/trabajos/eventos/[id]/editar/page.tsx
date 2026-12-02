import { notFound } from "next/navigation";
import CalendarEventForm from "@/components/calendar-event-form";
import { cancelCalendarEventForm, updateCalendarEvent, updateCalendarOccurrence } from "@/lib/calendar-event-actions";
import { calendarEventInputSchema, type CalendarEventInput } from "@/lib/calendar-event-input";
import { calendarEventId, eventOccurrence, eventSettingsSchema, originalEventOccurrence, readOccurrenceIndex } from "@/lib/calendar-event-settings";
import { requirePermission } from "@/lib/access";
import { canAccess } from "@/lib/permissions";
import { db } from "@/lib/db";
import { getCalendarCatalog, isFinancialCalendar } from "@/lib/calendar-management-data";
import { PageHeader } from "@/components/app-chrome";

export default async function EditEventPage({params, searchParams}: {params: Promise<{id: string}>; searchParams: Promise<{fecha?: string | string[]; alcance?: string | string[]}>}) {
  await requirePermission("work.read");
  const actor = await requirePermission("work.update");
  const id = calendarEventId.safeParse((await params).id);
  if (!id.success) notFound();
  const eventId = id.data;
  const event = await db.calendarEvent.findUnique({where: {id: eventId}});
  if (!event) notFound();
  const parsed = eventSettingsSchema.safeParse(event.recurrence);
  const settings = parsed.success ? parsed.data : undefined;
  if (settings?.recurrence && settings.endIndexExclusive === 0) notFound();
  const {fecha, alcance} = await searchParams;
  const index = readOccurrenceIndex(fecha);
  const scope = alcance === "individual" ? "single" : alcance === "futuras" ? "future" : null;
  const selected = settings && index !== null ? eventOccurrence(event, settings, index) : null;
  if ((alcance !== undefined && !scope) || (scope && !selected) || (fecha !== undefined && index === null)) notFound();
  const original = scope === "future" && settings && index !== null ? originalEventOccurrence(event, settings, index) : null;
  const individual = scope === "single" ? selected?.fields : undefined;
  const details = {...event, ...individual};
  const period = scope === "single" ? selected : original;
  const canReadClients = canAccess(actor.roles.map(r => r.role), "clients.read");
  const initial = calendarEventInputSchema.parse({
    kind: details.kind, title: details.title, description: details.description, calendarId: details.calendarId,
    startAt: period?.startAt ?? event.startAt.toISOString(), endAt: period?.endAt ?? event.endAt.toISOString(), allDay: details.allDay,
    clientId: canReadClients ? details.clientId : null, location: details.location, meetingUrl: details.meetingUrl, color: details.color,
    participantIds: individual?.participantIds ?? settings?.participantIds ?? [],
    reminderMinutes: individual?.reminderMinutes ?? settings?.reminderMinutes ?? [],
    recurrence: scope === "single" ? null : settings?.recurrence ?? null,
  });
  const [calendars, users, clients] = await Promise.all([
    getCalendarCatalog(actor).then(items => items.filter(item => !isFinancialCalendar(item.systemKey) || item.id === details.calendarId)),
    db.user.findMany({where: {OR: [{active: true}, {id: {in: initial.participantIds}}]}, select: {id: true, name: true}, orderBy: {name: "asc"}}),
    canReadClients ? db.client.findMany({where: {OR: [{archivedAt: null}, ...(details.clientId ? [{id: details.clientId}] : [])]}, select: {id: true, name: true}, orderBy: {name: "asc"}}) : [],
  ]);
  const title = scope === "single" ? "Editar solo esta fecha" : scope === "future" ? "Editar esta fecha y las siguientes"
    : initial.recurrence ? "Editar toda la serie" : "Editar reunión o evento";
  return <>
    <PageHeader><div><small>Inicio / Trabajos / Calendario</small><h1>{title}</h1></div></PageHeader>
    {original && selected && (Date.parse(original.startAt) !== Date.parse(selected.startAt) || Date.parse(original.endAt) !== Date.parse(selected.endAt))
      && <p className="notice">El formulario muestra el horario habitual de la serie. El horario individual de esta fecha se conserva si dejas esas horas como están.</p>}
    <CalendarEventForm calendars={calendars} users={users} clients={clients} canSelectClient={canReadClients}
    initialDate={initial.startAt.slice(0, 10)} initial={initial}
    singleOccurrence={scope === "single"}
    onCancel={cancelCalendarEventForm} onSave={async (input: CalendarEventInput, confirmed?: boolean) => {
      "use server";
      if (scope && index !== null) return updateCalendarOccurrence(eventId, index, scope, input, confirmed);
      return updateCalendarEvent(eventId, input, confirmed);
    }}/></>;
}
