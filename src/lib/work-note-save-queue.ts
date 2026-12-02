import type { WorkNoteDocument } from "./work-note-document";

export type NoteSaveStatus = "unsaved" | "saving" | "saved" | "error";

/** Serialises writes so a slow old request cannot overwrite a newer one. */
export function createWorkNoteSaveQueue(save: (document: WorkNoteDocument) => Promise<void>, status: (value: NoteSaveStatus) => void, delay = 700) {
  let pending: WorkNoteDocument | undefined;
  let inFlight: Promise<void> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function schedule(document: WorkNoteDocument) {
    pending = document;
    status("unsaved");
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = undefined; void flush().catch(() => undefined); }, delay);
  }
  async function flush(): Promise<void> {
    if (timer) { clearTimeout(timer); timer = undefined; }
    if (inFlight) { await inFlight; if (pending) return flush(); return; }
    if (!pending) return;
    const document = pending;
    pending = undefined;
    status("saving");
    const write = Promise.resolve().then(() => save(document));
    inFlight = write;
    try {
      await write;
      status(pending ? "unsaved" : "saved");
    } catch (error) {
      pending ??= document;
      status("error");
      throw error;
    } finally { inFlight = undefined; }
    if (pending) await flush();
  }
  function dispose() {
    if (timer) { clearTimeout(timer); timer = undefined; }
    // A caller closing a panel must await flush() before unmounting.
  }
  return { schedule, flush, dispose };
}
