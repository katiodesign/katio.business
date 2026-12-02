"use server";

import {ensureComponentChecklist} from "@/lib/work-component-checklist";
import {loadWorkExecutionPlans} from "@/lib/work-execution-plan-data";
import { decodeWorkNote } from "@/lib/work-note-storage";
import { getFinancialCalendarReminders } from "@/lib/financial-calendar-data";
import { eventOccurrencesInRange, eventSettingsSchema } from "@/lib/calendar-event-settings";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/access";
import { canAccess } from "@/lib/permissions";
import { cop } from "@/lib/format";
import { calendarRange } from "@/lib/work-calendar-range";

/** Requires the additive calendar migration and a regenerated Prisma client. */
export async function getCalendarRange(startDay: string, endDay: string) {
  const actor = await requirePermission("work.read");
  const roles = actor.roles.map(role => role.role);
  const showFinances = canAccess(roles, "finance.read");
  const showClients = canAccess(roles, "clients.read");
  const showQuotes = canAccess(roles, "quotes.read");
  const showInvoices = canAccess(roles, "invoices.read");
  const { start, end } = calendarRange(startDay, endDay);
  const overlap = { startAt: { lt: end }, endAt: { gt: start } };
  const fields = { sourceLineId:true, id: true, name: true, customerName: true, status: true, dueAt: true, calendarId: true } as const;
  const [scheduled, unscheduled] = await Promise.all([
    db.workItem.findMany({
      where: { blocks: { some: overlap } },
      select: { ...fields, blocks: { orderBy: {startAt:"asc"}, select: { id: true, startAt: true, endAt: true, allDay: true } } },
    }),
    db.workItem.findMany({
      where: { blocks: { none: {} }, status: { not: "FINISHED" } },
      select: fields, orderBy: [{ dueAt: "asc" }, { id: "asc" }], take: 201,
    }),
  ]);
  const executionPlans=await loadWorkExecutionPlans(db,[...scheduled,...unscheduled.slice(0,200)].map(work=>work.sourceLineId));
  if(canAccess(roles,"work.update")){
    const candidates=[...scheduled,...unscheduled.slice(0,200)].filter(work=>executionPlans.get(work.sourceLineId)?.isBundle).sort((a,b)=>a.id.localeCompare(b.id));
    if(candidates.length)await db.$transaction(async tx=>{for(const work of candidates)await ensureComponentChecklist(tx,work.id,executionPlans.get(work.sourceLineId)!,actor.id)},{timeout:30000});
  }
  const works = [
    ...scheduled.map(work => ({ ...work, executionPlan:executionPlans.get(work.sourceLineId), dueAt: work.dueAt?.toISOString() ?? null,
      blocks: work.blocks.map(block => ({ ...block, startAt: block.startAt.toISOString(), endAt: block.endAt.toISOString() })) })),
    ...unscheduled.slice(0, 200).map(work => ({ ...work, executionPlan:executionPlans.get(work.sourceLineId), dueAt: work.dueAt?.toISOString() ?? null, blocks: [] })),
  ];
  // Fetch details only for the works in this page/range. Related commercial
  // information is returned only when the current user can read that module.
  const details = await db.workItem.findMany({
    where: { id: { in: works.map(work => work.id) } },
    select: {
      id: true, sourceLineId: true, name: true, customerName: true, status: true,
      dueAt: true, calendarId: true, color: true, notesHtml: true, description: true,
      completedAt: true, completedBy: { select: { name: true } },
      client: { select: { id: true, name: true } },
      calendar: { select: { name: true, color: true } },
      assignments: { select: { user: { select: { id: true, name: true } } } },
      checklist: { select: { id: true, text: true, completed: true }, orderBy: [{ position: "asc" }, { id: "asc" }] },
      blocks: { select: { id: true, startAt: true, endAt: true, allDay: true }, orderBy: [{ startAt: "asc" }, { id: "asc" }] },
    },
  });
  const lines = showQuotes || showInvoices ? await db.quoteLine.findMany({
    where: { id: { in: details.map(work => work.sourceLineId) } },
    select: { id: true, quote: { select: { id: true, number: true, status: true, total: showFinances,
      invoice: { select: { id: true, number: true, status: true, total: showFinances } } } } },
  }) : [];
  const byLine = new Map(lines.map(line => [line.id, line.quote]));
  const drawerDetails = details.map(work => {
    const documents: { id: string; title: string; description: string; status?: string; href: string }[] = [];
    if (showClients && work.client) documents.push({ id: `client-${work.client.id}`, title: "Cliente", description: work.client.name, href: `/clientes/${work.client.id}` });
    const quote = byLine.get(work.sourceLineId);
    if (showQuotes && quote) documents.push({ id: `quote-${quote.id}`, title: `Cotización COT-${quote.number}`, description: showFinances ? cop(quote.total.toString()) : "", status: quote.status, href: `/cotizaciones/${quote.id}` });
    if (showInvoices && quote?.invoice) documents.push({ id: `invoice-${quote.invoice.id}`, title: `Factura ${quote.invoice.number}`, description: showFinances ? cop(quote.invoice.total.toString()) : "", status: quote.invoice.status, href: `/facturacion/${quote.invoice.id}` });
    return { executionPlan:executionPlans.get(work.sourceLineId), id: work.id, name: work.name, customerName: work.customerName, status: work.status,
      dueAt: work.dueAt?.toISOString() ?? null, color: work.color,
      calendarId: work.calendarId, calendarName: work.calendar?.name ?? null, calendarColor: work.calendar?.color ?? null,
      completedAt: work.completedAt?.toISOString() ?? null, completedBy: work.completedBy?.name ?? null,
      blocks: work.blocks.map(block => ({ ...block, startAt: block.startAt.toISOString(), endAt: block.endAt.toISOString() })),
      assignees: work.assignments.map(assignment => assignment.user), checklist: work.checklist, documents,
      // The drawer renders plain text, never HTML. Keep existing description
      // available while a validated rich-text storage/editor is integrated.
      noteDocument: decodeWorkNote(work.notesHtml), noteSnapshot: work.notesHtml, notes: decodeWorkNote(work.notesHtml) ? null : (work.notesHtml || work.description || null),
    };
  });
  const events = await db.calendarEvent.findMany({
    where: { OR: [{ startAt: { lt: end }, endAt: { gt: start } }, ...["DAILY", "WEEKLY", "MONTHLY", "YEARLY"].map(frequency => ({ recurrence: { path: ["recurrence", "frequency"], equals: frequency } }))] },
    select: {id: true, title: true, kind: true, startAt: true, endAt: true, allDay: true, recurrence: true, calendarId: true, color: true},
  });
  const eventWorks = events.flatMap(event => {
    const startAt = event.startAt.toISOString(), endAt = event.endAt.toISOString();
    const settings = eventSettingsSchema.safeParse(event.recurrence);
    const recurring = settings.success && settings.data.recurrence;
    const occurrences = recurring
      ? eventOccurrencesInRange(event, settings.data, start, end)
      : event.startAt < end && event.endAt > start ? [{index: 0, startAt, endAt, fields: undefined}] : [];
    return occurrences.map(item => {
      const occurrence = {...event, ...item.fields};
      return { id: `event-${event.id}-${item.index}`, eventRef: { id: event.id, index: recurring ? item.index : undefined }, eventHref: `/trabajos/eventos/${event.id}${recurring ? "?fecha=" + item.index : ""}`, name: occurrence.title, customerName: occurrence.kind === "MEETING" ? "Reunión" : "Evento", status: "", dueAt: null, calendarId: occurrence.calendarId, color: occurrence.color,
        activity: occurrence.kind === "MEETING" ? "MEETING" as const : "GENERAL" as const,
        participantIds: item.fields?.participantIds ?? (settings.success ? settings.data.participantIds : []),
        blocks: [{id: `${event.id}-${item.index}`, startAt: item.startAt, endAt: item.endAt, allDay: occurrence.allDay}] };
    });
  });
  const participantIds = [...new Set(eventWorks.flatMap(work => work.participantIds))];
  const [financialReminders, participantUsers] = await Promise.all([
    canAccess(roles, "subscriptions.read") ? getFinancialCalendarReminders(startDay, new Date(end.getTime() - 86400000).toISOString().slice(0, 10)) : undefined,
    participantIds.length ? db.user.findMany({ where: { id: { in: participantIds } }, select: { id: true, name: true } }) : [],
  ]);
  return { works: [...works, ...eventWorks], drawerDetails, financialReminders, participantUsers, unscheduledTruncated: unscheduled.length > 200 };
}
