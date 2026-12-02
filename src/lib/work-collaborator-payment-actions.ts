"use server";

import { forbidden, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import Decimal from "decimal.js";
import { z } from "zod";
import { requirePermission } from "@/lib/access";
import { db } from "@/lib/db";
import { methodCode } from "@/lib/payment-methods";
import { canManageCollaboratorPayments } from "@/lib/permissions";

const paymentInput = z.object({
  userId: z.cuid(),
  amount: z.string().regex(/^\d{1,16}(\.\d{1,2})?$/)
    .pipe(z.string().refine(value => new Decimal(value).gt(0))),
  paidAt: z.iso.date(),
  method: methodCode,
});

export async function registerWorkCollaboratorPayment(workId: string, paymentId: string, _previous: string, form: FormData) {
  const actor = await requirePermission("work.read");
  if (!canManageCollaboratorPayments(actor.roles.map(link => link.role))) forbidden();
  const workItemId = z.cuid().parse(workId);
  const id = z.uuid().parse(paymentId);
  const input = paymentInput.safeParse(Object.fromEntries(form));
  if (!input.success) return "Revisa el colaborador, el importe, la fecha y el método de pago.";

  const { userId, amount, paidAt, method } = input.data;
  const error = await db.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${id}))`;
    const registered = await tx.workCollaboratorPayment.findUnique({ where: { id }, select: { workItemId: true } });
    if (registered) return registered.workItemId === workItemId ? null : "Actualiza la página antes de registrar el pago.";

    const assignment = await tx.$queryRaw<{ userId: string }[]>`
      SELECT "userId" FROM "WorkAssignment"
      WHERE "workItemId" = ${workItemId} AND "userId" = ${userId}
      FOR KEY SHARE
    `;
    if (!assignment.length) return "El colaborador debe estar asignado a este trabajo.";
    const paymentMethod = await tx.paymentMethod.findUnique({ where: { code: method }, select: { active: true } });
    if (!paymentMethod?.active) return "El método de pago ya no está disponible.";

    await tx.workCollaboratorPayment.create({
      data: { id, workItemId, userId, amount, paidAt: new Date(`${paidAt}T12:00:00-05:00`), method },
    });
    await tx.auditLog.create({
      data: { userId: actor.id, action: "PAYMENT", entity: "WorkCollaboratorPayment", entityId: id,
        metadata: { workItemId, collaboratorId: userId, amount, paidAt, method } },
    });
    return null;
  });
  if (error) return error;

  const path = `/trabajos/${workItemId}`;
  revalidatePath(path);
  redirect(path);
}
