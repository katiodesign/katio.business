"use client";
import {workDueChip} from "@/lib/work-due-chip";
import {plainTextWorkNote} from "@/lib/work-note-document";
import type {WorkExecutionPlan} from "@/lib/work-execution-plan";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import {Modal} from "./modal";
import { useRouter } from "next/navigation";
import { CalendarDays, CalendarMinus, Check, ChevronDown, Clock3, ExternalLink, RotateCcw, X } from "lucide-react";
import type { NoteSaveStatus } from "@/lib/work-note-save-queue";
import WorkChecklist from "./work-checklist";
import CalendarColorOptions from "./calendar-color-options";
import DatePicker from "./date-picker";
import { WorkNoteEditor, type WorkNoteEditorHandle } from "./work-note-editor";
import { WorkNoteDocumentView } from "./work-note-document";
import { emptyWorkNote, type WorkNoteDocument } from "@/lib/work-note-document";
import { createVersionedNoteSaver } from "@/lib/work-note-versioned-saver";
import styles from "./work-detail-drawer.module.css";

export type WorkAssignee = { id: string; name: string };

export type WorkDrawerData = {
  executionPlan?:WorkExecutionPlan;
  id: string;
  name: string;
  customerName: string;
  code?: string | null;
  calendarId?: string | null;
  calendarName?: string | null;
  calendarColor?: string | null;
  color?: string | null;
  status: string;
  dueAt?: string | null;
  completedAt?: string | null;
  completedBy?: string | null;
  blocks: { id: string; startAt: string; endAt: string; allDay?: boolean }[];
  assignees?: WorkAssignee[];
  documents?: { id: string; title: string; description?: string | null; status?: string | null; href: string }[];
  checklist?: { id: string; text: string; completed: boolean }[];
  notes?: string | null;
  noteDocument?: WorkNoteDocument | null;
  /** Exact server value, required for optimistic concurrency control. */
  noteSnapshot?: string;
};

export type WorkDetailDrawerProps = {
  work: WorkDrawerData | null;
  onClose: () => void;
  assignableUsers?: WorkAssignee[];
  onRemoveBlock?: (blockId: string) => Promise<void>;
  moveGroup?: boolean;
  onMoveGroupChange?: (enabled: boolean) => void;
  onRemoveAllBlocks?: (workId: string) => Promise<void>;
  onWorkDetailsChange?: (name: string, dueDay: string) => Promise<void>;
  assignableCalendars?: { id: string; name: string }[];
  onCalendarChange?: (calendarId: string) => Promise<void>;
  onColorChange?: (color: string | null) => Promise<void>;
  onAssignmentChange?: (userId: string, assigned: boolean) => Promise<void>;
  onStatusChange?: (status: "PENDING" | "IN_PROGRESS" | "FINISHED" | "REOPEN") => void | Promise<void>;
  onChecklistToggle?: (id: string, completed: boolean) => void | Promise<void>;
  onChecklistAdd?: (text: string) => Promise<void>;
  onChecklistEdit?: (id: string, text: string) => Promise<void>;
  onChecklistDelete?: (id: string) => Promise<void>;
  onChecklistReorder?: (ids: string[]) => Promise<void>;
  onSaveNotes?: (workId: string, document: WorkNoteDocument, expectedValue: string) => Promise<{ snapshot: string }>;
};
export type WorkDetailDrawerHandle = { flushNotes: () => Promise<void> };

function DrawerNotesEditor({ workId, initial, initialSnapshot, onSave, editorRef, onSaveStatus }: { workId: string; initial: WorkNoteDocument | null; initialSnapshot: string; onSave: (id: string, document: WorkNoteDocument, expectedValue: string) => Promise<{ snapshot: string }>; editorRef: React.Ref<WorkNoteEditorHandle>; onSaveStatus: (status: NoteSaveStatus) => void }) {
  const [writer] = useState(() => createVersionedNoteSaver(initialSnapshot, (document, expectedValue) => onSave(workId, document, expectedValue)));
  return <WorkNoteEditor ref={editorRef} initial={initial ?? emptyWorkNote()} onSaveStatus={onSaveStatus} onSave={async document => { await writer.save(document); }}/>;
}

