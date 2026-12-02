import WorkTaskContent from "@/components/work-task-content";
import {decodeWorkNote} from "@/lib/work-note-storage";
import {initializeQuotedWorkChecklists} from "@/lib/work-component-checklist";
import WorkCollaboratorPayments from "@/components/work-collaborator-payments";
import WorkPaymentDetails from "@/components/work-payment-details";
import { PageHeader } from "@/components/app-chrome";
import { notFound } from "next/navigation";
import Link from "next/link";
import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { requirePermission } from "@/lib/access";
import { canAccess, canManageCollaboratorPayments, canReadCollaboratorPayments } from "@/lib/permissions";
import { cop,date } from "@/lib/format";
import { bogotaDay } from "@/lib/operations";

import {statusColor} from "@/lib/status-color";
import { WorkActions, WorkDetailsControls } from "./work-actions";
const states:Record<string,string>={PENDING:"Pendiente",IN_PROGRESS:"En proceso",SENT_TO_CLIENT:"Enviado al cliente",IN_CORRECTION:"En corrección",APPROVED:"Aprobado",FINISHED:"Terminado"};
const historyLabels: Record<string, string> = {
  NOTES_UPDATE: "Notas actualizadas", CHECKLIST_ADD: "Actividad añadida", CHECKLIST_EDIT: "Actividad editada",
  CHECKLIST_TOGGLE: "Lista de comprobación actualizada", CHECKLIST_DELETE: "Actividad eliminada",
  CHECKLIST_REORDER: "Lista de comprobación ordenada", SCHEDULE: "Trabajo programado", UNSCHEDULE: "Bloque retirado del calendario",
  RESCHEDULE: "Horario actualizado", COMPONENT_CHECKLIST_INIT: "Actividades del combo añadidas a la lista",
  CREATE: "Creación", STATUS: "Cambio de estado", UPDATE: "Edición", PAYMENT: "Pago",
};
export default async function WorkDetail({params}:{params:Promise<{id:string}>}){
 const actor=await requirePermission("work.read"),{id}=await params,roles=actor.roles.map(r=>r.role);
 if(canAccess(roles,"work.update"))await db.$transaction(async tx=>{const item=await tx.workItem.findUnique({where:{id},select:{sourceLineId:true}});if(item)await initializeQuotedWorkChecklists(tx,[item.sourceLineId],actor.id)},{timeout:30000});
 const canEdit = canAccess(roles, "work.update");
 const canSeeFinances = canAccess(roles, "finance.read");
 const canPay = canSeeFinances && canAccess(roles, "finance.create");
 const canSeeCollaboratorPayments = canReadCollaboratorPayments(roles);
 const canPayCollaborators = canManageCollaboratorPayments(roles);
 const [work, methods, history, collaboratorPayments, assignments] = await Promise.all([
   db.workItem.findUnique({ where: { id }, select: {
     id: true, sourceLineId: true, name: true, customerName: true, status: true, dueAt: true, description: true, notesHtml: true,
     value: canSeeFinances, milestones: canSeeFinances ? { orderBy: { sequence: "asc" } } : false,
     checklist: { orderBy: [{ position: "asc" }, { id: "asc" }] },
   } }),
   canSeeFinances ? db.paymentMethod.findMany({ select: { id: true, code: true, label: true, active: true }, orderBy: { sortOrder: "asc" } }) : [],
   db.auditLog.findMany({
     where: { entity: "WorkItem", entityId: id, ...(canSeeFinances ? {} : { action: { not: "PAYMENT" } }) },
     select: { id: true, createdAt: true, action: true, user: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 100,
   }),
   canSeeCollaboratorPayments ? db.workCollaboratorPayment.findMany({
     where: { workItemId: id }, select: { id: true, amount: true, paidAt: true, method: true, user: { select: { name: true } } },
     orderBy: [{ paidAt: "desc" }, { createdAt: "desc" }],
   }).catch((error: unknown) => {
     if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2021") return null;
     throw error;
   }) : null,
   canPayCollaborators ? db.workAssignment.findMany({
     where: { workItemId: id }, select: { user: { select: { id: true, name: true } } }, orderBy: { user: { name: "asc" } },
   }) : [],
 ]);
 if (!work) notFound();
 const showQuotePayment = canSeeFinances && canAccess(roles, "quotes.read");
 const sourceLine = await db.quoteLine.findUnique({
   where: { id: work.sourceLineId },
   select: { quote: { select: {
     id: showQuotePayment, number: showQuotePayment, deletedAt: showQuotePayment,
     payment: showQuotePayment ? { select: { amount: true } } : false,
     lines: { select: { id: true }, orderBy: { id: "asc" } },
   } } },
 });
 const sourceQuote = showQuotePayment ? sourceLine?.quote : undefined;
 const lines = sourceLine?.quote.lines ?? [];
 const siblings = lines.length > 1
   ? await db.workItem.findMany({ where: { sourceLineId: { in: lines.map(line => line.id) } }, select: { id: true, name: true, sourceLineId: true } })
   : [];
 const byLine = new Map(siblings.map(sibling => [sibling.sourceLineId, sibling]));
 const orderedWorks = lines.flatMap(line => {
   const sibling = byLine.get(line.id);
   return sibling ? [{ id: sibling.id, name: sibling.name }] : [];
 });
 const index = orderedWorks.findIndex(sibling => sibling.id === work.id);
 const navigation = index >= 0 && orderedWorks.length > 1 ? {
   position: index + 1, total: orderedWorks.length, previous: orderedWorks[index - 1], next: orderedWorks[index + 1],
 } : undefined;
 const workInfo = { id, name: work.name, description: work.description, dueAt: work.dueAt ? bogotaDay(work.dueAt) : "", status: work.status };

 return <>
   <PageHeader><div><small>Inicio / Trabajos puntuales / Detalle</small><h1>Trabajo puntual</h1></div></PageHeader>
   <WorkTaskContent
     key={work.id}
     workId={work.id}
     title={work.name}
     customerName={work.customerName}
     navigation={navigation}
     document={decodeWorkNote(work.notesHtml)}
     snapshot={work.notesHtml}
     fallback={work.notesHtml || work.description || ""}
     checklist={work.checklist}
     canEdit={canEdit}
     headerActions={canPay && <WorkActions work={workInfo} milestones={work.milestones.map(m => ({
       sequence: m.sequence, amount: m.amount.toString(), paid: !!m.paidAt,
     }))} methods={methods.filter(method => method.active)} canEdit={canEdit} canPay={canPay} today={bogotaDay(new Date())}/>}
     summary={<section className="card section-card">
       <h3>Resumen del trabajo</h3>
       <div className="form-grid design-fields">
         <div><small className="muted">Cliente / prospecto</small><p>{work.customerName}</p></div>
         <div><small className="muted">Estado operativo</small><p><span className={`badge ${statusColor(work.status)}`}>{states[work.status]}</span></p></div>
         <div><small className="muted">Fecha límite</small><p>{work.dueAt ? date(work.dueAt) : "Sin fecha"}</p></div>
         {canSeeFinances && <div><small className="muted">Valor acordado</small><p>{cop(work.value.toString())}</p></div>}
       </div>
     </section>}
     history={<section className="card section-card">
       <h3>Historial del trabajo</h3>
       {history.map(event => <p className="line-item" key={event.id}>{date(event.createdAt)} · {event.user?.name || "Sistema"} · {historyLabels[event.action] || event.action}</p>)}
       {!history.length && <p className="empty">Sin cambios registrados.</p>}
     </section>}
     details={<aside className="stack">
       {canSeeFinances && <WorkPaymentDetails total={work.value.toString()} payments={work.milestones} quote={sourceQuote} methods={methods}/>}
       {canSeeCollaboratorPayments && (collaboratorPayments === null
         ? <section className="card section-card"><h3>Pagos a colaboradores</h3><p className="muted">La base de datos debe actualizarse para habilitar este registro.</p></section>
         : <WorkCollaboratorPayments workId={id} payments={collaboratorPayments} collaborators={assignments.map(assignment => assignment.user)} methods={methods} canRegister={canPayCollaborators}/>)}
       {canEdit && <WorkDetailsControls work={workInfo}/>}
     </aside>}
   />
   <p style={{ marginTop: 16 }}><Link href="/trabajos">← Volver a trabajos</Link></p>
 </>;
}
