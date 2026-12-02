import {describe,it,expect} from "vitest";
import {formatTimeDigits,timeFrom12Hours,timeForDisplay} from "./time-input-format";
describe("entrada de horas",()=>{
  it("inserta los dos puntos y permite retroceder para corregir",()=>{
    expect(formatTimeDigits("09")).toBe("09:");
    expect(formatTimeDigits("0930")).toBe("09:30");
    expect(formatTimeDigits("09","09:")).toBe("09");
  });
  it("convierte medianoche, mediodía y horas de la tarde",()=>{
    expect(timeFrom12Hours("12:00","am")).toBe("00:00");
    expect(timeFrom12Hours("12:00","pm")).toBe("12:00");
    expect(timeFrom12Hours("09:30","pm")).toBe("21:30");
    expect(timeFrom12Hours("00:30","am")).toBe("incomplete:00:30");
  });
  it("conserva la hora guardada al representarla en otro formato",()=>{
    expect(timeForDisplay("21:30","12")).toEqual({text:"09:30",period:"pm"});
    expect(timeForDisplay("24:00","12")).toEqual({text:"12:00",period:"end"});
  });
});
