import {beforeEach,describe,it,expect,vi} from "vitest";
const mocks=vi.hoisted(()=>({tx:{},availability:null as unknown,created:[] as {startAt:Date;endAt:Date;workItemId:string;allDay:boolean}[]}));
vi.mock("server-only",()=>({}));
vi.mock("@/lib/access",()=>({requirePermission:vi.fn(async()=>({id:"user"}))}));
vi.mock("next/cache",()=>({revalidatePath:vi.fn()}));
vi.mock("@/lib/db",()=>({db:{$transaction:vi.fn(async(fn:(tx:unknown)=>unknown)=>fn(mocks.tx))}}));
vi.mock("@/lib/work-execution-plan-data",()=>({loadWorkExecutionPlans:vi.fn(async()=>new Map([["line",{isBundle:true,totalHours:"3",minutes:180,components:[]}]]))}));
import {scheduleWorkBlock,unscheduleAllWorkBlocks} from "./work-calendar-actions";
const id="cmr1234567890123456789012";
const input={workItemId:id,startAt:"2026-11-30T11:00:00-05:00",endAt:"2026-11-30T12:00:00-05:00",autoPlan:true};
beforeEach(()=>{
  mocks.created=[];
  const off={enabled:false,intervals:[]};
  const day={enabled:true,intervals:[{start:"09:00",end:"12:00"},{start:"14:00",end:"17:00"}]};
  mocks.availability={weekly:[off,day,day,day,day,day,off],exceptions:[]};
  mocks.tx={
    $executeRaw:vi.fn(),workItem:{findUniqueOrThrow:vi.fn(async()=>({id,sourceLineId:"line",dueAt:null}))},
    workAvailability:{findUnique:vi.fn(async()=>mocks.availability)},
    workBlock:{deleteMany:vi.fn(async()=>({count:3})),count:vi.fn(async()=>0),findMany:vi.fn(async(query:{where:{workItemId?:string}})=>query.where.workItemId?mocks.created.map((block,index)=>({...block,id:`block-${index}`})):[]),createMany:vi.fn(async({data}:{data:typeof mocks.created})=>{mocks.created=data})},
    calendarEvent:{findMany:vi.fn(async()=>[])},auditLog:{create:vi.fn()},
  };
});
it("guarda el movimiento de todo el grupo y conserva una reunión en medio", async () => {
  const first = "cmr1234567890123456789013";
  const second = "cmr1234567890123456789014";
  const date = (time: string) => new Date(`2026-11-30T${time}:00-05:00`);
  const blocks = [
    { id: first, workItemId: id, allDay: false, startAt: date("09:00"), endAt: date("10:00") },
    { id: second, workItemId: id, allDay: false, startAt: date("10:00"), endAt: date("11:00") },
  ];
  const update = vi.fn(async ({ where, data }: { where: { id: string }; data: { startAt: Date; endAt: Date } }) => {
    Object.assign(blocks.find(block => block.id === where.id)!, data);
  });
  Object.assign(mocks.tx, {
    workBlock: {
      findUniqueOrThrow: vi.fn(async ({ where }: { where: { id: string } }) => blocks.find(block => block.id === where.id)!),
      findMany: vi.fn(async ({ where }: { where: { workItemId?: string } }) => where.workItemId === id ? [...blocks].sort((a, b) => +a.startAt - +b.startAt) : []),
      update,
      deleteMany: vi.fn(async ({ where }: { where: { workItemId: string; id: { in: string[] } } }) => {
        expect(where.workItemId).toBe(id);
        for (const blockId of where.id.in) blocks.splice(blocks.findIndex(block => block.id === blockId), 1);
      }),
      createMany: vi.fn(async ({ data }: { data: typeof mocks.created }) => {
        blocks.push(...data.map((block, index) => ({ ...block, id: `extra-${index}` })));
      }),
    },
    calendarEvent: { findMany: vi.fn(async () => [{
      id: "meeting", allDay: false, startAt: date("10:00"), endAt: date("10:30"), recurrence: null,
    }]) },
  });
  const move = { workItemId: id, blockId: first, startAt: date("09:30").toISOString(), endAt: date("10:30").toISOString(),
    group: { operation: "move", previousStart: date("09:00").toISOString(), previousEnd: date("10:00").toISOString() } };
  const result = await scheduleWorkBlock(move);
  expect(result.saved).toBe(true);
  expect(update).toHaveBeenCalledTimes(2);
  const intervals = () => blocks.map(block => [block.startAt.toISOString(), block.endAt.toISOString()]).sort();
  const expected = (pairs: string[][]) => pairs.map(pair => pair.map(time => date(time).toISOString()));
  expect(intervals()).toEqual(expected([["09:30", "10:00"], ["10:30", "12:00"]]));
  await expect(scheduleWorkBlock(move)).rejects.toThrow("El horario del bloque cambió");

  const moveFirstTo = async (start: string, end: string) => {
    const selected = blocks.find(block => block.id === first)!;
    return scheduleWorkBlock({ ...move, startAt: date(start).toISOString(), endAt: date(end).toISOString(),
      group: { operation: "move", previousStart: selected.startAt.toISOString(), previousEnd: selected.endAt.toISOString() } });
  };
  expect((await moveFirstTo("14:00", "14:30")).saved).toBe(true);
  expect(intervals()).toEqual(expected([["14:00", "16:00"]]));

  expect((await moveFirstTo("11:30", "13:30")).saved).toBe(true);
  expect(intervals()).toEqual(expected([["11:30", "12:00"], ["14:00", "15:30"]]));

  expect((await moveFirstTo("14:00", "14:30")).saved).toBe(true);
  expect(intervals()).toEqual(expected([["14:00", "16:00"]]));
});

describe("programación de duración del catálogo",()=>{
  it("guarda todos los tramos con el mismo trabajo y el total estimado",async()=>{
    const result=await scheduleWorkBlock(input);
    expect(result.saved).toBe(true);
    expect(mocks.created).toHaveLength(2);
    expect(mocks.created.every(block=>block.workItemId===id)).toBe(true);
    expect(mocks.created.reduce((sum,block)=>sum+block.endAt.getTime()-block.startAt.getTime(),0)).toBe(180*60000);
  });
  it("sin disponibilidad no guarda hasta pedir confirmación",async()=>{
    mocks.availability=null;
    const result=await scheduleWorkBlock(input);
    expect(result.saved).toBe(false);
    expect(result.warnings).toContain("NO_AVAILABILITY");
    expect(mocks.created).toEqual([]);
  });
});

it("elimina todos los bloques únicamente de la tarea indicada",async()=>{await unscheduleAllWorkBlocks(id);const tx=mocks.tx as {workBlock:{deleteMany:ReturnType<typeof vi.fn>}};expect(tx.workBlock.deleteMany).toHaveBeenCalledWith({where:{workItemId:id}})});
