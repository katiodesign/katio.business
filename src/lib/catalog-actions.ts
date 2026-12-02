"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/access";
import { canAccess } from "@/lib/permissions";
import { catalogSchema, catalogPricingInputsSchema } from "@/lib/schemas";
import Decimal from "decimal.js";

const idSchema = z.cuid();
export async function updateBundle(itemId:string, form:FormData) {
 const actor=await requirePermission("catalog.update"), id=idSchema.parse(itemId);
 const raw=Object.fromEntries(form); raw.internalCost="0";
 const data=catalogSchema.parse(raw);
 const ids=form.getAll("component").map(value=>idSchema.parse(String(value)));
 const quantities=ids.map(componentId=>z.string().regex(/^[1-9]\d*$/).parse(form.get(`qty_${componentId}`)));
 const manual=z.array(z.object({id:z.string().uuid(),name:z.string().trim().min(2).max(180),quantity:z.string().regex(/^[1-9]\d*$/),contractType:z.enum(["ONE_TIME","RECURRING"]),periodicity:z.enum(["","MONTHLY","QUARTERLY","YEARLY"]),price:z.string().regex(/^\d+(\.\d{1,2})?$/),description:z.string().trim().max(5000)}).refine(c=>c.contractType!=="RECURRING"||!!c.periodicity)).max(100).parse(JSON.parse(String(form.get("manualComponents")||"[]")));
 const factor=z.enum(["1","0.95","0.9","0.85","0.8"]).parse(form.get("bundleFactor"));
 if ((!ids.length&&!manual.length)||ids.length+manual.length>100||new Set(ids).size!==ids.length) throw new Error("Selecciona componentes únicos.");
 await db.$transaction(async tx=>{
  const current=await tx.catalogItem.findUniqueOrThrow({where:{id},include:{components:true}});
  if(!current.isBundle) throw new Error("Este elemento no es un combo.");
  const existing=new Set(current.components.map(c=>c.componentId));
  const parts=await tx.catalogItem.findMany({where:{id:{in:ids},isBundle:false}});
  if(parts.length!==ids.length||parts.some(p=>!p.active&&!existing.has(p.id))) throw new Error("Un componente no está disponible.");
  const created=await Promise.all(manual.map(c=>tx.catalogItem.create({data:{name:c.name,category:data.category,contractType:c.contractType,periodicity:c.contractType==="RECURRING"?(c.periodicity||null):null,price:c.price,description:c.description,internalCost:0,pricingManual:true}})));
  const byId=new Map(parts.map(part=>[part.id,part]));
  const subtotal=ids.reduce((sum,key,i)=>sum.plus(new Decimal(byId.get(key)!.price.toString()).mul(quantities[i])),new Decimal(0)).plus(manual.reduce((sum,c)=>sum.plus(new Decimal(c.price).mul(c.quantity)),new Decimal(0)));
  const cost=ids.reduce((sum,key,i)=>sum.plus(new Decimal(byId.get(key)!.internalCost.toString()).mul(quantities[i])),new Decimal(0));
  const manualPrice=form.get("pricingManual")==="on";
  await tx.catalogBundleComponent.deleteMany({where:{bundleId:id}});
  await tx.catalogItem.update({where:{id},data:{name:data.name,description:data.description,category:data.category,contractType:data.contractType,periodicity:data.contractType==="RECURRING"?data.periodicity||null:null,pricingManual:manualPrice,bundleFactor:factor,price:manualPrice?data.price:subtotal.mul(factor).toFixed(2),internalCost:cost.toFixed(2),components:{create:[...ids.map((key,i)=>({componentId:key,quantity:quantities[i]})),...created.map((part,i)=>({componentId:part.id,quantity:manual[i].quantity}))]}}});
  await tx.auditLog.create({data:{userId:actor.id,action:"UPDATE",entity:"CatalogItem",entityId:id}});
 });
 redirect(`/catalogo/${id}`);
}
export async function deleteCatalogItem(itemId:string,form:FormData){
 const actor=await requirePermission("catalog.update"),id=idSchema.parse(itemId);
 if(form.get("confirm")!=="DELETE")throw new Error("Confirma la eliminación del elemento.");
 await db.$transaction(async tx=>{
  const item=await tx.catalogItem.findUniqueOrThrow({where:{id},select:{name:true}});
  const [quotes,bundles]=await Promise.all([tx.quoteLine.count({where:{catalogId:id}}),tx.catalogBundleComponent.count({where:{componentId:id}})]);
  if(quotes||bundles)throw new Error("Este elemento está vinculado a cotizaciones o combos. Puedes desactivarlo para conservar el historial.");
  await tx.catalogBundleComponent.deleteMany({where:{bundleId:id}});
  await tx.catalogItem.delete({where:{id}});
  await tx.auditLog.create({data:{userId:actor.id,action:"DELETE",entity:"CatalogItem",entityId:id,metadata:{name:item.name}}});
 });
 redirect("/catalogo");
}
export async function updateCatalogItem(itemId: string, form: FormData) {
  const actor = await requirePermission("catalog.update"); const id = idSchema.parse(itemId);
  const raw = Object.fromEntries(form); const canSeeCost = canAccess(actor.roles.map(r=>r.role),"finance.read");
  if (!canSeeCost) raw.internalCost = "0";
  const data = catalogSchema.parse(raw);
  const pricingInputs = canSeeCost && raw.pricingHours !== undefined && raw.preserveLegacyPricing !== "true" ? catalogPricingInputsSchema.parse(raw) : null;
  await db.$transaction(async tx => {
    const current=await tx.catalogItem.findUniqueOrThrow({where:{id},select:{isBundle:true}});
    await tx.catalogItem.update({where:{id},data:{...(current.isBundle?{pricingManual:form.get("bundleManual")==="on"}:{}),name:data.name,description:data.description,category:data.category,contractType:data.contractType,periodicity:data.contractType==="RECURRING"?data.periodicity||null:null,price:data.price,...(canSeeCost?{internalCost:data.internalCost,...(pricingInputs ? {...pricingInputs,pricingManual:form.get("pricingManual")==="on"} : {})}:{})}});
    await tx.auditLog.create({data:{userId:actor.id,action:"UPDATE",entity:"CatalogItem",entityId:id}});
  });
  redirect(`/catalogo/${id}`);
}
export async function setCatalogActive(itemId:string,form:FormData){const actor=await requirePermission("catalog.update");const active=z.enum(["true","false"]).parse(form.get("active"))==="true";const id=idSchema.parse(itemId);await db.$transaction(async tx=>{await tx.catalogItem.update({where:{id},data:{active}});await tx.auditLog.create({data:{userId:actor.id,action:active?"ACTIVATE":"ARCHIVE",entity:"CatalogItem",entityId:id}})});redirect(`/catalogo/${id}`)}
export async function duplicateCatalogItem(itemId:string){const actor=await requirePermission("catalog.create");await requirePermission("catalog.read");const id=idSchema.parse(itemId);const canSeeCost=canAccess(actor.roles.map(r=>r.role),"finance.read");const copy=await db.$transaction(async tx=>{const original=await tx.catalogItem.findUniqueOrThrow({where:{id},include:{components:true}});const item=await tx.catalogItem.create({data:{name:`${original.name} (copia)`,description:original.description,category:original.category,contractType:original.contractType,periodicity:original.periodicity,price:original.price,internalCost:canSeeCost?original.internalCost:0,pricingHours:canSeeCost?original.pricingHours:null,pricingDirectCost:canSeeCost?original.pricingDirectCost:null,pricingManual:original.pricingManual,bundleFactor:original.bundleFactor,isBundle:original.isBundle,components:{create:original.components.map(c=>({componentId:c.componentId,quantity:c.quantity}))}}});await tx.auditLog.create({data:{userId:actor.id,action:"DUPLICATE",entity:"CatalogItem",entityId:item.id,metadata:{sourceId:id}}});return item});redirect(`/catalogo/${copy.id}`)}
export async function createBundle(form:FormData){const actor=await requirePermission("catalog.create");const raw=Object.fromEntries(form);if(!canAccess(actor.roles.map(r=>r.role),"finance.read"))raw.internalCost="0";const data=catalogSchema.parse(raw);const componentIds=form.getAll("component").map(value=>idSchema.parse(String(value)));const manual=z.array(z.object({id:z.string().uuid(),name:z.string().trim().min(2).max(180),quantity:z.string().regex(/^[1-9]\d*$/),contractType:z.enum(["ONE_TIME","RECURRING"]),periodicity:z.enum(["","MONTHLY","QUARTERLY","YEARLY"]),price:z.string().regex(/^\d+(\.\d{1,2})?$/),description:z.string().trim().max(5000)}).refine(component=>component.contractType!=="RECURRING"||!!component.periodicity)).max(100).parse(JSON.parse(String(form.get("manualComponents")||"[]")));if((!componentIds.length&&!manual.length)||new Set(componentIds).size!==componentIds.length)throw new Error("Selecciona componentes únicos.");const quantities=componentIds.map(id=>z.string().regex(/^[1-9]\d*$/, "La cantidad debe ser un número entero positivo.").parse(form.get(`qty_${id}`)));if(quantities.some(q=>Number(q)<=0))throw new Error("Las cantidades deben ser positivas.");await db.$transaction(async tx=>{const components=await tx.catalogItem.findMany({where:{id:{in:componentIds},active:true,isBundle:false}});if(components.length!==componentIds.length)throw new Error("Un componente no está disponible.");const manualItems=await Promise.all(manual.map(component=>tx.catalogItem.create({data:{name:component.name,category:data.category,contractType:component.contractType,periodicity:component.contractType==="RECURRING"?(component.periodicity||null):null,price:component.price,description:component.description,internalCost:0,pricingManual:true}})));const item=await tx.catalogItem.create({data:{name:data.name,description:data.description,category:data.category,contractType:data.contractType,periodicity:data.contractType==="RECURRING"?data.periodicity||null:null,price:data.price,internalCost:data.internalCost,isBundle:true,pricingManual:form.get("pricingManual")==="on",bundleFactor:z.enum(["1","0.95","0.9","0.85","0.8"]).parse(form.get("bundleFactor")),components:{create:[...componentIds.map((id,index)=>({componentId:id,quantity:quantities[index]})),...manualItems.map((part,index)=>({componentId:part.id,quantity:manual[index].quantity}))]}}});await tx.auditLog.create({data:{userId:actor.id,action:"CREATE",entity:"CatalogBundle",entityId:item.id}})});redirect("/catalogo")}