const statusLabels: Record<string, string> = {
  PENDING: "Sin iniciar", IN_PROGRESS: "En curso", FINISHED: "Completado",
  SENT_TO_CLIENT: "Enviado al cliente", IN_CORRECTION: "En corrección", APPROVED: "Aprobado",
};
const formatHours = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 });
function DrawerCalendarFields({ work, assignableCalendars = [], assignableUsers = [], onCalendarChange, onColorChange, onAssignmentChange, documents }: Pick<WorkDetailDrawerProps, "assignableCalendars" | "assignableUsers" | "onCalendarChange" | "onColorChange" | "onAssignmentChange"> & { work: WorkDrawerData; documents?: ReactNode }) {
  const [pendingField, setPendingField] = useState<"calendar" | "color" | "assignment" | null>(null);
  const [errorField, setErrorField] = useState<"calendar" | "color" | "assignment" | null>(null);
  const inFlight = useRef(false);
  const assignees = work.assignees ?? [];
  const assignedIds = new Set(assignees.map(person => person.id));
  const options = assignableUsers.filter(person => !assignedIds.has(person.id));
  const selectedCalendar = assignableCalendars.find(calendar => calendar.id === work.calendarId);
  async function save(field: "calendar" | "color" | "assignment", change: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setPendingField(field);
    setErrorField(null);
    try { await change(); }
    catch { setErrorField(field); }
    finally { inFlight.current = false; setPendingField(null); }
  }

  return <>
    <section className={styles.section}>
      <h3>Responsables</h3>
      <div className={styles.assignees}>
        {assignees.length ? assignees.map(person => <span className={styles.assignee} key={person.id}>
          <span className={styles.avatar} aria-hidden="true">{person.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase()).join("")}</span>
          <span className={styles.assigneeName}>{person.name}</span>
          {onAssignmentChange && <button type="button" className={styles.removeAssignee} aria-label={`Quitar a ${person.name}`} disabled={pendingField !== null}
            onClick={() => void save("assignment", () => onAssignmentChange(person.id, false))}><X size={14}/></button>}
        </span>) : <span className={styles.hint}>Sin responsables asignados.</span>}
      </div>
      {onAssignmentChange && options.length > 0 && <div className={styles.addAssignee}>
        <select aria-label="Seleccionar responsable" value="" onChange={event => {
          const userId = event.target.value;
          if (userId) void save("assignment", () => onAssignmentChange(userId, true));
        }} disabled={pendingField !== null}>
          <option value="">Seleccionar responsable</option>
          {options.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
        </select>
      </div>}
      {pendingField === "assignment" && <p role="status" className={styles.hint}>Guardando responsables.</p>}
      {errorField === "assignment" && <p role="alert">No se pudieron actualizar los responsables. Inténtalo nuevamente.</p>}
    </section>
    <details className={styles.moreDetails}>
      <summary><span>{documents ? "Calendario y documentos" : "Calendario y color"}</span><ChevronDown size={18} aria-hidden="true"/></summary>
      <div>
        {onCalendarChange && assignableCalendars.length > 0 && <section className={styles.section}>
          <label>Calendario<select value={selectedCalendar?.id ?? ""} disabled={pendingField !== null}
            onChange={event => {
              const calendarId = event.target.value;
              void save("calendar", () => onCalendarChange(calendarId));
            }}>
            {!selectedCalendar && <option value="" disabled>{work.calendarName || "Seleccionar calendario"}</option>}
            {assignableCalendars.map(calendar => <option key={calendar.id} value={calendar.id}>{calendar.name}</option>)}
          </select></label>
          {pendingField === "calendar" && <p role="status" className={styles.hint}>Guardando calendario.</p>}
          {errorField === "calendar" && <p role="alert">No se pudo cambiar el calendario. Inténtalo nuevamente.</p>}
        </section>}
        <section className={styles.section}>
          <h3>Color en el calendario</h3>
          <CalendarColorOptions color={work.color} calendarColor={work.calendarColor} disabled={pendingField !== null}
            onChange={onColorChange ? color => void save("color", () => onColorChange(color)) : undefined} />
          {pendingField === "color" && <p role="status" className={styles.hint}>Guardando color.</p>}
          {errorField === "color" && <p role="alert">No se pudo guardar el color. Inténtalo nuevamente.</p>}
        </section>
        {documents}
      </div>
    </details>
  </>;
}

