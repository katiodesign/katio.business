"use client";

import { useEffect, useRef, useState, type CSSProperties, type DragEvent, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import type {WorkExecutionPlan} from "@/lib/work-execution-plan";
import { useRouter } from "next/navigation";
import { Layers, CalendarDays, ChevronLeft, ChevronRight, Circle, CircleCheck, CircleDot, Ellipsis, PanelLeftClose, PanelLeftOpen, SlidersHorizontal } from "lucide-react";
import WorkDetailDrawer, { type WorkAssignee, type WorkDrawerData, type WorkDetailDrawerHandle } from "./work-detail-drawer";
import CalendarEventDrawer, { type CalendarEventRef } from "./calendar-event-drawer";
import type { WorkNoteDocument } from "@/lib/work-note-document";
import type { Availability } from "@/lib/work-availability";
import WorkAvailabilityShading from "./work-availability-shading";
import FinancialCalendarReminders from "./financial-calendar-reminders";
import type { FinancialCalendarReminder } from "@/lib/financial-calendar";
import { calendarActivityFilter, calendarActivityLabels, calendarStatusFilter, calendarStatusLabels, defaultWorkCalendarPreferences, type WorkCalendarPreferences } from "@/lib/work-calendar-preferences";
import { Modal } from "./modal";
import styles from "./work-calendar.module.css";

/** Dates are ISO timestamps; dates without a time use YYYY-MM-DD in Bogotá. */
export type CalendarWork = {
  executionPlan?: WorkExecutionPlan;
  eventHref?: string;
  eventRef?: CalendarEventRef;
  id: string;
  name: string;
  customerName: string;
  status: string;
  dueAt: string | null;
  calendarId?: string | null;
  color?: string | null;
  activity?: "MEETING" | "GENERAL";
  participantIds?: string[];
  blocks: { id: string; startAt: string; endAt: string; allDay?: boolean }[];
};
export type CalendarBlockChange = {
  id: string; workItemId: string; startAt: string; endAt: string; allDay: boolean;
  group?: { operation: "move" | "resize"; previousStart: string; previousEnd: string };
};
export type CalendarSelection = { startAt: string; endAt: string };
type DraggedWork = { work: CalendarWork; block?: CalendarWork["blocks"][number]; grabMs: number };
type DragPreview = DraggedWork & { startMs: number; endMs: number };
export type CalendarVisibleRange = { startDay: string; endDay: string };
export type CalendarCatalogEntry = { id: string; name: string; color: string; systemKey: string | null; visible: boolean };
/** Complete detail supplied by the caller; absent records keep their normal link. */
export type CalendarDrawerDetails = WorkDrawerData & {
  dueAt: string | null;
  assignees: NonNullable<WorkDrawerData["assignees"]>;
  documents: NonNullable<WorkDrawerData["documents"]>;
  checklist: NonNullable<WorkDrawerData["checklist"]>;
  notes: string | null;
};
export type WorkCalendarProps = {
  renderHeader?: (filters: ReactNode) => ReactNode;
  financialReminders?: readonly FinancialCalendarReminder[];
  availability?: Availability | null;
  canEditAvailability?: boolean;
  works: CalendarWork[];
  initialDate: string;
  onSelectSlot?: (selection: CalendarSelection) => void | Promise<void>;
  onScheduleWork?: (workItemId: string, selection: CalendarSelection) => void | Promise<void>;
  onBlockChange?: (change: CalendarBlockChange) => void | Promise<void>;
  onEventMove?: (event: CalendarEventRef, startAt: string) => Promise<void>;
  onEventColor?: (event: CalendarEventRef, color: string | null) => Promise<void>;
  onVisibleRangeChange?: (range: CalendarVisibleRange) => void;
  drawerDetails?: CalendarDrawerDetails[];
  initialPreferences?: WorkCalendarPreferences;
  onPreferencesChange?: (preferences: WorkCalendarPreferences) => Promise<void>;
  filterUsers?: WorkAssignee[];
  calendars?: CalendarCatalogEntry[];
  onCalendarVisibilityChange?: (calendarId: string, visible: boolean) => Promise<void>;
  assignableUsers?: WorkAssignee[];
  onDrawerCalendarChange?: (workId: string, calendarId: string) => Promise<void>;
  onDrawerColorChange?: (workId: string, color: string | null) => Promise<void>;
  onDrawerAssignmentChange?: (workId: string, userId: string, assigned: boolean) => Promise<void>;
  onDrawerStatusChange?: (workId: string, status: "PENDING" | "IN_PROGRESS" | "FINISHED" | "REOPEN") => void | Promise<void>;
  onDrawerDetailsChange?: (workId: string, name: string, dueDay: string) => Promise<void>;
  onDrawerRemoveBlock?: (blockId: string) => Promise<void>;
  onDrawerRemoveAllBlocks?: (workId: string) => Promise<void>;
  onDrawerChecklistToggle?: (workId: string, itemId: string, completed: boolean) => void | Promise<void>;
  onDrawerChecklistAdd?: (workId: string, text: string) => Promise<void>;
  onDrawerChecklistEdit?: (workId: string, itemId: string, text: string) => Promise<void>;
  onDrawerChecklistDelete?: (workId: string, itemId: string) => Promise<void>;
  onDrawerChecklistReorder?: (workId: string, ids: string[]) => Promise<void>;
  onDrawerSaveNotes?: (workId: string, document: WorkNoteDocument, expectedValue: string) => Promise<{ snapshot: string }>;
};
const financialCalendarKeys = new Set(["monthly", "quarterly", "yearly", "renewals"]);
const weekdays = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];
const dateFromKey = (key: string) => new Date(`${key}T12:00:00Z`);
const dateKey = (date: Date) => date.toISOString().slice(0, 10);
const addDays = (date: Date, days: number) => new Date(date.getTime() + days * 86400000);
const monday = (date: Date) => addDays(date, -(date.getUTCDay() + 6) % 7);
const labels: Record<string, string> = calendarStatusLabels;
function WorkStatusIcon({ status }: { status: string }) {
  const Icon = status === "FINISHED" ? CircleCheck : status === "PENDING" ? Circle : CircleDot;
  return <Icon className={styles.statusIcon} size={13} role="img" aria-label={labels[status] || status} />;
}
const formatDate = (date: Date, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("es-CO", { ...options, timeZone: "UTC" }).format(date);
// Convert the day to a UTC instant representing midnight in Bogotá (UTC-5).
const dayStart = (day: Date) => Date.parse(`${dateKey(day)}T00:00:00-05:00`);
const overlapsDay = (startAt: string, endAt: string, day: Date) => {
  const start = Date.parse(startAt), end = Date.parse(endAt), midnight = dayStart(day);
  return Number.isFinite(start) && Number.isFinite(end) && start < midnight + 86400000 && end > midnight && end > start;
};
const currentBogotaDay = (date = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);

export default function WorkCalendar({ renderHeader, onEventMove, onEventColor, works, initialDate, financialReminders, availability = null, canEditAvailability = false, onSelectSlot, onScheduleWork, onBlockChange, onVisibleRangeChange, initialPreferences = defaultWorkCalendarPreferences, onPreferencesChange, filterUsers, calendars, onCalendarVisibilityChange, drawerDetails, assignableUsers, onDrawerCalendarChange, onDrawerColorChange, onDrawerAssignmentChange, onDrawerStatusChange, onDrawerDetailsChange, onDrawerRemoveBlock, onDrawerRemoveAllBlocks, onDrawerChecklistToggle, onDrawerChecklistAdd, onDrawerChecklistEdit, onDrawerChecklistDelete, onDrawerChecklistReorder, onDrawerSaveNotes }: WorkCalendarProps) {
  const router = useRouter();
  const [date, setDate] = useState(() => dateFromKey(initialDate));
  const [preferences, setPreferences] = useState(initialPreferences);
  const preferenceWrite = useRef<Promise<void>>(Promise.resolve());
  const [preferenceError, setPreferenceError] = useState("");
  const { view, filters, showCompleted: showFinished, sidebarCollapsed } = preferences;
  const sidebar = !sidebarCollapsed;
  const changePreferences = (change: Partial<WorkCalendarPreferences>) => {
    const next = { ...preferences, ...change };
    setPreferences(next);
    if (!onPreferencesChange) return;
    preferenceWrite.current = preferenceWrite.current.then(async () => {
      try {
        await onPreferencesChange(next);
        setPreferenceError("");
      } catch {
        setPreferenceError("No se pudieron guardar tus preferencias del calendario.");
      }
    });
  };
  const setView = (next: WorkCalendarPreferences["view"]) => changePreferences({ view: next });
  const setSidebar = (open: boolean) => changePreferences({ sidebarCollapsed: !open });
  const updateFilters = (change: Partial<WorkCalendarPreferences["filters"]>) => changePreferences({
    filters: { ...filters, ...change },
    ...(change.status === "FINISHED" && { showCompleted: true }),
  });
  const setShowFinished = (showCompleted: boolean) => changePreferences({
    showCompleted,
    ...(!showCompleted && filters.status === "FINISHED" && { filters: { ...filters, status: "ALL" as const } }),
  });
  const [filtersOpen, setFiltersOpen] = useState(false);
  const gridScroll = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (gridScroll.current && view !== "month") gridScroll.current.scrollTop = 7 * 52;
  }, [view]);
  const [showEvents, setShowEvents] = useState(true);
  const [showWorks, setShowWorks] = useState(true);
  const [visibleFinancial, setVisibleFinancial] = useState({ monthly: true, quarterly: true, yearly: true });
  const [calendarVisibility, setCalendarVisibility] = useState<Record<string, boolean>>({});
  const [savingCalendarIds, setSavingCalendarIds] = useState<string[]>([]);
  const [calendarError, setCalendarError] = useState("");
  const [unscheduledOpen, setUnscheduledOpen] = useState(true);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [selectedWorkId, setSelectedWorkId] = useState<string | null>(null);
  const [selectedWorkSnapshot, setSelectedWorkSnapshot] = useState<CalendarDrawerDetails | null>(null);
  const drawerRef = useRef<WorkDetailDrawerHandle>(null);
  const switchingWork = useRef(false);
  const [currentTime, setCurrentTime] = useState<Date | null>(null);
  useEffect(() => {
    const update = () => setCurrentTime(new Date());
    update();
    const timer = window.setInterval(update, 60_000);
    return () => window.clearInterval(timer);
  }, []);
  // Keep the panel mounted if a range reload temporarily omits the open work;
  // otherwise an in-flight note save could be lost when its editor unmounts.
  const detailsById = new Map(drawerDetails?.map(work => [work.id, work]));
  const calendarsById = new Map(calendars?.map(calendar => [calendar.id, calendar]));
  const calendarsByKey = new Map(calendars?.map(calendar => [calendar.systemKey, calendar]));
  const calendarVisible = (calendar?: CalendarCatalogEntry) => !calendar || (calendarVisibility[calendar.id] ?? calendar.visible);
  const financialCalendars = calendars?.filter(calendar => financialCalendarKeys.has(calendar.systemKey ?? "")) ?? [];
  const toggleCalendar = async (calendar: CalendarCatalogEntry, visible: boolean) => {
    const previous = calendarVisible(calendar);
    setCalendarVisibility(current => ({ ...current, [calendar.id]: visible }));
    if (!onCalendarVisibilityChange) return;
    setSavingCalendarIds(current => [...current, calendar.id]);
    setCalendarError("");
    try {
      await onCalendarVisibilityChange(calendar.id, visible);
    } catch {
      setCalendarVisibility(current => ({ ...current, [calendar.id]: previous }));
      setCalendarError("No se pudo guardar la visibilidad del calendario.");
    } finally {
      setSavingCalendarIds(current => current.filter(id => id !== calendar.id));
    }
  };
  const renderCalendarOption = (calendar: CalendarCatalogEntry) => <div className={styles.calendarOption} key={calendar.id}>
    <label className={styles.check} style={{ "--calendar-color": calendar.color } as CSSProperties}>
      <input type="checkbox" checked={calendarVisible(calendar)} disabled={savingCalendarIds.includes(calendar.id)} onChange={event => void toggleCalendar(calendar, event.target.checked)}/> <span>{calendar.name}</span>
    </label>
    <Link aria-label={`Opciones de ${calendar.name}`} title={`Opciones de ${calendar.name}`} href={`/configuracion/calendarios?calendario=${encodeURIComponent(calendar.id)}`}><Ellipsis size={16}/></Link>
  </div>;
  const workCalendar = (work: Pick<CalendarWork, "calendarId" | "eventHref">) => work.calendarId ? calendarsById.get(work.calendarId) : !work.eventHref ? calendarsByKey.get("work-items") : undefined;
  const calendarColorStyle = (work: CalendarWork) => {
    if (work.status === "FINISHED") return undefined;
    const detail = detailsById.get(work.id);
    const color = work.color ?? detail?.color ?? workCalendar(work)?.color ?? detail?.calendarColor;
    return color ? { "--work-color": color } as CSSProperties : undefined;
  };
  const selectedDetails = selectedWorkId ? detailsById.get(selectedWorkId) ?? (selectedWorkSnapshot?.id === selectedWorkId ? selectedWorkSnapshot : null) : null;
  const selectedCalendar = selectedDetails ? workCalendar(selectedDetails) : undefined;
  const selectedWork = selectedDetails && selectedCalendar ? {
    ...selectedDetails, calendarId: selectedCalendar.id, calendarName: selectedCalendar.name, calendarColor: selectedCalendar.color,
  } : selectedDetails;
  const assignableCalendars = calendars?.filter(calendar => calendar.systemKey === null || calendar.systemKey === "work-items");
  const [selectedEvent, setSelectedEvent] = useState<{ target: CalendarEventRef; title: string } | null>(null);
  const openActivity = (event: MouseEvent<HTMLAnchorElement>, work: CalendarWork) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (work.eventRef) {
      event.preventDefault();
      setSelectedEvent({ target: work.eventRef, title: work.name });
      return;
    }
    if (work.eventHref) return;
    const workId = work.id;
    const target = detailsById.get(workId);
    if (!target && !selectedWorkId) return;
    event.preventDefault();
    if (switchingWork.current || selectedWorkId === workId) return;
    switchingWork.current = true;
    void (async () => {
      try {
        if (selectedWorkId) await drawerRef.current?.flushNotes();
        setError("");
        if (!target) { router.push(`/trabajos/${encodeURIComponent(workId)}`); return; }
        setSelectedWorkSnapshot(target);
        setSelectedWorkId(workId);
      } catch {
        setError("No se pudieron guardar las notas. Inténtalo nuevamente antes de cambiar de tarea.");
      } finally { switchingWork.current = false; }
    })();
  };
  const busy = useRef(false);
  const resizeOrigin = useRef<number | null>(null);
  const dragging = useRef<DraggedWork | null>(null);
  const dragImage = useRef<HTMLCanvasElement>(null);
  const [dragPreview, setDragPreview] = useState<DragPreview | null>(null);
  const run = async (action: () => void | Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError("");
    try { await action(); }
    catch { setError("No se pudo confirmar el cambio. Actualiza la vista para comprobar la programación."); }
    finally { busy.current = false; setPending(false); }
  };
  const instantAt = (day: Date, y: number, rect: DOMRect) => {
    const quarter = Math.max(0, Math.min(95, Math.floor((y - rect.top) / 13)));
    return dayStart(day) + quarter * 15 * 60000;
  };
  function startDrag(event: DragEvent, item: DraggedWork) {
    dragging.current = item;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", item.work.name);
    if (dragImage.current) event.dataTransfer.setDragImage(dragImage.current, 0, 0);
  }
  function endDrag() {
    dragging.current = null;
    setDragPreview(null);
  }
  function dragTarget(day: Date, event: DragEvent<HTMLDivElement>): DragPreview | null {
    const item = dragging.current;
    if (!item || pending || item.block?.allDay) return null;
    const target = instantAt(day, event.clientY, event.currentTarget.getBoundingClientRect());
    const startMs = Math.round((target - item.grabMs) / 900000) * 900000;
    const duration = item.block ? Date.parse(item.block.endAt) - Date.parse(item.block.startAt) : (item.work.executionPlan?.minutes ? item.work.executionPlan.minutes*60000 : 3600000);
    return Number.isFinite(startMs) && duration > 0 ? { ...item, startMs, endMs: startMs + duration } : null;
  }
  const movesAsGroup = (workId: string) => !filters.independentWorkIds.includes(workId);
  function groupChange(work: CalendarWork, block: CalendarWork["blocks"][number], operation: "move" | "resize") {
    if (block.allDay || !movesAsGroup(work.id)) return undefined;
    return { operation, previousStart: block.startAt, previousEnd: block.endAt };
  }
  function commitDrag(target: DragPreview) {
    endDrag();
    const { work, block, startMs, endMs } = target;
    if (block && startMs === Date.parse(block.startAt)) return;
    const range = { startAt: new Date(startMs).toISOString(), endAt: new Date(endMs).toISOString() };
    if (block && work.eventRef && onEventMove) {
      const event = work.eventRef;
      void run(() => onEventMove(event, range.startAt));
    } else if (block && !work.eventHref && onBlockChange) {
      void run(() => onBlockChange({ id: block.id, workItemId: work.id, ...range, allDay: !!block.allDay, group: groupChange(work, block, "move") }));
    } else if (!block && onScheduleWork) {
      void run(() => onScheduleWork(work.id, range));
    }
  }
  function previewTarget(event: DragEvent, target: DragPreview) {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    setDragPreview(previous => previous?.startMs === target.startMs ? previous : target);
  }
  function leaveDropTarget(event: DragEvent<HTMLElement>) {
    if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
    if (!event.currentTarget.contains(document.elementFromPoint(event.clientX, event.clientY))) setDragPreview(null);
  }
  function dateTarget(day: Date, allDayOnly: boolean): DragPreview | null {
    const item = dragging.current;
    if (!item?.work.eventRef || !item.block || !onEventMove || pending || (allDayOnly && !item.block.allDay)) return null;
    const startMs = dayStart(day) - item.grabMs;
    return { ...item, startMs, endMs: startMs + Date.parse(item.block.endAt) - Date.parse(item.block.startAt) };
  }
  function dateDropHandlers(day: Date, allDayOnly = false) {
    return {
      onDragOver: (event: DragEvent<HTMLDivElement>) => {
        const target = dateTarget(day, allDayOnly);
        if (target) previewTarget(event, target);
      },
      onDragLeave: leaveDropTarget,
      onDrop: (event: DragEvent<HTMLDivElement>) => {
        const target = dateTarget(day, allDayOnly);
        if (!target) return;
        event.preventDefault();
        commitDrag(target);
      },
    };
  }
  function renderCompactBlock(work: CalendarWork, block: CalendarWork["blocks"][number], day: Date) {
    const movable = !!(work.eventRef && onEventMove) && !pending;
    return <div key={block.id} draggable={movable} className={styles.compactBlock}
      onDragStart={event => {
        if (!movable) { event.preventDefault(); return; }
        startDrag(event, { work, block, grabMs: dayStart(day) - Date.parse(block.startAt) });
      }} onDragEnd={endDrag}>
      <Link href={work.eventHref ?? `/trabajos/${work.id}`} draggable={false} onClick={event => openActivity(event, work)}
        className={`${styles.monthEvent} ${work.executionPlan?.isBundle?styles.bundleEvent:""} ${work.status === "FINISHED" ? styles.finished : ""}`} style={calendarColorStyle(work)}
        title={`${work.name} · ${work.customerName}${work.blocks.length>1?` · Parte ${work.blocks.findIndex(item=>item.id===block.id)+1} de ${work.blocks.length}`:""}`}>
        <span>{work.executionPlan?.isBundle&&<Layers size={12} aria-label="Tarea compuesta"/>}{work.name}{work.blocks.length>1?` · ${work.blocks.findIndex(item=>item.id===block.id)+1}/${work.blocks.length}`:""}</span>{!work.eventHref && <WorkStatusIcon status={work.status} />}
      </Link>
    </div>;
  }
  function renderDatePreview(day: Date, allDayOnly = false) {
    if (!dragPreview?.work.eventRef || (allDayOnly && !dragPreview.block?.allDay)
      || dragPreview.startMs >= dayStart(day) + 86400000 || dragPreview.endMs <= dayStart(day)) return null;
    return <div className={`${styles.monthEvent} ${styles.compactPreview}`} style={calendarColorStyle(dragPreview.work)} data-drag-preview aria-hidden="true">
      <span>{dragPreview.work.name}</span>
    </div>;
  }
  const resizeBlock = (work: CalendarWork, block: CalendarWork["blocks"][number], endMs: number) => {
    if (!onBlockChange || endMs <= Date.parse(block.startAt)) return;
    void run(() => onBlockChange({ id: block.id, workItemId: work.id, startAt: block.startAt, endAt: new Date(endMs).toISOString(), allDay: !!block.allDay, group: groupChange(work, block, "resize") }));
  };
  const monthStart = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1, 12));
  const miniStart = monday(monthStart);
  const miniDays = Array.from({ length: 42 }, (_, i) => addDays(miniStart, i));
  const first = view === "week" ? monday(date) : view === "month" ? monday(monthStart) : date;
  const days = Array.from({ length: view === "week" ? 7 : view === "month" ? 42 : 1 }, (_, i) => addDays(first, i));
  const rangeStart = dateKey(first), rangeEnd = dateKey(addDays(first, days.length));
  useEffect(() => { onVisibleRangeChange?.({ startDay: rangeStart, endDay: rangeEnd }); }, [onVisibleRangeChange, rangeStart, rangeEnd]);
  const visibleWorks = works.filter(work => {
    if (calendars ? !calendarVisible(workCalendar(work)) : work.eventHref ? !showEvents : !showWorks) return false;
    if (!showFinished && work.status === "FINISHED") return false;
    if (filters.status !== "ALL" && work.status !== filters.status) return false;
    if (filters.activity !== "ALL" && (work.activity ?? (work.eventHref ? "GENERAL" : "WORK")) !== filters.activity) return false;
    if (filters.assignee === "ALL") return true;
    const assignees = work.participantIds ?? detailsById.get(work.id)?.assignees.map(user => user.id) ?? [];
    return filters.assignee === "UNASSIGNED" ? assignees.length === 0 : assignees.includes(filters.assignee);
  });
  const blocks = visibleWorks.flatMap(work => work.blocks.map(block => ({ work, block })));
  const reminders = financialReminders?.filter(reminder =>
    (filters.activity === "ALL" || filters.activity === "FINANCIAL") &&
    (calendars ? calendarVisible(calendarsByKey.get(reminder.calendarKey)) : visibleFinancial[reminder.calendarKey])) ?? [];
  const financialColors = Object.fromEntries(financialCalendars.map(calendar => [calendar.systemKey, calendar.color]));
  const renderDayReminders = (day: Date) => {
    const entries = reminders.filter(reminder => reminder.date === dateKey(day));
    return entries.length ? <FinancialCalendarReminders reminders={entries} calendarColors={financialColors}/> : null;
  };
  const unscheduled = visibleWorks.filter(work => !work.blocks.length && work.status !== "FINISHED");
  const assigneeOptions = [...new Map([
    ...(filterUsers ?? assignableUsers ?? []),
    ...(drawerDetails?.flatMap(work => work.assignees) ?? []),
  ].map(user => [user.id, user])).values()].sort((first, second) => first.name.localeCompare(second.name, "es-CO"));
  const move = (amount: number) => {
    if (view === "month") setDate(new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + amount, 1, 12)));
    else setDate(addDays(date, amount * (view === "week" ? 7 : 1)));
  };
  const title = view === "month" ? formatDate(date, { month: "long", year: "numeric" }) : view === "day" ? formatDate(date, { day: "numeric", month: "long", year: "numeric" }) : `${formatDate(first, { day: "numeric", month: "short" })} – ${formatDate(addDays(first, 6), { day: "numeric", month: "long", year: "numeric" })}`;
  const today = currentTime ? currentBogotaDay(currentTime) : initialDate;
  const sidebarContent = sidebar && <aside className={styles.sidebar}>
      <section className={`${styles.card} ${styles.miniCard}`}>
        <div className={styles.miniHeader}><strong>{formatDate(date, { month: "long", year: "numeric" })}</strong><span><button aria-label="Mes anterior" onClick={() => setDate(new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 1, 1, 12)))}><ChevronLeft size={16}/></button><button aria-label="Mes siguiente" onClick={() => setDate(new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1, 12)))}><ChevronRight size={16}/></button></span></div>
        <div className={styles.miniGrid}>
          {["L", "M", "M", "J", "V", "S", "D"].map((day, index) => <small key={weekdays[index]}>{day}</small>)}
          {miniDays.map(day => {
            const key = dateKey(day);
            return <button key={key} aria-current={key === today ? "date" : undefined} aria-pressed={key === dateKey(date)}
              className={day.getUTCMonth() !== date.getUTCMonth() ? styles.outside : undefined}
              onClick={() => setDate(day)} aria-label={formatDate(day, { day: "numeric", month: "long", year: "numeric" })}>{day.getUTCDate()}</button>;
          })}
        </div>
      </section>
      <section className={styles.card}><button className={styles.sectionToggle} aria-expanded={unscheduledOpen} onClick={() => setUnscheduledOpen(!unscheduledOpen)}>Tareas sin programar <span className={styles.toggleEnd}><span>{unscheduled.length}</span><ChevronRight size={20} className={unscheduledOpen?styles.expandedChevron:undefined} aria-hidden="true"/></span></button>{unscheduledOpen && <div className={styles.unscheduled}>{unscheduled.length ? unscheduled.map(work => <div key={work.id} draggable={!!onScheduleWork && !pending} onDragStart={event => {
          if (!onScheduleWork || pending) { event.preventDefault(); return; }
          startDrag(event, { work, grabMs: 0 });
        }} onDragEnd={endDrag}>
          <Link draggable={false} href={work.eventHref ?? `/trabajos/${work.id}`} onClick={event => openActivity(event, work)}>
            <strong>{work.executionPlan?.isBundle&&<Layers size={12} aria-hidden="true"/>}{work.name}</strong><small>{work.customerName}</small><small>{work.executionPlan?.totalHours?`${work.executionPlan.totalHours} h estimadas${work.executionPlan.isBundle?" · tarea compuesta":""}`:"Sin horas estimadas"}</small>
          </Link>
        </div>) : <p>No hay tareas sin programar.</p>}</div>}</section>
      <details className={`${styles.card} ${styles.calendarGroup}`} open>
        <summary>Mis calendarios<ChevronRight size={20} aria-hidden="true"/></summary>
        {calendars ? <>
          {calendars.filter(calendar => !financialCalendarKeys.has(calendar.systemKey ?? "")).map(renderCalendarOption)}
          <Link className={styles.calendarSettings} href="/configuracion/calendarios">Configurar calendarios</Link>
        </> : <>
          <label className={styles.check}><input type="checkbox" checked={showWorks} onChange={e => setShowWorks(e.target.checked)}/> Trabajos puntuales</label>
          <label className={styles.check}><input className={styles.eventCheck} type="checkbox" checked={showEvents} onChange={e => setShowEvents(e.target.checked)}/> Reuniones y eventos</label>
        </>}
      </details>
      {(financialCalendars.length > 0 || (!calendars && financialReminders)) && <details className={`${styles.card} ${styles.calendarGroup}`} open>
        <summary>Recordatorios de contratos<ChevronRight size={20} aria-hidden="true"/></summary>
        {calendars ? financialCalendars.map(renderCalendarOption) : ([ ["monthly", "Mensualidades"], ["quarterly", "Trimestralidades"], ["yearly", "Anualidades"] ] as const).map(([key, label]) => <label className={styles.check} key={key}><input type="checkbox" checked={visibleFinancial[key]} onChange={event => setVisibleFinancial(current => ({ ...current, [key]: event.target.checked }))}/>{label}</label>)}
      </details>}


    </aside>;

  const filterButton = <button type="button" className="button secondary" aria-haspopup="dialog" onClick={() => setFiltersOpen(true)}>
    <SlidersHorizontal size={16} aria-hidden="true" /> Filtros
  </button>;
  return <>
    <canvas ref={dragImage} className={styles.dragImage} width={1} height={1} aria-hidden="true" />
    {renderHeader ? renderHeader(filterButton) : filterButton}
    <Modal open={filtersOpen} onClose={() => setFiltersOpen(false)} title="Filtros del calendario">
        <div className={styles.filters}>
          <label>Responsable<select value={filters.assignee} onChange={event => updateFilters({ assignee: event.target.value })}>
            <option value="ALL">Todos</option><option value="UNASSIGNED">Sin responsable</option>
            {filters.assignee !== "ALL" && filters.assignee !== "UNASSIGNED" && !assigneeOptions.some(user => user.id === filters.assignee) && <option value={filters.assignee}>Responsable seleccionado</option>}
            {assigneeOptions.map(user => <option key={user.id} value={user.id}>{user.name}</option>)}
          </select></label>
          <label>Estado<select value={filters.status} onChange={event => updateFilters({ status: calendarStatusFilter.parse(event.target.value) })}>
            {calendarStatusFilter.options.map(status => <option key={status} value={status}>{status === "ALL" ? "Todos" : calendarStatusLabels[status]}</option>)}
          </select></label>
          <label>Tipo de actividad<select value={filters.activity} onChange={event => updateFilters({ activity: calendarActivityFilter.parse(event.target.value) })}>
            {calendarActivityFilter.options.filter(activity => activity !== "FINANCIAL" || financialCalendars.length > 0 || financialReminders || filters.activity === "FINANCIAL").map(activity => <option key={activity} value={activity}>{activity === "ALL" ? "Todos" : calendarActivityLabels[activity]}</option>)}
          </select></label>
        </div>
        <label className={styles.check}><input type="checkbox" checked={showFinished} onChange={e => setShowFinished(e.target.checked)}/> Mostrar completados</label>
      <div className="form-actions"><button type="button" className="button primary" onClick={() => setFiltersOpen(false)}>Listo</button></div>
    </Modal>
    <div className={styles.layout}>
    <section className={`${styles.card} ${styles.main}`}>
      <div className={styles.toolbar}><button className={styles.icon} title={sidebar ? "Contraer panel" : "Mostrar panel"} aria-label={sidebar ? "Contraer panel" : "Mostrar panel"} aria-expanded={sidebar} onClick={() => setSidebar(!sidebar)}>{sidebar ? <PanelLeftClose size={18}/> : <PanelLeftOpen size={18}/>}</button><button className={styles.today} onClick={() => setDate(dateFromKey(currentBogotaDay()))}>Hoy</button><button className={styles.icon} aria-label="Anterior" onClick={() => move(-1)}><ChevronLeft size={18}/></button><button className={styles.icon} aria-label="Siguiente" onClick={() => move(1)}><ChevronRight size={18}/></button><strong className={styles.range} aria-live="polite">{title}</strong><div className={styles.views} role="group" aria-label="Vista del calendario">{([ ["day", "Día"], ["week", "Semana"], ["month", "Mes"] ] as const).map(([value, label]) => <button key={value} aria-pressed={view === value} className={view === value ? styles.activeView : ""} onClick={() => setView(value)}>{label}</button>)}</div></div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {preferenceError && <p className={styles.error} role="alert">{preferenceError}</p>}
      {calendarError && <p className={styles.error} role="alert">{calendarError}</p>}
      {pending && <p className={styles.pending} role="status">Procesando cambio…</p>}
      {view === "month" ? <div className={styles.month}>
        <div className={styles.monthLabels}>{weekdays.map(day => <span key={day}>{day}</span>)}</div>
        <div className={styles.monthGrid}>{days.map(day => {
          const key = dateKey(day);
          return <div key={key} {...dateDropHandlers(day)} className={`${styles.monthCell} ${key === today ? styles.monthToday : ""} ${day.getUTCMonth() !== date.getUTCMonth() ? styles.outside : ""}`}>
            <button aria-current={key === today ? "date" : undefined} aria-label={`Ver ${formatDate(day, { day: "numeric", month: "long", year: "numeric" })}`} onClick={() => { setDate(day); setView("day"); }}>{day.getUTCDate()}</button>
            {renderDayReminders(day)}
            {blocks.filter(({ block }) => overlapsDay(block.startAt, block.endAt, day)).map(({ work, block }) => renderCompactBlock(work, block, day))}
            {renderDatePreview(day)}
          </div>;
        })}</div>
      </div> : <div className={styles.gridScroll} ref={gridScroll}><div className={styles.timedGrid} style={{ "--days": days.length } as CSSProperties}>
        <div className={styles.dayHeaders}><span></span>{days.map(day => <div key={dateKey(day)}><small>{formatDate(day, { weekday: "short" })}</small><strong>{day.getUTCDate()}</strong></div>)}</div>
        <div className={styles.allDay}><span>Todo el día</span>{days.map(day => <div key={dateKey(day)} {...dateDropHandlers(day, true)}>
          {renderDayReminders(day)}
          {blocks.filter(({ block }) => block.allDay && overlapsDay(block.startAt, block.endAt, day)).map(({ work, block }) => renderCompactBlock(work, block, day))}
          {renderDatePreview(day, true)}
        </div>)}</div>
        <div className={styles.hours}>
          <div className={styles.hourLabels}>{Array.from({length: 24}, (_, hour) => <div key={hour}>{hour === 0 ? "12 a. m." : hour < 12 ? `${hour} a. m.` : hour === 12 ? "12 p. m." : `${hour - 12} p. m.`}</div>)}</div>
          {days.map(day => <div key={dateKey(day)} className={styles.dayColumn} data-calendar-column
            onDragOver={event => {
              const target = dragTarget(day, event);
              if (target) previewTarget(event, target);
            }}
            onDragLeave={leaveDropTarget}
            onDrop={event => {
              const target = dragTarget(day, event);
              if (!target) return;
              event.preventDefault();
              commitDrag(target);
            }}>
            <WorkAvailabilityShading availability={availability} day={dateKey(day)}/>
            {currentTime && currentTime.getTime() >= dayStart(day) && currentTime.getTime() < dayStart(day) + 86400000 && <div className={styles.currentTime} style={{ top: (currentTime.getTime() - dayStart(day)) / 3600000 * 52 }} aria-label={`Hora actual: ${new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", hour: "numeric", minute: "2-digit" }).format(currentTime)}`} role="img"/>}
            {Array.from({length:24}, (_, hour) => onSelectSlot ? <button key={hour} type="button" className={styles.hourCell} disabled={pending}
              aria-label={`Crear actividad el ${formatDate(day, { day: "numeric", month: "long", year: "numeric" })} a las ${hour}:00`}
              onClick={event => { const column = event.currentTarget.parentElement; if (!column) return; const start = event.detail === 0 ? dayStart(day) + hour * 3600000 : instantAt(day, event.clientY, column.getBoundingClientRect()); void run(() => onSelectSlot({ startAt: new Date(start).toISOString(), endAt: new Date(start + 3600000).toISOString() })); }}/>
              : <div key={hour} className={styles.hourCell}/>)}
            {dragPreview && dragPreview.startMs < dayStart(day) + 86400000 && dragPreview.endMs > dayStart(day) && (() => {
              const midnight = dayStart(day);
              const top = (Math.max(dragPreview.startMs, midnight) - midnight) / 3600000 * 52;
              const height = Math.min(24 * 52 - top, Math.max(18, (Math.min(dragPreview.endMs, midnight + 86400000) - midnight) / 3600000 * 52 - top));
              const time = new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", hour: "numeric", minute: "2-digit" });
              return <div className={`${styles.event} ${styles.dragPreview}`} data-drag-preview aria-hidden="true"
                style={{ ...calendarColorStyle(dragPreview.work), top, height }}>
                <span className={styles.previewTime}>{time.format(new Date(dragPreview.startMs))} – {time.format(new Date(dragPreview.endMs))}</span>
                <strong>{dragPreview.work.name}</strong>
              </div>;
            })()}
            {blocks.filter(({block}) => !block.allDay && overlapsDay(block.startAt, block.endAt, day)).map(({work, block}) => {
              const midnight = dayStart(day), start = Math.max(Date.parse(block.startAt), midnight), end = Math.min(Date.parse(block.endAt), midnight + 86400000);
              const top = (start - midnight) / 3600000 * 52, height = Math.min(Math.max(18, (end - start) / 3600000 * 52), 24 * 52 - top);
              return <div key={block.id} data-calendar-event={work.eventHref ? "true" : undefined} data-drag-source={dragPreview?.block?.id === block.id ? "true" : undefined} draggable={!!(work.eventRef ? onEventMove : !work.eventHref && onBlockChange) && !pending}
                onDragStart={event => { if (!(work.eventRef ? onEventMove : !work.eventHref && onBlockChange) || pending) { event.preventDefault(); return; } const column = event.currentTarget.parentElement; if (!column) { event.preventDefault(); return; } const pointer = instantAt(day, event.clientY, column.getBoundingClientRect()); startDrag(event, { work, block, grabMs: pointer - Date.parse(block.startAt) }); }}
                onDragEnd={endDrag}
                className={`${styles.event} ${work.executionPlan?.isBundle?styles.bundleEvent:""} ${work.status === "FINISHED" ? styles.finished : ""}`} style={{ ...calendarColorStyle(work), top, height }}>
                <Link draggable={false} href={work.eventHref ?? `/trabajos/${work.id}`} onClick={event => openActivity(event, work)} title={`${work.name} · ${work.customerName} · ${labels[work.status] || work.status}${work.executionPlan?.totalHours?` · ${work.executionPlan.totalHours} h estimadas`:""}${work.blocks.length>1?` · Parte ${work.blocks.findIndex(item=>item.id===block.id)+1} de ${work.blocks.length}`:""}`}><div className={styles.eventCopy}>
                  <strong>{work.executionPlan?.isBundle&&<Layers size={12} aria-label="Tarea compuesta"/>}{work.name}</strong>
                  {work.eventHref
                    ? <small className={styles.eventStatus}><CalendarDays size={12} aria-hidden="true"/>{work.customerName}</small>
                    : <><span>{work.customerName}</span>{work.blocks.length>1&&<small className={styles.groupPart}>Parte {work.blocks.findIndex(item=>item.id===block.id)+1} de {work.blocks.length} · misma tarea</small>}
                      {work.status !== "FINISHED" && work.dueAt && dateKey(new Date(Date.parse(work.dueAt) - 18000000)) < today && <small className={styles.overdue}>Vencido</small>}</>}
                </div>
                {!work.eventHref && <WorkStatusIcon status={work.status} />}</Link>
                {!work.eventHref && onBlockChange && end === Date.parse(block.endAt) && <button type="button" className={styles.resizeHandle} disabled={pending} draggable={false} aria-label={`Cambiar duración de ${work.name}; usa las flechas arriba y abajo`}
                  onPointerDown={event => { event.stopPropagation(); resizeOrigin.current = event.clientY; event.currentTarget.setPointerCapture(event.pointerId); }}
                  onPointerCancel={() => { resizeOrigin.current = null; }}
                  onPointerUp={event => { event.stopPropagation(); const origin = resizeOrigin.current; resizeOrigin.current = null; if (origin === null) return; const quarters = Math.round((event.clientY - origin) / 13); if (!quarters) return; resizeBlock(work, block, Date.parse(block.endAt) + quarters * 900000); }}
                  onKeyDown={event => { if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return; event.preventDefault(); resizeBlock(work, block, Date.parse(block.endAt) + (event.key === "ArrowUp" ? -900000 : 900000)); }} />}
              </div>;
            })}
          </div>)}
        </div>
      </div></div>}
      <div className={styles.calendarFooter}>
      <section className={styles.statusLegend} aria-label="Estado de la tarea">
        <h3>Estado de la tarea</h3>
        <p className={styles.legend}><Circle size={13} aria-hidden="true"/> Sin iniciar</p>
        <p className={styles.legend}><CircleDot size={13} aria-hidden="true"/> En curso</p>
        <p className={styles.legend}><CircleCheck size={13} aria-hidden="true"/> Completado · se muestra en gris</p>
      </section>
      <section className={styles.availabilityLegend} aria-label="Disponibilidad laboral">
        {availability ? <>
          <p className={styles.legend}><span className={styles.availabilitySwatch} aria-hidden="true"/> Disponible para trabajar</p>
          <p className={styles.legend}><span className={`${styles.availabilitySwatch} ${styles.unavailableSwatch}`} aria-hidden="true"/> No disponible</p>
        </> : <p className={styles.legend}>Sin configurar</p>}
        {canEditAvailability && <Link className={styles.calendarSettings} href="/configuracion/disponibilidad-laboral">Editar disponibilidad</Link>}
      </section>
      </div>
    </section>
    {sidebarContent}
    {selectedEvent && <CalendarEventDrawer key={`${selectedEvent.target.id}-${selectedEvent.target.index ?? "event"}`}
      event={selectedEvent.target} title={selectedEvent.title} onColorChange={onEventColor} onClose={() => setSelectedEvent(null)} />}
    <WorkDetailDrawer ref={drawerRef} work={selectedWork} onClose={() => { setSelectedWorkId(null); setSelectedWorkSnapshot(null); }}
      onSaveNotes={onDrawerSaveNotes}
      moveGroup={selectedWork ? movesAsGroup(selectedWork.id) : true}
      onMoveGroupChange={selectedWork && onBlockChange ? enabled => updateFilters({
        independentWorkIds: enabled ? filters.independentWorkIds.filter(id => id !== selectedWork.id) : [...filters.independentWorkIds, selectedWork.id],
      }) : undefined}
      assignableCalendars={assignableCalendars}
      assignableUsers={assignableUsers}
      onCalendarChange={selectedWork && onDrawerCalendarChange ? calendarId => onDrawerCalendarChange(selectedWork.id, calendarId) : undefined}
      onColorChange={selectedWork && onDrawerColorChange ? color => onDrawerColorChange(selectedWork.id, color) : undefined}
      onAssignmentChange={selectedWork && onDrawerAssignmentChange ? (userId, assigned) => onDrawerAssignmentChange(selectedWork.id, userId, assigned) : undefined}
      onStatusChange={selectedWork && onDrawerStatusChange ? status => onDrawerStatusChange(selectedWork.id, status) : undefined}
      onWorkDetailsChange={selectedWork && onDrawerDetailsChange ? (name, dueDay) => onDrawerDetailsChange(selectedWork.id, name, dueDay) : undefined}
      onRemoveBlock={onDrawerRemoveBlock} onRemoveAllBlocks={onDrawerRemoveAllBlocks}
      onChecklistToggle={selectedWork && onDrawerChecklistToggle ? (id, completed) => onDrawerChecklistToggle(selectedWork.id, id, completed) : undefined}
      onChecklistAdd={selectedWork && onDrawerChecklistAdd ? text => onDrawerChecklistAdd(selectedWork.id, text) : undefined}
      onChecklistEdit={selectedWork && onDrawerChecklistEdit ? (id, text) => onDrawerChecklistEdit(selectedWork.id, id, text) : undefined}
      onChecklistDelete={selectedWork && onDrawerChecklistDelete ? id => onDrawerChecklistDelete(selectedWork.id, id) : undefined}
      onChecklistReorder={selectedWork && onDrawerChecklistReorder ? ids => onDrawerChecklistReorder(selectedWork.id, ids) : undefined}/>
    </div>
  </>;
}
