"use server";

// Borrador: requiere la migración de WorkChecklistItem y el cliente Prisma regenerado.
import { refreshChecklist } from "@/lib/checklist-refresh";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/access";

const id = z.string().cuid();
const text = z.string().trim().min(1).max(500);
const pair = z.object({ workId: id, itemId: id }).strict();
const add = z.object({ workId: id, text }).strict();
const edit = pair.extend({ text }).strict();
const toggle = pair.extend({ completed: z.boolean() }).strict();
const order = z.object({ workId: id, ids: z.array(id).max(500), expectedIds: z.array(id).max(500) }).strict()
  .refine(value => new Set(value.ids).size === value.ids.length && new Set(value.expectedIds).size === value.expectedIds.length, "La lista contiene elementos duplicados.");

function refresh(workId: string) { refreshChecklist(workId); }

export async function addChecklistItem(input: z.input<typeof add>) {
  // Sin clave de idempotencia, dos solicitudes válidas crean dos elementos; evitar reintentos automáticos.
  const actor = await requirePermission("work.update"), value = add.parse(input);
  await db.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'checklist:' + value.workId}))`;
    await tx.workItem.findUniqueOrThrow({ where: { id: value.workId }, select: { id: true } });
    const items = await tx.workChecklistItem.findMany({ where: { workItemId: value.workId }, orderBy: { position: "desc" }, take: 1 });
    if (await tx.workChecklistItem.count({ where: { workItemId: value.workId } }) >= 500) throw new Error("La lista permite hasta 500 elementos.");
    const item = await tx.workChecklistItem.create({ data: { workItemId: value.workId, text: value.text, position: (items[0]?.position ?? -1) + 1 } });
    await tx.auditLog.create({ data: { userId: actor.id, action: "CHECKLIST_ADD", entity: "WorkItem", entityId: value.workId, metadata: { itemId: item.id } } });
  });
  refresh(value.workId);
}

export async function editChecklistItem(input: z.input<typeof edit>) {
  const actor = await requirePermission("work.update"), value = edit.parse(input);
  await db.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'checklist:' + value.workId}))`;
    const changed = await tx.workChecklistItem.updateMany({ where: { id: value.itemId, workItemId: value.workId }, data: { text: value.text } });
    if (changed.count !== 1) throw new Error("El elemento no pertenece al trabajo o ya no existe.");
    await tx.auditLog.create({ data: { userId: actor.id, action: "CHECKLIST_EDIT", entity: "WorkItem", entityId: value.workId, metadata: { itemId: value.itemId } } });
  });
  refresh(value.workId);
}

export async function toggleChecklistItem(input: z.input<typeof toggle>) {
  const actor = await requirePermission("work.update"), value = toggle.parse(input);
  await db.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'checklist:' + value.workId}))`;
    const current = await tx.workChecklistItem.findFirst({ where: { id: value.itemId, workItemId: value.workId }, select: { completed: true } });
    if (!current) throw new Error("El elemento no pertenece al trabajo o ya no existe.");
    if (current.completed === value.completed) return;
    const changed = await tx.workChecklistItem.updateMany({ where: { id: value.itemId, workItemId: value.workId }, data: { completed: value.completed } });
    if (changed.count !== 1) throw new Error("El elemento no pertenece al trabajo o ya no existe.");
    await tx.auditLog.create({ data: { userId: actor.id, action: "CHECKLIST_TOGGLE", entity: "WorkItem", entityId: value.workId, metadata: { itemId: value.itemId, completed: value.completed } } });
  });
  refresh(value.workId);
}

export async function deleteChecklistItem(input: z.input<typeof pair>) {
  const actor = await requirePermission("work.update"), value = pair.parse(input);
  await db.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'checklist:' + value.workId}))`;
    const deleted = await tx.workChecklistItem.deleteMany({ where: { id: value.itemId, workItemId: value.workId } });
    if (deleted.count !== 1) throw new Error("El elemento no pertenece al trabajo o ya no existe.");
    await tx.auditLog.create({ data: { userId: actor.id, action: "CHECKLIST_DELETE", entity: "WorkItem", entityId: value.workId, metadata: { itemId: value.itemId } } });
  });
  refresh(value.workId);
}

export async function reorderChecklistItems(input: z.input<typeof order>) {
  const actor = await requirePermission("work.update"), value = order.parse(input);
  await db.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'checklist:' + value.workId}))`;
    const current = await tx.workChecklistItem.findMany({ where: { workItemId: value.workId }, select: { id: true }, orderBy: [{ position: "asc" }, { id: "asc" }] });
    const currentIds = new Set(current.map(item => item.id));
    if (current.length !== value.expectedIds.length || current.some((item, index) => item.id !== value.expectedIds[index]) || currentIds.size !== value.ids.length || value.ids.some(itemId => !currentIds.has(itemId))) throw new Error("La lista cambió. Actualiza antes de volver a ordenarla.");
    if (current.every((item, index) => item.id === value.ids[index])) return;
    for (const [position, itemId] of value.ids.entries()) await tx.workChecklistItem.updateMany({ where: { id: itemId, workItemId: value.workId }, data: { position } });
    await tx.auditLog.create({ data: { userId: actor.id, action: "CHECKLIST_REORDER", entity: "WorkItem", entityId: value.workId, metadata: { count: value.ids.length } } });
  });
  refresh(value.workId);
}
