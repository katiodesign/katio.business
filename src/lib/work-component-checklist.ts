import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { WorkExecutionPlan } from "./work-execution-plan";
import { loadWorkExecutionPlans } from "./work-execution-plan-data";

export async function ensureComponentChecklist(tx: Prisma.TransactionClient, workId: string, plan: WorkExecutionPlan, userId: string) {
  if (!plan.isBundle || !plan.components.length) return;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'checklist:' + workId}))`;
  if (await tx.auditLog.findFirst({where:{entity:"WorkItem",entityId:workId,action:"COMPONENT_CHECKLIST_INIT"},select:{id:true}})) return;
  const existing = await tx.workChecklistItem.findMany({where:{workItemId:workId},orderBy:{position:"asc"},select:{text:true,position:true}});
  const texts = new Set(existing.map(item=>item.text));
  const pending = plan.components.map(part=>`${part.name} · ${part.quantity} unidad(es)${part.hours!==null?` · ${part.hours} h`:""}`).filter(text=>!texts.has(text));
  const position = existing.reduce((max,item)=>Math.max(max,item.position),-1)+1;
  if(existing.length+pending.length>500)throw new Error("No hay espacio en la lista para las actividades del combo.");
  if(pending.length)await tx.workChecklistItem.createMany({data:pending.map((text,index)=>({workItemId:workId,text,position:position+index}))});
  await tx.auditLog.create({data:{userId,action:"COMPONENT_CHECKLIST_INIT",entity:"WorkItem",entityId:workId,metadata:{activities:pending.length}}});
}

export async function initializeQuotedWorkChecklists(tx: Prisma.TransactionClient, sourceIds:string[], userId:string) {
  const plans=await loadWorkExecutionPlans(tx,sourceIds);
  const works=await tx.workItem.findMany({where:{sourceLineId:{in:sourceIds}},select:{id:true,sourceLineId:true},orderBy:{id:"asc"}});
  for(const work of works){const plan=plans.get(work.sourceLineId);if(plan)await ensureComponentChecklist(tx,work.id,plan,userId)}
}
