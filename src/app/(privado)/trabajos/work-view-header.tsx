import { CalendarDays, ListChecks, Plus } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/app-chrome";
import type { ReactNode } from "react";
import styles from "./work-calendar-page.module.css";

export default function WorkViewHeader({ view, canEdit, filters }: { view: "calendar" | "list"; canEdit: boolean; filters?: ReactNode }) {
  const calendar = view === "calendar";
  return <>
    <PageHeader>
      <div>
        <small>Inicio / Trabajos / {calendar ? "Calendario" : "Listado"}</small>
        <h1>{calendar ? "Calendario de actividades" : "Listado de actividades"}</h1>
      </div>
    </PageHeader>
    <div className={styles.toolbar}>
      <div className={styles.actions}><nav className={styles.tabs} aria-label="Vista de trabajos">
        <Link href="/trabajos" aria-current={calendar ? "page" : undefined}><CalendarDays size={16} aria-hidden="true" />Calendario</Link>
        <Link href="/trabajos/listado" aria-current={calendar ? undefined : "page"}><ListChecks size={16} aria-hidden="true" />Lista</Link>
      </nav>{filters}</div>
      {canEdit && <div className={styles.actions}>
        {calendar && <Link className="button secondary" href="/trabajos/eventos/nuevo">Nueva reunión o evento</Link>}
        <Link className="button primary" href="/trabajos/nuevo"><Plus size={16} aria-hidden="true" />Nuevo trabajo</Link>
      </div>}
    </div>
  </>;
}
