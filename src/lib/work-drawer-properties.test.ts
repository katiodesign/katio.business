import {describe,it,expect,vi} from "vitest";
import type {Prisma} from "@/generated/prisma/client";
vi.mock("server-only",()=>({}));
import {workDueChip} from "./work-due-chip";
import {ensureComponentChecklist} from "./work-component-checklist";
describe("vencimiento relativo en Bogotá",()=>{
  const now=new Date("2026-11-28T02:00:00Z"); // Still November 27 in Bogotá.
  it("distingue hoy, mañana, próximo y vencido por día local",()=>{
    expect(workDueChip("2026-11-27T17:00:00Z",now)).toEqual({label:"Vence hoy",tone:"warning"});
    expect(workDueChip("2026-11-28T17:00:00Z",now).label).toBe("Vence mañana");
    expect(workDueChip("2026-12-10T17:00:00Z",now)).toEqual({label:"Vence en 13 días",tone:"success"});
    expect(workDueChip("2026-11-26T17:00:00Z",now)).toEqual({label:"Venció hace 1 día",tone:"danger"});
    expect(workDueChip(null,now).tone).toBe("neutral");
  });
});
describe("lista compartida de un combo",()=>{
  it("añade sus actividades una vez y conserva ediciones y eliminaciones posteriores",async()=>{
    let initialized=false;
    const createMany=vi.fn(async()=>{});
    const tx={$executeRaw:vi.fn(),auditLog:{findFirst:vi.fn(async()=>initialized?{id:"marker"}:null),create:vi.fn(async()=>{initialized=true})},workChecklistItem:{findMany:vi.fn(async()=>[{text:"Actividad manual",position:0}]),createMany}};
    const plan={isBundle:true,totalHours:"5.5",minutes:330,components:[{name:"Diseño",quantity:"1",hours:"3.5"},{name:"Publicaciones",quantity:"2",hours:"2"}]};
    await ensureComponentChecklist(tx as unknown as Prisma.TransactionClient,"shared-work",plan,"user");
    expect(createMany).toHaveBeenCalledWith({data:[{workItemId:"shared-work",text:"Diseño · 1 unidad(es) · 3.5 h",position:1},{workItemId:"shared-work",text:"Publicaciones · 2 unidad(es) · 2 h",position:2}]});
    await ensureComponentChecklist(tx as unknown as Prisma.TransactionClient,"shared-work",plan,"user");
    expect(createMany).toHaveBeenCalledTimes(1);
  });
});
