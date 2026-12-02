import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  update: vi.fn(), updateMany: vi.fn(), audit: vi.fn(), cookie: vi.fn(), compare: vi.fn(), hash: vi.fn(),
  revalidate: vi.fn(), redirect: vi.fn((path: string) => { throw new Error(path); }),
}));
vi.mock("@/lib/access", () => ({
  requireUser: async () => ({ id: "signed-in-user", passwordHash: "old-hash", sessionVersion: 4 }),
}));
vi.mock("@/lib/db", () => ({
  db: { user: { update: mocks.update }, $transaction: async (run: (tx: unknown) => unknown) => run({
    user: { updateMany: mocks.updateMany }, auditLog: { create: mocks.audit },
  }) },
}));
vi.mock("bcryptjs", () => ({ compare: mocks.compare, hash: mocks.hash }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("next/headers", () => ({ cookies: async () => ({ set: mocks.cookie }) }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));

import { changeMyPassword, updateMyName, updatePreferences } from "./profile-actions";

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}
const next = "nueva-clave-de-prueba";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.compare.mockResolvedValue(true);
  mocks.hash.mockResolvedValue("new-hash");
  mocks.updateMany.mockResolvedValue({ count: 1 });
});

describe("Mi perfil", () => {
  it("actualiza únicamente el nombre del usuario autenticado y devuelve confirmación", async () => {
    await expect(updateMyName({}, form({ name: "   Nombre de prueba  ", userId: "otro" }))).resolves.toHaveProperty("success");
    expect(mocks.update).toHaveBeenCalledWith({ where: { id: "signed-in-user" }, data: { name: "Nombre de prueba" } });
    await expect(updateMyName({}, form({ name: "   " }))).resolves.toHaveProperty("fields.name");
    expect(mocks.update).toHaveBeenCalledTimes(1);
  });

  it("guarda un tema válido en la cuenta y actualiza la cookie", async () => {
    await expect(updatePreferences({}, form({ theme: "oscuro" }))).resolves.toHaveProperty("fields.theme");
    await expect(updatePreferences({}, form({ theme: "dark" }))).resolves.toHaveProperty("success");
    expect(mocks.update).toHaveBeenCalledOnce();
    expect(mocks.cookie).toHaveBeenCalledWith("katio-theme", "dark", expect.objectContaining({ httpOnly: true }));
  });

  it("devuelve errores junto al campo y conserva la sesión cuando la contraseña es incorrecta", async () => {
    await expect(changeMyPassword({}, form({ current: "actual", next, confirm: "otra" }))).resolves.toHaveProperty("fields.confirm");
    mocks.compare.mockResolvedValue(false);
    await expect(changeMyPassword({}, form({ current: "actual", next, confirm: next }))).resolves.toHaveProperty("fields.current");
    expect(mocks.updateMany).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("invalida las sesiones solo cuando logra cambiar la contraseña", async () => {
    const data = form({ current: "actual", next, confirm: next });
    mocks.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(changeMyPassword({}, data)).resolves.toHaveProperty("error");
    expect(mocks.audit).not.toHaveBeenCalled();

    await expect(changeMyPassword({}, data)).rejects.toThrow("/acceso");
    expect(mocks.updateMany).toHaveBeenLastCalledWith({
      where: { id: "signed-in-user", active: true, sessionVersion: 4, passwordHash: "old-hash" },
      data: { passwordHash: "new-hash", sessionVersion: { increment: 1 } },
    });
    expect(mocks.audit).toHaveBeenCalledOnce();
  });
});
