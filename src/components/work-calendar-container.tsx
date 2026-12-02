"use client";

import WorkViewHeader from "@/app/(privado)/trabajos/work-view-header";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import WorkCalendar, { type CalendarBlockChange, type CalendarCatalogEntry, type CalendarDrawerDetails, type CalendarSelection, type CalendarVisibleRange, type CalendarWork } from "./work-calendar";
import styles from "./work-calendar-container.module.css";
import type { Availability } from "@/lib/work-availability";
import type { WorkNoteDocument } from "@/lib/work-note-document";
import type { FinancialCalendarReminder } from "@/lib/financial-calendar";
import type { WorkAssignee } from "./work-detail-drawer";
import type { WorkCalendarPreferences } from "@/lib/work-calendar-preferences";
import type { CalendarEventRef } from "./calendar-event-drawer";
import { changeCalendarEventColor, moveCalendarEvent } from "@/lib/calendar-event-actions";

export type WorkScheduleWarning = "NO_AVAILABILITY" | "OUTSIDE_AVAILABILITY" | "OVERLAP" | "AFTER_DUE_DATE";
export type WorkScheduleInput = {
  workItemId: string;
  blockId?: string;
  autoPlan?: boolean;
  group?: CalendarBlockChange["group"];
  startAt: string;
  endAt: string;
  allDay: boolean;
  confirmAvailability: boolean;
  confirmOverlap: boolean;
};
export type WorkScheduleResult = { saved: boolean; warnings: WorkScheduleWarning[]; blocks?:{startAt:string;endAt:string}[]; plannedMinutes?:number };
export type WorkCalendarRangeResult = {
  works: CalendarWork[];
  unscheduledTruncated: boolean;
  drawerDetails?: CalendarDrawerDetails[];
  participantUsers?: WorkAssignee[];
  /** Included only when the server has authorized access to subscriptions. */
  financialReminders?: FinancialCalendarReminder[];
};
export type WorkCalendarContainerProps = {
  initialAvailability?: Availability | null;
  canEditAvailability?: boolean;
  initialDate: string;
  loadRange: (startDay: string, endDay: string) => Promise<WorkCalendarRangeResult>;
  scheduleBlock?: (input: WorkScheduleInput) => Promise<WorkScheduleResult>;
  canCreateEvents?: boolean;
  onSelectSlot?: (selection: CalendarSelection) => void | Promise<void>;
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
  onDrawerChecklistReorder?: (workId: string, ids: string[], expectedIds: string[]) => Promise<void>;
  onDrawerSaveNotes?: (workId: string, document: WorkNoteDocument, expectedValue: string) => Promise<{ snapshot: string }>;
};

type ScheduleInput = WorkScheduleInput | { event: CalendarEventRef; startAt: string };
type PendingConfirmation = { input: ScheduleInput; warnings: WorkScheduleWarning[] };
const messages: Record<WorkScheduleWarning, string> = {
  NO_AVAILABILITY: "Aún no has configurado tu disponibilidad laboral.",
  OUTSIDE_AVAILABILITY: "La actividad está fuera de tu horario disponible.",
  OVERLAP: "La actividad se superpone con otra actividad programada.",
  AFTER_DUE_DATE: "La actividad termina después de la fecha de vencimiento.",
};

