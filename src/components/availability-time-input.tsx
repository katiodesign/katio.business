"use client";
import { useState } from "react";
import { formatTimeDigits, timeFrom12Hours, timeForDisplay } from "@/lib/time-input-format";
import styles from "./work-availability-editor.module.css";

type Period = "am" | "pm" | "end";
export default function AvailabilityTimeInput({value,onChange,format,label,allowEndOfDay=false}:{value:string;onChange:(value:string)=>void;format:"12"|"24";label:string;allowEndOfDay?:boolean}) {
  const [draft,setDraft]=useState<{source:string;format:string;text:string;period:Period}|null>(null);
  const current=draft?.source===value&&draft.format===format?draft:timeForDisplay(value,format);
  function update(text:string,period:Period){
    const next=format==="24"?text:period==="end"?"24:00":timeFrom12Hours(text,period);
    setDraft({source:next,format,text:period==="end"?"12:00":text,period});
    onChange(next);
  }
  const input=<input aria-label={label} type="text" inputMode="numeric" placeholder="HH:MM" maxLength={5} value={current.text} disabled={format==="12"&&current.period==="end"} onChange={event=>update(formatTimeDigits(event.target.value,current.text),current.period)}/>;
  if(format==="24")return input;
  return <div className={styles.timeInput}>
    {input}
    <select aria-label={`${label}: período`} value={current.period} onChange={event=>update(current.text,event.target.value as Period)}><option value="am">a. m.</option><option value="pm">p. m.</option>{allowEndOfDay&&<option value="end">Fin del día</option>}</select>
  </div>;
}
