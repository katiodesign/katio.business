import { PageHeader } from "@/components/app-chrome";
import AgendaSettingsNav from "@/components/agenda-settings-nav";
import CalendarManagement from "@/components/calendar-management";
import { requirePermission } from "@/lib/access";
import { getCalendarCatalog, isFinancialCalendar } from "@/lib/calendar-management-data";
import { canAccess } from "@/lib/permissions";

export default async function CalendarSettings({
  searchParams,
}: {
  searchParams: Promise<{ calendario?: string | string[] }>;
}) {
  const actor = await requirePermission("work.read");
  const [calendars, params] = await Promise.all([getCalendarCatalog(actor), searchParams]);
  const roles = actor.roles.map(role => role.role);
  const canManage = canAccess(roles, "settings.manage");
  const initialId = typeof params.calendario === "string" ? params.calendario : undefined;
  const financialIds = calendars.filter(calendar => isFinancialCalendar(calendar.systemKey)).map(calendar => calendar.id);

  return <>
    <PageHeader><div><small>Configuración / Calendarios</small><h1>Calendarios</h1></div></PageHeader>
    <AgendaSettingsNav current="/configuracion/calendarios" roles={roles} />
    <CalendarManagement
      key={initialId}
      calendars={calendars}
      canManage={canManage}
      initialId={initialId}
      financialIds={financialIds}
    />
  </>;
}
