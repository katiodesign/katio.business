import { revalidatePath } from "next/cache";

export function refreshChecklist(workId: string) {
  revalidatePath("/trabajos");
  revalidatePath(`/trabajos/${workId}`);
}
