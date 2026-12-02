import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  forbidden: vi.fn(() => { throw new Error("forbidden"); }),
  redirect: vi.fn((path: string) => { throw new Error(path); }),
  transaction: vi.fn(),
  findPayment: vi.fn(),
  findAssignment: vi.fn(),
  createPayment: vi.fn(),
  audit: vi.fn(),
}));
vi.mock("@/lib/access", () => ({ requirePermission: mocks.requirePermission }));
vi.mock("@/lib/db", () => ({ db: { $transaction: mocks.transaction } }));
vi.mock("next/navigation", () => ({ forbidden: mocks.forbidden, redirect: mocks.redirect }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { registerWorkCollaboratorPayment } from "./work-collaborator-payment-actions";

const workId = "ctestwork0000000000000000";
const paymentId = "6a1020d2-2b4b-4e08-8a07-6ab9a3668195";
const userId = "ctestuser0000000000000000";
const form = () => {
  const data = new FormData();
  for (const [key, value] of Object.entries({ userId, amount: "27500.50", paidAt: "2026-11-30", method: "CASH" })) {
    data.set(key, value);
  }
  return data;
};
const financeRole = (name: string) => ({
  id: "admin",
  roles: [{ role: { name, permissions: ["finance.read", "finance.create"].map(key => ({ permission: { key } })) } }],
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requirePermission.mockResolvedValue(financeRole("ADMIN"));
  mocks.findPayment.mockResolvedValue(null);
  mocks.findAssignment.mockResolvedValue([{ userId }]);
  mocks.transaction.mockImplementation(async callback => callback({
    $executeRaw: vi.fn(),
    $queryRaw: mocks.findAssignment,
    paymentMethod: { findUnique: async () => ({ active: true }) },
    workCollaboratorPayment: { findUnique: mocks.findPayment, create: mocks.createPayment },
    auditLog: { create: mocks.audit },
  }));
});

describe("pagos a colaboradores por trabajo", () => {
  it("exige administración incluso si el rol Usuario tiene permisos financieros", async () => {
    mocks.requirePermission.mockResolvedValue(financeRole("USER"));
    await expect(registerWorkCollaboratorPayment(workId, paymentId, "", form())).rejects.toThrow("forbidden");
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("rechaza colaboradores sin asignación e importes inválidos", async () => {
    const invalid = form();
    invalid.set("amount", "x");
    await expect(registerWorkCollaboratorPayment(workId, paymentId, "", invalid)).resolves.toContain("importe");
    expect(mocks.transaction).not.toHaveBeenCalled();
    mocks.findAssignment.mockResolvedValue([]);
    await expect(registerWorkCollaboratorPayment(workId, paymentId, "", form())).resolves.toContain("debe estar asignado");
    expect(mocks.createPayment).not.toHaveBeenCalled();
  });

  it("registra el pago en el trabajo y evita duplicarlo al reenviar", async () => {
    const result = () => registerWorkCollaboratorPayment(workId, paymentId, "", form());
    await expect(result()).rejects.toThrow(`/trabajos/${workId}`);
    expect(mocks.createPayment).toHaveBeenCalledWith({ data: {
      id: paymentId, workItemId: workId, userId, amount: "27500.50", paidAt: new Date("2026-11-30T17:00:00Z"), method: "CASH",
    } });
    mocks.findPayment.mockResolvedValue({ workItemId: workId });
    await expect(result()).rejects.toThrow(`/trabajos/${workId}`);
    expect(mocks.createPayment).toHaveBeenCalledTimes(1);
    expect(mocks.audit).toHaveBeenCalledTimes(1);
  });
});
