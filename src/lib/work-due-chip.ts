import { bogotaDay } from "./operations";
export function workDueChip(dueAt: string | null, now: Date) {
  if(!dueAt)return {label:"Sin fecha límite",tone:"neutral" as const};
  const due=bogotaDay(new Date(dueAt)),today=bogotaDay(now);
  const days=Math.round((Date.parse(due+"T00:00:00Z")-Date.parse(today+"T00:00:00Z"))/86400000);
  return {label:days<0?`Venció hace ${-days} ${days===-1?"día":"días"}`:days===0?"Vence hoy":days===1?"Vence mañana":`Vence en ${days} días`,tone:days<0?"danger" as const:days<=3?"warning" as const:"success" as const};
}
