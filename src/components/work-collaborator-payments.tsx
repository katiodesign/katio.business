import { randomUUID } from "node:crypto";
import Decimal from "decimal.js";
import { cop, date } from "@/lib/format";
import { bogotaDay } from "@/lib/operations";
import { registerWorkCollaboratorPayment } from "@/lib/work-collaborator-payment-actions";
import WorkCollaboratorPaymentForm from "./work-collaborator-payment-form";

export default function WorkCollaboratorPayments({ workId, payments, collaborators, methods, canRegister }: {
  workId: string;
  payments: { id: string; amount: { toString(): string }; user: { name: string }; paidAt: Date; method: string }[];
  collaborators: { id: string; name: string }[];
  methods: { code: string; label: string; active: boolean }[];
  canRegister: boolean;
}) {
  const availableMethods = methods.filter(method => method.active);
  const total = payments.reduce((sum, payment) => sum.plus(payment.amount.toString()), new Decimal(0));
  return <section className="card section-card stack">
    <h3>Pagos a colaboradores</h3>
    <p>Total pagado <strong>{cop(total.toFixed(2))}</strong></p>
    {payments.length ? <ul className="stack" style={{ listStyle: "none", padding: 0 }}>
      {payments.map(payment => <li key={payment.id} className="line-item">
        <div className="split-row"><strong>{payment.user.name}</strong><strong>{cop(payment.amount.toString())}</strong></div>
        <small className="muted">{date(payment.paidAt)} · {methods.find(method => method.code === payment.method)?.label ?? payment.method}</small>
      </li>)}
    </ul> : <p className="muted">Todavía no hay pagos a colaboradores en este trabajo.</p>}
    {canRegister && (collaborators.length && availableMethods.length
      ? <WorkCollaboratorPaymentForm key={payments.length} action={registerWorkCollaboratorPayment.bind(null, workId, randomUUID())}
          collaborators={collaborators} methods={availableMethods} today={bogotaDay(new Date())}/>
      : <p className="muted">{collaborators.length ? "Activa un método de pago para registrar un pago." : "Asigna un responsable a este trabajo desde el calendario para registrar su pago."}</p>)}
  </section>;
}
