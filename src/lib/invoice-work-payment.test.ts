import { describe, expect, it } from "vitest";
import { allocateWorkPayment, pendingWorkMilestones } from "./invoice-work-payment";

describe("pago a todas las tareas de una factura", () => {
  it("reparte un abono proporcionalmente y conserva todos los centavos", () => {
    expect(allocateWorkPayment(["100.00", "200.00", "300.00"], "200.01"))
      .toEqual(["33.34", "66.67", "100.00"]);
    expect(allocateWorkPayment(["0.01", "0.01", "10.00"], "0.03"))
      .toEqual(["0.01", "0.01", "0.01"]);
    expect(() => allocateWorkPayment(["0.01", "0.01", "0.01"], "0.02")).toThrow();
  });

  it("liquida cada saldo pendiente por su valor exacto", () => {
    expect(allocateWorkPayment(["109747.75", "62713.00"], "172460.75"))
      .toEqual(["109747.75", "62713.00"]);
    expect(() => allocateWorkPayment(["100.00", "200.00"], "300.01")).toThrow();
  });

  it("solo incluye los cobros pendientes y excluye el abono ya registrado en la cotización", () => {
    const milestones = [
      { id: "first", sequence: 1, amount: "50.00", paidAt: null },
      { id: "balance", sequence: 2, amount: "25.00", paidAt: null },
      { id: "partial", sequence: 3, amount: "25.00", paidAt: new Date() },
      { id: "paid", sequence: 2, amount: "40.00", paidAt: new Date() },
      { id: "zero", sequence: 2, amount: "0.00", paidAt: null },
    ];
    expect(pendingWorkMilestones(milestones, true).map(milestone => milestone.id)).toEqual(["balance"]);
    expect(pendingWorkMilestones(milestones, false).map(milestone => milestone.id)).toEqual(["first", "balance"]);
  });
});
