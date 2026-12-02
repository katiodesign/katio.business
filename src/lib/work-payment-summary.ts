import Decimal from "decimal.js";

export function workPaymentSummary(total: Decimal.Value, payments: { amount: { toString(): string }; paidAt: unknown }[]) {
  const value = new Decimal(total);
  const paid = payments.filter(payment => payment.paidAt).reduce((sum, payment) => sum.plus(payment.amount.toString()), new Decimal(0));
  const balance = Decimal.max(0, value.minus(paid));
  const status = balance.isZero() ? "paid" : paid.gt(0) ? "partial" : "unpaid";
  const percentage = value.gt(0) ? Decimal.min(100, paid.div(value).mul(100)).toDecimalPlaces(1).toNumber() : 100;
  return { paid, balance, status, percentage, label: status === "paid" ? "Pagado" : status === "partial" ? `${percentage} % pagado` : "Pago pendiente" };
}
