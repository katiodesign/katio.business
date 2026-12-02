"use client";
import { useState } from "react";
import Decimal from "decimal.js";
import MoneyInput from "./money-input";
import DatePicker from "./date-picker";
import { cop } from "@/lib/format";

export default function QuoteConversionFields({ initialPayment, total, recurring, hasWorks }: { initialPayment: string; total: string; recurring: string; hasWorks: boolean }) {
  const [mode, setMode] = useState("default");
  const [amount, setAmount] = useState(initialPayment);
  const selected = mode === "default" ? initialPayment : amount;
  let balance: string | null = null;
  try { const payment = new Decimal(selected); if (payment.isFinite() && payment.gt(0) && payment.lte(total) && payment.gte(recurring)) balance = new Decimal(total).minus(payment).toFixed(2); } catch {}
  return <>
    <label>Pago inicial<select name="paymentMode" value={mode} onChange={event => setMode(event.target.value)}><option value="default">{hasWorks ? "50 % de los trabajos" : "Pago completo"}</option><option value="custom">Valor personalizado</option></select></label>
    {mode === "custom" ? <label>Valor del abono (COP)<MoneyInput name="initialAmount" value={amount} onValueChange={setAmount} required/></label> : <p>Pago inicial: <strong>{cop(initialPayment)}</strong></p>}
    {new Decimal(recurring).gt(0) && <p className="muted">Incluye {cop(recurring)} de servicios recurrentes, que se pagan completos por período.</p>}
    {balance !== null ? <p aria-live="polite">Saldo pendiente: <strong>{cop(balance)}</strong></p> : <p role="alert" className="error">Indica un abono mayor que cero, que cubra los recurrentes y no supere el total.</p>}

  </>;
}

export function QuoteDeadlineFields() {
 const [hasDeadline,setHasDeadline]=useState(false);
 return <fieldset className="quote-conversion-section stack"><legend>Entrega de los trabajos</legend><label className="check-label"><input type="checkbox" checked={hasDeadline} onChange={event=>setHasDeadline(event.target.checked)}/>Establecer fecha límite</label>{hasDeadline&&<label>Fecha límite<DatePicker name="dueAt" type="date" required/></label>}</fieldset>;
}
