import {describe,it,expect} from "vitest";
import {availabilitySchema,isWithinAvailability} from "./work-availability";
import {planWorkGroup,planWorkTime} from "./work-time-planner";
import {workExecutionPlan} from "./work-execution-plan";

const off={enabled:false,intervals:[]};
const working={enabled:true,intervals:[{start:"09:00",end:"12:00"},{start:"14:00",end:"17:00"}]};
const availability=availabilitySchema.parse({weekly:[off,working,working,working,working,working,off],exceptions:[]});
const date=(value:string)=>new Date(`${value}-05:00`);
const hours=(blocks:ReturnType<typeof planWorkTime>)=>blocks.reduce((sum,block)=>sum+(block.endAt.getTime()-block.startAt.getTime())/3600000,0);
describe("reprogramación de bloques vinculados", () => {
  const block = (id: string, from: string, to: string) => ({ id, startAt: date(from), endAt: date(to) });
  const blocks = [
    block("first", "2026-11-30T09:00:00", "2026-11-30T11:00:00"),
    block("second", "2026-12-01T09:00:00", "2026-12-01T11:00:00"),
    block("third", "2026-12-02T09:00:00", "2026-12-02T10:00:00"),
  ];
  const starts = (items: ReturnType<typeof planWorkGroup>) => items.map(item => item.startAt.toISOString());
  const meeting = block("event", "2026-12-03T11:00:00", "2026-12-03T11:30:00");

  it("mueve una parte intermedia y sigue después de la reunión y la pausa", () => {
    const moved = planWorkGroup(blocks, "second", date("2026-12-03T10:30:00"), date("2026-12-03T12:30:00"), "move", availability, [meeting]);
    expect(starts(moved)).toEqual(["2026-12-02T21:30:00.000Z", "2026-12-03T14:00:00.000Z",
      "2026-12-03T16:30:00.000Z", "2026-12-03T19:00:00.000Z"]);
    expect(moved[1].id).toBe("second");
    expect(hours(moved)).toBe(5);
    expect(moved.every(item => item.endAt <= meeting.startAt || item.startAt >= meeting.endAt)).toBe(true);
  });

  it("mantiene lo anterior al redimensionar y conserva la duración de las demás partes", () => {
    const event = block("event", "2026-12-01T10:00:00", "2026-12-01T11:00:00");
    const resized = planWorkGroup(blocks, "second", blocks[1].startAt, date("2026-12-01T12:00:00"), "resize", availability, [event]);
    expect(resized[0]).toEqual(blocks[0]);
    expect(starts(resized)).toEqual(["2026-11-30T14:00:00.000Z", "2026-12-01T14:00:00.000Z",
      "2026-12-01T16:00:00.000Z", "2026-12-01T19:00:00.000Z"]);
    expect(hours(resized)).toBe(6);
    expect(hours(resized.slice(1))).toBe(4);
  });
});

describe("horas de ejecución del catálogo",()=>{
  it("multiplica las horas por las cantidades de la cotización y componentes",()=>{
    expect(workExecutionPlan(false,"3",[{name:"Diseño",quantity:"1",hours:"1.5"}])).toMatchObject({totalHours:"4.5",minutes:270});
    const combo=workExecutionPlan(true,"2",[{name:"Diseño",quantity:"2",hours:"1.5"},{name:"Revisión",quantity:"3",hours:"0.5"}]);
    expect(combo).toMatchObject({isBundle:true,totalHours:"9",minutes:540});
    expect(combo.components.map(part=>part.hours)).toEqual(["6","3"]);
  });
  it("no inventa una estimación si faltan horas de un componente",()=>{
    expect(workExecutionPlan(true,"1",[{name:"Parte",quantity:"1",hours:null}]).minutes).toBeNull();
  });
});
describe("distribución del trabajo en horario disponible",()=>{
  it("divide una tarea al llegar a la pausa de almuerzo",()=>{
    const blocks=planWorkTime(date("2026-11-30T11:00:00"),180,availability,[]);
    expect(blocks.map(block=>[block.startAt.toISOString(),block.endAt.toISOString()])).toEqual([
      ["2026-11-30T16:00:00.000Z","2026-11-30T17:00:00.000Z"],
      ["2026-11-30T19:00:00.000Z","2026-11-30T21:00:00.000Z"],
    ]);
    expect(hours(blocks)).toBe(3);
  });
  it("omite horarios ocupados sin perder tiempo de la tarea",()=>{
    const busy=[{startAt:date("2026-11-30T10:00:00"),endAt:date("2026-11-30T11:00:00")},{startAt:date("2026-11-30T10:30:00"),endAt:date("2026-11-30T11:30:00")}];
    const blocks=planWorkTime(date("2026-11-30T09:00:00"),180,availability,busy);
    expect(hours(blocks)).toBe(3);
    expect(blocks).toHaveLength(3);
    for(const block of blocks){expect(isWithinAvailability(availability,block.startAt,block.endAt)).toBe(true);expect(busy.some(item=>item.startAt<block.endAt&&item.endAt>block.startAt)).toBe(false)}
  });
  it("continúa al siguiente día laboral y respeta excepciones",()=>{
    const value=availabilitySchema.parse({...availability,exceptions:[{date:"2026-11-30",label:"Día no laboral",...off}]});
    const blocks=planWorkTime(date("2026-11-27T16:00:00"),180,value,[]);
    expect(blocks).toHaveLength(2);
    expect(blocks[1].startAt.toISOString()).toBe("2026-12-01T14:00:00.000Z");
    expect(hours(blocks)).toBe(3);
  });
  it("unifica franjas contiguas y conserva minutos fraccionarios de hora",()=>{
    const value=availabilitySchema.parse({weekly:Array.from({length:7},()=>({enabled:true,intervals:[{start:"09:00",end:"10:00"},{start:"10:00",end:"12:00"}]})),exceptions:[]});
    const blocks=planWorkTime(date("2026-11-30T09:00:00"),90,value,[]);
    expect(blocks).toHaveLength(1);expect(hours(blocks)).toBe(1.5);
  });
  it("rechaza la falta de espacio sin producir una planificación parcial",()=>{
    const value=availabilitySchema.parse({weekly:Array.from({length:7},()=>off),exceptions:[]});
    expect(()=>planWorkTime(date("2026-11-30T09:00:00"),60,value,[],7)).toThrow("No hay suficiente tiempo");
  });
});
