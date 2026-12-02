import { saveWorkNote } from "@/lib/work-note-actions";
import WorkCalendarContainer from "@/components/work-calendar-container";
import { getCalendarRange } from "@/lib/work-calendar-query";
import { scheduleWorkBlock, unscheduleWorkBlock, unscheduleAllWorkBlocks } from "@/lib/work-calendar-actions";
import { changeDrawerStatus, toggleDrawerChecklist, addDrawerChecklist, editDrawerChecklist, deleteDrawerChecklist, reorderDrawerChecklist } from "@/lib/work-drawer-adapter";
import { setDrawerWorkAssignment, setDrawerWorkCalendar, setDrawerWorkColor, setDrawerWorkDetails } from "@/lib/work-drawer-actions";
import { requirePermission } from "@/lib/access";
import { db } from "@/lib/db";
import { canAccess } from "@/lib/permissions";
import { getWorkAvailability } from "@/lib/work-availability-data";
import { readWorkCalendarPreferences } from "@/lib/work-calendar-preferences";
import { saveWorkCalendarPreferences } from "@/lib/work-calendar-preference-actions";
import { getCalendarCatalog } from "@/lib/calendar-management-data";
import { setCalendarVisibility } from "@/lib/calendar-management-actions";

/** Calendar section to integrate into /trabajos after the migration is tested. */
export default async function WorkCalendarPage() {
  const actor = await requirePermission("work.read");
  const initialDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
  const canEdit = canAccess(actor.roles.map(role => role.role), "work.update");
  const [availability, filterUsers, preference, calendars] = await Promise.all([
    getWorkAvailability(),
    db.user.findMany({ where: canEdit ? { OR: [{ active: true }, { workAssignments: { some: {} } }] } : { workAssignments: { some: {} } },
      select: { id: true, name: true, active: true }, orderBy: [{ name: "asc" }, { id: "asc" }] }),
    db.calendarUserPreference.findUnique({ where: { userId: actor.id } }),
    getCalendarCatalog(actor),
  ]);
  return <>
    <WorkCalendarContainer initialDate={initialDate} canCreateEvents={canEdit} initialAvailability={availability} canEditAvailability={canEdit} loadRange={getCalendarRange} scheduleBlock={canEdit ? scheduleWorkBlock : undefined}
      initialPreferences={readWorkCalendarPreferences(preference)} onPreferencesChange={saveWorkCalendarPreferences} filterUsers={filterUsers}
      calendars={calendars} onCalendarVisibilityChange={setCalendarVisibility}
      onDrawerCalendarChange={canEdit ? setDrawerWorkCalendar : undefined}
      assignableUsers={canEdit ? filterUsers.filter(user => user.active) : undefined} onDrawerColorChange={canEdit ? setDrawerWorkColor : undefined} onDrawerAssignmentChange={canEdit ? setDrawerWorkAssignment : undefined}
      onDrawerDetailsChange={canEdit ? setDrawerWorkDetails : undefined} onDrawerRemoveBlock={canEdit ? unscheduleWorkBlock : undefined} onDrawerRemoveAllBlocks={canEdit ? unscheduleAllWorkBlocks : undefined}
      onDrawerSaveNotes={canEdit ? async (workId, document, expectedValue) => { "use server"; return saveWorkNote({workId, document, expectedValue}); } : undefined} onDrawerStatusChange={canEdit ? changeDrawerStatus : undefined} onDrawerChecklistToggle={canEdit ? toggleDrawerChecklist : undefined}
      onDrawerChecklistAdd={canEdit ? addDrawerChecklist : undefined} onDrawerChecklistEdit={canEdit ? editDrawerChecklist : undefined}
      onDrawerChecklistDelete={canEdit ? deleteDrawerChecklist : undefined} onDrawerChecklistReorder={canEdit ? reorderDrawerChecklist : undefined}/>
  </>;
}
