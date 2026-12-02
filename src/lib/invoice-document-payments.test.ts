import { describe, expect, it } from "vitest";
import { invoiceDocumentPayments } from "./invoice-document-payments";
import { commercialDocumentTotals } from "./documents";
import { documentPreview } from "./document-preview";
import { documentTemplateSchema } from "./document-template";

const when = new Date("2026-11-27T17:00:00Z");
const payment = (amount: string, paidAt: Date | null = when) => ({ amount, paidAt, method: "BANK", receiptReference: "123" });
describe("datos de factura y plantilla", () => {
  it("cuenta el abono global una sola vez y añade solo saldos recibidos", () => {
    const rows = invoiceDocumentPayments(payment("700000"), [
      { name: "Trabajo A", milestones: [{ ...payment("421686.75"), sequence: 1 }, { ...payment("98343.25"), sequence: 2 }] },
      { name: "Trabajo B", milestones: [{ ...payment("278313.25"), sequence: 1 }, { ...payment("64906.55", null), sequence: 2 }] },
    ], [{ code: "BANK", label: "Transferencia bancaria" }]);
    expect(rows.map(row => row.amount)).toEqual(["700000", "98343.25"]);
    expect(rows[0].method).toBe("Transferencia bancaria");
    const totals = commercialDocumentTotals({ ...documentPreview("INVOICE", {}), total: "863249.80", payments: rows });
    expect(totals.paid.toFixed(2)).toBe("798343.25");
    expect(totals.balance.toFixed(2)).toBe("64906.55");
  });
  it("no incluye movimientos sin recibir, de cero ni rutas de adjuntos", () => {
    const rows = invoiceDocumentPayments({ ...payment("100"), receiptReference: "attachment:private-id" }, [{name:"Trabajo",milestones:[{...payment("0"),sequence:2}]}], []);
    expect(rows).toHaveLength(1);
    expect(rows[0].reference).toBeUndefined();
  });
  it("presenta el descuento una vez y mantiene el saldo de pagos personalizados", () => {
    const totals = commercialDocumentTotals(documentPreview("INVOICE", {}));
    expect(totals.lineTotals.map(value=>value.toFixed(2))).toEqual(["600000.00", "250000.00"]);
    expect(totals.subtotal.minus(totals.discount).eq(totals.total)).toBe(true);
    expect(totals.balance.toFixed(2)).toBe("265000.00");
    const paid = commercialDocumentTotals({ ...documentPreview("INVOICE", {}), payments: [{label:"Pago completo",amount:"765000",paidAt:when}] });
    expect(paid.balance.toFixed(2)).toBe("0.00");
  });
  it("valida y conserva los campos editables de las plantillas", () => {
    const result = documentTemplateSchema.parse({companyName:"Mi empresa",bankAccounts:"Banco: 123\nLlave: ejemplo",footer:"Mi pie",documentTitle:"Cuenta de cobro"});
    expect(result.bankAccounts).toContain("Llave: ejemplo");
    expect(result.footer).toBe("Mi pie");
    expect(documentTemplateSchema.safeParse({companyName:"X",footer:"x".repeat(251)}).success).toBe(false);
  });
});
