import { mkdir, writeFile } from "node:fs/promises";
import { renderCommercialPdf } from "../src/lib/documents";
import { documentPreview } from "../src/lib/document-preview";
import { documentTemplateDefaults } from "../src/lib/document-template";

async function main() {
  await mkdir("tmp/pdfs", {recursive:true});
  for (const kind of ["QUOTE", "INVOICE"] as const) {
    const data = documentPreview(kind, {
      ...documentTemplateDefaults(kind), companyName:"Empresa de ejemplo",taxId:"900.000.000-0",address:"Montería, Córdoba",contact:"contacto@ejemplo.com · 300 123 4567",
      bankHolder:"Titular de ejemplo",bankIdentification:"900.000.000-0",bankAccounts:"Banco de ejemplo: 123456789\nLlave de transferencia: ejemplo",
      terms:"Los entregables se liberan al completar el pago del proyecto. Las fechas y el alcance corresponden al acuerdo comercial.",
    });
    await writeFile(`tmp/pdfs/${kind.toLowerCase()}.pdf`, await renderCommercialPdf(data));
  }
  const long = documentPreview("INVOICE", {companyName:"Empresa de ejemplo",introduction:"Texto de presentación extenso. ".repeat(100),terms:"Condición comercial de ejemplo. ".repeat(150)});
  long.lines = Array.from({length:20},(_,i)=>({name:`Servicio ${i+1}`,description:"Descripción del servicio con información de alcance y entregables. ".repeat(12),quantity:"1",unitPrice:"100",total:"100"}));
  long.subtotal="2000";long.total="2000";long.multiplier="1";long.discount="0";long.payments=[];
  await writeFile("tmp/pdfs/long.pdf",await renderCommercialPdf(long));
}
main().catch(error=>{console.error(error);process.exitCode=1});
