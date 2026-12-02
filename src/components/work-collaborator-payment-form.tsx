"use client";

import { useActionState } from "react";
import ActionDialog from "@/components/action-dialog";
import DatePicker from "@/components/date-picker";
import MoneyInput from "@/components/money-input";

export default function WorkCollaboratorPaymentForm({ action, collaborators, methods, today }: {
  action: (previous: string, form: FormData) => Promise<string>;
  collaborators: { id: string; name: string }[];
  methods: { code: string; label: string }[];
  today: string;
}) {
  const [message, submit, pending] = useActionState(action, "");
  return <ActionDialog label="Registrar pago a colaborador" title="Registrar pago a colaborador" variant="primary" showPlus>
    <form action={submit} className="stack">
      <label>Colaborador<select name="userId" required defaultValue={collaborators.length === 1 ? collaborators[0].id : ""}>
        <option value="" disabled>Seleccionar colaborador</option>
        {collaborators.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
      </select></label>
      <label>Importe pagado (COP)<MoneyInput name="amount" required/></label>
      <label>Fecha del pago<DatePicker type="date" name="paidAt" defaultValue={today} required/></label>
      <label>Método de pago<select name="method" required defaultValue="">
        <option value="" disabled>Seleccionar método</option>
        {methods.map(method => <option key={method.code} value={method.code}>{method.label}</option>)}
      </select></label>
      {message && <p className="error" role="alert">{message}</p>}
      <button className="button primary" disabled={pending}>{pending ? "Registrando…" : "Registrar pago"}</button>
    </form>
  </ActionDialog>;
}
