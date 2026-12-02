"use client";

import AvailabilityTimeInput from "./availability-time-input";
import { useState, useTransition } from "react";
import { availabilitySchema, type Availability } from "@/lib/work-availability";
import { saveWorkAvailability } from "@/lib/work-availability-actions";
import { vacationExceptions } from "@/lib/work-availability-vacations";
import styles from "./work-availability-editor.module.css";

const days = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const weekOrder = [1, 2, 3, 4, 5, 6, 0];
type Day = Availability["weekly"][number];
type Exception = Availability["exceptions"][number];

export default function WorkAvailabilityEditor({ initial }: { initial: Availability }) {
  const [value, setValue] = useState(initial);
  const [timeFormat,setTimeFormat]=useState<"12"|"24">("24");
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean } | null>(null);
  const [vacationStart, setVacationStart] = useState("");
  const [vacationEnd, setVacationEnd] = useState("");
  const [pending, startTransition] = useTransition();

  function updateDay(index: number, next: Day) {
    setValue(current => {
      const weekly = [...current.weekly] as Availability["weekly"];
      weekly[index] = next;
      return { ...current, weekly };
    });
  }
  function updateException(index: number, next: Exception) {
    setValue(current => ({ ...current, exceptions: current.exceptions.map((item, i) => i === index ? next : item) }));
  }
  function addVacations() {
    try {
      const added = vacationExceptions(vacationStart, vacationEnd, value.exceptions);
      setValue(current => ({ ...current, exceptions: [...current.exceptions, ...added] }));
      setFeedback({ text: `${added.length} días de vacaciones añadidos. Guarda los cambios para aplicarlos.` });
    } catch (error) {
      const text = error instanceof Error && error.message.startsWith("El período")
        ? error.message
        : "Revisa las fechas del período y las excepciones existentes.";
      setFeedback({ text, error: true });
    }
  }
  function submit() {
    const parsed = availabilitySchema.safeParse(value);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const [section, index] = issue?.path ?? [];
      const place = typeof index === "number" ? section === "weekly" ? days[index] : `Excepción ${index + 1}` : "";
      const message = issue && issue.code !== "invalid_format" ? issue.message : "Revisa las fechas y las horas.";
      setFeedback({ text: place ? `${place} · ${message}` : message, error: true });
      return;
    }
    setFeedback(null);
    startTransition(async () => {
      try {
        await saveWorkAvailability(parsed.data);
        setFeedback({ text: "Disponibilidad guardada." });
      } catch { setFeedback({ text: "No se pudo guardar la disponibilidad. Intenta de nuevo.", error: true }); }
    });
  }
  return <form className={styles.editor} onSubmit={event => { event.preventDefault(); submit(); }}>
    <fieldset className={styles.fields} disabled={pending}>
      <section className={`card section-card ${styles.card}`}>
        <div className={styles.sectionHeading}><h2>Horario semanal</h2><label className={styles.formatToggle}><span>24 h</span><input type="checkbox" role="switch" aria-label="Usar formato de 12 horas" checked={timeFormat==="12"} onChange={event=>setTimeFormat(event.target.checked?"12":"24")}/><span>12 h</span></label></div>
        <p className="muted">Hora de Bogotá, formato de {timeFormat} horas. Agrega varias franjas para dejar pausas entre ellas.</p>
        <div className={styles.week}>{weekOrder.map(index => <DayEditor format={timeFormat} key={days[index]} title={days[index]} value={value.weekly[index]} onChange={next => updateDay(index, next)} />)}</div>
      </section>
      <section className={`card section-card ${styles.card}`}>
        <h2>Vacaciones, festivos y excepciones</h2>
        <p className="muted">Una excepción reemplaza el horario semanal para esa fecha.</p>
        <fieldset className={styles.exception}>
          <legend>Agregar período de vacaciones</legend>
          <div className={styles.grid}>
            <label>Desde <input type="date" value={vacationStart} onChange={event => setVacationStart(event.target.value)} /></label>
            <label>Hasta <input type="date" value={vacationEnd} onChange={event => setVacationEnd(event.target.value)} /></label>
            <button className="button secondary" type="button" onClick={addVacations}>Agregar vacaciones</button>
          </div>
        </fieldset>
        {value.exceptions.map((item, index) => <fieldset key={index} className={styles.exception}>
          <legend>Excepción {index + 1}</legend>
          <div className={styles.grid}>
            <label>Fecha <input type="date" value={item.date} onChange={event => updateException(index, { ...item, date: event.target.value })} /></label>
            <label>Motivo <input value={item.label} maxLength={120} onChange={event => updateException(index, { ...item, label: event.target.value })} /></label>
          </div>
          <DayEditor format={timeFormat} title="Horario de esta fecha" value={item} onChange={next => updateException(index, { ...item, ...next })} />
          <button className="button secondary" type="button" onClick={() => setValue(current => ({ ...current, exceptions: current.exceptions.filter((_, i) => i !== index) }))}>Quitar excepción</button>
        </fieldset>)}
        <button className="button secondary" type="button" onClick={() => setValue(current => ({ ...current, exceptions: [...current.exceptions, { date: "", label: "", enabled: false, intervals: [] }] }))}>Agregar excepción</button>
      </section>
    </fieldset>
    <div className={styles.footer}>
      {feedback && <p className={feedback.error ? "error" : "muted"} role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
      <button className="button primary" type="submit" disabled={pending}>{pending ? "Guardando…" : "Guardar disponibilidad"}</button>
    </div>
  </form>;
}

function DayEditor({ title, value, onChange, format }: { format:"12"|"24"; title: string; value: Day; onChange: (value: Day) => void }) {
  return <fieldset className={styles.day}>
    <legend>{title}</legend>
    <label className={styles.toggle}><input type="checkbox" checked={value.enabled} onChange={event => onChange(event.target.checked ? { enabled: true, intervals: [{ start: "08:00", end: "17:00" }] } : { enabled: false, intervals: [] })} /> Disponible</label>
    {value.enabled && value.intervals.map((slot, index) => <div key={index} className={styles.grid}>
      <div className={styles.timeLabel}><span>Inicio</span><AvailabilityTimeInput label={`${title}, inicio de franja ${index+1}`} format={format} value={slot.start} onChange={time=>onChange({...value,intervals:value.intervals.map((item,i)=>i===index?{...item,start:time}:item)})}/></div>
      <div className={styles.timeLabel}><span>Fin</span><AvailabilityTimeInput label={`${title}, fin de franja ${index+1}`} format={format} allowEndOfDay value={slot.end} onChange={time=>onChange({...value,intervals:value.intervals.map((item,i)=>i===index?{...item,end:time}:item)})}/></div>
      {value.intervals.length > 1 && <button className="button secondary" type="button" onClick={() => onChange({ ...value, intervals: value.intervals.filter((_, i) => i !== index) })}>Quitar franja</button>}
    </div>)}
    {value.enabled && value.intervals.length < 24 && <button className="button secondary" type="button" onClick={() => onChange({ ...value, intervals: [...value.intervals, { start: "", end: "" }] })}>Agregar franja</button>}
  </fieldset>;
}
