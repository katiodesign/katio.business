"use server";

import { z } from "zod";
import { refreshChecklist as refreshWorkViews } from "@/lib/checklist-refresh";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/access";
import { lockWorkStatus, transitionWorkStatus } from "@/lib/work-status-transition";

const statusInput = z.object({
  workId: z.string().cuid(),
  status: z.enum(["PENDING", "IN_PROGRESS", "FINISHED", "REOPEN"]),
}).strict();

const colorInput = z.object({ workId: z.string().cuid(), color: z.string().regex(/^#[0-9a-f]{6}$/i).nullable() }).strict();
const assignmentInput = z.object({ workId: z.string().cuid(), userId: z.string().cuid(), assigned: z.boolean() }).strict();
const calendarInput = z.object({ workId: z.string().cuid(), calendarId: z.string().cuid() }).strict();

export async function setDrawerWorkStatus(raw: z.input<typeof statusInput>) {
  const actor = await requirePermission("work.update");
  const { workId, status } = statusInput.parse(raw);
  await db.$transaction(async tx => {
    await lockWorkStatus(tx, workId);
    await transitionWorkStatus(tx, workId, actor.id, status);
  });
  refreshWorkViews(workId);
}

export async function setDrawerWorkColor(workId: string, color: string | null) {
  const actor = await requirePermission("work.update");
  const input = colorInput.parse({ workId, color });
  const nextColor = input.color?.toLowerCase() ?? null;

  await db.$transaction(async tx => {
    await lockWorkStatus(tx, input.workId);
    const current = await tx.workItem.findUniqueOrThrow({ where: { id: input.workId }, select: { color: true } });
    if (nextColor === current.color) return;
    await tx.workItem.update({ where: { id: input.workId }, data: { color: nextColor } });
    await tx.auditLog.create({ data: { userId: actor.id, action: "COLOR_UPDATED", entity: "WorkItem", entityId: input.workId,
      metadata: { previousColor: current.color, color: nextColor } } });
  });

  refreshWorkViews(input.workId);
}

export async function setDrawerWorkCalendar(workId: string, calendarId: string) {
  await requirePermission("work.read");
  const actor = await requirePermission("work.update");
  const input = calendarInput.parse({ workId, calendarId });

  await db.$transaction(async tx => {
    await lockWorkStatus(tx, input.workId);
    const calendar = await tx.calendar.findUnique({ where: { id: input.calendarId }, select: { systemKey: true } });
    if (!calendar || (calendar.systemKey !== null && calendar.systemKey !== "work-items")) {
      throw new Error("Este calendario no está disponible para trabajos.");
    }
    const current = await tx.workItem.findUniqueOrThrow({ where: { id: input.workId }, select: { calendarId: true } });
    if (current.calendarId === input.calendarId) return;

    await tx.workItem.update({ where: { id: input.workId }, data: { calendarId: input.calendarId } });
    await tx.auditLog.create({ data: { userId: actor.id, action: "CALENDAR_UPDATED", entity: "WorkItem", entityId: input.workId,
      metadata: { previousCalendarId: current.calendarId, calendarId: input.calendarId } } });
  });

  refreshWorkViews(input.workId);
}

export async function setDrawerWorkAssignment(workId: string, userId: string, assigned: boolean) {
  const actor = await requirePermission("work.update");
  const input = assignmentInput.parse({ workId, userId, assigned });
  const assignment = { workItemId: input.workId, userId: input.userId };

  await db.$transaction(async tx => {
    if (input.assigned) await tx.user.findUniqueOrThrow({ where: { id: input.userId, active: true }, select: { id: true } });
    const change = input.assigned
      ? await tx.workAssignment.createMany({ data: assignment, skipDuplicates: true })
      : await tx.workAssignment.deleteMany({ where: assignment });
    if (change.count === 0) return;
    await tx.auditLog.create({ data: { userId: actor.id, action: input.assigned ? "ASSIGNED" : "UNASSIGNED", entity: "WorkItem",
      entityId: input.workId, metadata: { assignedUserId: input.userId } } });
  });

  refreshWorkViews(input.workId);
}

export async function setDrawerWorkDetails(workId: string, name: string, dueDay: string) {
  const actor = await requirePermission("work.update");
  const input = z.object({
    workId: z.string().cuid(),
    name: z.string().trim().min(2).max(180),
    dueDay: z.union([z.literal(""), z.iso.date()]),
  }).parse({workId, name, dueDay});
  await db.$transaction(async tx => {
    await lockWorkStatus(tx, input.workId);
    await tx.workItem.update({
      where: {id: input.workId},
      data: {name: input.name, dueAt: input.dueDay ? new Date(input.dueDay + "T12:00:00-05:00") : null},
    });
    await tx.auditLog.create({data: {
      userId: actor.id, action: "DETAILS_UPDATED", entity: "WorkItem", entityId: input.workId,
    }});
  });
  refreshWorkViews(input.workId);
}
