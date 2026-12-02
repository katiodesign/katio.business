import Decimal from "decimal.js";

type Milestone = { id: string; sequence: number; amount: { toString(): string }; paidAt: Date | null };

export function pendingWorkMilestones(milestones: Milestone[], hasQuotePayment: boolean) {
  return milestones
    .filter(milestone => !milestone.paidAt && (milestone.sequence === 1 || milestone.sequence === 2)
      && (!hasQuotePayment || milestone.sequence === 2) && new Decimal(milestone.amount.toString()).gt(0))
    .sort((first, second) => first.sequence - second.sequence);
}

// Divide in cents and assign rounding remainders to the largest fractional shares.
export function allocateWorkPayment(balances: string[], amount: string) {
  const cents = balances.map(balance => BigInt(new Decimal(balance).mul(100).toFixed(0)));
  const total = cents.reduce((sum, balance) => sum + balance, 0n);
  const payment = BigInt(new Decimal(amount).mul(100).toFixed(0));
  if (payment <= 0n || payment > total) throw new Error("El pago debe ser mayor que cero y no superar el saldo pendiente.");

  const shares = cents.map(balance => payment * balance / total);
  const remainders = cents.map((balance, index) => ({ index, remainder: payment * balance % total }))
    .sort((first, second) => first.remainder > second.remainder ? -1 : first.remainder < second.remainder ? 1 : 0);
  const remaining = Number(payment - shares.reduce((sum, share) => sum + share, 0n));
  for (const { index } of remainders.slice(0, remaining)) shares[index]++;
  if (payment < BigInt(cents.length)) throw new Error("El abono debe cubrir al menos un centavo por tarea.");
  const unfunded = shares.flatMap((share, index) => share === 0n ? [index] : []);
  let nextUnfunded = 0;
  for (const { index } of remainders) {
    while (shares[index] > 1n && nextUnfunded < unfunded.length) {
      shares[index]--;
      shares[unfunded[nextUnfunded++]]++;
    }
    if (nextUnfunded === unfunded.length) break;
  }
  return shares.map(share => new Decimal(share.toString()).div(100).toFixed(2));
}
