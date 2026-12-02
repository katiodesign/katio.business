"use client";

import { useState } from "react";
import { GripVertical, Pencil, Plus, Trash2, ChevronUp, ChevronDown } from "lucide-react";
import styles from "./work-checklist.module.css";

export type ChecklistItem = { id: string; text: string; completed: boolean };
export type WorkChecklistProps = {
  items: ChecklistItem[];
  onAdd?: (text: string) => Promise<void>;
  onEdit?: (id: string, text: string) => Promise<void>;
  onToggle?: (id: string, completed: boolean) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
  onReorder?: (ids: string[]) => Promise<void>;
};

/** Presentation receives persisted data and only delegates mutations; it does not fake success. */
export default function WorkChecklist({ items, onAdd, onEdit, onToggle, onDelete, onReorder }: WorkChecklistProps) {
  const [newText, setNewText] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState<string | null>(null);
  const completed = items.filter(item => item.completed).length;
  const percent = items.length ? Math.round(100 * completed / items.length) : 0;
  async function run(action: () => Promise<void>, after?: () => void) {
    setBusy(true); setError("");
    try { await action(); after?.(); }
    catch { setError("No se pudieron guardar los cambios. Inténtalo de nuevo."); }
    finally { setBusy(false); }
  }
  function move(id: string, target: number) {
    if (!onReorder || busy) return;
    const ids = items.map(item => item.id), from = ids.indexOf(id);
    if (from < 0 || target < 0 || target >= ids.length || from === target) return;
    ids.splice(from, 1); ids.splice(target, 0, id);
    void run(() => onReorder(ids));
  }
  return <div className={styles.root}>
    <div className={styles.heading}><strong>Lista de comprobación</strong><span>{completed} de {items.length} · {percent} %</span></div>
    <div className={styles.progress} role="progressbar" aria-label="Avance de la lista" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><span style={{ width: `${percent}%` }}/></div>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    <ul className={styles.list}>
      {items.map((item, index) => <li key={item.id} draggable={Boolean(onReorder) && !busy} onDragStart={() => setDragging(item.id)} onDragEnd={() => setDragging(null)} onDragOver={event => { if (dragging && onReorder) event.preventDefault(); }} onDrop={event => { event.preventDefault(); if (dragging) move(dragging, index); setDragging(null); }}>
        {onReorder && <GripVertical size={16} aria-hidden="true"/>}
        <input type="checkbox" aria-label={`Completar ${item.text}`} checked={item.completed} disabled={!onToggle || busy} onChange={event => { const checked = event.target.checked; if (onToggle) void run(() => onToggle(item.id, checked)); }}/>
        {editing === item.id && onEdit ? <form className={styles.edit} onSubmit={event => { event.preventDefault(); const text = editText.trim(); if (text) void run(() => onEdit(item.id, text), () => setEditing(null)); }}><input aria-label="Editar elemento" value={editText} maxLength={500} onChange={event => setEditText(event.target.value)} autoFocus/><button disabled={busy || !editText.trim()}>Guardar</button><button type="button" onClick={() => setEditing(null)}>Cancelar</button></form> : <span className={`${styles.text} ${item.completed ? styles.completed : ""}`}>{item.text}</span>}
        {onReorder && <><button type="button" aria-label={`Subir ${item.text}`} disabled={busy || index === 0} onClick={() => move(item.id, index - 1)}><ChevronUp size={16}/></button><button type="button" aria-label={`Bajar ${item.text}`} disabled={busy || index === items.length - 1} onClick={() => move(item.id, index + 1)}><ChevronDown size={16}/></button></>}
        {onEdit && <button type="button" aria-label={`Editar ${item.text}`} disabled={busy} onClick={() => { setEditing(item.id); setEditText(item.text); }}><Pencil size={15}/></button>}
        {onDelete && <button type="button" aria-label={`Eliminar ${item.text}`} disabled={busy} onClick={() => { if (window.confirm("¿Eliminar este elemento de la lista?")) void run(() => onDelete(item.id)); }}><Trash2 size={15}/></button>}
      </li>)}
    </ul>
    {!items.length && <p className={styles.empty}>No hay elementos en la lista.</p>}
    {onAdd && <form className={styles.add} onSubmit={event => { event.preventDefault(); const text = newText.trim(); if (text) void run(() => onAdd(text), () => setNewText("")); }}><input aria-label="Nuevo elemento de la lista" placeholder="Añadir elemento" value={newText} maxLength={500} onChange={event => setNewText(event.target.value)}/><button disabled={busy || !newText.trim()}><Plus size={16}/> Añadir</button></form>}
  </div>;
}
