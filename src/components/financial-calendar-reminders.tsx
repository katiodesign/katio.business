"use client";

import { useState, type CSSProperties } from "react";
import Link from "next/link";
import { CalendarClock, ExternalLink } from "lucide-react";
import { Modal } from "@/components/modal";
import { cop, periodicity } from "@/lib/format";
import type { FinancialCalendarReminder } from "@/lib/financial-calendar";
import styles from "./financial-calendar-reminders.module.css";

type Props = { reminders: readonly FinancialCalendarReminder[]; calendarColors?: Partial<Record<FinancialCalendarReminder["calendarKey"], string>> };
const paymentLabels: Record<string, string> = { CURRENT: "Al día", PENDING: "Pendiente", OVERDUE: "Vencido" };
const formatDay = (day: string) => new Intl.DateTimeFormat("es-CO", {
  day: "numeric", month: "short", year: "numeric", timeZone: "America/Bogota",
}).format(new Date(`${day}T12:00:00-05:00`));

/** Renders real, read-only contract reminders passed by the authenticated caller. */
export default function FinancialCalendarReminders({ reminders, calendarColors }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Resolve the selection from current props so changes to payment or contract
  // data cannot leave an outdated snapshot open in the detail dialog.
  const selected = reminders.find(reminder => reminder.id === selectedId) ?? null;
  return <section className={styles.section} aria-label="Recordatorios de contratos">
    {reminders.length === 0 ? <p className={styles.empty}>No hay recordatorios en este período.</p> :
      <ul className={styles.list}>{reminders.map(reminder => <li key={reminder.id}>
        <button type="button" className={`${styles.item} ${styles[reminder.calendarKey]}`} onClick={() => setSelectedId(reminder.id)}
          style={{ "--reminder-color": calendarColors?.[reminder.calendarKey] } as CSSProperties}
          aria-label={`${reminder.serviceName}, ${reminder.clientName}, ${formatDay(reminder.date)}`}>
          <CalendarClock size={16} aria-hidden="true"/><span><strong>{reminder.serviceName}</strong><small>{reminder.clientName} · {formatDay(reminder.date)}</small></span>
        </button>
      </li>)}</ul>}
    <Modal open={selected !== null} onClose={() => setSelectedId(null)} title="Recordatorio de contrato">
      {selected && <div className={styles.detail}>
        <h3>{selected.serviceName}</h3>
        <dl>
          <div><dt>Cliente</dt><dd>{selected.clientName}</dd></div>
          <div><dt>Periodicidad</dt><dd>{periodicity(selected.periodicity)}</dd></div>
          <div><dt>Próximo pago o vencimiento</dt><dd>{formatDay(selected.date)}</dd></div>
          <div><dt>Importe</dt><dd>{cop(selected.amount)}</dd></div>
          <div><dt>Estado de pago</dt><dd>{paymentLabels[selected.paymentStatus] ?? selected.paymentStatus}</dd></div>
        </dl>
        <Link className="button primary" href={`/contrataciones/${encodeURIComponent(selected.subscriptionId)}`}>
          Ver contratación <ExternalLink size={16} aria-hidden="true"/>
        </Link>
      </div>}
    </Modal>
  </section>;
}
