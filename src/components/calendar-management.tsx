"use client";

import { useOptimistic, useState, useTransition, type FormEvent } from "react";
import { Plus, Settings2 } from "lucide-react";
import { Modal } from "@/components/modal";
import { manageCalendar, setCalendarVisibility } from "@/lib/calendar-management-actions";
import type { ManagedCalendar } from "@/lib/calendar-management-data";
import styles from "./calendar-management.module.css";

type Selection = { operation: "create" } | { operation: "update" | "delete"; calendar: ManagedCalendar };

function CalendarRow({ calendar, onEdit }: { calendar: ManagedCalendar; onEdit?: () => void }) {
  const [visible, setVisible] = useOptimistic(calendar.visible);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");

  function changeVisibility(checked: boolean) {
    startTransition(async () => {
      setError("");
      setVisible(checked);
      try {
        await setCalendarVisibility(calendar.id, checked);
      } catch {
        setError("No se pudo cambiar la visibilidad. Inténtalo de nuevo.");
      }
    });
  }

  return <li className={styles.row}>
    <span className={styles.swatch} style={{ backgroundColor: calendar.color }} aria-hidden="true" />
    <div className={styles.identity}>
      <strong>{calendar.name}</strong>
      <small>{calendar.systemKey !== null ? "Del sistema" : "Personalizado"}</small>
    </div>
    <label className={styles.visibility}>
      <input
        type="checkbox"
        checked={visible}
        disabled={pending}
        onChange={event => changeVisibility(event.target.checked)}
        aria-label={`Visible para mí: ${calendar.name}`}
      />
      Visible para mí
    </label>
    {onEdit && <button type="button" className="icon-button" onClick={onEdit}
      aria-label={`Configurar ${calendar.name}`} title="Configurar calendario">
      <Settings2 size={17} aria-hidden="true" />
    </button>}
    {error && <p className={styles.rowError} role="alert">{error}</p>}
  </li>;
}

export default function CalendarManagement({
  calendars, canManage, initialId, financialIds,
}: { calendars: ManagedCalendar[]; canManage: boolean; initialId?: string; financialIds: string[] }) {
  const [selection, setSelection] = useState<Selection | null>(() => {
    const calendar = canManage ? calendars.find(item => item.id === initialId) : undefined;
    return calendar ? { operation: "update", calendar } : null;
  });
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const selected = selection && "calendar" in selection ? selection.calendar : null;
  const financial = new Set(financialIds);
  const groups = [
    { label: "Calendarios de trabajo", calendars: calendars.filter(calendar => !financial.has(calendar.id)) },
    { label: "Recordatorios de contratos", calendars: calendars.filter(calendar => financial.has(calendar.id)) },
  ];

  function select(value: Selection | null) {
    if (pending) return;
    setError("");
    setMessage("");
    setSelection(value);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selection || pending) return;
    const data = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      const operation = selection.operation;
      const fields = { name: data.get("name"), color: data.get("color") };
      const command = operation === "create" ? { operation, ...fields }
        : operation === "update" ? { operation, id: selection.calendar.id, ...fields }
          : { operation, id: selection.calendar.id };
      const result = await manageCalendar(command);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setSelection(null);
      setMessage(operation === "delete" ? "Calendario eliminado." : "Calendario guardado.");
    } catch {
      setError("No se pudo guardar el cambio. Inténtalo de nuevo.");
    } finally {
      setPending(false);
    }
  }

  return <>
    <div className="page-title">
      <div><h2>Mis calendarios</h2><p>Elige qué calendarios aparecen en tu vista de Trabajos puntuales.</p></div>
      {canManage && <button type="button" className="button primary" onClick={() => select({ operation: "create" })}>
        <Plus size={16} aria-hidden="true" /> Nuevo calendario
      </button>}
    </div>
    {message && <p className="muted" role="status">{message}</p>}
    {groups.filter(group => group.calendars.length > 0).map(group => <section className={`card ${styles.group}`} key={group.label}>
      <h3>{group.label}</h3>
      <ul className={styles.list}>{group.calendars.map(calendar => <CalendarRow key={calendar.id} calendar={calendar}
        onEdit={canManage ? () => select({ operation: "update", calendar }) : undefined} />)}</ul>
    </section>)}
    <Modal
      open={selection !== null}
      title={selection?.operation === "delete" ? "Eliminar calendario" : selected ? "Editar calendario" : "Nuevo calendario"}
      onClose={() => select(null)}
    >
      {selection && <form className="stack" onSubmit={submit}>
        {selection.operation === "delete"
          ? <p>¿Quieres eliminar el calendario «{selected?.name}»?</p>
          : <>
            <label>Nombre<input name="name" defaultValue={selected?.name ?? ""} minLength={2} maxLength={80} required disabled={pending} /></label>
            <label>Color predeterminado<input className={styles.colorInput} type="color" name="color"
              defaultValue={selected?.color ?? "#7956d8"} required disabled={pending} /></label>
          </>}
        {error && <p role="alert">{error}</p>}
        <div className="form-actions">
          <button type="button" className="button secondary" disabled={pending} onClick={() => select(null)}>Cancelar</button>
          {selection.operation === "update" && selection.calendar.systemKey === null &&
            <button type="button" className="button danger" disabled={pending}
              onClick={() => select({ operation: "delete", calendar: selection.calendar })}>Eliminar</button>}
          <button type="submit" className={`button ${selection.operation === "delete" ? "danger" : "primary"}`} disabled={pending}>
            {pending ? "Guardando…" : selection.operation === "delete" ? "Eliminar calendario" : "Guardar calendario"}
          </button>
        </div>
      </form>}
    </Modal>
  </>;
}
