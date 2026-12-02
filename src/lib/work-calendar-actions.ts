"use server";

import { loadWorkExecutionPlans } from "@/lib/work-execution-plan-data";
import { planWorkGroup, planWorkTime, workPlanningDays } from "@/lib/work-time-planner";
import { timedEventIntervals } from "@/lib/calendar-event-conflicts";
import type { Prisma } from "@/generated/prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { eventOccurrencesInRange, eventSettingsSchema } from "@/lib/calendar-event-settings";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/access";
import { availabilitySchema, isWithinAvailability } from "@/lib/work-availability";
import { requiresConfirmation, scheduleWarnings } from "@/lib/work-schedule-warnings";

const instant = z.iso.datetime({ offset: true });
const inputSchema = z.object({
  workItemId: z.string().cuid(), blockId: z.string().cuid().optional(),
  startAt: instant, endAt: instant, autoPlan: z.boolean().default(false), allDay: z.boolean().default(false),
  confirmAvailability: z.boolean().default(false), confirmOverlap: z.boolean().default(false),
  group: z.object({ operation: z.enum(["move", "resize"]), previousStart: instant, previousEnd: instant }).optional(),
}).strict().superRefine((value, ctx) => {
  const span = Date.parse(value.endAt) - Date.parse(value.startAt);
  if (!Number.isFinite(span) || span <= 0 || span > 31 * 86_400_000) {
    ctx.addIssue({ code: "custom", path: ["endAt"], message: "El bloque debe durar más de cero y máximo 31 días." });
  }
});

async function occupiedTime(tx: Prisma.TransactionClient, startAt: Date, endAt: Date, excludedWorkId?: string) {
  const [works, events] = await Promise.all([
    tx.workBlock.findMany({
      where: { allDay: false, startAt: { lt: endAt }, endAt: { gt: startAt },
        ...(excludedWorkId ? { workItemId: { not: excludedWorkId } } : { workItem: { status: { not: "FINISHED" } } }) },
      select: { startAt: true, endAt: true },
    }),
    tx.calendarEvent.findMany({
      where: { OR: [{ startAt: { lt: endAt }, endAt: { gt: startAt } },
        ...["DAILY", "WEEKLY", "MONTHLY", "YEARLY"].map(frequency => ({ recurrence: { path: ["recurrence", "frequency"], equals: frequency } }))] },
      select: { id: true, allDay: true, startAt: true, endAt: true, recurrence: true },
    }),
  ]);
  const eventBusy = events.flatMap(event => {
    const settings = eventSettingsSchema.safeParse(event.recurrence);
    return timedEventIntervals(event, settings.success ? settings.data : undefined, { startAt, endAt });
  });
  return [...works, ...eventBusy];
}

const planningWindow = workPlanningDays * 86_400_000;