/** Adapter: callers supply server actions and remain responsible for authentication and authorization. */
export default function WorkCalendarContainer({ initialDate, initialAvailability = null, canEditAvailability = false, loadRange, scheduleBlock, canCreateEvents = false, onSelectSlot, initialPreferences, onPreferencesChange, filterUsers, calendars, onCalendarVisibilityChange, assignableUsers, onDrawerCalendarChange, onDrawerColorChange, onDrawerAssignmentChange, onDrawerStatusChange, onDrawerDetailsChange, onDrawerRemoveBlock, onDrawerRemoveAllBlocks, onDrawerChecklistToggle, onDrawerChecklistAdd, onDrawerChecklistEdit, onDrawerChecklistDelete, onDrawerChecklistReorder, onDrawerSaveNotes }: WorkCalendarContainerProps) {
  const router = useRouter();
  const [works, setWorks] = useState<CalendarWork[]>([]);
  const [activitySlot, setActivitySlot] = useState<CalendarSelection | null>(null);
  const [details, setDetails] = useState<CalendarDrawerDetails[]>([]);
  const [participantUsers, setParticipantUsers] = useState<WorkAssignee[]>([]);
  const [financialReminders, setFinancialReminders] = useState<FinancialCalendarReminder[] | undefined>();
  const [loading, setLoading] = useState(true);
  const [truncated, setTruncated] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirming, setConfirming] = useState<PendingConfirmation | null>(null);
  const [confirmError, setConfirmError] = useState("");
  const [confirmBusy, setConfirmBusy] = useState(false);
  const rangeRef = useRef<CalendarVisibleRange | null>(null);
  const loaderRef = useRef(loadRange);
  const sequence = useRef(0);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const activityDialogRef = useRef<HTMLDialogElement>(null);
  const confirmationBusyRef = useRef(false);
  useEffect(() => { loaderRef.current = loadRange; }, [loadRange]);
  useEffect(() => () => { sequence.current += 1; }, []);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (confirming && !dialog.open) dialog.showModal();
    else if (!confirming && dialog.open) dialog.close();
  }, [confirming]);
  useEffect(() => {
    const dialog = activityDialogRef.current;
    if (activitySlot && dialog && !dialog.open) dialog.showModal();
    else if (!activitySlot && dialog?.open) dialog.close();
  }, [activitySlot]);

  const reload = useCallback(async (range: CalendarVisibleRange) => {
    const request = ++sequence.current;
    setLoading(true);
    setError("");
    try {
      const result = await loaderRef.current(range.startDay, range.endDay);
      if (request !== sequence.current) return;
      setWorks(result.works);
      setDetails(result.drawerDetails ?? []);
      setParticipantUsers(result.participantUsers ?? []);
      setFinancialReminders(result.financialReminders);
      setTruncated(result.unscheduledTruncated);
    } catch {
      if (request !== sequence.current) return;
      setWorks([]);
      setDetails([]);
      setParticipantUsers([]);
      setFinancialReminders(undefined);
      setTruncated(false);
      setError("No se pudo cargar el calendario. Inténtalo nuevamente.");
    } finally {
      if (request === sequence.current) setLoading(false);
    }
  }, []);
  const visibleRangeChanged = useCallback((range: CalendarVisibleRange) => {
    rangeRef.current = range;
    setWorks([]);
    setDetails([]);
    setFinancialReminders(undefined);
    setTruncated(false);
    void reload(range);
  }, [reload]);

  const save = async (input: ScheduleInput, isConfirmation = false) => {
    if (confirmationBusyRef.current) return;
    confirmationBusyRef.current = true;
    if (isConfirmation) setConfirmBusy(true);
    setError("");
    setConfirmError("");
    setNotice("");
    try {
      const result = "event" in input
        ? await moveCalendarEvent(input.event.id, { startAt: input.startAt, occurrenceIndex: input.event.index }, isConfirmation)
        : await scheduleBlock?.(input);
      if (!result) return;
      if (!result.saved) {
        if (!result.warnings.length) throw new Error("Faltan advertencias de la operación.");
        setConfirming({ input, warnings: result.warnings });
        return;
      }
      setConfirming(null);
      const planning="blocks" in result&&Array.isArray(result.blocks)?result.blocks:[];
      if (planning.length) {
        const end = new Date(planning[planning.length - 1].endAt).toLocaleString("es-CO", { timeZone: "America/Bogota" });
        const rescheduled = "group" in input && input.group;
        setNotice(`Tarea ${rescheduled ? "reprogramada" : "programada"} en ${planning.length} bloques vinculados. Finaliza el ${end}.${result.warnings.includes("AFTER_DUE_DATE") ? " " + messages.AFTER_DUE_DATE : ""}`);
      }
      else if (result.warnings.includes("AFTER_DUE_DATE")) setNotice(messages.AFTER_DUE_DATE);
      if (rangeRef.current) await reload(rangeRef.current);
    } catch (error) {
      const message=error instanceof Error?error.message:"No se pudo programar el trabajo.";
      if (isConfirmation) setConfirmError("No se pudo confirmar la programación. Vuelve a intentarlo.");
      else setError(message);
    } finally {
      confirmationBusyRef.current = false;
      if (isConfirmation) setConfirmBusy(false);
    }
  };
  const scheduleNew = (workItemId: string, selection: CalendarSelection) => {
    const minutes=works.find(work=>work.id===workItemId)?.executionPlan?.minutes;
    const range=minutes&&minutes>0&&minutes<=31*24*60?{...selection,endAt:new Date(Date.parse(selection.startAt)+minutes*60000).toISOString()}:selection;
    return save({ workItemId, ...range, autoPlan:true, allDay: false, confirmAvailability: false, confirmOverlap: false });
  };
  const unscheduledWorks = scheduleBlock ? works.filter(work => !work.eventHref && work.status !== "FINISHED" && work.blocks.length === 0) : [];
  const openNewEvent = (slot: CalendarSelection) => router.push("/trabajos/eventos/nuevo?" + new URLSearchParams({ inicio: slot.startAt, fin: slot.endAt }));
  const selectSlot = onSelectSlot ?? (canCreateEvents ? (slot: CalendarSelection) => {
    if (unscheduledWorks.length) setActivitySlot(slot);
    else openNewEvent(slot);
  } : undefined);
  const scheduleChange = (change: CalendarBlockChange) => save({ workItemId: change.workItemId, blockId: change.id, startAt: change.startAt, endAt: change.endAt, allDay: change.allDay, group: change.group, confirmAvailability: false, confirmOverlap: false });
  const confirmSchedule = () => {
    if (!confirming || confirmBusy) return;
    const { input } = confirming;
    if ("event" in input) { void save(input, true); return; }
    const warnings = confirming.warnings;
    void save({ ...input,
      confirmAvailability: input.confirmAvailability || warnings.includes("NO_AVAILABILITY") || warnings.includes("OUTSIDE_AVAILABILITY"),
      confirmOverlap: input.confirmOverlap || warnings.includes("OVERLAP") }, true);
  };
  const refreshAfter = async (action: () => void | Promise<void>) => {
    await action();
    if (rangeRef.current) await reload(rangeRef.current);
  };
  const changeCalendar = onDrawerCalendarChange ? (workId: string, calendarId: string) => refreshAfter(() => onDrawerCalendarChange(workId, calendarId)) : undefined;
  const changeColor = onDrawerColorChange ? (workId: string, color: string | null) => refreshAfter(() => onDrawerColorChange(workId, color)) : undefined;
  const changeAssignment = onDrawerAssignmentChange ? (workId: string, userId: string, assigned: boolean) => refreshAfter(() => onDrawerAssignmentChange(workId, userId, assigned)) : undefined;
  const changeStatus = onDrawerStatusChange ? (workId: string, status: "PENDING" | "IN_PROGRESS" | "FINISHED" | "REOPEN") =>
    refreshAfter(() => onDrawerStatusChange(workId, status)) : undefined;
  const changeDetails = onDrawerStatusChange && onDrawerDetailsChange ? (workId: string, name: string, dueDay: string) =>
    refreshAfter(() => onDrawerDetailsChange(workId, name, dueDay)) : undefined;
  const removeBlock = onDrawerStatusChange && onDrawerRemoveBlock ? (blockId: string) => refreshAfter(() => onDrawerRemoveBlock(blockId)) : undefined;
  const toggleChecklist = onDrawerChecklistToggle ? (workId: string, itemId: string, completed: boolean) => refreshAfter(() => onDrawerChecklistToggle(workId, itemId, completed)) : undefined;
  const addChecklist = onDrawerChecklistAdd ? (workId: string, text: string) => refreshAfter(() => onDrawerChecklistAdd(workId, text)) : undefined;
  const editChecklist = onDrawerChecklistEdit ? (workId: string, itemId: string, text: string) => refreshAfter(() => onDrawerChecklistEdit(workId, itemId, text)) : undefined;
  const deleteChecklist = onDrawerChecklistDelete ? (workId: string, itemId: string) => refreshAfter(() => onDrawerChecklistDelete(workId, itemId)) : undefined;
  const saveNotes = onDrawerSaveNotes ? async (workId: string, document: WorkNoteDocument, expectedValue: string) => {
    const result = await onDrawerSaveNotes(workId, document, expectedValue);
    if (!result || typeof result.snapshot !== "string" || result.snapshot.length > 300_000) throw new Error("No se recibió una versión válida de la nota.");
    // Keep a reopened drawer in sync without triggering a range reload per edit.
    setDetails(current => current.map(work => work.id === workId ? { ...work, noteDocument: document, noteSnapshot: result.snapshot } : work));
    return result;
  } : undefined;
  const reorderChecklist = onDrawerChecklistReorder ? (workId: string, ids: string[]) => {
    const detail = details.find(work => work.id === workId);
    if (!detail) return Promise.reject(new Error("No se pudo comprobar el orden actual."));
    return refreshAfter(() => onDrawerChecklistReorder(workId, ids, detail.checklist.map(item => item.id)));
  } : undefined;

  return <>
    <WorkCalendar initialDate={initialDate} availability={initialAvailability} canEditAvailability={canEditAvailability} works={works} financialReminders={financialReminders} drawerDetails={details} onVisibleRangeChange={visibleRangeChanged}
      renderHeader={filters => <>
        <WorkViewHeader view="calendar" canEdit={canCreateEvents} filters={filters} />
        {loading && <p className={styles.message} role="status">Cargando calendario…</p>}
        {error && <div className={styles.error} role="alert">{error} <button type="button" onClick={() => { if (rangeRef.current) void reload(rangeRef.current); }}>Reintentar</button></div>}
        {notice && <p className={styles.notice} role="status">{notice}</p>}
        {truncated && <p className={styles.message} role="status">Se muestran las primeras 200 tareas sin programar.</p>}
      </>}
      initialPreferences={initialPreferences} onPreferencesChange={onPreferencesChange} filterUsers={[...(filterUsers ?? assignableUsers ?? []), ...participantUsers]}
      calendars={calendars} onCalendarVisibilityChange={onCalendarVisibilityChange}
      onSelectSlot={!loading && !error ? selectSlot : undefined} onScheduleWork={scheduleBlock ? scheduleNew : undefined} onBlockChange={scheduleBlock ? scheduleChange : undefined}
      onEventMove={canCreateEvents ? (event, startAt) => save({ event, startAt }) : undefined}
      onEventColor={canCreateEvents ? (event, color) => refreshAfter(() => changeCalendarEventColor(event.id, { color, occurrenceIndex: event.index })) : undefined}
      assignableUsers={assignableUsers} onDrawerCalendarChange={changeCalendar} onDrawerColorChange={changeColor} onDrawerAssignmentChange={changeAssignment}
      onDrawerStatusChange={changeStatus} onDrawerDetailsChange={changeDetails} onDrawerRemoveBlock={removeBlock} onDrawerRemoveAllBlocks={onDrawerRemoveAllBlocks?workId=>refreshAfter(()=>onDrawerRemoveAllBlocks(workId)):undefined} onDrawerChecklistToggle={toggleChecklist} onDrawerChecklistAdd={addChecklist}
      onDrawerChecklistEdit={editChecklist} onDrawerChecklistDelete={deleteChecklist} onDrawerChecklistReorder={reorderChecklist} onDrawerSaveNotes={saveNotes}/>
    <dialog ref={activityDialogRef} className={styles.dialog} aria-labelledby="calendar-activity-title" onClose={() => setActivitySlot(null)}>
      {activitySlot && <>
        <h2 id="calendar-activity-title">Agendar actividad</h2>
        <form onSubmit={event => {
          event.preventDefault();
          const workId = new FormData(event.currentTarget).get("workId");
          if (typeof workId !== "string" || !workId) return;
          activityDialogRef.current?.close();
          setActivitySlot(null);
          void scheduleNew(workId, activitySlot);
        }}>
          <p>Las horas del catálogo determinan la duración. Si no caben en una franja, se reparten en bloques disponibles de la misma tarea.</p>
          <label>Trabajo sin programar<select name="workId" required defaultValue="">
            <option value="" disabled>Seleccionar trabajo</option>
            {unscheduledWorks.map(work => <option key={work.id} value={work.id}>{work.name} · {work.executionPlan?.totalHours?`${work.executionPlan.totalHours} h`:"sin estimación"} · {work.customerName}</option>)}
          </select></label>
          <div className={styles.actions}>
            <button type="button" onClick={() => setActivitySlot(null)}>Cancelar</button>
            <button type="button" onClick={() => {
              setActivitySlot(null);
              openNewEvent(activitySlot);
            }}>Nueva reunión o evento</button>
            <button type="submit">Programar</button>
          </div>
        </form>
      </>}
    </dialog>
    <dialog ref={dialogRef} className={styles.dialog} aria-labelledby="schedule-confirmation-title" onCancel={event => { event.preventDefault(); if (!confirmBusy) setConfirming(null); }}>
      {confirming && <>
        <h2 id="schedule-confirmation-title">Revisar programación</h2>
        <p>Antes de continuar, revisa estas advertencias:</p>
        <ul>{confirming.warnings.map(warning => <li key={warning}>{messages[warning] ?? "Hay una advertencia de programación."}</li>)}</ul>
        {confirmError && <p className={styles.error} role="alert">{confirmError}</p>}
        <div className={styles.actions}>
          <button type="button" disabled={confirmBusy} onClick={() => setConfirming(null)}>Cancelar</button>
          <button type="button" disabled={confirmBusy} onClick={confirmSchedule}>{confirmBusy ? "Guardando…" : "Programar de todas formas"}</button>
        </div>
      </>}
    </dialog>
  </>;
}
