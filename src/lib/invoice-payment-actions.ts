"use server";
import Decimal from "decimal.js";
import { revalidatePath } from "next/cache";
import { allocateWorkPayment, pendingWorkMilestones } from "@/lib/invoice-work-payment";
import { unlink } from "node:fs/promises";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/access";
import { applyMilestone } from "@/lib/operations";
import { methodCode, requireActiveMethod } from "@/lib/payment-methods";
import { attachmentPath, preparePaymentReceipt } from "@/lib/attachments";
import { lockWorkStatus, transitionWorkStatus } from "@/lib/work-status-transition";

export async function registerInvoicePayment(invoiceId:string,form:FormData) {
  const actor=await requirePermission("finance.create");
  await requirePermission("invoices.read");
  const invoice=z.cuid().parse(invoiceId),workId=z.cuid().parse(form.get("workId"));
  const sequence=z.coerce.number().int().min(1).max(2).parse(form.get("sequence")) as 1|2;
  const paidAt=z.iso.date().parse(form.get("paidAt")),method=methodCode.parse(form.get("method"));
  const file=form.get("receipt");
  const receipt=file instanceof File && file.size ? await preparePaymentReceipt(file) : null;
  try {
    await db.$transaction(async tx=>{
      await requireActiveMethod(tx,method);
      await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id = ${invoice} FOR UPDATE`;
      await lockWorkStatus(tx,workId);
      const work=await tx.workItem.findUniqueOrThrow({where:{id:workId},include:{milestones:true}});
      const source=await tx.invoice.findFirst({where:{id:invoice,status:{not:"VOID"},quote:{lines:{some:{id:work.sourceLineId}}}},select:{id:true}});
      if(!source)throw new Error("El trabajo no corresponde a esta factura.");
      const first=work.milestones.find(m=>m.sequence===1),target=work.milestones.find(m=>m.sequence===sequence);
      if(!target)throw new Error("No existe el hito.");
      const expected = form.get("expectedAmount");
      if (expected !== null && target.amount.toString() !== expected) throw new Error("El saldo cambió. Actualiza la factura antes de registrar el pago.");
      const change=applyMilestone(work.status,sequence,!!target.paidAt,!!first?.paidAt);
      const attachment=receipt?await tx.attachment.create({data:{entityType:"INVOICE",entityId:invoice,...receipt}}):null;
      const updated=await tx.paymentMilestone.updateMany({where:{id:target.id,paidAt:null},data:{paidAt:new Date(`${paidAt}T12:00:00-05:00`),method,receiptReference:attachment?`attachment:${attachment.id}`:null}});
      if(updated.count!==1)throw new Error("El pago ya fue registrado.");
      if(change.workStatus!==work.status)await transitionWorkStatus(tx,work.id,actor.id,change.workStatus);
      await tx.auditLog.create({data:{userId:actor.id,action:"PAYMENT",entity:"WorkItem",entityId:work.id,metadata:{sequence,amount:target.amount.toString(),method,invoiceId:invoice,attachmentId:attachment?.id||null}}});
    });
  } catch(error) {if(receipt)await unlink(attachmentPath(receipt.storageKey)).catch(()=>{});throw error}
  redirect(`/facturacion/${invoice}`);
}

export async function registerBulkInvoicePayment(invoiceId: string, expectedBalance: string, _previous: string, form: FormData) {
  const actor = await requirePermission("finance.create");
  await requirePermission("invoices.read");
  const invoice = z.cuid().parse(invoiceId);
  const input = z.object({
    mode: z.enum(["full", "partial"]),
    paidAt: z.iso.date(),
    method: methodCode,
  }).safeParse(Object.fromEntries(form));
  if (!input.success) return "Revisa el tipo de pago, la fecha y el método.";
  const { mode, paidAt, method } = input.data;
  const amount = z.string().regex(/^\d{1,16}(\.\d{1,2})?$/).safeParse(form.get("amount"));
  if (mode === "partial" && !amount.success) return "Ingresa un valor de abono válido con hasta dos decimales.";

  const file = form.get("receipt");
  let receipt: Awaited<ReturnType<typeof preparePaymentReceipt>> | null = null;
  try {
    receipt = file instanceof File && file.size ? await preparePaymentReceipt(file) : null;
  } catch (error) {
    return error instanceof Error ? error.message : "No se pudo guardar el comprobante.";
  }

  let message: string | null;
  try {
    message = await db.$transaction(async tx => {
      await requireActiveMethod(tx, method);
      await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id = ${invoice} FOR UPDATE`;
      const source = await tx.invoice.findFirst({
        where: { id: invoice, status: { not: "VOID" } },
        select: { quote: { select: { lines: { where: { contractType: "ONE_TIME" }, select: { id: true } }, payment: { select: { id: true } } } } },
      });
      const quote = source?.quote;
      if (!quote) return "Esta factura no admite pagos a tareas.";

      const where = { sourceLineId: { in: quote.lines.map(line => line.id) } };
      const targets = await tx.workItem.findMany({ where, select: { id: true }, orderBy: { id: "asc" } });
      for (const target of targets) await lockWorkStatus(tx, target.id);

      const works = await tx.workItem.findMany({
        where: { id: { in: targets.map(target => target.id) } },
        select: { id: true, milestones: true },
        orderBy: { id: "asc" },
      });
      const pending = works.map(work => {
        const milestones = pendingWorkMilestones(work.milestones, Boolean(quote.payment));
        const balance = milestones.reduce((sum, milestone) => sum.plus(milestone.amount.toString()), new Decimal(0));
        const nextSequence = work.milestones.reduce((last, milestone) => Math.max(last, milestone.sequence), 2) + 1;
        return { work, milestones, balance, nextSequence };
      }).filter(target => target.balance.gt(0));
      const balance = pending.reduce((sum, target) => sum.plus(target.balance), new Decimal(0));
      if (balance.isZero() || !balance.eq(expectedBalance)) return "El saldo cambió. Actualiza la factura y revisa el importe antes de registrar el pago.";
      const payment = mode === "partial" && amount.success ? new Decimal(amount.data) : balance;
      if (mode === "partial" && (payment.mul(100).lt(pending.length) || payment.gte(balance))) {
        return "El abono debe cubrir al menos un centavo por tarea y ser menor que el saldo pendiente.";
      }

      const shares = allocateWorkPayment(pending.map(target => target.balance.toFixed(2)), payment.toFixed(2));
      const attachment = receipt ? await tx.attachment.create({ data: { entityType: "INVOICE", entityId: invoice, ...receipt } }) : null;
      const received = { paidAt: new Date(`${paidAt}T12:00:00-05:00`), method, receiptReference: attachment ? `attachment:${attachment.id}` : null };
      const allocations: { workId: string; amount: string }[] = [];
      for (const [index, target] of pending.entries()) {
        let remaining = new Decimal(shares[index]);
        for (const milestone of target.milestones) {
          if (remaining.isZero()) break;
          const due = new Decimal(milestone.amount.toString());
          if (remaining.gte(due)) {
            await tx.paymentMilestone.update({ where: { id: milestone.id }, data: received });
            remaining = remaining.minus(due);
          } else {
            // Keep the outstanding milestone available to the existing individual payment flow.
            await tx.paymentMilestone.update({ where: { id: milestone.id }, data: { amount: due.minus(remaining).toFixed(2) } });
            await tx.paymentMilestone.create({ data: {
              workItemId: target.work.id, sequence: target.nextSequence, amount: remaining.toFixed(2), ...received,
            } });
            remaining = new Decimal(0);
          }
        }
        if (shares[index] !== "0.00") allocations.push({ workId: target.work.id, amount: shares[index] });
      }

      await tx.auditLog.create({ data: {
        userId: actor.id, action: "PAYMENT", entity: "Invoice", entityId: invoice,
        metadata: { mode, amount: payment.toFixed(2), paidAt, method, attachmentId: attachment?.id ?? null, allocations },
      } });
      return null;
    }, { timeout: 30000 });
  } catch (error) {
    console.error("No se pudo registrar el pago de la factura", error);
    message = "No se pudo registrar el pago. Revisa que el método siga activo e inténtalo de nuevo.";
  }

  if (message) {
    if (receipt) await unlink(attachmentPath(receipt.storageKey)).catch(() => {});
    return message;
  }
  revalidatePath("/facturacion");
  revalidatePath("/trabajos");
  revalidatePath("/trabajos/[id]", "page");
  revalidatePath("/clientes/[id]", "page");
  revalidatePath("/finanzas");
  revalidatePath("/inicio");
  redirect(`/facturacion/${invoice}`);
}