const fmtDate = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Fecha no disponible" : new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", day: "numeric", month: "short", year: "numeric" }).format(date);
};
const fmtTime = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Hora no disponible" : new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", hour: "numeric", minute: "2-digit" }).format(date);
};

/** Presentational drawer. The caller supplies real data and handles persistence. */

function EditDrawerDetails({work, onSave}: {work: WorkDrawerData; onSave: (name: string, dueDay: string) => Promise<void>}) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dueDay = work.dueAt ? new Date(Date.parse(work.dueAt) - 18000000).toISOString().slice(0, 10) : "";
  return <><button type="button" className="button secondary" onClick={() => setEditing(true)}>Editar tarea</button><Modal open={editing} onClose={()=>setEditing(false)} title="Editar tarea"><form className={styles.editDetails} action={async form => {
    setBusy(true);
    setError("");
    try {
      await onSave(String(form.get("name") ?? ""), String(form.get("dueDay") ?? ""));
      setEditing(false);
    } catch {
      setError("No se pudieron guardar los cambios.");
    } finally {
      setBusy(false);
    }
  }}>
    <label>Nombre del trabajo<input name="name" required minLength={2} maxLength={180} defaultValue={work.name}/></label>
    <label>Fecha de vencimiento<DatePicker name="dueDay" defaultValue={dueDay} disabled={busy}/></label>
    {error && <p role="alert">{error}</p>}
    <div className="form-actions">
      <button type="button" className="button secondary" disabled={busy} onClick={() => {setEditing(false); setError("");}}>Cancelar</button>
      <button type="submit" className="button primary" disabled={busy}>{busy ? "Guardando" : "Guardar cambios"}</button>
    </div>
  </form></Modal></>;
}


function ScheduledBlock({block, onRemove}: {block: WorkDrawerData["blocks"][number]; onRemove?: (blockId: string) => Promise<void>}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const startDate = fmtDate(block.startAt);
  const endInstant = new Date(block.endAt);
  const endDate = fmtDate(block.allDay && Number.isFinite(+endInstant) ? new Date(+endInstant - 1).toISOString() : block.endAt);
  const start = fmtTime(block.startAt);
  const end = fmtTime(block.endAt);
  const sameDay = startDate === endDate;

  return <li className={styles.scheduledBlock}>
    <div className={styles.blockSummary}>
      <CalendarDays size={17} className={styles.blockIcon} aria-hidden="true"/>
      <div className={styles.blockSchedule}>
        <div>
          <span className={styles.blockDate}>{startDate}</span>
          <span className={styles.blockTime}>{block.allDay ? "Todo el día" : <><time dateTime={block.startAt}>{start}</time>{sameDay && <> – <time dateTime={block.endAt}>{end}</time></>}</>}</span>
        </div>
        {!sameDay && <div>
          <span className={styles.blockDate}>Hasta {endDate}</span>
          {!block.allDay && <time className={styles.blockTime} dateTime={block.endAt}>{end}</time>}
        </div>}
      </div>
      {onRemove && <button type="button" className={styles.removeBlock} aria-label={`Quitar bloque del ${startDate}${block.allDay ? "" : ` a las ${start}`}`}
        title="Quitar bloque del calendario" aria-expanded={confirming} disabled={busy} onClick={() => {
          setError(false);
          setConfirming(open => !open);
        }}><CalendarMinus size={17} aria-hidden="true" /></button>}
    </div>
    {onRemove && confirming && <div className={styles.blockConfirmation}>
      <p>¿Eliminar este bloque del calendario?</p>
      <div className={styles.blockActions}>
        <button type="button" className="button secondary" disabled={busy} onClick={() => { setConfirming(false); setError(false); }}>Cancelar</button>
        <button type="button" className="button secondary" disabled={busy} onClick={async () => {
          setBusy(true);
          setError(false);
          try { await onRemove(block.id); } catch { setError(true); } finally { setBusy(false); }
        }}>{busy ? "Eliminando…" : "Eliminar"}</button>
      </div>
      {error && <p role="alert">No se pudo quitar el bloque.</p>}
    </div>}
  </li>;
}

