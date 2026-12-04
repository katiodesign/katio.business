"use client";

import { useState } from "react";
import Form from "next/form";
import { Layers } from "lucide-react";
import { Modal } from "@/components/modal";
import { catalogGroupingOptions, type CatalogGrouping } from "@/lib/catalog-grouping";

export default function CatalogGroupDialog({ group, filters }: { group: CatalogGrouping; filters: Record<string, string> }) {
  const [open, setOpen] = useState(false);
  const selected = catalogGroupingOptions.find(option => option.value === group)!;

  return <>
    <button type="button" className="button secondary" onClick={() => setOpen(true)} title={`Agrupar por: ${selected.label}`} aria-haspopup="dialog">
      <Layers size={16} aria-hidden="true" />Agrupar
    </button>
    <Modal open={open} onClose={() => setOpen(false)} title="Agrupar catálogo">
      <Form action="/catalogo" className="stack" onSubmit={() => setOpen(false)}>
        {Object.entries(filters).map(([key, value]) => key !== "group" && value && <input key={key} type="hidden" name={key} value={value} />)}
        <label>Agrupar por
          <select name="group" defaultValue={group}>
            {catalogGroupingOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>
        <div className="form-actions">
          <button type="button" className="button secondary" onClick={() => setOpen(false)}>Cancelar</button>
          <button type="submit" className="button primary">Aplicar agrupación</button>
        </div>
      </Form>
    </Modal>
  </>;
}
