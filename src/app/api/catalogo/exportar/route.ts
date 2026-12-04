import {refreshCatalogPrices} from "@/lib/catalog-refresh";
import ExcelJS from "exceljs";
import {db} from "@/lib/db";
import {requirePermission} from "@/lib/access";
import {columns,catalogExportValues} from "@/lib/catalog-transfer";
function safeCsvCell(value: string) {
  return /^[\s\uFEFF]*[=+@\-＝＋＠－]/u.test(value) || /^[\t\r\n]/.test(value) ? "\t" + value : value;
}

export async function GET(request:Request){await requirePermission("catalog.export");await requirePermission("finance.read");const format=new URL(request.url).searchParams.get("format");if(format!=="csv"&&format!=="xlsx")return new Response("Formato no válido",{status:400});await refreshCatalogPrices();const rows=await db.catalogItem.findMany({include:{components:true},orderBy:{name:"asc"}});const book=new ExcelJS.Workbook();const sheet=book.addWorksheet("Catálogo");sheet.addRow([...columns]);sheet.views=[{state:"frozen",ySplit:1}];sheet.columns.forEach((column,index)=>{column.width=index===1||index===2?35:20});rows.forEach(item=>{const values=catalogExportValues(item);sheet.addRow(format==="csv"?values.map(safeCsvCell):values)});const bytes=format==="xlsx"?await book.xlsx.writeBuffer():await book.csv.writeBuffer({formatterOptions:{quoteColumns:true}});return new Response(new Uint8Array(bytes),{headers:{"Content-Type":format==="xlsx"?"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":"text/csv; charset=utf-8","Content-Disposition":`attachment; filename="catalogo-katio.${format}"`,"Cache-Control":"private, no-store"}})}
