import {describe,it,expect} from "vitest";
import Decimal from "decimal.js";
import {resolveImportPricing} from "./catalog-import-plan";
import {importRowSchema} from "./catalog-transfer";
import {aggregateWorkStatus} from "./aggregate-work-status";

const settings={monthlyGoal:"1000000",monthlyExpenses:"0",monthlyHours:"100",billablePercent:"100",markupPercent:"20"};
const row=importRowSchema.parse({id:"",name:"Servicio",description:"",category:"Diseño",contractType:"ONE_TIME",periodicity:"",price:"1",internalCost:"0",active:true,isBundle:false,components:[],pricingHours:"1.5",pricingDirectCost:"",pricingManual:false,bundleFactor:"1"});
describe("cálculo al importar",()=>{
  it("recalcula con horas y la tarifa actual, usando cero si el costo está vacío",()=>{
    expect(resolveImportPricing(row,undefined,settings)).toMatchObject({price:"18000.00",internalCost:"15000.00",pricingDirectCost:"0"});
    expect(resolveImportPricing(row,undefined,{...settings,monthlyGoal:"2000000"})).toMatchObject({price:"36000.00",internalCost:"30000.00"});
  });
  it("un archivo antiguo no borra horas ya configuradas",()=>{
    expect(resolveImportPricing({...row,pricingHours:"",pricingDirectCost:"",pricingManual:true},{pricingHours:new Decimal("2.5"),pricingDirectCost:new Decimal("5000"),pricingManual:false},settings)).toMatchObject({pricingHours:"2.5",pricingDirectCost:"5000",price:"36000.00",pricingManual:false});
  });
  it("conserva una excepción de precio personalizado explícita",()=>{
    expect(resolveImportPricing({...row,price:"99000",pricingManual:true},undefined,settings)).toMatchObject({price:"99000",internalCost:"15000.00"});
  });
});
describe("estado único de trabajos de una factura",()=>{
  it("resume estados iguales y combinados sin duplicar etiquetas",()=>{
    expect(aggregateWorkStatus(["IN_PROGRESS","IN_PROGRESS"])).toBe("IN_PROGRESS");
    expect(aggregateWorkStatus(["FINISHED","PENDING"])).toBe("IN_PROGRESS");
    expect(aggregateWorkStatus(["FINISHED","FINISHED"])).toBe("FINISHED");
    expect(aggregateWorkStatus([])).toBeNull();
  });
});
