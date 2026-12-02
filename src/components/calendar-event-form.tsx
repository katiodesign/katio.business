"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { AlertTriangle } from "lucide-react";
import { bogotaAllDayRange, bogotaLocalInstant, calendarEventInputSchema, type CalendarEventInput } from "@/lib/calendar-event-input";
import type { ScheduleWarning } from "@/lib/work-schedule-warnings";
import DatePicker from "./date-picker";
import { Modal } from "./modal";
import styles from "./calendar-event-form.module.css";

type Option = { id: string; name: string };
type CalendarOption = Option & { systemKey?: string | null; color?: string };
export type CalendarEventFormProps = {
  calendars: CalendarOption[];
  clients: Option[];
  users: Option[];
  initialDate: string;
  initial?: CalendarEventInput;
  initialSlot?: {startAt: string; endAt: string};
  singleOccurrence?: boolean;
  canSelectClient?: boolean;
  /** El integrador valida permisos y vuelve a validar el contenido en servidor. */
  onSave: (event: CalendarEventInput, confirmed?: boolean) => Promise<{ saved: boolean; warnings: ScheduleWarning[] }>;
  onCancel: () => void;
};

const reminders = [[0, "En el momento"], [5, "5 minutos antes"], [15, "15 minutos antes"], [30, "30 minutos antes"], [60, "1 hora antes"], [1440, "1 día antes"], [4320, "3 días antes"], [10080, "7 días antes"]] as const;
const warningLabels: Record<ScheduleWarning, string> = {
  NO_AVAILABILITY: "Aún no has configurado tu disponibilidad laboral.",
  OUTSIDE_AVAILABILITY: "Hay horarios fuera de tu disponibilidad laboral.",
  OVERLAP: "Hay horarios que coinciden con otra actividad.",
  AFTER_DUE_DATE: "La actividad termina después de la fecha de vencimiento.",
};
const local = (value: string, adjustment = 0) => new Date(Date.parse(value) - 18_000_000 + adjustment).toISOString().slice(0, 16);

