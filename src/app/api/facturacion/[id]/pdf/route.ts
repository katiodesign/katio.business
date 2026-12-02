import { db } from "@/lib/db";
import { requirePermission } from "@/lib/access";
import { renderCommercialPdf, type DocumentPayment } from "@/lib/documents";
import { invoiceDocumentPayments } from "@/lib/invoice-document-payments";
import type { DocumentTemplate } from "@/lib/document-template";

type SnapshotLine = { name: string; description: string; quantity: string; unitPrice: string; total: string; periodicity: string | null; commercialComponents?: { name: string; quantity: string }[] };
type SnapshotCustomer = { name: string; businessName?: string | null; identification?: string | null; email?: string | null; phone?: string | null; address?: string | null };
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  await requirePermission("invoices.read");
  const { id } = await params;
  const result = await db.$transaction(async tx => {
    const invoice = await tx.invoice.findUnique({ where: { id }, include: { lines: { orderBy: { id: "asc" } }, quote: { include: { payment: true, lines: { select: { id: true } } } }, subscriptionEvent: { include: { subscription: { select: { name: true } } } } } });
    if (!invoice) return null;
    const methods = await tx.paymentMethod.findMany({ select: { code: true, label: true } });
    const works = invoice.quote ? await tx.workItem.findMany({ where: { sourceLineId: { in: invoice.quote.lines.map(line => line.id) } }, include: { milestones: true } }) : [];
    const payments = invoiceDocumentPayments(invoice.quote?.payment || null, works, methods);
    if (invoice.subscriptionEvent) {
      const event = invoice.subscriptionEvent;
      const details = event.data && typeof event.data === "object" && !Array.isArray(event.data) ? event.data as Record<string, unknown> : {};
      // Renewal invoices are created only from confirmed RENEWED payment events.
      if (event.kind === "RENEWED" && typeof details.amount === "string") {
        const payment: DocumentPayment = { label: `Renovación · ${event.subscription.name}`, amount: details.amount, paidAt: typeof details.paidAt === "string" ? new Date(`${details.paidAt.slice(0, 10)}T12:00:00-05:00`) : event.createdAt,
          method: methods.find(method => method.code === details.method)?.label || (typeof details.method === "string" ? details.method : undefined),
          reference: typeof details.receiptReference === "string" && !details.receiptReference.startsWith("attachment:") ? details.receiptReference : undefined };
        payments.push(payment);
      }
    }
    return { invoice, payments };
  }, { isolationLevel: "RepeatableRead" });
  if (!result) return new Response("No encontrada", { status: 404 });
  const { invoice, payments } = result;
  const pdf = await renderCommercialPdf({
    kind: "INVOICE", number: invoice.number, issuedAt: invoice.createdAt, voided: invoice.status === "VOID",
    sourceLabel: invoice.quote ? `Cotización de origen: COT-${String(invoice.quote.number).padStart(4, "0")}` : invoice.subscriptionEvent ? `Renovación: ${invoice.subscriptionEvent.subscription.name}` : undefined,
    payments,
    customer: invoice.customerSnapshot as SnapshotCustomer,
    template: invoice.templateSnapshot as DocumentTemplate,
    lines: invoice.lines.map(line => line.snapshot as SnapshotLine),
    subtotal: invoice.quote?.subtotal.toString() ?? invoice.total.toString(), multiplier: invoice.quote?.multiplier.toString() ?? "1", discount: invoice.quote?.discount.toString() ?? "0", discountType: invoice.quote?.discountType ?? "FIXED", total: invoice.total.toString(), observations: invoice.quote?.observations ?? "", extraTerms: invoice.quote?.terms ?? "",
  });
  return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="FAC-${String(invoice.number).padStart(4, "0")}.pdf"`, "Cache-Control": "private, no-store" } });
}
