"use server";

import { refreshCatalogPricesInTransaction } from "@/lib/catalog-refresh";
import { pricingSettingsSchema } from "@/lib/pricing";
import { getMonthlyPricingExpenses } from "@/lib/pricing-expenses";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/access";
import { importRowSchema, readCatalogFile } from "@/lib/catalog-transfer";
import { catalogImportFields, importCatalogInclude, isIdenticalCatalogItem, planCatalogImport } from "@/lib/catalog-import-plan";

const previewRow = z.object({
  data: importRowSchema,
  target: z.object({ id: z.cuid(), updatedAt: z.iso.datetime() }).nullable(),
  kind: z.enum(["create", "replace", "identical"]),
});
export type PreviewState = {
  rows: z.infer<typeof previewRow>[];
  errors: { row: number; message: string }[];
  message: string;
  revision?: string;
};

async function authorized() {
  const actor = await requirePermission("catalog.create");
  await requirePermission("catalog.update");
  await requirePermission("finance.read");
  return actor;
}

export async function previewCatalogImport(_previous: PreviewState, form: FormData): Promise<PreviewState> {
  await authorized();
  const file = form.get("file");
  if (!(file instanceof File) || !file.size) return { rows: [], errors: [], message: "Selecciona un archivo." };

  try {
    const { rows, rowNumbers, errors } = await readCatalogFile(file);
    const current = await db.catalogItem.findMany({ include: importCatalogInclude });
    const setting = pricingSettingsSchema.safeParse((await db.appSetting.findUnique({where:{key:"PRICING"}}))?.value);
    const settings = setting.success ? {...setting.data,monthlyExpenses:await getMonthlyPricingExpenses()} : undefined;
    const plan = planCatalogImport(rows, current, settings);
    const aliases = new Map(plan.flatMap(({ row, target, error }) => !error && row.id && target ? [[row.id, target.id] as const] : []));
    const resolve = (id: string) => aliases.get(id) ?? id;
    const components = new Set(current.filter(item => !item.isBundle).map(item => item.id));
    for (const { row, target, error } of plan) {
      if (!error && !row.isBundle && (target || row.id)) components.add(target?.id ?? row.id);
    }
    const accepted: PreviewState["rows"] = [];
    for (const [index, { row, target, error }] of plan.entries()) {
      const componentIds = row.components.map(component => resolve(component.id));
      if (error || new Set(componentIds).size !== componentIds.length || componentIds.some(id => !components.has(id) || id === (target?.id ?? row.id))) {
        errors.push({ row: rowNumbers[index], message: error ?? "Revisa los componentes. Deben existir, ser individuales y aparecer una sola vez." });
        continue;
      }
      accepted.push({
        data: row,
        target: target ? { id: target.id, updatedAt: target.updatedAt.toISOString() } : null,
        kind: !target ? "create" : isIdenticalCatalogItem(row, target, resolve) ? "identical" : "replace",
      });
    }
    return { rows: accepted, errors: errors.sort((a, b) => a.row - b.row), message: "Revisa las filas antes de confirmar la importación.", revision: crypto.randomUUID() };
  } catch (error) {
    return { rows: [], errors: [], message: error instanceof Error ? error.message : "Archivo inválido." };
  }
}

class ImportConflict extends Error {}

export async function confirmCatalogImport(_previous: string, form: FormData): Promise<string> {
  const actor = await authorized();
  const serialized = String(form.get("rows") || "");
  if (serialized.length > 1_000_000) return "La importación es demasiado grande.";
  let raw: unknown;
  try { raw = JSON.parse(serialized); } catch { return "Vuelve a cargar el archivo para generar la vista previa."; }
  const parsed = z.array(previewRow).max(500).safeParse(raw);
  const selected = z.array(z.coerce.number().int().nonnegative()).max(500).safeParse(form.getAll("selected"));
  if (!parsed.success || !selected.success || !selected.data.length || new Set(selected.data).size !== selected.data.length
    || selected.data.some(index => index >= parsed.data.length)) return "Selecciona las filas válidas que deseas importar.";
  const replacements = new Set(form.getAll("replace").map(String));

  try {
    await db.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('catalog-pricing-refresh'))`;
      const current = await tx.catalogItem.findMany({ include: importCatalogInclude });
      const plan = planCatalogImport(parsed.data.map(entry => entry.data), current);
      const aliases = new Map(plan.flatMap(({ row, target, error }) => !error && row.id && target ? [[row.id, target.id] as const] : []));
      const resolve = (id: string) => aliases.get(id) ?? id;
      const changes = [];
      for (const index of selected.data) {
        const { row, target, error } = plan[index];
        const expected = parsed.data[index].target;
        if (error) throw new ImportConflict(error);
        if ((target?.id ?? null) !== (expected?.id ?? null) || (target && target.updatedAt.toISOString() !== expected?.updatedAt)) {
          throw new ImportConflict(`El catálogo cambió para «${row.name}». Genera una nueva vista previa.`);
        }
        if (target && isIdenticalCatalogItem(row, target, resolve)) continue;
        if (target && !replacements.has(String(index))) throw new ImportConflict(`Elige «Reemplazar» para actualizar «${row.name}».`);
        const data = catalogImportFields(row);
        const item = target ? await tx.catalogItem.update({ where: { id: target.id }, data })
          : await tx.catalogItem.create({ data: { ...data, ...(row.id ? { id: row.id } : {}) } });
        changes.push({ item, row, replaced: !!target });
      }
      for (const { item, row } of changes) {
        await tx.catalogBundleComponent.deleteMany({ where: { bundleId: item.id } });
        if (!row.isBundle) continue;
        const parts = row.components.map(component => ({ bundleId: item.id, componentId: resolve(component.id), quantity: component.quantity }));
        const ids = parts.map(part => part.componentId);
        const count = await tx.catalogItem.count({ where: { id: { in: ids }, isBundle: false } });
        if (count !== parts.length || ids.includes(item.id)) {
          throw new ImportConflict(`Componentes inválidos para «${row.name}». Selecciona también los componentes nuevos que necesita.`);
        }
        await tx.catalogBundleComponent.createMany({ data: parts });
      }
      const affectedBundle = await tx.catalogBundleComponent.findFirst({
        where: { componentId: { in: changes.filter(({ row }) => row.isBundle).map(({ item }) => item.id) } },
        select: { component: { select: { name: true } }, bundle: { select: { name: true } } },
      });
      if (affectedBundle) {
        throw new ImportConflict(`«${affectedBundle.component.name}» es un componente de «${affectedBundle.bundle.name}» y debe seguir siendo individual.`);
      }
      await refreshCatalogPricesInTransaction(tx);
      if (changes.length) await tx.auditLog.create({ data: {
        userId: actor.id, action: "IMPORT", entity: "CatalogItem",
        metadata: { rows: changes.length, replaced: changes.filter(change => change.replaced).length },
      } });
    }, { isolationLevel: "Serializable", timeout: 30000 });
  } catch (error) {
    return error instanceof ImportConflict ? error.message : "No se pudo aplicar la importación. Revisa el archivo y vuelve a generar la vista previa.";
  }
  redirect("/catalogo");
}
