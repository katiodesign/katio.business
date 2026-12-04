import { normalizeSearchParams, type SearchParams } from "@/lib/search-params";
import { z } from "zod";
import CalendarEventForm from "@/components/calendar-event-form";
import { createCalendarEvent, cancelCalendarEventForm } from "@/lib/calendar-event-actions";
import { requirePermission } from "@/lib/access";
import { canAccess } from "@/lib/permissions";
import { db } from "@/lib/db";
import { getCalendarCatalog, isFinancialCalendar } from "@/lib/calendar-management-data";
import type { CalendarEventInput } from "@/lib/calendar-event-input";
import { PageHeader } from "@/components/app-chrome";

export default async function NewEventPage({searchParams}: {searchParams: Promise<SearchParams>}) {
  await requirePermission("work.read");
  const actor = await requirePermission("work.update");
  const {inicio, fin} = normalizeSearchParams(await searchParams);
  const slot = z.object({startAt: z.iso.datetime(), endAt: z.iso.datetime()}).safeParse({startAt: inicio, endAt: fin});
  const initialSlot = slot.success && Date.parse(slot.data.endAt) > Date.parse(slot.data.startAt) ? slot.data : undefined;
  const canSelectClient = canAccess(actor.roles.map(r => r.role), "clients.read");
  const [calendars, users, clients] = await Promise.all([
    getCalendarCatalog(actor).then(items => items.filter(item => !isFinancialCalendar(item.systemKey))),
    db.user.findMany({where: {active: true}, select: {id: true, name: true}, orderBy: {name: "asc"}}),
    canSelectClient
      ? db.client.findMany({where: {archivedAt: null}, select: {id: true, name: true}, orderBy: {name: "asc"}}) : [],
  ]);
  return <>
    <PageHeader><div><small>Inicio / Trabajos / Calendario</small><h1>Nueva reunión o evento</h1></div></PageHeader>
    <CalendarEventForm calendars={calendars} users={users} clients={clients} canSelectClient={canSelectClient}
    initialSlot={initialSlot} initialDate={new Intl.DateTimeFormat("en-CA", {timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit"}).format(new Date())}
    onCancel={cancelCalendarEventForm} onSave={async (event: CalendarEventInput, confirmed?: boolean) => {
      "use server";
      return createCalendarEvent(event, confirmed);
    }}/></>;
}
