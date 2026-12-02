import Decimal from "decimal.js";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import { documentLogo } from "./document-logo";
import { documentTemplateDefaults, type DocumentTemplate } from "./document-template";

export type DocumentPayment = { label: string; amount: string; paidAt: Date; method?: string; reference?: string };
type Line = { name: string; description?: string; quantity: string; unitPrice: string; total: string; periodicity?: string | null; commercialComponents?: { name: string; quantity: string }[] };
export type CommercialDocument = {
  kind: "QUOTE" | "INVOICE"; number: number; issuedAt: Date; expiresAt?: Date | null; voided?: boolean;
  customer: { name: string; businessName?: string | null; identification?: string | null; email?: string | null; phone?: string | null; address?: string | null };
  template: DocumentTemplate; lines: Line[]; subtotal: string; multiplier: string; discount: string; discountType: string; total: string;
  observations?: string; extraTerms?: string; sourceLabel?: string; payments?: DocumentPayment[]; paymentStatus?: "paid" | "partial" | "pending";
};
const currency = (v: Decimal.Value) => new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 2 }).format(Number(v));
const day = (v: Date) => new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", day: "2-digit", month: "short", year: "numeric" }).format(v);
const color = (hex: string) => rgb(parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255);

/** Public prices include the commercial multiplier; discounts are shown exactly once. */
export function commercialDocumentTotals(data: CommercialDocument) {
  const total = new Decimal(data.total);
  const subtotal = new Decimal(data.subtotal).mul(data.multiplier).toDecimalPlaces(2);
  const discount = Decimal.max(0, subtotal.minus(total));
  const weights = data.lines.map(line => new Decimal(line.unitPrice).mul(line.quantity));
  const weightTotal = weights.reduce((sum, weight) => sum.plus(weight), new Decimal(0));
  let cumulative = new Decimal(0), assigned = new Decimal(0);
  const lineTotals = weights.map((weight, i) => {
    cumulative = cumulative.plus(weight);
    const next = i === weights.length - 1 ? subtotal : weightTotal.isZero() ? new Decimal(0) : subtotal.mul(cumulative).div(weightTotal).toDecimalPlaces(2);
    const amount = next.minus(assigned); assigned = next; return amount;
  });
  const paid = (data.payments || []).reduce((sum, payment) => sum.plus(payment.amount), new Decimal(0));
  return { subtotal, discount, total, lineTotals, paid, balance: Decimal.max(0, total.minus(paid)) };
}

