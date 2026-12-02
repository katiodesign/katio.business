"use server";

// Adaptadores con argumentos serializables para el componente cliente.
// Las acciones delegadas verifican autenticación, permisos, validación y auditoría.
import { setDrawerWorkStatus } from "@/lib/work-drawer-actions";
import { addChecklistItem, editChecklistItem, toggleChecklistItem, deleteChecklistItem, reorderChecklistItems } from "@/lib/work-checklist-actions";

export async function changeDrawerStatus(workId: string, status: "PENDING" | "IN_PROGRESS" | "FINISHED" | "REOPEN") {
  await setDrawerWorkStatus({ workId, status });
}
export async function toggleDrawerChecklist(workId: string, itemId: string, completed: boolean) {
  await toggleChecklistItem({ workId, itemId, completed });
}
export async function addDrawerChecklist(workId: string, text: string) {
  await addChecklistItem({ workId, text });
}
export async function editDrawerChecklist(workId: string, itemId: string, text: string) {
  await editChecklistItem({ workId, itemId, text });
}
export async function deleteDrawerChecklist(workId: string, itemId: string) {
  await deleteChecklistItem({ workId, itemId });
}
export async function reorderDrawerChecklist(workId: string, ids: string[], expectedIds: string[]) {
  await reorderChecklistItems({ workId, ids, expectedIds });
}
