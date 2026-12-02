import type { WorkNoteDocument } from "./work-note-document";

/** Keeps the server's exact value for compare-and-swap; never advances on error. */
export function createVersionedNoteSaver(
  initialSnapshot: string,
  save: (document: WorkNoteDocument, expectedValue: string) => Promise<{ snapshot: string }>,
) {
  let snapshot = initialSnapshot;
  let busy = false;
  return {
    async save(document: WorkNoteDocument): Promise<string> {
      if (busy) throw new Error("Ya hay un guardado en curso.");
      busy = true;
      try {
        const result = await save(document, snapshot);
        if (!result || typeof result.snapshot !== "string" || result.snapshot.length > 300_000) {
          throw new Error("El servidor no devolvió una versión válida de la nota.");
        }
        snapshot = result.snapshot;
        return snapshot;
      } finally { busy = false; }
    },
  };
}
