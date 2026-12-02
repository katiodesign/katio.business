"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/access";
import { canSeeCalendar } from "@/lib/calendar-management-data";
import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";

const idSchema = z.string().cuid();
const fields = {
  name: z.string().trim().min(2).max(80),
  color: z.string().regex(/^#[0-9a-f]{6}$/i).transform(color => color.toLowerCase()),
};
const commandSchema = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("create"), ...fields }).strict(),
  z.object({ operation: z.literal("update"), id: idSchema, ...fields }).strict(),
  z.object({ operation: z.literal("delete"), id: idSchema }).strict(),
]);

const unavailable = "Este calendario no está disponible.";
const linked = "Este calendario tiene actividades relacionadas. Reasígnalas antes de eliminarlo.";
const success = { ok: true } as const;

function revalidateCalendars() {
  revalidatePath("/configuracion/calendarios");
  revalidatePath("/trabajos");
}

export async function manageCalendar(raw: unknown) {
  const actor = await requirePermission("work.read");
  await requirePermission("settings.manage");
  const parsed = commandSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Revisa el nombre y el color del calendario." } as const;
  const command = parsed.data;

  try {
    const result = await db.$transaction(async tx => {
      if (command.operation === "create") {
        const calendar = await tx.calendar.create({ data: { name: command.name, color: command.color } });
        await tx.auditLog.create({ data: { userId: actor.id, action: "CREATE", entity: "Calendar", entityId: calendar.id } });
        return success;
      }

      const calendar = await tx.calendar.findUnique({
        where: { id: command.id },
        select: { systemKey: true },
      });
      if (!calendar || !canSeeCalendar(actor, calendar.systemKey)) return { ok: false, error: unavailable } as const;

      if (command.operation === "delete") {
        if (calendar.systemKey !== null) return { ok: false, error: "Los calendarios del sistema están protegidos." } as const;
        // Occurrences can override the series calendar. Those references live in recurrence JSON.
        const references = await tx.$queryRaw<{ related: boolean }[]>`
          SELECT EXISTS (
            SELECT 1 FROM "CalendarEvent"
            WHERE jsonb_path_exists("recurrence", '$.overrides[*].fields.calendarId ? (@ == $calendarId)',
              jsonb_build_object('calendarId', ${command.id}::text))
          ) AS related
        `;
        if (references[0]?.related) return { ok: false, error: linked } as const;
        await tx.calendar.delete({ where: { id: command.id } });
      } else {
        await tx.calendar.update({ where: { id: command.id }, data: { name: command.name, color: command.color } });
      }
      await tx.auditLog.create({
        data: {
          userId: actor.id, action: command.operation === "delete" ? "DELETE" : "UPDATE",
          entity: "Calendar", entityId: command.id,
        },
      });
      return success;
    }, { isolationLevel: "Serializable" });
    if (result.ok) revalidateCalendars();
    return result;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2003") return { ok: false, error: linked } as const;
      if (error.code === "P2025") return { ok: false, error: unavailable } as const;
      if (error.code === "P2034") return { ok: false, error: "Hubo un cambio simultáneo. Vuelve a intentarlo." } as const;
    }
    throw error;
  }
}

export async function setCalendarVisibility(rawId: string, rawVisible: boolean) {
  const actor = await requirePermission("work.read");
  const id = idSchema.parse(rawId);
  const visible = z.boolean().parse(rawVisible);
  const calendar = await db.calendar.findUnique({ where: { id }, select: { systemKey: true } });
  if (!calendar || !canSeeCalendar(actor, calendar.systemKey)) throw new Error(unavailable);

  await db.calendarPreference.upsert({
    where: { userId_calendarId: { userId: actor.id, calendarId: id } },
    create: { userId: actor.id, calendarId: id, visible },
    update: { visible },
  });
  revalidateCalendars();
}
