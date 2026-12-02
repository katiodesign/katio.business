import { z } from "zod";
import { requirePermission } from "@/lib/access";
import { documentTemplateSchema } from "@/lib/document-template";
import { documentPreview } from "@/lib/document-preview";
import { renderCommercialPdf } from "@/lib/documents";

export async function POST(request: Request) {
  await requirePermission("settings.manage");
  const form = Object.fromEntries(await request.formData());
  const parsed = documentTemplateSchema.safeParse(form);
  const kind = z.enum(["QUOTE", "INVOICE"]).safeParse(form.kind);
  if (!parsed.success || !kind.success) return new Response("Revisa los datos de la plantilla antes de generar la vista previa.", { status: 400 });
  const pdf = await renderCommercialPdf(documentPreview(kind.data, parsed.data));
  return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": 'inline; filename="vista-previa.pdf"', "Cache-Control": "private, no-store" } });
}
