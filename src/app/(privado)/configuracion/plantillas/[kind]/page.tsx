import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/app-chrome";
import { requirePermission } from "@/lib/access";
import { db } from "@/lib/db";
import { saveTemplate } from "@/lib/settings-actions";
import { documentTemplateDefaults, type DocumentTemplate } from "@/lib/document-template";

export default async function TemplateEditor({ params }: { params: Promise<{ kind: string }> }) {
  await requirePermission("settings.manage");
  const { kind } = await params;
  if (kind !== "cotizacion" && kind !== "factura") notFound();
  const type = kind === "cotizacion" ? "QUOTE" : "INVOICE";
  const template = await db.documentTemplate.findUnique({ where: { kind: type } });
  const content = { ...documentTemplateDefaults(type), ...(template?.content || {}) as DocumentTemplate };
  const input = (name: keyof DocumentTemplate, label: string, placeholder = "", maxLength = 250) => <label key={name}>{label}<input name={name} defaultValue={content[name] || ""} placeholder={placeholder} maxLength={maxLength} required={name === "companyName"}/></label>;
  const area = (name: keyof DocumentTemplate, label: string, placeholder = "", maxLength = 2000) => <label key={name}>{label}<textarea name={name} defaultValue={content[name] || ""} placeholder={placeholder} maxLength={maxLength}/></label>;
  return <>
    <PageHeader><div><small>Inicio / Configuración / Plantillas</small><h1>Plantilla de {kind === "cotizacion" ? "cotización" : "factura"}</h1></div></PageHeader>
    <form action={saveTemplate}>
      <input type="hidden" name="kind" value={type}/>
      <div className="page-title"><div><h2>Editar plantilla de {kind === "cotizacion" ? "cotización" : "factura"}</h2><p>Personaliza los datos y textos. El diseño conserva el logo, los colores y la distribución de Katio.</p></div><div className="form-actions"><Link className="button secondary" href="/configuracion">Cancelar</Link><button className="button secondary" formAction="/api/configuracion/plantillas/vista-previa" formMethod="post" formTarget="_blank">Vista previa PDF</button><button className="button primary">Guardar nueva versión</button></div></div>
      <p className="notice">La vista previa usa los datos de este formulario y ejemplos de servicios y pagos. Los documentos emitidos conservan los datos de la plantilla que tenían al crearse; las facturas muestran el estado actual de sus pagos.</p>
      <section className="card section-card"><h3>Datos del emisor</h3><div className="form-grid design-fields">
        {input("companyName", "Nombre o razón social", "Nombre del emisor", 180)}
        {input("taxId", "NIT / identificación", "Número de identificación")}
        {input("taxNote", "Información tributaria", "Texto aplicable a tu actividad")}
        {input("address", "Dirección / ciudad", "Dirección del emisor")}
        {input("contact", "Datos de contacto", "Correo y teléfono")}
      </div></section>
      <section className="card section-card stack" style={{marginTop:20}}><h3>Encabezado y textos</h3>
        {input("documentTitle", "Título del documento")}
        {input("paymentTerms", "Forma o condiciones de pago", "Abono inicial y saldo según lo acordado")}
        <p className="muted">Los importes, fechas, descuentos y saldos se calculan desde cada documento. Este texto describe el acuerdo general.</p>
        {area("introduction", "Texto de presentación")}
        {type === "QUOTE" ? area("validity", "Condiciones de vigencia", "La fecha de vencimiento se toma de cada cotización") : <input type="hidden" name="validity" value={content.validity || ""}/>}
        {input("termsTitle", "Título de las condiciones")}
        {area("terms", "Condiciones comerciales", "Condiciones generales del documento", 5000)}
        {area("closing", "Texto de cierre")}
        {input("footer", "Pie de página", "Documento emitido por Katio Business")}
      </section>
      <section className="card section-card stack" style={{marginTop:20}}><h3>Cuentas autorizadas para transferencia</h3><div className="form-grid">
        {input("bankHolder", "Titular de las cuentas")}
        {input("bankIdentification", "Identificación del titular")}
      </div>{area("bankAccounts", "Cuentas o llaves de pago", "Una cuenta por línea: entidad, tipo y número o llave")}</section>
      <div className="form-actions"><button className="button secondary" formAction="/api/configuracion/plantillas/vista-previa" formMethod="post" formTarget="_blank">Vista previa PDF</button><button className="button primary">Guardar nueva versión</button></div>
    </form>
  </>;
}
