"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/access";
import { decodeWorkNote, encodeWorkNote } from "@/lib/work-note-storage";

const identifier = z.string().cuid();
const saveInput = z.object({
  workId: identifier,
  document: z.unknown(),
  // The exact previous value lets concurrent editors detect conflicts, even
  // without adding a version column to the existing calendar migration.
  expectedValue: z.string().max(300_000),
}).strict();

/** Requires the additive calendar migration before this action is connected. */
export async function getWorkNote(workId: string) {
  await requirePermission("work.read");
  const id = identifier.parse(workId);
  const rows = await db.$queryRaw<{ notesHtml: string }[]>`
    SELECT "notesHtml" FROM "WorkItem" WHERE "id" = ${id}
  `;
  const row = rows[0];
  if (!row) throw new Error("No se encontró el trabajo.");
  const document = decodeWorkNote(row.notesHtml);
  return { document, snapshot: row.notesHtml, hasUnrecognizedContent: row.notesHtml !== "" && document === null };
}

/** Preserves legacy/unrecognized content and refuses stale concurrent writes. */
export async function saveWorkNote(raw: unknown) {
  const actor = await requirePermission("work.update");
  const input = saveInput.parse(raw);
  const serialized = encodeWorkNote(input.document);
  if (input.expectedValue !== "" && decodeWorkNote(input.expectedValue) === null) {
    throw new Error("La nota existente necesita revisión antes de editarse.");
  }
  const changed = await db.$transaction(async tx => {
    // The predicate ensures two editors using the same snapshot cannot silently
    // overwrite one another; this also covers clients outside this application.
    const updated = await tx.$executeRaw`
      UPDATE "WorkItem" SET "notesHtml" = ${serialized}
      WHERE "id" = ${input.workId} AND "notesHtml" = ${input.expectedValue}
    `;
    if (updated !== 1) throw new Error("La nota cambió o el trabajo ya no existe. Actualiza antes de guardar.");
    if (serialized === input.expectedValue) return false;
    await tx.auditLog.create({ data: {
      userId: actor.id, action: "NOTES_UPDATE", entity: "WorkItem", entityId: input.workId,
    } });
    return true;
  });
  if (changed) {
    revalidatePath("/trabajos");
    revalidatePath(`/trabajos/${input.workId}`);
  }
  return { snapshot: serialized };
}