const WorkDetailDrawer = forwardRef<WorkDetailDrawerHandle, WorkDetailDrawerProps>(function WorkDetailDrawer({ work, onClose, onRemoveBlock, onRemoveAllBlocks, moveGroup = true, onMoveGroupChange, onWorkDetailsChange, assignableCalendars, assignableUsers, onCalendarChange, onColorChange, onAssignmentChange, onStatusChange, onChecklistToggle, onChecklistAdd, onChecklistEdit, onChecklistDelete, onChecklistReorder, onSaveNotes }, ref) {
  const router = useRouter();
  const [dueNow,setDueNow]=useState(()=>new Date());
  useEffect(()=>{const timer=setInterval(()=>setDueNow(new Date()),60000);return()=>clearInterval(timer)},[]);
  const dueChip=workDueChip(work?.dueAt??null,dueNow);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (contentRef.current) contentRef.current.scrollTop = 0; }, [work?.id]);
  const noteEditorRef = useRef<WorkNoteEditorHandle>(null);
  const [closing, setClosing] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [noteSave, setNoteSave] = useState<{ workId: string; status: NoteSaveStatus } | null>(null);
  const statusInFlight = useRef(false);
  const [statusPendingId, setStatusPendingId] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<{ workId: string; message: string } | null>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (work && !dialog.open) dialog.showModal();
    if (!work && dialog.open) dialog.close();
  }, [work]);

  const checklist = work?.checklist ?? [];
  // A plain-text legacy note must not be replaced by a new empty structured document.
  const canEditNotes = !!onSaveNotes && work?.noteDocument !== undefined && typeof work.noteSnapshot === "string" && (work.noteDocument !== null || work.noteSnapshot === "");
  const noteStatus = noteSave && noteSave.workId === work?.id ? noteSave.status : "saved";
  const noteMessage = {
    saved: null,
    saving: "Guardando notas.",
    unsaved: "Cambios en notas pendientes",
    error: "No se pudieron guardar las notas",
  }[noteStatus];
  async function flushNotes() {
    if (closing) return false;
    setClosing(true);
    setNoteError(null);
    try { await noteEditorRef.current?.flush(); return true; }
    catch { setNoteError("No se pudieron guardar las notas. Inténtalo de nuevo antes de salir."); return false; }
    finally { setClosing(false); }
  }
  async function closeDrawer() { if (await flushNotes()) { setNoteSave(null); onClose(); } }
  useImperativeHandle(ref, () => ({ flushNotes: async () => { if (!(await flushNotes())) throw new Error("No se pudieron guardar las notas."); } }));
  function followLink(event: MouseEvent<HTMLAnchorElement>, href: string) {
    if (!canEditNotes || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    void flushNotes().then(saved => { if (saved) router.push(href); });
  }
  async function changeStatus(workId: string, status: "PENDING" | "IN_PROGRESS" | "FINISHED" | "REOPEN") {
    if (!onStatusChange || statusInFlight.current) return;
    statusInFlight.current = true;
    setStatusPendingId(workId);
    setStatusError(null);
    try { await onStatusChange(status); }
    catch { setStatusError({ workId, message: "No se pudo guardar el estado. Inténtalo nuevamente." }); }
    finally { statusInFlight.current = false; setStatusPendingId(null); }
  }
  const isFinished = work?.status === "FINISHED";
  const timedBlocks = work?.blocks.filter(block => !block.allDay) ?? [];
  const scheduledHours = timedBlocks.reduce((total, block) => total + Date.parse(block.endAt) - Date.parse(block.startAt), 0) / 3_600_000;
  const estimate = work?.executionPlan;
  const fullRecord = work ? `/trabajos/${encodeURIComponent(work.id)}` : "";
  const savingStatus = statusPendingId === work?.id;

  return <dialog ref={dialogRef} className={`${styles.drawer} ${styles.workDrawer}`} aria-labelledby="work-drawer-title"
    onCancel={event => { event.preventDefault(); void closeDrawer(); }}>
    {work && <>
      <header className={styles.workHeader}>
        <span className={styles.calendar}><span className={styles.calendarDot} style={{ backgroundColor: work.calendarColor || "var(--brand)" }}/>{work.calendarName || "Trabajos puntuales"}</span>
        <div className={styles.headerActions}>
          <Link href={fullRecord} aria-label="Abrir registro completo" title="Abrir registro completo" onClick={event => followLink(event, fullRecord)}><ExternalLink size={18}/></Link>
          <button type="button" onClick={() => void closeDrawer()} disabled={closing} aria-label="Cerrar detalle" title="Cerrar detalle"><X size={20}/></button>
        </div>
      </header>

      <div ref={contentRef} className={styles.taskContent}>
        <div className={styles.taskHeading}>
          <div>
            <h2 id="work-drawer-title" className={styles.title}>{work.name}</h2>
            <p className={styles.subtitle}>{work.customerName}{work.code ? ` · ${work.code}` : ""}</p>
          </div>
          {onWorkDetailsChange && <EditDrawerDetails key={work.id} work={work} onSave={onWorkDetailsChange}/>}
        </div>
        <div className={styles.taskMeta}>
          {onStatusChange && !isFinished ? <label className={styles.stateField}>
            <span className="sr-only">Estado de la tarea</span>
            <select value={work.status} disabled={savingStatus} onChange={event => {
              const status = event.target.value;
              if (status === "PENDING" || status === "IN_PROGRESS") void changeStatus(work.id, status);
            }}>
              {!["PENDING", "IN_PROGRESS"].includes(work.status) && <option value={work.status} disabled>{statusLabels[work.status] || work.status}</option>}
              <option value="PENDING">Sin iniciar</option>
              <option value="IN_PROGRESS">En curso</option>
            </select>
          </label> : <span className={`${styles.stateTag} ${isFinished ? styles.finishedTag : ""}`}>{isFinished && <Check size={14} aria-hidden="true"/>}{statusLabels[work.status] || work.status}</span>}
          <span className={`${styles.dueChip} ${styles[dueChip.tone]}`} title={work.dueAt ? fmtDate(work.dueAt) : undefined}>
            <CalendarDays size={14} aria-hidden="true"/>{dueChip.label}
          </span>
        </div>
        {isFinished && (work.completedAt || work.completedBy) && <p className={styles.hint}>Completada{work.completedAt ? ` el ${fmtDate(work.completedAt)}` : ""}{work.completedBy ? ` por ${work.completedBy}` : ""}.</p>}

        <section className={styles.section}>
          <h3>Fecha y horario de ejecución</h3>
          {(estimate || work.blocks.length > 0) && <dl className={styles.scheduleFacts}>
            {estimate && <div><dt>Tiempo estimado{estimate.isBundle ? " del combo" : ""}</dt><dd><Clock3 size={15} aria-hidden="true"/>
              {estimate.totalHours !== null ? `${formatHours.format(Number(estimate.totalHours))} h` : "Por definir"}</dd></div>}
            {work.blocks.length > 0 && <div><dt>Tiempo en calendario</dt><dd>
              {timedBlocks.length > 0 && `${formatHours.format(scheduledHours)} h · `}{work.blocks.length} {work.blocks.length === 1 ? "bloque" : "bloques"}
            </dd></div>}
          </dl>}
          {work.blocks.length > 0 ? <ul className={styles.blockList} aria-label="Bloques programados">
            {work.blocks.map(block => <ScheduledBlock key={block.id} block={block} onRemove={onRemoveBlock}/>)}
          </ul> : <p className={styles.emptySchedule}><CalendarDays size={17} aria-hidden="true"/>Sin programar</p>}
          {work.blocks.length > 0 && (onRemoveAllBlocks || (onMoveGroupChange && timedBlocks.length > 0)) && <div className={styles.scheduleActions}>
            {onMoveGroupChange && timedBlocks.length > 0 && <div className={styles.groupMove}>
              <button type="button" className="button secondary" aria-pressed={moveGroup} aria-describedby="work-group-hint"
                onClick={() => onMoveGroupChange(!moveGroup)}>
                {moveGroup && <Check size={16} aria-hidden="true"/>} Mover grupo
              </button>
              <p className={styles.hint} id="work-group-hint">{moveGroup ? "Los bloques se reajustan a los espacios libres." : "Se mueve solo el bloque seleccionado."}</p>
            </div>}
            {onRemoveAllBlocks && <RemoveAllBlocks key={work.id} onRemove={() => onRemoveAllBlocks(work.id)}/>}
          </div>}
        </section>

        <DrawerCalendarFields key={work.id} work={work} assignableCalendars={assignableCalendars} assignableUsers={assignableUsers}
          onCalendarChange={onCalendarChange} onColorChange={onColorChange} onAssignmentChange={onAssignmentChange}
          documents={!!work.documents?.length && <section className={styles.section}>
            <h3>Documentos vinculados</h3>
            <div className={styles.documents}>{work.documents.map(document => <Link href={document.href} className={styles.document}
              key={document.id} onClick={event => followLink(event, document.href)}>
              <span><strong>{document.title}</strong>{document.description && <small>{document.description}</small>}</span>
              {document.status && <span className={styles.documentStatus}>{document.status}</span>}
              <ExternalLink size={16} aria-hidden="true"/>
            </Link>)}</div>
          </section>}/>

        <section className={styles.section}><WorkChecklist items={checklist} onAdd={onChecklistAdd} onEdit={onChecklistEdit}
          onDelete={onChecklistDelete} onReorder={onChecklistReorder} onToggle={onChecklistToggle ? async (id, completed) => {
            await onChecklistToggle(id, completed);
          } : undefined}/></section>

        <section className={styles.section}>
          <h3>Notas</h3>
          {canEditNotes && typeof work.noteSnapshot === "string" ? <DrawerNotesEditor key={work.id} workId={work.id}
            initial={work.noteDocument ?? plainTextWorkNote(work.notes || "")} initialSnapshot={work.noteSnapshot}
            onSave={onSaveNotes} editorRef={noteEditorRef} onSaveStatus={status => {
              setNoteSave({ workId: work.id, status });
              if (status === "saved") setNoteError(null);
            }}/> : work.noteDocument ? <WorkNoteDocumentView document={work.noteDocument}/> : <p className={styles.notes}>{work.notes || "Sin notas."}</p>}
        </section>
      </div>

      {(onStatusChange || (canEditNotes && (noteMessage || noteError))) && <footer className={styles.workFooter}>
        <div className={styles.noteSave}>
          {savingStatus && <span role="status">Guardando estado…</span>}
          {statusError?.workId === work.id && <p role="alert" className="error">{statusError.message}</p>}
          {canEditNotes && noteMessage && <span role="status">{noteMessage}</span>}
          {noteError && <p role="alert" className="error">{noteError}</p>}
          {(noteStatus === "error" || noteError) && <button type="button" className="text-link" disabled={closing} onClick={() => void flushNotes()}>Reintentar</button>}
        </div>
        {onStatusChange && <button type="button" className={isFinished ? "button secondary" : "button primary"}
          disabled={savingStatus || closing} onClick={async () => {
            if (await flushNotes()) await changeStatus(work.id, isFinished ? "REOPEN" : "FINISHED");
          }}>
          {isFinished ? <RotateCcw size={16} aria-hidden="true"/> : <Check size={17} aria-hidden="true"/>}
          {isFinished ? "Reabrir tarea" : "Marcar como completado"}
        </button>}
      </footer>}
    </>}
  </dialog>;
});

export default WorkDetailDrawer;

function RemoveAllBlocks({onRemove}:{onRemove:()=>Promise<void>}){
 const [confirming,setConfirming]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 return <div className={styles.removeAll}>{confirming?<div className={styles.blockConfirmation}><p>¿Eliminar todos los bloques de esta tarea del calendario?</p><p className={styles.hint}>La tarea quedará sin programar. Se conservan sus notas, lista y pagos.</p><div className={styles.blockActions}><button type="button" className="button secondary" disabled={busy} onClick={()=>setConfirming(false)}>Cancelar</button><button type="button" className="button secondary" disabled={busy} onClick={async()=>{setBusy(true);setError("");try{await onRemove();setConfirming(false)}catch{setError("No se pudieron eliminar los bloques. Inténtalo de nuevo.")}finally{setBusy(false)}}}>{busy?"Eliminando…":"Eliminar todos"}</button></div></div>:<button type="button" className={`text-link ${styles.removeAllLink}`} onClick={()=>setConfirming(true)}>Quitar todos los bloques</button>}{error&&<p className="error" role="alert">{error}</p>}</div>;
}
