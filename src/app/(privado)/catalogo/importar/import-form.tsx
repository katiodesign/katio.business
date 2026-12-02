"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { previewCatalogImport, confirmCatalogImport, type PreviewState } from "@/lib/catalog-import-actions";
import { cop, periodicity } from "@/lib/format";

const initial: PreviewState = { rows: [], errors: [], message: "" };
const outcomes = {
  create: { label: "Nuevo", badge: "success" },
  replace: { label: "Existe con diferencias", badge: "info" },
  identical: { label: "Idéntico", badge: "" },
};

function ConfirmRows({ rows }: { rows: PreviewState["rows"] }) {
  const [error, action, pending] = useActionState(confirmCatalogImport, "");
  const [selected, setSelected] = useState(() => new Set(rows.flatMap((row, index) => row.kind === "create" ? [index] : [])));

  function toggle(index: number) {
    setSelected(previous => {
      const next = new Set(previous);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  return <form action={action}>
    <input type="hidden" name="rows" value={JSON.stringify(rows)} />
    <div className="table-card">
      <table>
        <thead><tr><th>Seleccionar</th><th>Elemento</th><th>Categoría</th><th>Contratación</th><th>Horas / cálculo</th><th>Precio vigente</th><th>Resultado</th></tr></thead>
        <tbody>{rows.map(({ data, kind }, index) => {
          const checked = selected.has(index);
          const outcome = outcomes[kind];
          return <tr key={`${data.id}-${index}`}>
            <td><label className="check-label"><input type="checkbox" name="selected" value={index} checked={checked} onChange={() => toggle(index)} disabled={pending || (kind === "identical") || (kind === "replace" && !checked)} aria-label={`Importar ${data.name}`} /></label></td>
            <td>{data.name}</td>
            <td>{data.category}</td>
            <td>{data.contractType === "ONE_TIME" ? "Único" : `Recurrente · ${periodicity(data.periodicity || null)}`}</td>
            <td>{data.isBundle?"Según componentes":data.pricingHours!==""?`${data.pricingHours} h · ${data.pricingManual?"Personalizado":"Automático"}`:"Sin horas informadas"}</td>
            <td>{cop(data.price)}</td>
            <td>
              <div className="form-actions">
                <span className={`badge ${outcome.badge}`}>{outcome.label}</span>
                {kind === "replace" && <>
                  {checked && <input type="hidden" name="replace" value={index} />}
                  <button type="button" className="button secondary" disabled={pending} onClick={() => toggle(index)}>{checked ? "Omitir reemplazo" : "Reemplazar"}</button>
                </>}
              </div>
            </td>
          </tr>;
        })}</tbody>
      </table>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    <div className="form-actions">
      <Link className="button secondary" href="/catalogo">Cancelar</Link>
      <button className="button primary" disabled={pending || !selected.size}>{pending ? "Importando…" : "Confirmar importación"}</button>
    </div>
  </form>;
}

export default function ImportForm() {
  const [state, action, pending] = useActionState(previewCatalogImport, initial);
  const report = "fila,error\n" + state.errors.map(error => `${error.row},"${error.message.replaceAll('"', '""')}"`).join("\n");
  return <>
    <form action={action} className="form-actions" style={{ alignItems: "end" }}>
      <label>Archivo CSV o XLSX<input type="file" name="file" accept=".csv,.xlsx" required /></label>
      <button className="button secondary" disabled={pending}>{pending ? "Revisando…" : "Ver vista previa"}</button>
    </form>
    <p className="muted" style={{marginTop:12}}>El archivo conserva horas, costos adicionales y componentes. Los precios automáticos se recalculan con la configuración de costos vigente al importar. Un archivo antiguo sin horas conserva las del elemento existente; para elementos nuevos, indica las horas para habilitar su cálculo automático. Los precios personalizados conservan su valor.</p>
    {state.message && <p style={{ marginTop: 16 }} role="status">{state.message}</p>}
    {(state.rows.length > 0 || state.errors.length > 0) && <>
      <div className="stat-grid" style={{ marginTop: 24 }}>
        <div className="card stat"><div>Nuevos</div><strong>{state.rows.filter(row => row.kind === "create").length}</strong></div>
        <div className="card stat"><div>Reemplazables</div><strong>{state.rows.filter(row => row.kind === "replace").length}</strong></div>
        <div className="card stat"><div>Idénticos</div><strong>{state.rows.filter(row => row.kind === "identical").length}</strong></div>
        <div className="card stat"><div>Conflictos y errores</div><strong>{state.errors.length}</strong></div>
      </div>
      {state.rows.length > 0 && <ConfirmRows key={state.revision} rows={state.rows} />}
      {state.errors.map(error => <p className="error" key={`${error.row}-${error.message}`}>Fila {error.row}: {error.message}</p>)}
      {state.errors.length > 0 && <a className="button secondary" download="filas-rechazadas.csv" href={`data:text/csv;charset=utf-8,${encodeURIComponent(report)}`}>Descargar errores</a>}
    </>}
  </>;
}
