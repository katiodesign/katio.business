import type { WorkNoteDocument } from "./work-note-document";

export type NoteHistory = { past: WorkNoteDocument[]; present: WorkNoteDocument; future: WorkNoteDocument[] };
export const createNoteHistory = (present: WorkNoteDocument): NoteHistory => ({ past: [], present, future: [] });
export function editNote(history: NoteHistory, next: WorkNoteDocument): NoteHistory {
  if (JSON.stringify(history.present) === JSON.stringify(next)) return history;
  return { past: [...history.past, history.present].slice(-100), present: next, future: [] };
}
export function undoNote(history: NoteHistory): NoteHistory {
  if (!history.past.length) return history;
  return { past: history.past.slice(0, -1), present: history.past[history.past.length - 1], future: [history.present, ...history.future] };
}
export function redoNote(history: NoteHistory): NoteHistory {
  if (!history.future.length) return history;
  return { past: [...history.past, history.present], present: history.future[0], future: history.future.slice(1) };
}