/** Calling again with confirmations always rechecks the database before the write. */
export async function scheduleWorkBlock(raw: unknown) {
  const actor = await requirePermission("work.update");
  const input = inputSchema.parse(raw);
  const startAt = new Date(input.startAt);
  let endAt = new Date(input.endAt);
  const result = await db.$transaction(async tx => {
    // All scheduling actions must use the same lock; protects check-and-write among them.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('katio-work-scheduling'))`;
    const work = await tx.workItem.findUniqueOrThrow({ where: { id: input.workItemId }, select: { id: true, dueAt: true, sourceLineId: true } });
    if (input.blockId) {
      const previous = await tx.workBlock.findUniqueOrThrow({ where: { id: input.blockId }, select: { workItemId: true, startAt: true, endAt: true, allDay: true } });
      if (previous.workItemId !== work.id) throw new Error("El bloque no pertenece al trabajo indicado.");
      if (input.group && !input.allDay && !previous.allDay) {
        const { operation, previousStart, previousEnd } = input.group;
        if (+previous.startAt !== Date.parse(previousStart) || +previous.endAt !== Date.parse(previousEnd)
          || (operation === "resize" && +startAt !== +previous.startAt)) {
          throw new Error("El horario del bloque cambió. Actualiza el calendario antes de continuar.");
        }
        const timed = await tx.workBlock.findMany({
          where: { workItemId: work.id, allDay: false },
          orderBy: [{ startAt: "asc" }, { id: "asc" }],
          select: { id: true, startAt: true, endAt: true, allDay: true },
        });
        const stored = await tx.workAvailability.findUnique({ where: { userId: actor.id }, select: { weekly: true, exceptions: true } });
        const availability = stored ? availabilitySchema.safeParse(stored) : null;
        if (availability && !availability.success) throw new Error("Revisa tu disponibilidad laboral antes de reprogramar la tarea.");
        if (!availability && !input.confirmAvailability) return { saved: false as const, warnings: ["NO_AVAILABILITY" as const] };

        const busy = await occupiedTime(tx, new Date(+startAt - (operation === "move" && timed[0].id !== input.blockId ? planningWindow : 0)), new Date(+startAt + planningWindow), work.id);
        const planned = planWorkGroup(timed, input.blockId, startAt, endAt, operation, availability?.data ?? null, busy);
        const warnings = scheduleWarnings({ availability: availability ? true : null, overlap: false,
          startAt: planned[0].startAt, endAt: planned[planned.length - 1].endAt, dueAt: work.dueAt, allDay: false });
        const existing = new Map(timed.map(block => [block.id, block]));
        const reservedIds = new Set(planned.map(slot => slot.id));
        const reusable = timed.filter(block => !reservedIds.has(block.id));
        const extra = [];
        for (const slot of planned) {
          const { startAt, endAt } = slot;
          const block = slot.id ? existing.get(slot.id)! : reusable.shift();
          if (!block) extra.push({ workItemId: work.id, startAt, endAt, allDay: false });
          else if (+block.startAt !== +startAt || +block.endAt !== +endAt) {
            await tx.workBlock.update({ where: { id: block.id }, data: { startAt, endAt } });
          }
        }
        if (reusable.length) await tx.workBlock.deleteMany({ where: { workItemId: work.id, id: { in: reusable.map(block => block.id) } } });
        if (extra.length) await tx.workBlock.createMany({ data: extra });
        const blocks = await tx.workBlock.findMany({
          where: { workItemId: work.id, allDay: false }, orderBy: [{ startAt: "asc" }, { id: "asc" }],
        });
        const serialized = blocks.map(block => ({ ...block, startAt: block.startAt.toISOString(), endAt: block.endAt.toISOString() }));
        const block = serialized.find(block => block.id === input.blockId)!;
        await tx.auditLog.create({ data: { userId: actor.id, action: "RESCHEDULE", entity: "WorkItem", entityId: work.id,
          metadata: { operation, blockId: block.id, blocks: serialized, warnings } } });
        return { saved: true as const, warnings, block, blocks: serialized };
      }
    }
    if (input.autoPlan && !input.blockId && !input.allDay) {
      if (await tx.workBlock.count({where:{workItemId:work.id}})) throw new Error("Este trabajo ya tiene bloques programados. Actualiza el calendario.");
      const estimate=(await loadWorkExecutionPlans(tx,[work.sourceLineId])).get(work.sourceLineId);
      if(estimate?.isBundle && (estimate.minutes===null||estimate.minutes<=0))throw new Error("Completa las horas estimadas de todos los componentes del combo antes de programarlo.");
      const minutes=estimate?.minutes && estimate.minutes>0 ? estimate.minutes : Math.ceil((endAt.getTime()-startAt.getTime())/60000);
      const stored=await tx.workAvailability.findUnique({where:{userId:actor.id},select:{weekly:true,exceptions:true}});
      if(stored){
        const parsed=availabilitySchema.safeParse(stored);
        if(!parsed.success)throw new Error("Revisa tu disponibilidad laboral antes de programar.");
        const occupied = await occupiedTime(tx, startAt, new Date(+startAt + planningWindow));
        const slots = planWorkTime(startAt, minutes, parsed.data, occupied);
        const last=slots[slots.length-1];
        const warnings=scheduleWarnings({availability:true,overlap:false,startAt:slots[0].startAt,endAt:last.endAt,dueAt:work.dueAt,allDay:false});
        await tx.workBlock.createMany({data:slots.map(slot=>({...slot,workItemId:work.id,allDay:false}))});
        const blocks=await tx.workBlock.findMany({where:{workItemId:work.id},orderBy:{startAt:"asc"}});
        await tx.auditLog.create({data:{userId:actor.id,action:"SCHEDULE",entity:"WorkItem",entityId:work.id,metadata:{plannedMinutes:minutes,isBundle:estimate?.isBundle??false,blocks:blocks.map(block=>({id:block.id,startAt:block.startAt.toISOString(),endAt:block.endAt.toISOString()})),warnings}}});
        const serialized=blocks.map(block=>({id:block.id,workItemId:work.id,startAt:block.startAt.toISOString(),endAt:block.endAt.toISOString(),allDay:block.allDay}));
        return {saved:true as const,warnings,block:serialized[0],blocks:serialized,plannedMinutes:minutes};
      }
      if(minutes>31*24*60)throw new Error("Configura la disponibilidad laboral para repartir este trabajo en varios días.");
      endAt=new Date(startAt.getTime()+minutes*60000);
    }
    let available: boolean | null = null;
    if (!input.allDay) {
      const stored = await tx.workAvailability.findUnique({ where: { userId: actor.id }, select: { weekly: true, exceptions: true } });
      if (stored) {
        const parsed = availabilitySchema.safeParse({ weekly: stored.weekly, exceptions: stored.exceptions });
        if (!parsed.success) throw new Error("La disponibilidad guardada no es válida; revísala antes de programar.");
        available = isWithinAvailability(parsed.data, startAt, endAt);
      }
    }
    const [workConflicts, events] = input.allDay ? [0, []] : await Promise.all([
      tx.workBlock.count({ where: { allDay: false, startAt: { lt: endAt }, endAt: { gt: startAt },
        ...(input.blockId ? { id: { not: input.blockId } } : {}), workItem: { status: { not: "FINISHED" } } } }),
      tx.calendarEvent.findMany({
        where: { OR: [{startAt: {lt: endAt}, endAt: {gt: startAt}}, ...["DAILY", "WEEKLY", "MONTHLY", "YEARLY"].map(frequency => ({recurrence: {path: ["recurrence", "frequency"], equals: frequency}}))] },
        select: {id:true, allDay:true, startAt:true, endAt:true, recurrence:true},
      }),
    ]);
    const eventConflict = events.some(event => {
      const settings = eventSettingsSchema.safeParse(event.recurrence);
      if (settings.success && settings.data.recurrence) {
        return eventOccurrencesInRange(event, settings.data, startAt, endAt).some(item => !(item.fields?.allDay ?? event.allDay));
      }
      return !event.allDay && event.startAt < endAt && event.endAt > startAt;
    });
    const warnings = scheduleWarnings({ availability: available, overlap: workConflicts > 0 || eventConflict,
      startAt, endAt, dueAt: work.dueAt, allDay: input.allDay });
    if (requiresConfirmation(warnings, { availability: input.confirmAvailability, overlap: input.confirmOverlap })) {
      return { saved: false as const, warnings };
    }
    const block = input.blockId
      ? await tx.workBlock.update({ where: { id: input.blockId }, data: { startAt, endAt, allDay: input.allDay } })
      : await tx.workBlock.create({ data: { workItemId: work.id, startAt, endAt, allDay: input.allDay } });
    await tx.auditLog.create({ data: { userId: actor.id, action: input.blockId ? "RESCHEDULE" : "SCHEDULE",
      entity: "WorkItem", entityId: work.id, metadata: { blockId: block.id, startAt: block.startAt.toISOString(),
        endAt: block.endAt.toISOString(), warnings } } });
    return { saved: true as const, warnings, block: { id: block.id, workItemId: work.id,
      startAt: block.startAt.toISOString(), endAt: block.endAt.toISOString(), allDay: block.allDay } };
  },{timeout:30000});
  if (result.saved) { revalidatePath("/trabajos"); revalidatePath(`/trabajos/${input.workItemId}`); }
  return result;
}

