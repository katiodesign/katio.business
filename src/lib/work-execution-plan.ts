import Decimal from "decimal.js";
export type WorkExecutionPlan = {
  isBundle: boolean; totalHours: string | null; minutes: number | null;
  components: { name: string; quantity: string; hours: string | null }[];
};
type Part = { name: string; hours: string | null; quantity: string };
export function workExecutionPlan(isBundle: boolean, quantity: string, parts: Part[]): WorkExecutionPlan {
  const components = parts.map(part => {
    const units = new Decimal(part.quantity).mul(quantity);
    return { name: part.name, quantity: units.toString(), hours: part.hours === null ? null : new Decimal(part.hours).mul(units).toString() };
  });
  const known = components.length > 0 && components.every(part => part.hours !== null);
  const total = known ? components.reduce((sum, part) => sum.plus(part.hours!), new Decimal(0)) : null;
  const minutes = total?.mul(60).ceil().toNumber() ?? null;
  return { isBundle, components, totalHours: total?.toString() ?? null, minutes: minutes !== null && Number.isSafeInteger(minutes) ? minutes : null };
}
