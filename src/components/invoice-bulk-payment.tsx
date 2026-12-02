"use client";

import { useActionState, useState } from "react";
import Decimal from "decimal.js";
import ActionDialog from "@/components/action-dialog";
import DatePicker from "@/components/date-picker";
import { cop } from "@/lib/format";

export default function InvoiceBulkPayment({ action, balance, taskCount, today, methods }: {
  action: (previous: string, form: FormData) => Promise<string>;
  balance: string;
  taskCount: number;
  today: string;
  methods: { id: string; code: string; label: string }[];
}) {
  const [mode, setMode] = useState("full");
  const [message, submit, pending] = useActionState(action, "");

  const minimum = new Decimal(taskCount).div(100).toFixed(2);
  const allowsPartial = new Decimal(balance).gt(minimum);
  return <ActionDialog label="Registrar pago a todas las tareas" title="Registrar pago a todas las tareas" variant="primary" showPlus>
    <form action={submit} className="stack">
      <p>Saldo pendiente de las tareas <strong>{cop(balance)}</strong></p>
      <label>Tipo de pago<select name="mode" value={mode} onChange={event => setMode(event.target.value)}>
        <option value="full">Pagar todo el saldo</option>
        {allowsPartial && <option value="partial">Registrar un abono</option>}
      </select></label>
      {mode === "partial" && <>
        <label>Valor del abono<input name="amount" type="number" min={minimum} max={new Decimal(balance).minus("0.01").toFixed(2)} step="0.01" required/></label>
        <p className="muted">El abono se reparte en proporción al saldo pendiente de cada tarea.</p>
      </>}
      <div className="form-grid">
        <label>Fecha del pago<DatePicker type="date" name="paidAt" defaultValue={today} required/></label>
        <label>Método de pago<select name="method" defaultValue="" required>
          <option value="" disabled>Seleccionar método</option>
          {methods.map(method => <option key={method.id} value={method.code}>{method.label}</option>)}
        </select></label>
      </div>
      <label>Adjuntar comprobante (opcional)<input type="file" name="receipt" accept=".pdf,.png,.jpg,.jpeg,.webp"/></label>
      {message && <p className="error" role="alert">{message}</p>}
      <button className="button primary" disabled={pending}>{pending ? "Registrando…" : "Registrar pago"}</button>
    </form>
  </ActionDialog>;
}
