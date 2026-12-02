"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ExternalLink, X } from "lucide-react";
import { getCalendarEventPanel } from "@/lib/calendar-event-panel";
import CalendarColorOptions from "./calendar-color-options";
import styles from "./work-detail-drawer.module.css";

export type CalendarEventRef = { id: string; index?: number };
type Details = Awaited<ReturnType<typeof getCalendarEventPanel>>;
const frequencyLabels = {
  DAILY: ["día", "días"], WEEKLY: ["semana", "semanas"], MONTHLY: ["mes", "meses"], YEARLY: ["año", "años"],
} as const;

function recurrenceLabel(recurrence: NonNullable<Details["recurrence"]>) {
  const [unit, plural] = frequencyLabels[recurrence.frequency];
  return recurrence.interval === 1 ? `Cada ${unit}` : `Cada ${recurrence.interval} ${plural}`;
}

function reminderLabel(minutes: number) {
  if (minutes === 0) return "En el momento";
  if (minutes % 1440 === 0) return `${minutes / 1440} ${minutes === 1440 ? "día" : "días"} antes`;
  if (minutes % 60 === 0) return `${minutes / 60} ${minutes === 60 ? "hora" : "horas"} antes`;
  return `${minutes} ${minutes === 1 ? "minuto" : "minutos"} antes`;
}

export default function CalendarEventDrawer({ event, title, onClose, onColorChange }: {
  event: CalendarEventRef;
  title: string;
  onClose: () => void;
  onColorChange?: (event: CalendarEventRef, color: string | null) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [details, setDetails] = useState<Details | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [colorError, setColorError] = useState(false);
  const { id, index } = event;
  const href = `/trabajos/eventos/${id}`;
  const dateQuery = index === undefined ? "" : `?fecha=${index}`;

  useEffect(() => {
    const panel = dialog.current;
    panel?.showModal();
    return () => panel?.close();
  }, []);

  useEffect(() => {
    let active = true;
    getCalendarEventPanel(id, index).then(result => {
      if (active) setDetails(result);
    }, () => {
      if (active) setLoadError(true);
    });
    return () => { active = false; };
  }, [id, index, loadAttempt]);

  async function changeColor(color: string | null) {
    if (!onColorChange || saving || color === details?.color) return;
    setSaving(true);
    setColorError(false);
    try {
      await onColorChange(event, color);
      setDetails(current => current ? { ...current, color } : current);
    } catch {
      setColorError(true);
    } finally {
      setSaving(false);
    }
  }

  const format = new Intl.DateTimeFormat("es-CO", {
    dateStyle: "medium", ...(!details?.allDay && { timeStyle: "short" }), timeZone: "America/Bogota",
  });
  const calendar = details?.calendar;
  return <dialog ref={dialog} className={styles.drawer} aria-labelledby="calendar-event-drawer-title"
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className={styles.header}>
      <span className={styles.calendar}><span className={styles.calendarDot} style={{ backgroundColor: details?.color ?? calendar?.color ?? "var(--brand)" }} />
        {calendar?.name ?? "Calendario"}
      </span>
      <div className={styles.headerActions}>
        <Link href={href + dateQuery} aria-label="Abrir registro completo" title="Abrir registro completo"><ExternalLink size={18} /></Link>
        <button type="button" aria-label="Cerrar detalle" onClick={onClose}><X size={20} /></button>
      </div>
    </header>
    <div className={styles.content}>
      <h2 id="calendar-event-drawer-title" className={styles.title}>{details?.title ?? title}</h2>
      {loadError ? <div className={styles.section}>
        <p role="alert">No se pudo cargar el evento.</p>
        <button type="button" className="button secondary" onClick={() => { setLoadError(false); setLoadAttempt(attempt => attempt + 1); }}>Reintentar</button>
      </div> : !details ? <p role="status" className={styles.subtitle}>Cargando evento…</p> : <>
        <p className={styles.subtitle}>{details.kind === "MEETING" ? "Reunión" : "Evento general"}{details.recurrence ? " · Recurrente" : ""}</p>
        <section className={styles.section}>
          <h3>Fecha y horario</h3>
          <p className={styles.field}>{details.allDay && <>Todo el día · </>}{format.formatRange(new Date(details.startAt), new Date(Date.parse(details.endAt) - (details.allDay ? 1 : 0)))}</p>
        </section>
        <section className={styles.section}>
          <h3>Color en el calendario</h3>
          <CalendarColorOptions color={details.color} calendarColor={calendar?.color} disabled={saving} onChange={details.canEdit && onColorChange ? color => void changeColor(color) : undefined} />
          {saving && <p role="status" className={styles.hint}>Guardando color…</p>}
          {colorError && <p role="alert">No se pudo guardar el color. Intenta de nuevo.</p>}
        </section>
        {(details.location || details.meetingUrl || details.client) && <section className={styles.section}>
          <h3>Ubicación y cliente</h3>
          <div className={styles.eventDetails}>
            {details.location && <p>{details.location}</p>}
            {details.meetingUrl && <a className="text-link" href={details.meetingUrl} target="_blank" rel="noopener noreferrer">Abrir enlace de la reunión</a>}
            {details.client && <Link className="text-link" href={`/clientes/${details.client.id}`}>{details.client.name}</Link>}
          </div>
        </section>}
        <section className={styles.section}>
          <h3>Participantes</h3>
          {details.participants.length ? <div className={styles.assignees}>{details.participants.map(person =>
            <span key={person.id} className={styles.assignee}><span className={styles.assigneeName}>{person.name}</span></span>)}</div>
            : <p className={styles.hint}>Sin participantes.</p>}
        </section>
        <section className={styles.section}>
          <h3>Recordatorios y repetición</h3>
          <div className={styles.eventDetails}>
            <p>{details.reminders.length ? details.reminders.map(reminderLabel).join(" · ") : "Sin recordatorios"}</p>
            <p>{details.recurrence ? recurrenceLabel(details.recurrence) : "Sin repetición"}</p>
          </div>
        </section>
        {details.description && <section className={styles.section}><h3>Descripción</h3><p className={styles.notes}>{details.description}</p></section>}
        {details.canEdit && <footer className={styles.footer}>
          {index !== undefined && <>
            <Link className="button secondary" href={`${href}/editar${dateQuery}&alcance=futuras`}>Editar desde esta fecha</Link>
            <Link className="button secondary" href={`${href}/editar`}>Editar toda la serie</Link>
          </>}
          <Link className="button primary" href={`${href}/editar${index !== undefined ? dateQuery + "&alcance=individual" : ""}`}>
            {index === undefined ? "Editar evento" : "Editar esta fecha"}
          </Link>
        </footer>}
      </>}
    </div>
  </dialog>;
}
