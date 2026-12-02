import { z } from "zod";
import { db } from "@/lib/db";
import { canAccess } from "@/lib/permissions";
import { reminderDeliveryKey } from "@/lib/calendar-reminder-schedule";

// Internal server-side entry point. It is deliberately not a Server Action:
// a future worker must read reminder configurations from trusted persistence.
// Calendar migration is required before this function can be called.
const id = z.string().regex(/^c[a-z0-9]{8,}$/i);
const inputSchema = z.object({
  userId: id,
  workItemId: id,
  blockId: id,
  offsetMinutes: z.number().int().min(0).max(5 * 366 * 24 * 60),
  now: z.date(),
}).strict();

export const workReminderPrefix = (userId: string) => `calendar-reminder:${id.parse(userId)}:`;
export function workReminderKey(userId: string, workItemId: string, blockId: string, offsetMinutes: number) {
  // JSON encodes identifiers without ambiguous separators and keeps each
  // recipient's namespace distinct from the existing shared notifications.
  return workReminderPrefix(userId) + reminderDeliveryKey(id.parse(workItemId), id.parse(blockId), userId, offsetMinutes);
}

/**
 * Atomically creates one existing Notification row for an assigned recipient.
 * Call only from a future trusted persistent worker; this module does not run
 * a scheduler, discover configurations, or expose notification contents.
 */
export async function deliverWorkReminder(raw: unknown): Promise<"delivered" | "ineligible"> {
  const input = inputSchema.parse(raw);
  const key = workReminderKey(input.userId, input.workItemId, input.blockId, input.offsetMinutes);
  return db.$transaction(async tx => {
    // Hold user/assignment/block/work rows while checking eligibility and
    // inserting. Concurrent completion, reprogramming or unassignment must
    // finish before a later attempt can observe the new state.
    const users = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "User" WHERE "id" = ${input.userId} AND "active" = true FOR SHARE
    `;
    if (!users.length) return "ineligible";
    const user = await tx.user.findUnique({
      where: { id: input.userId },
      select: { active: true, roles: { select: { role: { select: { name: true, permissions: { select: { permission: { select: { key: true } } } } } } } } },
    });
    if (!user?.active || !canAccess(user.roles.map(item => item.role), "work.read")) return "ineligible";
    const rows = await tx.$queryRaw<{ name: string; status: string; startAt: Date; endAt: Date }[]>`
      SELECT w."name", w."status"::text AS "status", b."startAt", b."endAt"
      FROM "WorkItem" w
      JOIN "WorkBlock" b ON b."workItemId" = w."id"
      JOIN "WorkAssignment" a ON a."workItemId" = w."id" AND a."userId" = ${input.userId}
      WHERE w."id" = ${input.workItemId} AND b."id" = ${input.blockId}
      FOR UPDATE OF w, b FOR SHARE OF a
    `;
    const work = rows[0];
    if (!work || work.status === "FINISHED" || work.endAt.getTime() <= input.now.getTime() ||
        work.startAt.getTime() - input.offsetMinutes * 60_000 > input.now.getTime()) return "ineligible";
    await tx.notification.upsert({
      where: { dedupeKey: key },
      create: { dedupeKey: key, title: `Recordatorio: ${work.name}` },
      update: {},
    });
    return "delivered";
  });
}
