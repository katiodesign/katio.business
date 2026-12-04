import ExcelJS from "exceljs";
import { z } from "zod";
import { Readable } from "node:stream";
import { validateXlsx } from "@/lib/validate-xlsx";

export const columns = ["id","name","description","category","contractType","periodicity","price","internalCost","active","isBundle","components","pricingHours","pricingDirectCost","pricingManual","bundleFactor"] as const;
type ExportItem = { id:string; name:string; description:string; category:string; contractType:string; periodicity:string|null; price:{toString():string}; internalCost:{toString():string}; active:boolean; isBundle:boolean; components:{componentId:string;quantity:{toString():string}}[]; pricingHours:{toString():string}|null; pricingDirectCost:{toString():string}|null; pricingManual:boolean; bundleFactor:{toString():string} };
export function catalogExportValues(item: ExportItem) {
  const record: Record<typeof columns[number], string> = {
    id:item.id,name:item.name,description:item.description,category:item.category,contractType:item.contractType,periodicity:item.periodicity||"",
    price:item.price.toString(),internalCost:item.internalCost.toString(),active:String(item.active),isBundle:String(item.isBundle),
    components:JSON.stringify(item.components.map(part=>({id:part.componentId,quantity:part.quantity.toString()}))),
    pricingHours:item.pricingHours?.toString()??"",pricingDirectCost:item.pricingDirectCost?.toString()??(item.pricingHours!==null?"0":""),
    pricingManual:String(item.pricingManual),bundleFactor:item.bundleFactor.toString(),
  };
  return columns.map(column=>record[column]);
}
export type ImportRow = { id:string; name:string; description:string; category:string; contractType:"ONE_TIME"|"RECURRING"; periodicity:""|"MONTHLY"|"QUARTERLY"|"YEARLY"; price:string; internalCost:string; active:boolean; isBundle:boolean; components:{id:string;quantity:string}[]; pricingHours:string; pricingDirectCost:string; pricingManual:boolean; bundleFactor:string };
const amount = z.string().regex(/^\d+(\.\d{1,2})?$/);
export const importRowSchema = z.object({ id:z.union([z.literal(""),z.cuid()]), name:z.string().trim().min(2).max(180), description:z.string().trim().max(5000), category:z.string().trim().min(2).max(100), contractType:z.enum(["ONE_TIME","RECURRING"]), periodicity:z.enum(["","MONTHLY","QUARTERLY","YEARLY"]), price:amount, internalCost:amount, active:z.boolean(), isBundle:z.boolean(),pricingHours:z.union([z.literal(""),z.string().regex(/^\d{1,11}(\.\d)?$/)]),pricingDirectCost:z.union([z.literal(""),amount]),pricingManual:z.boolean(),bundleFactor:z.string().regex(/^\d+(\.\d{1,8})?$/), components:z.array(z.object({id:z.cuid(),quantity:amount})).max(100) }).superRefine((row,ctx)=>{if(row.contractType==="RECURRING"&&!row.periodicity)ctx.addIssue({code:"custom",message:"Falta la periodicidad."});if(row.isBundle&&!row.components.length)ctx.addIssue({code:"custom",message:"Un compuesto requiere componentes."});if(!row.isBundle&&row.components.length)ctx.addIssue({code:"custom",message:"Un elemento individual no tiene componentes."});if(new Set(row.components.map(c=>c.id)).size!==row.components.length)ctx.addIssue({code:"custom",message:"Componentes repetidos."});if(row.components.some(c=>!Number.isSafeInteger(Number(c.quantity))||Number(c.quantity)<=0))ctx.addIssue({code:"custom",message:"Cantidades inválidas."})});

export async function readCatalogFile(file: File) {
  if (file.size > 2_000_000) throw new Error("El archivo supera 2 MB.");
  const extension = file.name.toLowerCase().split(".").pop();
  if (extension!=="csv"&&extension!=="xlsx") throw new Error("Usa un archivo CSV o XLSX.");
  const buffer = Buffer.from(await file.arrayBuffer());
  const workbook = new ExcelJS.Workbook();
  if (extension==="xlsx") {
    await validateXlsx(buffer);
    await workbook.xlsx.load(buffer as never);
  }
  else await workbook.csv.read(Readable.from([buffer]));
  const sheet=workbook.worksheets[0]; if(!sheet)throw new Error("El archivo está vacío.");
  const header=columns.map((_,i)=>String(sheet.getRow(1).getCell(i+1).text).trim());
  if(header.some((value,i)=>i<11?value!==columns[i]:value!==""&&value!==columns[i]))throw new Error(`Encabezados requeridos: ${columns.join(", ")}`);
  if(sheet.rowCount>501)throw new Error("Máximo 500 filas por importación.");
  const rows:ImportRow[]=[];const rowNumbers:number[]=[];const errors:{row:number;message:string}[]=[];
  for(let n=2;n<=sheet.rowCount;n++){
    const cells=columns.map((_,i)=>sheet.getRow(n).getCell(i+1).text.trim());
    if(cells.every(c=>!c))continue;
    let components:unknown=[];try{components=cells[10]?JSON.parse(cells[10]):[]}catch{errors.push({row:n,message:"Componentes JSON inválidos."});continue}
    const raw={id:cells[0],name:cells[1],description:cells[2],category:cells[3],contractType:cells[4],periodicity:cells[5],price:cells[6],internalCost:cells[7],active:cells[8].toLowerCase()==="true"||cells[8]==="1",isBundle:cells[9].toLowerCase()==="true"||cells[9]==="1",components,pricingHours:cells[11]||"",pricingDirectCost:cells[12]||(cells[11]?"0":""),pricingManual:cells[13]===""?!cells[11]:cells[13].toLowerCase()==="true"||cells[13]==="1",bundleFactor:cells[14]||"1"};
    const result=importRowSchema.safeParse(raw);
    if(result.success){rows.push(result.data);rowNumbers.push(n);}
    else errors.push({row:n,message:result.error.issues.map(i=>i.message).join("; ")});
  }
  return {rows,rowNumbers,errors};
}
