import { PageHeader } from "@/components/app-chrome";
import AgendaSettingsNav from "@/components/agenda-settings-nav";
import WorkAvailabilityEditor from "@/components/work-availability-editor";
import { getWorkAvailability } from "@/lib/work-availability-data";
import { requirePermission } from "@/lib/access";
import type { Availability } from "@/lib/work-availability";

export default async function WorkAvailabilityPage() {
  const actor = await requirePermission("work.update");
  const stored = await getWorkAvailability();
  const closed = () => ({ enabled: false, intervals: [] });
  const initial: Availability = stored ?? { weekly: [closed(), closed(), closed(), closed(), closed(), closed(), closed()], exceptions: [] };
  return <>
    <PageHeader><div><small>Configuración / Disponibilidad laboral</small><h1>Disponibilidad laboral</h1></div></PageHeader>
    <AgendaSettingsNav current="/configuracion/disponibilidad-laboral" roles={actor.roles.map(({ role }) => role)} />
    <WorkAvailabilityEditor initial={initial}/>
  </>;
}
