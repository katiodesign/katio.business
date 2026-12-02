import { z } from "zod";

const short = z.string().trim().max(250).default("");
export const documentTemplateSchema = z.object({
  companyName: z.string().trim().min(2).max(180), taxId: short, address: short, contact: short,
  taxNote: short, documentTitle: short, paymentTerms: short,
  introduction: z.string().trim().max(2000).default(""),
  validity: z.string().trim().max(2000).default(""),
  terms: z.string().trim().max(5000).default(""),
  closing: z.string().trim().max(2000).default(""),
  bankHolder: short, bankIdentification: short,
  bankAccounts: z.string().trim().max(2000).default(""),
  termsTitle: short, footer: short,
});
export type DocumentTemplate = Partial<z.infer<typeof documentTemplateSchema>>;
export function documentTemplateDefaults(kind: "QUOTE" | "INVOICE"): DocumentTemplate {
  return {
    companyName: "Katio Business",
    documentTitle: kind === "QUOTE" ? "Cotización / Oferta mercantil" : "Factura / Cuenta de cobro",
    introduction: kind === "QUOTE"
      ? "Estimado cliente: a continuación presentamos la propuesta comercial según lo requerido."
      : "Este documento corresponde a los servicios acordados. A continuación se detallan los pagos recibidos y el saldo pendiente.",
    termsTitle: kind === "QUOTE" ? "Términos y condiciones de la oferta" : "Condiciones de pago",
    footer: "Documento emitido por Katio Business",
  };
}
