import { workNoteDocumentSchema, type WorkNoteDocument } from "@/lib/work-note-document";

/** Never render stored content as HTML. Legacy/unrecognized text stays untouched. */
export function decodeWorkNote(value: string): WorkNoteDocument | null {
  if (value === "") return null;
  try {
    const result = workNoteDocumentSchema.safeParse(JSON.parse(value));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export function encodeWorkNote(value: unknown): string {
  const note = workNoteDocumentSchema.parse(value);
  const serialized = JSON.stringify(note);
  if (serialized.length > 300_000) throw new Error("La nota es demasiado extensa.");
  return serialized;
}
