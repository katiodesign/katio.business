import {catalogHourlyPrice, type PricingSettings} from "./pricing";
import Decimal from "decimal.js";
import type { Prisma } from "@/generated/prisma/client";
import type { ImportRow } from "./catalog-transfer";

export const importCatalogInclude = { components: { select: { componentId: true, quantity: true } } } satisfies Prisma.CatalogItemInclude;
type CatalogItem = Prisma.CatalogItemGetPayload<{ include: typeof importCatalogInclude }>;

export function catalogImportFields(row: ImportRow) {
  return {
    name: row.name, description: row.description, category: row.category,
    contractType: row.contractType, periodicity: row.contractType === "RECURRING" ? row.periodicity || null : null,
    price: row.price, internalCost: row.internalCost, active: row.active, isBundle: row.isBundle,
    pricingHours: row.pricingHours || null, pricingDirectCost: row.pricingDirectCost || (row.pricingHours ? "0" : null),
    pricingManual: row.pricingManual, bundleFactor: row.bundleFactor,
  };
}

function nameKey({ name, category }: Pick<ImportRow, "name" | "category">) {
  return JSON.stringify([name.trim().toLowerCase(), category.trim().toLowerCase()]);
}

export function planCatalogImport(rows: ImportRow[], items: CatalogItem[], settings?: PricingSettings) {
  const byId = new Map(items.map(item => [item.id, item]));
  const byName = new Map<string, CatalogItem[]>();
  for (const item of items) {
    const key = nameKey(item);
    const matches = byName.get(key) ?? [];
    matches.push(item);
    byName.set(key, matches);
  }
  const sourceIds = new Set<string>();
  const targetIds = new Set<string>();
  const seenNames = new Set<string>();
  return rows.map(source => {
    let row = source;
    const key = nameKey(row);
    const named = byName.get(key) ?? [];
    const bySource = byId.get(row.id);
    const target = bySource ?? (named.length === 1 ? named[0] : undefined);
    row = resolveImportPricing(row, target, settings);
    let error: string | undefined;
    if (named.some(item => item.id !== target?.id)) error = "El nombre y la categoría coinciden con otro registro. Revisa el identificador.";
    else if ((row.id && sourceIds.has(row.id)) || (target && targetIds.has(target.id)) || seenNames.has(key)) {
      error = "La fila apunta a un producto que ya aparece en el archivo.";
    }
    if (!error) {
      if (row.id) sourceIds.add(row.id);
      if (target) targetIds.add(target.id);
      seenNames.add(key);
    }
    return { row, target, error };
  });
}

export function isIdenticalCatalogItem(row: ImportRow, target: CatalogItem, resolveId: (id: string) => string) {
  const fields = catalogImportFields(row);
  const decimalFields = ["price", "internalCost", "pricingHours", "pricingDirectCost", "bundleFactor"] as const;
  const valueFields = ["name", "description", "category", "contractType", "periodicity", "active", "isBundle", "pricingManual"] as const;
  const components = new Map(target.components.map(component => [component.componentId, component.quantity]));
  return valueFields.every(key => target[key] === fields[key])
    && decimalFields.every(key => {
      const value = fields[key];
      const stored = target[key];
      return value === null || stored === null ? value === stored : new Decimal(stored.toString()).eq(value);
    })
    && components.size === row.components.length
    && new Set(row.components.map(component => resolveId(component.id))).size === row.components.length
    && row.components.every(component => components.get(resolveId(component.id))?.eq(component.quantity));
}

export function resolveImportPricing(row: ImportRow, target?: Pick<CatalogItem,"pricingHours"|"pricingDirectCost"|"pricingManual">, settings?: PricingSettings): ImportRow {
  if(!row.isBundle && !row.pricingHours && !row.pricingDirectCost && target?.pricingHours != null) row={...row,pricingHours:target.pricingHours.toString(),pricingDirectCost:target.pricingDirectCost?.toString()??"0",pricingManual:target.pricingManual};
  if(!row.isBundle && row.pricingHours!=="") {
    row={...row,pricingDirectCost:row.pricingDirectCost||"0"};
    if(settings){const result=catalogHourlyPrice(row.pricingHours,row.pricingDirectCost,settings);row={...row,internalCost:result.cost,...(!row.pricingManual?{price:result.price}:{})}}
  }
  return row;
}
