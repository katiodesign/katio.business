"use client";
import { useState } from "react";
import MoneyInput from "./money-input";

export default function WorkPaymentPlan() {
  const [mode,setMode]=useState("default");
  return <div className="stack" style={{marginTop:16}}><label>Abono inicial<select name="paymentMode" value={mode} onChange={event=>setMode(event.target.value)}><option value="default">50 % del valor acordado</option><option value="custom">Valor personalizado</option></select></label>{mode==="custom"&&<label>Valor del abono inicial (COP)<MoneyInput name="initialAmount" required/></label>}<p className="muted">El segundo pago corresponde al saldo restante. Los pagos se registran cuando los recibas.</p></div>;
}