export async function unscheduleWorkBlock(rawId: string) {
  const actor = await requirePermission("work.update");
  const id = z.string().cuid().parse(rawId);
  const workItemId = await db.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('katio-work-scheduling'))`;
    const block = await tx.workBlock.delete({ where: { id } });
    await tx.auditLog.create({ data: { userId: actor.id, action: "UNSCHEDULE", entity: "WorkItem",
      entityId: block.workItemId, metadata: { blockId: id } } });
    return block.workItemId;
  });
  revalidatePath("/trabajos"); revalidatePath(`/trabajos/${workItemId}`);
}

export async function unscheduleAllWorkBlocks(rawWorkId: string) {
  const actor = await requirePermission("work.update");
  const workId = z.string().cuid().parse(rawWorkId);
  await db.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('katio-work-scheduling'))`;
    await tx.workItem.findUniqueOrThrow({where:{id:workId},select:{id:true}});
    const removed = await tx.workBlock.deleteMany({where:{workItemId:workId}});
    if(removed.count)await tx.auditLog.create({data:{userId:actor.id,action:"UNSCHEDULE_ALL",entity:"WorkItem",entityId:workId,metadata:{blocks:removed.count}}});
  });
  revalidatePath("/trabajos"); revalidatePath(`/trabajos/${workId}`);
}
