import { describe, expect, it } from "vitest";
import { PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream } from "pdf-lib";
import { renderCommercialPdf, commercialDocumentTotals } from "./documents";
import { documentPreview } from "./document-preview";

describe("documentos comerciales", () => {
  it("distingue factura, origen, abono personalizado y saldo en el PDF", async () => {
    const data = documentPreview("INVOICE", { footer: "Pie personalizado", bankAccounts: "Cuenta de ejemplo: 123" });
    const bytes = await renderCommercialPdf(data);
    const pdf = await PDFDocument.load(bytes);
    const content = pdf.getPages().flatMap(page => {
      const entries = page.node.Contents();
      return entries instanceof PDFArray ? entries.asArray().map(ref => pdf.context.lookup(ref)) : [pdf.context.lookup(entries)];
    }).filter((stream): stream is PDFRawStream => stream instanceof PDFRawStream).map(stream => Buffer.from(decodePDFRawStream(stream).decode()).toString("ascii")).join("\n");
    for (const value of ["FACTURA / CUENTA DE COBRO", "COT-0001", "SALDO PENDIENTE", "500.000", "265.000", "EJEMPLO-001", "Pie personalizado", "Cuenta de ejemplo: 123"]) {
      expect(content).toContain(Buffer.from(value, "latin1").toString("hex").toUpperCase());
    }
    expect(commercialDocumentTotals(data).balance.toFixed(2)).toBe("265000.00");
  });
  it("muestra el desglose comercial sin multiplicador ni costos internos", async () => {
    const bytes=await renderCommercialPdf({kind:"QUOTE",number:2,issuedAt:new Date("2026-11-11T12:00:00Z"),customer:{name:"Cliente"},template:{},lines:[{name:"Paquete",quantity:"2",unitPrice:"100000",total:"207000",commercialComponents:[{name:"Servicio comercial",quantity:"1"}]}],subtotal:"200000",multiplier:"1.15",discount:"10",discountType:"PERCENT",total:"207000"});
    const pdf=await PDFDocument.load(bytes);
    const content=pdf.getPages().flatMap(page=>{const entries=page.node.Contents();return entries instanceof PDFArray?entries.asArray().map(ref=>pdf.context.lookup(ref)):[pdf.context.lookup(entries)];}).filter((stream):stream is PDFRawStream=>stream instanceof PDFRawStream).map(stream=>Buffer.from(decodePDFRawStream(stream).decode()).toString("ascii")).join("\n");
    const encoded=(text:string)=>Buffer.from(text,"latin1").toString("hex").toUpperCase();
    expect(content).toContain(encoded("Servicio comercial"));
    expect(content).not.toContain(encoded("Multiplicador"));
    expect(content).not.toContain(encoded("Costo"));
    expect(content).not.toContain(encoded("100.000"));
    expect(content).toContain(encoded("115.000"));
    expect(content).toContain(encoded("23.000"));
    expect(content).toContain(encoded("207.000"));
  });
  it("genera tamaño carta y crea páginas adicionales para textos largos", async () => {
    const bytes = await renderCommercialPdf({
      kind: "QUOTE", number: 1, issuedAt: new Date("2026-11-07T12:00:00Z"),
      customer: { name: "Nombre de cliente" },
      template: { companyName: "Katio Business", introduction: "Texto de presentación ".repeat(100) },
      lines: Array.from({ length: 15 }, (_, index) => ({ name: `Servicio ${index + 1}`, description: "Descripción extensa ".repeat(30), quantity: "1", unitPrice: "100.00", total: "100.00" })),
      subtotal: "1500.00", multiplier: "1", discount: "0", discountType: "FIXED", total: "1500.00",
    });
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBeGreaterThan(1);
    expect(pdf.getPages().every(page => page.getWidth() === 612 && page.getHeight() === 792)).toBe(true);
  });
});
