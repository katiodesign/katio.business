import { Info } from "lucide-react";
import Link from "next/link";
import { cop, date } from "@/lib/format";
import { workPaymentSummary } from "@/lib/work-payment-summary";
import styles from "./work-payment-details.module.css";

type Payment = { id: string; sequence: number; amount: { toString(): string }; paidAt: Date | null; method: string | null; receiptReference: string | null };
export default function WorkPaymentDetails({ total, payments, quote, methods }: {
  total: string; payments: Payment[];
  quote?: { id: string; number: number; deletedAt: Date | null; payment: { amount: { toString(): string } } | null } | null;
  methods: { code: string; label: string }[];
}) {
  const summary = workPaymentSummary(total, payments);
  const initial = payments.find(payment => payment.sequence === 1);
  return <section className={`card section-card ${styles.panel}`}>
    <div className={styles.heading}><div className={styles.title}><h3>Pagos de este trabajo</h3>{quote?.payment && initial && <span className={styles.info}><button type="button" className={styles.infoButton} aria-label="Cómo se distribuye el abono" aria-describedby="work-payment-explanation"><Info size={18} aria-hidden="true"/></button><span role="tooltip" id="work-payment-explanation" className={styles.tooltip}>El cliente abonó <strong>{cop(quote.payment.amount.toString())}</strong> a la cotización completa. De ese abono, <strong>{cop(initial.amount.toString())}</strong> corresponden a este trabajo. El importe se reparte según el valor de cada trabajo; los servicios recurrentes se cubren completos.</span></span>}</div><span className={`badge ${summary.status === "paid" ? "success" : "warning"}`}>{summary.status === "paid" ? "Pagado" : summary.status === "partial" ? "Pago parcial" : "Sin pago"}</span></div>
    <dl className={styles.summary}>
      <div><dt>Valor acordado</dt><dd>{cop(total)}</dd></div>
      <div><dt>Pagado hasta ahora</dt><dd>{cop(summary.paid.toFixed(2))}</dd></div>
      <div className={styles.balance}><dt>Falta por pagar</dt><dd>{cop(summary.balance.toFixed(2))}</dd></div>
    </dl>
    {quote && !quote.deletedAt && <Link className={styles.quoteLink} href={`/cotizaciones/${quote.id}`}>Ver cotización COT-{String(quote.number).padStart(4, "0")}</Link>}
    <div className={styles.payments}>
      {payments.map(payment => {
        const zero = Number(payment.amount.toString()) === 0;
        return <div className={styles.payment} key={payment.id}>
          <div className={styles.paymentHeading}><strong>{payment.sequence === 1 ? "Abono inicial" : payment.sequence === 2 ? "Saldo del trabajo" : "Abono al trabajo"}</strong><strong>{cop(payment.amount.toString())}</strong></div>
          <p className={styles.description}>{zero ? "No requiere un pago adicional." : payment.paidAt ? (payment.sequence === 1 && quote?.payment ? "Parte del abono de la cotización aplicada a este trabajo." : "Pago recibido para este trabajo.") : payment.sequence === 2 ? "Es lo que resta del valor acordado después del abono inicial. Al recibirlo, este trabajo queda pagado." : "Importe previsto para iniciar el trabajo. Aún no se ha registrado como recibido."}</p>
          {!zero && (payment.paidAt ? <p className={styles.receipt}>Recibido el {date(payment.paidAt)} · {methods.find(method => method.code === payment.method)?.label || payment.method || "Método no registrado"}{payment.receiptReference && !payment.receiptReference.startsWith("attachment:") && <> · Ref. {payment.receiptReference}</>}</p> : <span className={`badge warning ${styles.pending}`}>Pendiente de recibir</span>)}
          {payment.receiptReference?.startsWith("attachment:") && <a className={styles.quoteLink} href={`/api/archivos/${payment.receiptReference.slice(11)}`}>Ver comprobante</a>}
        </div>;
      })}
      {!payments.length && <p className={styles.description}>{quote ? "El abono y el saldo se definirán al concretar la cotización." : "No hay pagos registrados."}</p>}
    </div>
  </section>;
}
