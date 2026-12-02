import Decimal from "decimal.js";
import type { DocumentPayment } from "./documents";

type Payment = { amount: { toString(): string }; paidAt: Date | null; method: string | null; receiptReference: string | null };
/** The quote payment already includes all first installments and recurring services. */
export function invoiceDocumentPayments(initial: Payment | null, works: { name: string; milestones: (Payment & { sequence: number })[] }[], methods: { code: string; label: string }[]): DocumentPayment[] {
  const rows: DocumentPayment[] = [];
  const add = (payment: Payment, label: string) => {
    if (!payment.paidAt || new Decimal(payment.amount.toString()).lte(0)) return;
    rows.push({ label, amount: payment.amount.toString(), paidAt: payment.paidAt,
      method: methods.find(method => method.code === payment.method)?.label || payment.method || undefined,
      reference: payment.receiptReference?.startsWith("attachment:") ? undefined : payment.receiptReference || undefined });
  };
  if (initial) add(initial, "Abono inicial de la cotización");
  for (const work of works) for (const payment of work.milestones) {
    if (initial && payment.sequence === 1) continue;
    add(payment, `${payment.sequence === 2 ? "Pago del saldo" : "Abono"} · ${work.name}`);
  }
  return rows.sort((a, b) => a.paidAt.getTime() - b.paidAt.getTime());
}
