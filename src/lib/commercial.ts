import Decimal from "decimal.js";
import { calculateQuote, splitPayment } from "./money";

export type PricedLine = { quantity: Decimal.Value; unitPrice: Decimal.Value; contractType: "ONE_TIME" | "RECURRING" };

/** Reparte el total negociado entre líneas; el último peso absorbe el redondeo. */
export function allocateQuote(lines: PricedLine[], multiplier: Decimal.Value, discountType: "FIXED" | "PERCENT", discount: Decimal.Value) {
  const { total } = calculateQuote(lines, multiplier, discountType, discount);
  const weights = lines.map(line => new Decimal(line.quantity).mul(line.unitPrice));
  const weightTotal = weights.reduce((sum, weight) => sum.plus(weight), new Decimal(0));
  let assigned = new Decimal(0);
  let cumulativeWeight = new Decimal(0);
  const values = weights.map((weight, index) => {
    cumulativeWeight = cumulativeWeight.plus(weight);
    const value = index === weights.length - 1
      ? total.minus(assigned)
      : weightTotal.isZero() ? new Decimal(0) : total.mul(cumulativeWeight).div(weightTotal).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).minus(assigned);
    assigned = assigned.plus(value);
    return value;
  });
  const initialPayment = values.reduce((sum, value, index) => sum.plus(lines[index].contractType === "ONE_TIME" ? splitPayment(value).first : value), new Decimal(0));
  return { values, total, initialPayment };
}

export function nextPeriod(start: Date, periodicity: "MONTHLY" | "QUARTERLY" | "YEARLY") {
  const result = new Date(start);
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + { MONTHLY: 1, QUARTERLY: 3, YEARLY: 12 }[periodicity]);
  result.setUTCDate(Math.min(day, new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate()));
  return result;
}

/** Recurring periods are paid in full; distribute the work deposit without losing cents. */
export function allocateInitialPayment(values: Decimal[], lines: PricedLine[], custom?: string) {
  const total = values.reduce((sum, value) => sum.plus(value), new Decimal(0));
  const recurring = values.reduce((sum, value, i) => sum.plus(lines[i].contractType === "RECURRING" ? value : 0), new Decimal(0));
  if (custom === undefined) return values.map((value, i) => lines[i].contractType === "RECURRING" ? value : splitPayment(value).first);
  const amount = new Decimal(custom);
  if (!amount.isFinite() || amount.lte(0) || amount.gt(total) || amount.lt(recurring)) throw new Error("El abono debe ser mayor que cero, cubrir los servicios recurrentes y no superar el total.");
  const workTotal = total.minus(recurring), deposit = amount.minus(recurring);
  let cumulative = new Decimal(0), assigned = new Decimal(0);
  return values.map((value, i) => {
    if (lines[i].contractType === "RECURRING") return value;
    cumulative = cumulative.plus(value);
    const next = workTotal.isZero() ? new Decimal(0) : deposit.mul(cumulative).div(workTotal).toDecimalPlaces(2);
    const result = next.minus(assigned); assigned = next; return result;
  });
}
