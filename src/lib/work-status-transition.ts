import type { Prisma, WorkStatus } from "@/generated/prisma/client";

/** The same lock must be acquired before reading a status that will be changed. */
export async function lockWorkStatus(tx: Prisma.TransactionClient, workId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'work-status:' + workId}))`;
}

/** Call under lock; completion and reopening never update financial records. */
export async function transitionWorkStatus(tx: Prisma.TransactionClient, workId: string, userId: string, desired: WorkStatus | "REOPEN") {
  const current = await tx.workItem.findUniqueOrThrow({ where: { id: workId }, select: { status: true, previousStatus: true } });
  const status = desired === "REOPEN" ? (current.status === "FINISHED" ? current.previousStatus ?? "PENDING" : current.status) : desired;
  if (status === current.status) return status;
  await tx.workItem.update({ where: { id: workId }, data: status === "FINISHED"
    ? { status, previousStatus: current.status, completedAt: new Date(), completedById: userId }
    : current.status === "FINISHED" ? { status, completedAt: null, completedById: null } : { status } });
  await tx.workHistory.create({ data: { workItemId: workId, userId, action: status === "FINISHED" ? "COMPLETED" : current.status === "FINISHED" ? "REOPENED" : "STATUS" } });
  await tx.auditLog.create({ data: { userId, action: "STATUS", entity: "WorkItem", entityId: workId, metadata: { previousStatus: current.status, status } } });
  return status;
}
