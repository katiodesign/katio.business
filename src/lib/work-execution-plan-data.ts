import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { workExecutionPlan, type WorkExecutionPlan } from "./work-execution-plan";

export async function loadWorkExecutionPlans(client: Pick<Prisma.TransactionClient, "quoteLine" | "catalogItem">, sourceIds: string[]) {
  const lines = await client.quoteLine.findMany({ where: { id: { in: sourceIds } }, select: { id: true, catalogId: true, quantity: true } });
  const items = await client.catalogItem.findMany({ where: { id: { in: lines.flatMap(line => line.catalogId ? [line.catalogId] : []) } }, select: {
    id: true, name: true, isBundle: true, pricingHours: true,
    components: { select: { quantity: true, component: { select: { name: true, pricingHours: true } } } },
  } });
  const byId = new Map(items.map(item => [item.id, item]));
  const result = new Map<string, WorkExecutionPlan>();
  for (const line of lines) {
    const item = line.catalogId ? byId.get(line.catalogId) : undefined;
    if (!item) continue;
    result.set(line.id, workExecutionPlan(item.isBundle, line.quantity.toString(), item.isBundle
      ? item.components.map(part => ({ name: part.component.name, quantity: part.quantity.toString(), hours: part.component.pricingHours?.toString() ?? null }))
      : [{ name: item.name, quantity: "1", hours: item.pricingHours?.toString() ?? null }]));
  }
  return result;
}
