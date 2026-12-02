"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import WorkChecklist, { type ChecklistItem } from "./work-checklist";
import { WorkNoteEditor, type WorkNoteEditorHandle } from "./work-note-editor";
import { WorkNoteDocumentView } from "./work-note-document";
import { plainTextWorkNote, type WorkNoteDocument } from "@/lib/work-note-document";
import { createVersionedNoteSaver } from "@/lib/work-note-versioned-saver";
import type { NoteSaveStatus } from "@/lib/work-note-save-queue";
import { saveWorkNote } from "@/lib/work-note-actions";
import { addChecklistItem, editChecklistItem, toggleChecklistItem, deleteChecklistItem, reorderChecklistItems } from "@/lib/work-checklist-actions";
import styles from "./work-task-content.module.css";

type Neighbor = { id: string; name: string };
type Props = {
  workId: string;
  title: string;
  customerName: string;
  navigation?: { position: number; total: number; previous?: Neighbor; next?: Neighbor };
  headerActions?: ReactNode;
  summary: ReactNode;
  history: ReactNode;
  details: ReactNode;
  document: WorkNoteDocument | null;
  snapshot: string;
  fallback: string;
  checklist: ChecklistItem[];
  canEdit: boolean;
};

export default function WorkTaskContent({ workId, title, customerName, navigation, headerActions, summary, history, details,
  document, snapshot, fallback, checklist, canEdit }: Props) {
  const router = useRouter();
  const editor = useRef<WorkNoteEditorHandle>(null);
  const preparingNavigation = useRef(false);
  const [savingBeforeNavigation, setSavingBeforeNavigation] = useState(false);
  const [navigating, startNavigation] = useTransition();
  const [navigationError, setNavigationError] = useState("");
  const [status, setStatus] = useState<NoteSaveStatus>("saved");
  const [writer] = useState(() => createVersionedNoteSaver(snapshot, (document, expectedValue) => saveWorkNote({ workId, document, expectedValue })));
  const editable = canEdit && (snapshot === "" || document !== null);
  const busy = savingBeforeNavigation || navigating;

  async function change(action: () => Promise<void>) {
    await action();
    router.refresh();
  }
  async function navigateTo(href: string) {
    if (preparingNavigation.current || navigating) return;
    preparingNavigation.current = true;
    setNavigationError("");
    setSavingBeforeNavigation(true);
    try {
      await editor.current?.flush();
      startNavigation(() => router.push(href));
    } catch {
      setStatus("error");
      setNavigationError("No se pudieron guardar las notas. Intenta cambiar de tarea nuevamente.");
    } finally {
      preparingNavigation.current = false;
      setSavingBeforeNavigation(false);
    }
  }
  function arrow(direction: "previous" | "next") {
    const neighbor = navigation?.[direction];
    const label = direction === "previous" ? "Tarea anterior" : "Tarea siguiente";
    const Icon = direction === "previous" ? ChevronLeft : ChevronRight;
    const icon = <Icon size={18} aria-hidden="true"/>;
    if (!neighbor || busy) return <button type="button" className={styles.arrow} aria-label={label} disabled>{icon}</button>;
    const href = `/trabajos/${neighbor.id}`;
    return <Link className={styles.arrow} href={href} aria-label={`${label}: ${neighbor.name}`} title={`${label}: ${neighbor.name}`}
      onNavigate={event => { event.preventDefault(); void navigateTo(href); }}>{icon}</Link>;
  }

  return <>
    <div className="page-title">
      <div><h2>{title}</h2><p>{customerName}</p></div>
      <div className={styles.actions}>
        {headerActions}
        {navigation && <nav className={styles.navigation} aria-label="Tareas de la misma cotización" aria-busy={busy}>
          {arrow("previous")}
          <span className={styles.position}>{navigation.position} de {navigation.total}</span>
          {arrow("next")}
        </nav>}
      </div>
    </div>
    {navigationError && <p role="alert" className="error">{navigationError}</p>}
    <div className="dashboard-grid">
      <div className="stack">
        {summary}
        <section className="card section-card">
          <h3>Notas</h3>
          <div style={{ marginTop: 12 }} onBlur={event => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) void editor.current?.flush().catch(() => setStatus("error"));
          }}>
            {editable ? <>
              <WorkNoteEditor ref={editor} initial={document ?? plainTextWorkNote(fallback)} onSave={async next => { await writer.save(next); }} onSaveStatus={setStatus}/>
              <p className={status === "error" ? "error" : "muted"} role="status" style={{ marginTop: 8 }}>
                {{ saved: "Guardado automático", saving: "Guardando notas.", unsaved: "Cambios pendientes", error: "No se pudieron guardar las notas." }[status]}
              </p>
            </> : document ? <WorkNoteDocumentView document={document}/> : <p style={{ whiteSpace: "pre-wrap" }}>{fallback || "Sin notas registradas."}</p>}
          </div>
        </section>
        <section className="card section-card">
          <WorkChecklist items={checklist}
            onAdd={canEdit ? text => change(() => addChecklistItem({ workId, text })) : undefined}
            onEdit={canEdit ? (itemId, text) => change(() => editChecklistItem({ workId, itemId, text })) : undefined}
            onToggle={canEdit ? (itemId, completed) => change(() => toggleChecklistItem({ workId, itemId, completed })) : undefined}
            onDelete={canEdit ? itemId => change(() => deleteChecklistItem({ workId, itemId })) : undefined}
            onReorder={canEdit ? ids => change(() => reorderChecklistItems({ workId, ids, expectedIds: checklist.map(item => item.id) })) : undefined}/>
        </section>
        {history}
      </div>
      {details}
    </div>
  </>;
}
