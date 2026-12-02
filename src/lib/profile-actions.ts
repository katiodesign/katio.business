"use server";

import { compare, hash } from "bcryptjs";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/access";
import { db } from "@/lib/db";

export type ProfileFormState = {
  success?: string;
  error?: string;
  fields?: Partial<Record<"name" | "theme" | "current" | "next" | "confirm", string>>;
};

const nameSchema = z.string().trim().min(2).max(180);
const themeSchema = z.enum(["system", "light", "dark"]);

export async function updateMyName(_state: ProfileFormState, form: FormData): Promise<ProfileFormState> {
  const actor = await requireUser();
  const name = nameSchema.safeParse(form.get("name"));
  if (!name.success) return { fields: { name: "Escribe un nombre de 2 a 180 caracteres." } };

  try {
    await db.user.update({ where: { id: actor.id }, data: { name: name.data } });
  } catch {
    return { error: "No se pudo guardar el nombre. Inténtalo de nuevo." };
  }
  revalidatePath("/", "layout");
  return { success: "Nombre actualizado." };
}

export async function updatePreferences(_state: ProfileFormState, form: FormData): Promise<ProfileFormState> {
  const actor = await requireUser();
  const theme = themeSchema.safeParse(form.get("theme"));
  if (!theme.success) return { fields: { theme: "Selecciona una opción de apariencia." } };

  try {
    await db.user.update({ where: { id: actor.id }, data: { theme: theme.data } });
    (await cookies()).set("katio-theme", theme.data, { sameSite: "lax", httpOnly: true, path: "/", maxAge: 31536000 });
  } catch {
    return { error: "No se pudo aplicar la apariencia. Inténtalo de nuevo." };
  }
  revalidatePath("/", "layout");
  return { success: "Apariencia guardada." };
}

export async function changeMyPassword(_state: ProfileFormState, form: FormData): Promise<ProfileFormState> {
  const actor = await requireUser();
  const current = form.get("current");
  const next = form.get("next");
  const confirm = form.get("confirm");
  if (typeof current !== "string" || !current) return { fields: { current: "Ingresa tu contraseña actual." } };
  if (typeof next !== "string" || next.length < 14 || next.length > 128) {
    return { fields: { next: "Usa entre 14 y 128 caracteres." } };
  }
  if (typeof confirm !== "string" || next !== confirm) return { fields: { confirm: "Las contraseñas nuevas no coinciden." } };

  try {
    if (!await compare(current, actor.passwordHash)) return { fields: { current: "La contraseña actual es incorrecta." } };
    const passwordHash = await hash(next, 12);
    const changed = await db.$transaction(async tx => {
      const result = await tx.user.updateMany({
        where: { id: actor.id, active: true, sessionVersion: actor.sessionVersion, passwordHash: actor.passwordHash },
        data: { passwordHash, sessionVersion: { increment: 1 } },
      });
      if (!result.count) return false;
      await tx.auditLog.create({ data: { userId: actor.id, action: "PASSWORD_CHANGE", entity: "User", entityId: actor.id } });
      return true;
    });
    if (!changed) return { error: "La cuenta cambió durante la operación. Vuelve a iniciar sesión e inténtalo de nuevo." };
  } catch {
    return { error: "No se pudo cambiar la contraseña. Inténtalo de nuevo." };
  }
  redirect("/acceso");
}
