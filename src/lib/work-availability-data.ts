"use server";

import { db } from "@/lib/db";
import { requirePermission } from "@/lib/access";
import { availabilitySchema, type Availability } from "@/lib/work-availability";

// Un perfil no configurado se representa con null: no se debe suponer un horario.
export async function getWorkAvailability(): Promise<Availability | null> {
  const actor = await requirePermission("work.read");
  const stored = await db.workAvailability.findUnique({
    where: { userId: actor.id }, select: { weekly: true, exceptions: true },
  });
  if (!stored) return null;
  const parsed = availabilitySchema.safeParse({ weekly: stored.weekly, exceptions: stored.exceptions });
  if (!parsed.success) throw new Error("La disponibilidad guardada no es válida. Revísala en configuración.");
  return parsed.data;
}