export async function renderCommercialPdf(data: CommercialDocument) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${data.kind === "QUOTE" ? "Cotización" : "Factura"} ${String(data.number).padStart(4, "0")}`);
  const font = await pdf.embedFont(StandardFonts.Helvetica), bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ink = color("#181b26"), secondary = color("#4b5263"), muted = color("#6f768a"), brand = color("#4a72ff"), surface = color("#f4f6f9"), border = color("#e5e9f0"), lime = color("#d2f669"), green = color("#136b3d"), white = rgb(1, 1, 1);
  const template = { ...documentTemplateDefaults(data.kind), ...data.template };
  const amounts = commercialDocumentTotals(data);
  const left = 31, rightEdge = 581, width = 550, bottom = 60;
  let page: PDFPage = pdf.addPage([612, 792]), y = 760;
  const clean = (value: unknown) => [...String(value ?? "").replace(/\r\n?/g, "\n").replace(/[\u2010-\u2015]/g, "-")].map(char => {
    if (char === "\n" || char === "\t") return char;
    try { font.encodeText(char); return char; } catch { return "?"; }
  }).join("");
  const text = (value: string, x: number, at: number, size = 8, face: PDFFont = font, fill: RGB = ink) => page.drawText(clean(value), { x, y: at, size, font: face, color: fill });
  const right = (value: string, x: number, at: number, size = 8, face: PDFFont = font, fill: RGB = ink) => text(value, x - face.widthOfTextAtSize(clean(value), size), at, size, face, fill);
  function wrap(value: string, available: number, size = 8, face: PDFFont = font) {
    const lines: string[] = [];
    for (const paragraph of clean(value).split("\n")) {
      let line = "";
      for (const word of paragraph.split(/\s+/).filter(Boolean)) {
        let rest = word;
        while (face.widthOfTextAtSize(rest, size) > available) {
          if (line) { lines.push(line); line = ""; }
          let count = rest.length;
          while (count > 1 && face.widthOfTextAtSize(rest.slice(0, count), size) > available) count--;
          lines.push(rest.slice(0, count)); rest = rest.slice(count);
        }
        const candidate = line ? `${line} ${rest}` : rest;
        if (line && face.widthOfTextAtSize(candidate, size) > available) { lines.push(line); line = rest; } else line = candidate;
      }
      lines.push(line);
    }
    return lines;
  }
  function rule(at: number, fill = border, thickness = .6) { page.drawLine({ start: { x: left, y: at }, end: { x: rightEdge, y: at }, color: fill, thickness }); }
  function fresh() {
    page = pdf.addPage([612, 792]); y = 755;
    text(`${data.kind === "QUOTE" ? "COTIZACIÓN" : "FACTURA"} · ${String(data.number).padStart(4, "0")} · CONTINUACIÓN`, left, y, 8, bold, brand);
    y -= 12; rule(y, brand, 1.2); y -= 20;
  }
  function ensure(height: number) { if (y - height < bottom) fresh(); }
  function paragraph(value: string, options: { shaded?: boolean; accent?: boolean; fill?: RGB; size?: number } = {}) {
    const size = options.size ?? 8, pad = options.shaded ? 12 : 0;
    const lines = wrap(value, width - pad * 2, size);
    let offset = 0;
    while (offset < lines.length) {
      ensure(36);
      const count = Math.min(lines.length - offset, Math.max(1, Math.floor((y - bottom - (pad ? 16 : 0)) / 12)));
      const height = count * 12 + (pad ? 16 : 0);
      if (options.shaded) page.drawRectangle({ x: left, y: y - height + 4, width, height, color: surface });
      if (options.accent) page.drawRectangle({ x: left, y: y - height + 4, width: 3, height, color: brand });
      for (let i = 0; i < count; i++) text(lines[offset + i], left + pad, y - (pad ? 9 : 0) - i * 12, size, font, options.fill ?? secondary);
      y -= height; offset += count;
      if (offset < lines.length) fresh();
    }
    y -= 12;
  }
  function heading(value: string) { const lines = wrap(value, width, 8, bold); ensure(lines.length * 12 + 30); for (const line of lines) { text(line, left, y, 8, bold, brand); y -= 12; } y -= 5; }

  // Same vector mark and proportions as the supplied 792 x 1024 Tailwind reference.
  for (const path of documentLogo) page.drawSvgPath(path.path, { x: left, y: y + 3, scale: .78, color: color(path.fill) });
  const badge = clean(template.documentTitle || (data.kind === "QUOTE" ? "Cotización / Oferta mercantil" : "Factura / Cuenta de cobro")).toLocaleUpperCase("es-CO");
  const badgeLines = wrap(badge, 220, 7, bold), badgeHeight = badgeLines.length * 10 + 8;
  const badgeWidth = Math.max(...badgeLines.map(line => bold.widthOfTextAtSize(line, 7))) + 16;
  page.drawRectangle({ x: rightEdge - badgeWidth, y: y - badgeHeight + 10, width: badgeWidth, height: badgeHeight, color: brand });
  badgeLines.forEach((line, i) => right(line, rightEdge - 8, y - i * 10, 7, bold, white));
  let metaY = y - badgeHeight - 6;
  right(`${data.kind === "QUOTE" ? "COT" : "FAC"}-${String(data.number).padStart(4, "0")}`, rightEdge, metaY, 16, bold); metaY -= 16;
  const metadata = [`Emisión: ${day(data.issuedAt)}`, data.kind === "QUOTE" && data.expiresAt ? `Vigencia: ${day(data.expiresAt)}` : "", data.sourceLabel || "", template.paymentTerms ? `Forma de pago: ${template.paymentTerms}` : "", data.kind === "INVOICE" ? (data.voided ? "Estado: ANULADA" : amounts.balance.isZero() ? "Estado: PAGADA" : amounts.paid.gt(0) ? "Estado: PAGO PARCIAL" : "Estado: PENDIENTE DE PAGO") : ""].filter(Boolean);
  for (const value of metadata) for (const line of wrap(value, 235, 7.5)) { right(line, rightEdge, metaY, 7.5, font, muted); metaY -= 11; }
  let companyY = y - 40;
  const company = [template.companyName || "Katio Business", [template.taxId ? `NIT: ${template.taxId}` : "", template.taxNote].filter(Boolean).join(" · "), template.address || "", template.contact || ""].filter(Boolean);
  company.forEach((value, i) => { for (const line of wrap(value, 280, 7.5, i === 0 ? bold : font)) { ensure(12); text(line, left, companyY, 7.5, i === 0 ? bold : font, i === 0 ? secondary : muted); companyY -= 11; } });
  y = Math.min(companyY, metaY) - 8; rule(y, brand, 1.5); y -= 22;
  if (data.voided) { heading("DOCUMENTO ANULADO"); paragraph("Este documento fue anulado. Los valores y pagos se muestran únicamente como referencia del historial.", { shaded: true }); }
  if (template.introduction) paragraph(template.introduction, { shaded: true, accent: true, size: 8.5 });
  const customerLines = [data.customer.name, data.customer.businessName || "", data.customer.identification ? `NIT / C.C.: ${data.customer.identification}` : "", data.customer.address ? `Dirección: ${data.customer.address}` : ""].filter(Boolean).flatMap(value => wrap(value, 280, 8));
  const contactLines = [data.customer.email || "", data.customer.phone ? `Tel: ${data.customer.phone}` : ""].filter(Boolean).flatMap(value => wrap(value, 190, 8));
  const customerHeight = Math.max(customerLines.length, contactLines.length, 1) * 12 + 34;
  ensure(customerHeight + 18);
  page.drawRectangle({ x: left, y: y - customerHeight + 6, width, height: customerHeight, color: surface });
  text("CLIENTE / ADQUIRIENTE", left + 14, y - 9, 7, bold, brand); right("CONTACTO DE FACTURACIÓN", rightEdge - 14, y - 9, 7, bold, brand);
  customerLines.forEach((line, i) => text(line, left + 14, y - 26 - i * 12, i === 0 ? 9 : 8, i === 0 ? bold : font, i === 0 ? ink : muted));
  contactLines.forEach((line, i) => right(line, rightEdge - 14, y - 26 - i * 12, 8, i === 0 ? bold : font, i === 0 ? ink : muted));
  y -= customerHeight + 12;
  function tableHeader() {
    ensure(40); page.drawRectangle({ x: left, y: y - 24, width, height: 24, color: surface });
    text("CONCEPTO / SERVICIO", left + 9, y - 15, 7, bold, brand); right("CANT.", 344, y - 15, 7, bold, brand); right("VALOR UNITARIO", 459, y - 15, 7, bold, brand); right("TOTAL", rightEdge - 9, y - 15, 7, bold, brand);
    y -= 24; rule(y, brand, 1.2); y -= 16;
  }
  tableHeader();
  for (const [index, item] of data.lines.entries()) {
    const name = wrap(item.name, 265, 9, bold).map(value => ({ value, bold: true }));
    const description = wrap(item.description || "", 265, 8).filter(Boolean).map(value => ({ value, bold: false }));
    const components = (item.commercialComponents || []).flatMap(component => wrap(`Incluye: ${component.name} · Cant. ${component.quantity}`, 260, 8).map(value => ({ value, bold: false })));
    const lines = [...name, ...description, ...components];
    if (y - Math.min(lines.length * 12 + 12, 80) < bottom) { fresh(); tableHeader(); }
    lines.forEach((line, i) => {
      if (y < bottom + 18) { fresh(); tableHeader(); }
      text(line.value, left + 9, y, line.bold ? 9 : 8, line.bold ? bold : font, line.bold ? ink : muted);
      if (i === 0) {
        const total = amounts.lineTotals[index], unit = new Decimal(item.quantity).gt(0) ? total.div(item.quantity).toDecimalPlaces(2) : new Decimal(0);
        right(item.quantity, 344, y, 8); right(currency(unit), 459, y, 8); right(currency(total), rightEdge - 9, y, 8, bold);
      }
      y -= 12;
    });
    rule(y + 3); y -= 13;
  }
  if (amounts.discount.gt(0)) {
    ensure(43); page.drawRectangle({ x: left, y: y - 22, width, height: 35, color: lime });
    text("DESCUENTO COMERCIAL", left + 9, y, 8, bold); text(data.discountType === "PERCENT" ? `Descuento acordado (${data.discount} %)` : "Descuento acordado sobre la propuesta", left + 9, y - 12, 7.5, font, secondary);
    right(`-${currency(amounts.discount)}`, rightEdge - 9, y, 8, bold); y -= 40;
  }
  y -= 4;
  const summaryRows = 2 + (amounts.discount.gt(0) ? 1 : 0) + (data.kind === "INVOICE" ? 2 : 0);
  ensure(summaryRows * 20 + 45);
  const summaryTop = y;
  page.drawRectangle({ x: left, y: y - summaryRows * 20 - 4, width, height: summaryRows * 20 + 14, color: white, borderColor: border, borderWidth: .7 });
  function summaryRow(label: string, value: string, fill: RGB = secondary, highlight = false) {
    if (highlight) page.drawRectangle({ x: left + 10, y: y - 5, width: width - 20, height: 18, color: lime });
    text(label, left + 15, y, 8.5, font, fill); right(value, rightEdge - 15, y, 9, bold, fill); y -= 20;
  }
  y = summaryTop - 5;
  summaryRow("Subtotal", currency(amounts.subtotal));
  if (amounts.discount.gt(0)) summaryRow("Descuento comercial", `-${currency(amounts.discount)}`, secondary, true);
  if (data.kind === "INVOICE") {
    summaryRow("Total facturado", currency(amounts.total));
    summaryRow("Pagos recibidos", `-${currency(amounts.paid)}`, green);
  }
  page.drawLine({ start: { x: left + 15, y: y + 5 }, end: { x: rightEdge - 15, y: y + 5 }, color: brand, thickness: 1.2 });
  y -= 10; text(data.kind === "QUOTE" ? "TOTAL COP" : "SALDO PENDIENTE", left + 15, y, 11, bold, brand);
  right(currency(data.kind === "QUOTE" ? amounts.total : amounts.balance), rightEdge - 15, y, 12, bold, brand); y -= 36;
  if (data.kind === "INVOICE" && data.payments?.length) {
    heading("PAGOS RECIBIDOS");
    for (const payment of data.payments) {
      const info = [payment.label, day(payment.paidAt), payment.method, payment.reference ? `Ref. ${payment.reference}` : ""].filter(Boolean).join(" · ");
      const lines = wrap(info, 420, 8);
      ensure(lines.length * 12 + 14);
      lines.forEach((line, i) => text(line, left, y - i * 12, 8, font, secondary)); right(currency(payment.amount), rightEdge, y, 8, bold, green);
      y -= lines.length * 12 + 12;
    }
  }
  if (template.bankHolder || template.bankAccounts) {
    const holder = [template.bankHolder ? `Titular: ${template.bankHolder}` : "", template.bankIdentification ? `Identificación: ${template.bankIdentification}` : ""].filter(Boolean).join(" · ");
    const holderLines = holder ? wrap(holder, width - 28, 8) : [];
    const accounts = (template.bankAccounts || "").split("\n").filter(Boolean).flatMap(account => wrap(account, width - 44, 8));
    let offset = 0;
    do {
      ensure(65);
      const capacity = Math.max(1, Math.floor((y - bottom - 48 - holderLines.length * 12) / 22));
      const chunk = accounts.slice(offset, offset + capacity);
      const height = 38 + holderLines.length * 12 + chunk.length * 22;
      page.drawRectangle({ x: left, y: y - height + 8, width, height, color: surface, borderColor: border, borderWidth: .6 });
      text("CUENTAS AUTORIZADAS PARA TRANSFERENCIA", left + 14, y - 6, 8, bold, brand);
      let rowY = y - 24;
      holderLines.forEach(line => { text(line, left + 14, rowY, 8, font, secondary); rowY -= 12; });
      for (const account of chunk) {
        const pillWidth = Math.min(width - 28, bold.widthOfTextAtSize(clean(account), 8) + 16);
        page.drawRectangle({x:left+14,y:rowY-6,width:pillWidth,height:18,color:lime});
        text(account,left+22,rowY,8,bold,ink); rowY -= 22;
      }
      y -= height + 12; offset += chunk.length;
      if (offset < accounts.length) fresh();
    } while (offset < accounts.length);
  }
  if (data.kind === "QUOTE" && template.validity) { heading("VIGENCIA DE LA OFERTA"); paragraph(template.validity); }
  if (data.observations) { heading("OBSERVACIONES"); paragraph(data.observations); }
  if (data.extraTerms || template.terms) { heading(template.termsTitle || "CONDICIONES"); paragraph([data.extraTerms, template.terms].filter(Boolean).join("\n")); }
  if (template.closing) paragraph(template.closing);
  const count = pdf.getPageCount();
  pdf.getPages().forEach((sheet, index) => {
    sheet.drawLine({ start: { x: left, y: 40 }, end: { x: rightEdge, y: 40 }, color: border, thickness: .6 });
    const footer = clean(template.footer || "Documento emitido por Katio Business");
    const footerLines = wrap(footer, 440, 7);
    footerLines.slice(0, 2).forEach((line, i) => sheet.drawText(line, { x: (612 - font.widthOfTextAtSize(line, 7)) / 2, y: 27 - i * 9, size: 7, font, color: muted }));
    sheet.drawText(`${index + 1} / ${count}`, { x: 554, y: 26, font, size: 7, color: muted });
  });
  return pdf.save();
}
