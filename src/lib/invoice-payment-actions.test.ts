import { expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  redirect: vi.fn((path: string) => { throw new Error(path); }),
}));
vi.mock("@/lib/db", () => ({ db: { $transaction: mocks.transaction } }));
vi.mock("@/lib/access", () => ({ requirePermission: async () => ({ id: "test-user" }) }));
vi.mock("@/lib/payment-methods", async () => {
  const { z } = await import("zod");
  return { methodCode: z.string(), requireActiveMethod: vi.fn() };
});
vi.mock("@/lib/work-status-transition", () => ({ lockWorkStatus: vi.fn(), transitionWorkStatus: vi.fn() }));
vi.mock("@/lib/attachments", () => ({ attachmentPath: vi.fn(), preparePaymentReceipt: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));

import { registerBulkInvoicePayment } from "./invoice-payment-actions";

it("conserva los abonos, rechaza un formulario desactualizado y luego liquida los saldos", async () => {
  type Payment = { id: string; sequence: number; amount: string; paidAt: Date | null };
  const works = ["100.00", "300.00"].map((amount, index) => ({
    id: `work-${index}`,
    milestones: [{ id: `m-${index}`, sequence: 2, amount, paidAt: null }] as Payment[],
  }));
  const audit = vi.fn();
  mocks.transaction.mockImplementation(async callback => callback({
    $queryRaw: vi.fn(),
    invoice: { findFirst: async () => ({ quote: { lines: [{ id: "line-1" }, { id: "line-2" }], payment: { id: "initial" } } }) },
    workItem: { findMany: async () => works },
    paymentMilestone: {
      update: async ({ where, data }: { where: { id: string }; data: Partial<Payment> }) =>
        Object.assign(works.flatMap(work => work.milestones).find(payment => payment.id === where.id)!, data),
      create: async ({ data }: { data: Payment & { workItemId: string } }) =>
        works.find(work => work.id === data.workItemId)!.milestones.push({ ...data, id: data.workItemId + "-partial" }),
    },
    auditLog: { create: audit },
  }));

  const invoice = "ctestinvoice0000000000000";
  const form = new FormData();
  form.set("mode", "partial");
  form.set("amount", "100.00");
  form.set("paidAt", "2026-11-30");
  form.set("method", "nequi");
  await expect(registerBulkInvoicePayment(invoice, "400.00", "", form)).rejects.toThrow(`/facturacion/${invoice}`);
  expect(works.map(work => work.milestones.map(payment => [payment.amount, Boolean(payment.paidAt)])))
    .toEqual([[["75.00", false], ["25.00", true]], [["225.00", false], ["75.00", true]]]);
  await expect(registerBulkInvoicePayment(invoice, "400.00", "", form)).resolves.toContain("El saldo cambió");
  expect(audit).toHaveBeenCalledTimes(1);

  form.set("mode", "full");
  await expect(registerBulkInvoicePayment(invoice, "300.00", "", form)).rejects.toThrow(`/facturacion/${invoice}`);
  expect(works.every(work => work.milestones.every(payment => payment.paidAt))).toBe(true);
  expect(audit).toHaveBeenCalledTimes(2);
});
