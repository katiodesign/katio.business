import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { catalogExportValues, columns, readCatalogFile } from "./catalog-transfer";

describe("importación de catálogo", () => {
  it("exporta y recupera horas y costos en CSV y XLSX", async () => {
    for (const format of ["csv", "xlsx"] as const) {
      const workbook = new ExcelJS.Workbook(), sheet = workbook.addWorksheet("Catálogo");
      sheet.addRow([...columns]);
      sheet.addRow(catalogExportValues({id:"cmr1234567890123456789012",name:"Servicio por horas",description:"Detalle",category:"Diseño",contractType:"ONE_TIME",periodicity:null,price:"24000",internalCost:"20000",active:true,isBundle:false,components:[],pricingHours:"1.5",pricingDirectCost:"5000",pricingManual:false,bundleFactor:"1"}));
      const bytes = format === "csv" ? await workbook.csv.writeBuffer() : await workbook.xlsx.writeBuffer();
      const result = await readCatalogFile(new File([bytes as BlobPart], `catalogo.${format}`));
      expect(result.errors).toEqual([]);
      expect(result.rows[0]).toMatchObject({pricingHours:"1.5",pricingDirectCost:"5000",pricingManual:false});
    }
  });
  it("usa costo adicional cero y cálculo automático si solo se informan horas", async () => {
    const workbook = new ExcelJS.Workbook(), sheet = workbook.addWorksheet("Catálogo");
    sheet.addRow([...columns]);sheet.addRow(["","Servicio por horas","","Diseño","ONE_TIME","","100","0","true","false","","2"]);
    const result = await readCatalogFile(new File([await workbook.xlsx.writeBuffer() as BlobPart], "catalogo.xlsx"));
    expect(result.rows[0]).toMatchObject({pricingHours:"2",pricingDirectCost:"0",pricingManual:false});
  });
  it("lee CSV y marca filas inválidas", async () => {
    const csv = `${columns.join(",")}\n,Servicio prueba,Detalle,Diseño,ONE_TIME,,100.00,20.00,true,false,\n,Incompleto,Detalle,Diseño,RECURRING,,100.00,20.00,true,false,\n`;
    const result = await readCatalogFile(new File([csv],"catalogo.csv",{type:"text/csv"}));
    expect(result.rows).toHaveLength(1);
    expect(result.errors).toHaveLength(1);
  });
  it("lee XLSX con el mismo esquema", async () => {
    const workbook = new ExcelJS.Workbook(); const sheet=workbook.addWorksheet("Catálogo");
    sheet.addRow([...columns]);sheet.addRow(["","Servicio mensual","Detalle","Soporte","RECURRING","MONTHLY","150.00","40.00","true","false",""]);
    const bytes=await workbook.xlsx.writeBuffer();
    const result=await readCatalogFile(new File([bytes as BlobPart],"catalogo.xlsx"));
    expect(result.rows[0].periodicity).toBe("MONTHLY");
    expect(result.errors).toHaveLength(0);
  });
  it("conserva las referencias de componentes en CSV y XLSX", async () => {
    const componentId = "cmr1234567890123456789012";
    const parts = JSON.stringify([{ id: componentId, quantity: "2.00" }]);
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Catálogo");
    sheet.addRow([...columns]);
    sheet.addRow(["", "Paquete de prueba", "Dos componentes", "Diseño", "ONE_TIME", "", "200.00", "20.00", "true", "true", parts]);
    for (const format of ["csv", "xlsx"] as const) {
      const bytes = format === "csv" ? await workbook.csv.writeBuffer() : await workbook.xlsx.writeBuffer();
      const result = await readCatalogFile(new File([bytes as BlobPart], `catalogo.${format}`));
      expect(result.errors).toHaveLength(0);
      expect(result.rows[0].components).toEqual([{ id: componentId, quantity: "2.00" }]);
    }
  });
});