export default function CalendarEventForm({ calendars, clients, users, initialDate, initial, initialSlot, singleOccurrence, canSelectClient = true, onSave, onCancel }: CalendarEventFormProps) {
  const router = useRouter();
  const timing = initial ?? initialSlot;
  const start = timing ? local(timing.startAt) : null;
  const end = timing ? local(timing.endAt, initial?.allDay ? -1 : 0) : null;
  const [startDay, setStartDay] = useState(start?.slice(0, 10) ?? initialDate);
  const [endDay, setEndDay] = useState(end?.slice(0, 10) ?? initialDate);
  const [allDay, setAllDay] = useState(initial?.allDay ?? false);
  const [recurring, setRecurring] = useState(!singleOccurrence && !!initial?.recurrence);
  const [useColor, setUseColor] = useState(!!initial?.color);
  const [customColor, setCustomColor] = useState(initial?.color ?? null);
  const customId = useRef(100);
  const [custom, setCustom] = useState(() => {
    const values = initial?.reminderMinutes.filter(value => !reminders.some(([preset]) => preset === value)) ?? [];
    return (values.length ? values : [""]).map((value, id) => ({ id, value }));
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState<{ input: CalendarEventInput; warnings: ScheduleWarning[] } | null>(null);
  const saving = useRef(false);
  const calendarChanged = useRef(false);
  const defaultCalendar = (kind: CalendarEventInput["kind"]) =>
    calendars.find(calendar => calendar.systemKey === (kind === "MEETING" ? "meetings" : "general-events"))?.id ?? calendars[0]?.id ?? "";
  const [calendarId, setCalendarId] = useState(() => initial?.calendarId ?? defaultCalendar("MEETING"));
  const selectedColor = customColor ?? calendars.find(calendar => calendar.id === calendarId)?.color ?? "#7956d8";

  async function save(input: CalendarEventInput, confirmed = false) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError("");
    let navigating = false;
    try {
      const result = await onSave(input, confirmed);
      if (result.saved) {
        router.push("/trabajos");
        navigating = true;
      } else setConfirmation({ input, warnings: result.warnings });
    } catch {
      setConfirmation(null);
      setError("No se pudo guardar el evento. Revisa los datos o vuelve a intentarlo.");
    } finally {
      if (!navigating) {
        saving.current = false;
        setBusy(false);
      }
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current) return;
    const formData = new FormData(event.currentTarget);
    setError("");
    try {
      const startDate = String(formData.get("startDate") || ""), endDate = String(formData.get("endDate") || "");
      const range = allDay ? bogotaAllDayRange(startDate, endDate) : {
        startAt: bogotaLocalInstant(`${startDate}T${String(formData.get("startTime") || "")}`),
        endAt: bogotaLocalInstant(`${endDate}T${String(formData.get("endTime") || "")}`),
      };
      const until = String(formData.get("until") || "");
      const reminderMinutes = [...new Set([...formData.getAll("reminderMinutes").map(Number),
        ...custom.filter(item => String(item.value).trim() !== "").map(item => Number(item.value))])];
      const participantIds = formData.getAll("participantIds");
      if (reminderMinutes.length && !participantIds.length && (!initial || initial.participantIds.length || reminderMinutes.some(value => !initial.reminderMinutes.includes(value)))) {
        throw new Error("Selecciona al menos un participante para enviar los recordatorios.");
      }
      const result = calendarEventInputSchema.safeParse({
        kind: formData.get("kind"), title: formData.get("title"), description: formData.get("description") || "",
        calendarId: formData.get("calendarId"), ...range, allDay,
        clientId: formData.get("clientId") || null, participantIds,
        location: formData.get("location") || null, meetingUrl: formData.get("meetingUrl") || null,
        color: useColor ? selectedColor : null, reminderMinutes,
        recurrence: recurring ? { frequency: formData.get("frequency"), interval: Number(formData.get("interval")), until: until ? bogotaLocalInstant(`${until}T23:59`) : null } : null,
      });
      if (!result.success) {
        const issue = result.error.issues[0];
        const messages: Record<string, string> = {
          title: "Escribe un nombre que tenga entre 2 y 180 caracteres.",
          calendarId: "Selecciona un calendario.",
          reminderMinutes: "Selecciona hasta 20 recordatorios entre 0 y 525600 minutos.",
          participantIds: "Selecciona hasta 100 participantes.",
        };
        throw new Error(messages[String(issue?.path[0])] ?? issue?.message ?? "Revisa los datos del evento.");
      }
      await save(result.data);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo guardar el evento. Inténtalo de nuevo.");
    }
  }

  return <>
    <form className={styles.form} onSubmit={submit}>
      <fieldset className={styles.formFields} disabled={busy}>
        <div className={styles.columns}>
          <div className={styles.column}>
            <section className={styles.card}>
              <h2>Datos del evento</h2>
              <div className={styles.grid}>
                <label className={styles.full}>Nombre<input name="title" defaultValue={initial?.title} minLength={2} maxLength={180} required /></label>
                <label>Tipo<select name="kind" defaultValue={initial?.kind ?? "MEETING"} onChange={event => {
                  if (!initial && !calendarChanged.current) setCalendarId(defaultCalendar(event.target.value === "MEETING" ? "MEETING" : "GENERAL"));
                }}><option value="MEETING">Reunión</option><option value="GENERAL">Evento general</option></select></label>
                <label>Calendario<select name="calendarId" required value={calendarId} onChange={event => {
                  calendarChanged.current = true;
                  setCalendarId(event.target.value);
                }}><option value="" disabled>Selecciona un calendario</option>{calendars.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}</select></label>
                <label className={styles.full}>Descripción<textarea name="description" defaultValue={initial?.description} maxLength={5000} rows={3}/></label>
                {canSelectClient && <label>Cliente (opcional)<select name="clientId" defaultValue={initial?.clientId ?? ""}><option value="">Sin cliente</option>{clients.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}</select></label>}
                <label>Ubicación<input name="location" defaultValue={initial?.location ?? ""} maxLength={300}/></label>
                <label className={styles.full}>Enlace de reunión<input name="meetingUrl" defaultValue={initial?.meetingUrl ?? ""} type="url" maxLength={2048} placeholder="https://"/></label>
              </div>
            </section>
            <section className={styles.card}>
              <div className={styles.cardHeader}><h2>Fecha y horario</h2><span>Hora de Bogotá</span></div>
              <label className={styles.check}><input type="checkbox" name="allDay" checked={allDay} onChange={event => setAllDay(event.target.checked)} />Todo el día</label>
              <div className={styles.grid}>
                <label>Fecha de inicio<DatePicker name="startDate" value={startDay} required onValueChange={next => {
                  setStartDay(next);
                  if (next > endDay) setEndDay(next);
                }} /></label>
                <label hidden={allDay}>Hora de inicio<input name="startTime" type="time" required={!allDay} defaultValue={!initial?.allDay ? start?.slice(11) ?? "09:00" : "09:00"} /></label>
                <label>Fecha de finalización<DatePicker name="endDate" value={endDay} min={startDay} required onValueChange={setEndDay} /></label>
                <label hidden={allDay}>Hora de finalización<input name="endTime" type="time" required={!allDay} defaultValue={!initial?.allDay ? end?.slice(11) ?? "10:00" : "10:00"} /></label>
              </div>
              {!singleOccurrence && <>
                <label className={styles.check}><input type="checkbox" checked={recurring} onChange={event => setRecurring(event.target.checked)}/>Repetir evento</label>
                <div className={styles.grid} hidden={!recurring}>
                  <label>Frecuencia<select name="frequency" defaultValue={initial?.recurrence?.frequency ?? "WEEKLY"}><option value="DAILY">Diaria</option><option value="WEEKLY">Semanal</option><option value="MONTHLY">Mensual</option><option value="YEARLY">Anual</option></select></label>
                  <label>Intervalo de repetición<input type="number" name="interval" min={1} max={365} defaultValue={initial?.recurrence?.interval ?? 1} required={recurring} disabled={!recurring}/></label>
                  <label className={styles.full}>Repetir hasta (opcional)<DatePicker name="until" min={startDay} defaultValue={initial?.recurrence?.until ? local(initial.recurrence.until).slice(0, 10) : undefined} /></label>
                </div>
              </>}
            </section>
          </div>
          <div className={styles.column}>
            <section className={styles.card}>
              <h2>Participantes internos</h2>
              <div className={styles.people}>{users.length ? users.map(user => <label key={user.id} className={styles.check}>
                <input type="checkbox" name="participantIds" value={user.id} defaultChecked={initial?.participantIds.includes(user.id)}/>{user.name}
              </label>) : <p className="muted">No hay usuarios disponibles.</p>}</div>
            </section>
            <section className={styles.card}>
              <h2>Recordatorios</h2>
              <p className="muted">Los participantes seleccionados reciben estos avisos en Katio.</p>
              <div className={styles.reminders}>{reminders.map(([minutes, label]) => <label key={minutes} className={styles.check}>
                <input type="checkbox" name="reminderMinutes" value={minutes} defaultChecked={initial?.reminderMinutes.includes(minutes)}/>{label}
              </label>)}</div>
              {custom.map(({ id, value }, index) => <div className={styles.customRow} key={id}>
                <label>{custom.length === 1 ? "Tiempo personalizado (minutos antes)" : `Aviso personalizado ${index + 1} (minutos)`}
                  <input type="number" value={value} min={0} max={525600} step={1}
                    onChange={event => {
                      const value = event.target.value;
                      setCustom(values => values.map(item => item.id === id ? { id, value } : item));
                    }}/>
                </label>
                {custom.length > 1 && <button type="button" className="button secondary" aria-label={`Quitar aviso personalizado ${index + 1}`}
                  onClick={() => setCustom(values => values.filter(item => item.id !== id))}>Quitar</button>}
              </div>)}
              {custom.length < 20 && <button type="button" className="text-link" onClick={() => {
                const id = customId.current++;
                setCustom(values => [...values, { id, value: "" }]);
              }}>Añadir tiempo personalizado</button>}
            </section>
            <section className={styles.card}>
              <h2>Color en el calendario</h2>
              <label className={styles.check}><input type="checkbox" checked={useColor} onChange={event => setUseColor(event.target.checked)}/>Color personalizado</label>
              <label className={styles.color} hidden={!useColor}>Color<input type="color" value={selectedColor} onChange={event => setCustomColor(event.target.value)}/></label>
            </section>
          </div>
        </div>
      </fieldset>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <div className={styles.actions}>
        <button className="button secondary" type="button" disabled={busy} onClick={onCancel}>Cancelar</button>
        <button className="button primary" type="submit" disabled={busy || calendars.length === 0}>{busy ? "Guardando…" : "Guardar evento"}</button>
      </div>
    </form>
    <Modal open={!!confirmation} onClose={() => { if (!busy) setConfirmation(null); }} title="Revisar horario">
      {confirmation && <div className={styles.warning}>
        <AlertTriangle size={20} aria-hidden="true" />
        <ul>{confirmation.warnings.map(warning => <li key={warning}>{warningLabels[warning]}</li>)}</ul>
      </div>}
      <div className={styles.actions}>
        <button type="button" className="button secondary" disabled={busy} onClick={() => setConfirmation(null)}>Volver a editar</button>
        <button type="button" className="button primary" disabled={busy} onClick={() => { if (confirmation) void save(confirmation.input, true); }}>
          {busy ? "Guardando…" : "Guardar de todas formas"}
        </button>
      </div>
    </Modal>
  </>;
}

