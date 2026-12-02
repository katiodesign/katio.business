import { type CommercialDocument } from "./documents";
import { type DocumentTemplate } from "./document-template";

export function documentPreview(kind: "QUOTE" | "INVOICE", template: DocumentTemplate): CommercialDocument {
  return {
    kind, number: 1, issuedAt: new Date("2026-11-27T17:00:00Z"),
    expiresAt: kind === "QUOTE" ? new Date("2026-12-12T17:00:00Z") : undefined,
    sourceLabel: kind === "INVOICE" ? "Cotización de origen: COT-0001" : undefined,
    customer: { name: "Cliente de ejemplo S.A.S.", identification: "900.123.456-7", address: "Dirección de ejemplo, Montería", email: "pagos@ejemplo.com", phone: "300 123 4567" },
    template, lines: [
      { name: "Diseño de identidad visual", description: "Desarrollo de logotipo y aplicaciones de marca.", quantity: "1", unitPrice: "600000", total: "540000" },
      { name: "Manual de marca", description: "Normas de uso, paleta de colores y tipografía.", quantity: "1", unitPrice: "250000", total: "225000" },
    ],
    subtotal: "850000", multiplier: "1", discount: "10", discountType: "PERCENT", total: "765000",
    payments: kind === "INVOICE" ? [{ label: "Abono inicial", amount: "500000", paidAt: new Date("2026-11-27T17:00:00Z"), method: "Transferencia", reference: "EJEMPLO-001" }] : [],
    observations: "VISTA PREVIA - Datos de ejemplo. No corresponde a una operación real.",
  };
}
