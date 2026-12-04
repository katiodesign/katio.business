import { periodicity } from "@/lib/format";
import type { Periodicity, Prisma } from "@/generated/prisma/client";

export const catalogGroupingOptions = [
  { value: "category", label: "Categoría" },
  { value: "itemType", label: "Tipo de elemento" },
  { value: "contractType", label: "Contratación" },
  { value: "periodicity", label: "Periodicidad" },
  { value: "none", label: "Sin agrupar" },
] as const;

export type CatalogGrouping = typeof catalogGroupingOptions[number]["value"];

export function catalogGrouping(value?: string): CatalogGrouping {
  return catalogGroupingOptions.find(option => option.value === value)?.value ?? "category";
}

export function catalogGroupOrder(group: CatalogGrouping): Prisma.CatalogItemOrderByWithRelationInput[] {
  const field = group === "itemType" ? "isBundle" : group;
  return [...(field === "none" ? [] : [{ [field]: "asc" as const }]), { name: "asc" }, { id: "asc" }];
}

export function catalogGroupLabel(row: { category: string; isBundle: boolean; contractType: string; periodicity: Periodicity | null }, group: CatalogGrouping): string {
  switch (group) {
    case "category": return row.category;
    case "itemType": return row.isBundle ? "Combo" : "Individual";
    case "contractType": return row.contractType === "ONE_TIME" ? "Único" : "Recurrente";
    case "periodicity": return row.periodicity ? periodicity(row.periodicity) : "Sin periodicidad";
    case "none": return "";
  }
}
