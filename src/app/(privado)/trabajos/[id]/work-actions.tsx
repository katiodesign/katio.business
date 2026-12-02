"use client";
import {useRouter} from "next/navigation";
import {cop} from "@/lib/format";
import DatePicker from "@/components/date-picker";
import { useState, useTransition } from "react";
import { useFormStatus } from "react-dom";
import { Modal } from "@/components/modal";
import { recordMilestone, setWorkStatus, updateWorkDetails } from "@/lib/operations-actions";
type Method={id:string;code:string;label:string};
type WorkInfo={id:string;name:string;description:string;dueAt:string;status:string};
type Milestone={sequence:number;amount:string;paid:boolean};
function Submit({label}:{label:string}){const {pending}=useFormStatus();return <button className="button primary" disabled={pending}>{pending?"Guardando…":label}</button>}
export function WorkActions({work,milestones,methods,canPay,today}:{work:WorkInfo;milestones:Milestone[];methods:Method[];canEdit:boolean;canPay:boolean;today:string}){
 const [panel,setPanel]=useState<"payment"|null>(null);
 const first=milestones.find(m=>m.sequence===1),second=milestones.find(m=>m.sequence===2),next=!first?.paid&&Number(first?.amount)>0?first:!second?.paid&&Number(second?.amount)>0?second:undefined;
 return <><div className="form-actions" style={{marginTop:0}}>{canPay&&next&&<button className="button primary" onClick={()=>setPanel("payment")}>Registrar pago</button>}</div>
 <Modal open={panel==="payment"} onClose={()=>setPanel(null)} title={`Registrar ${next?.sequence===1?"abono inicial":"saldo"} pago`} className="payment-dialog">{next&&<form action={recordMilestone.bind(null,work.id)} className="stack"><input type="hidden" name="sequence" value={next.sequence}/><input type="hidden" name="expectedAmount" value={next.amount}/><label>Valor del pago<input value={cop(next.amount)} readOnly/></label><label>Fecha de pago<DatePicker type="date" name="paidAt" defaultValue={today} required/></label><label>Método de pago<select name="method" required defaultValue=""><option value="" disabled>Seleccionar método</option>{methods.map(m=><option key={m.id} value={m.code}>{m.label}</option>)}</select></label><label>Referencia del comprobante<input name="receiptReference" placeholder="Referencia opcional"/></label><div className="form-actions"><button type="button" className="button secondary" onClick={()=>setPanel(null)}>Cancelar</button><Submit label="Registrar pago"/></div></form>}</Modal></>;
}


export function WorkDetailsControls({work}:{work:WorkInfo}){
 const router=useRouter();const [editing,setEditing]=useState(false),[pending,startTransition]=useTransition(),[error,setError]=useState("");
 return <section className="card section-card stack"><label>Estado del trabajo<select value={work.status} disabled={pending} onChange={event=>{const status=event.target.value;setError("");startTransition(async()=>{try{await setWorkStatus(work.id,status);router.refresh()}catch{setError("No se pudo guardar el estado. Inténtalo de nuevo.")}})}}><option value="PENDING">Sin iniciar</option><option value="IN_PROGRESS">En proceso</option><option value="SENT_TO_CLIENT">Enviado al cliente</option><option value="IN_CORRECTION">En corrección</option><option value="APPROVED">Aprobado</option><option value="FINISHED">Completado</option></select></label>{pending&&<p className="muted" role="status">Guardando estado…</p>}{error&&<p className="error" role="alert">{error}</p>}<button type="button" className="text-link" style={{alignSelf:"flex-start",border:0,background:"none",padding:0}} onClick={()=>setEditing(true)}>Editar trabajo</button><Modal open={editing} onClose={()=>setEditing(false)} title="Editar trabajo"><form action={updateWorkDetails.bind(null,work.id)} className="stack"><label>Nombre<input name="name" defaultValue={work.name} required/></label><label>Fecha límite<DatePicker type="date" name="dueAt" defaultValue={work.dueAt}/></label><input type="hidden" name="description" value={work.description}/><div className="form-actions"><button type="button" className="button secondary" onClick={()=>setEditing(false)}>Cancelar</button><Submit label="Guardar cambios"/></div></form></Modal></section>;
}
