"use server";

// Borrador: activar solo después de migrar y generar el cliente Prisma.
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/access";
import { availabilitySchema } from "@/lib/work-availability";

/** Cada usuario edita exclusivamente su propia disponibilidad. */
export async function saveWorkAvailability(input: unknown) {
  const actor = await requirePermission("work.update");
  const data = availabilitySchema.parse(input);
  await db.$transaction(async tx => {
    await tx.workAvailability.upsert({
      where: { userId: actor.id },
      create: { userId: actor.id, weekly: data.weekly, exceptions: data.exceptions },
      update: { weekly: data.weekly, exceptions: data.exceptions },
    });
    await tx.auditLog.create({ data: {
      userId: actor.id, action: "UPDATE", entity: "WorkAvailability", entityId: actor.id,
    } });
  });
  revalidatePath("/configuracion/disponibilidad-laboral");
  revalidatePath("/trabajos");
}
