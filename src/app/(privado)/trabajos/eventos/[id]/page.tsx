import Link from "next/link";
import { notFound } from "next/navigation";
import { canAccess } from "@/lib/permissions";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/access";
import { safeExternalNoteLink } from "@/lib/note-links";
import { cancelCalendarOccurrence } from "@/lib/calendar-event-actions";
import { eventOccurrence, calendarEventId, eventSettingsSchema, readOccurrenceIndex } from "@/lib/calendar-event-settings";

export default async function EventPage({params, searchParams}: {params: Promise<{id: string}>; searchParams: Promise<{fecha?: string | string[]}>}) {
  const actor = await requirePermission("work.read");
  const id = calendarEventId.safeParse((await params).id);
  if (!id.success) notFound();
  const event = await db.calendarEvent.findUnique({where: {id: id.data}});
  if (!event) notFound();
  const parsed = eventSettingsSchema.safeParse(event.recurrence);
  const settings = parsed.success ? parsed.data : undefined;
  if (settings?.recurrence && settings.endIndexExclusive === 0) notFound();
  const key = (await searchParams).fecha;
  const index = readOccurrenceIndex(key);
  const occurrence = settings && index !== null ? eventOccurrence(event, settings, index) : null;
  if (key !== undefined && !occurrence) notFound();
  const start = occurrence ? new Date(occurrence.startAt) : event.startAt;
  const end = occurrence ? new Date(occurrence.endAt) : event.endAt;
  const details = {...event, ...occurrence?.fields};
  const roles = actor.roles.map(r => r.role);
  const canEdit = canAccess(roles, "work.update");
  const ids = occurrence?.fields?.participantIds ?? settings?.participantIds ?? [];
  const [participants, calendar, client] = await Promise.all([
    db.user.findMany({where: {id: {in: ids}}, select: {name: true}}),
    db.calendar.findUnique({where: {id: details.calendarId}, select: {name: true}}),
    details.clientId && canAccess(roles, "clients.read")
      ? db.client.findUnique({where: {id: details.clientId}, select: {name: true}}) : null,
  ]);
  const fmt = new Intl.DateTimeFormat("es-CO", {dateStyle: "medium", ...(!details.allDay && {timeStyle: "short"}), timeZone: "America/Bogota"});
  const meetingUrl = details.meetingUrl && safeExternalNoteLink(details.meetingUrl);
  const editHref = `/trabajos/eventos/${event.id}/editar`;
  return <main><Link href="/trabajos">Volver al calendario</Link><h1>{details.title}</h1>
    {canEdit && <Link className="button secondary" href={editHref}>{settings?.recurrence ? "Editar toda la serie" : "Editar evento"}</Link>}
    {canEdit && index !== null && <>
      <Link className="button secondary" href={`${editHref}?fecha=${index}&alcance=individual`}>Editar solo esta fecha</Link>
      <Link className="button secondary" href={`${editHref}?fecha=${index}&alcance=futuras`}>Editar esta fecha y las siguientes</Link>
    </>}
    <p>{fmt.formatRange(start, details.allDay ? new Date(end.getTime() - 1) : end)}</p>
    {calendar && <p>{calendar.name}</p>}
    {client && <p>{client.name}</p>}
    <p>{details.description}</p>{details.location && <p>{details.location}</p>}
    {!!participants.length && <p>Participantes: {participants.map(p => p.name).join(", ")}</p>}
    {meetingUrl && <a href={meetingUrl} rel="noreferrer">Abrir enlace de la reunión</a>}
    {canEdit && occurrence && index !== null && <details>
      <summary>Opciones de cancelación</summary>
      <p>Las fechas anteriores se conservan al terminar la serie desde aquí.</p>
      <form action={cancelCalendarOccurrence.bind(null, event.id, index, "single")}>
        <button type="submit" className="button secondary">Cancelar solo esta fecha</button>
      </form>
      <form action={cancelCalendarOccurrence.bind(null, event.id, index, "future")}>
        <button type="submit" className="button secondary">Cancelar esta fecha y las siguientes</button>
      </form>
      <details>
        <summary>Cancelar toda la serie</summary>
        <p>Se retirarán del calendario todas las ocurrencias de esta serie.</p>
        <form action={cancelCalendarOccurrence.bind(null, event.id, index, "all")}>
          <button type="submit" className="button secondary">Confirmar cancelación de la serie</button>
        </form>
      </details>
    </details>}
  </main>;
}
