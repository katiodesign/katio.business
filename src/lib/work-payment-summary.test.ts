import { describe, expect, it } from "vitest";
import { workPaymentSummary } from "./work-payment-summary";
import { milestonesFor } from "./operations";

describe("abono y saldo del trabajo", () => {
  it("calcula el porcentaje real del abono", () => {
    const result = workPaymentSummary("520030", [{amount:"421686.75",paidAt:true},{amount:"98343.25",paidAt:null}]);
    expect(result.paid.toFixed(2)).toBe("421686.75");
    expect(result.balance.toFixed(2)).toBe("98343.25");
    expect(result.label).toBe("81.1 % pagado");
  });
  it("reconoce el pago completo por importe aunque exista un saldo de cero", () => {
    expect(workPaymentSummary("100",[{amount:"100",paidAt:true},{amount:"0",paidAt:null}]).status).toBe("paid");
    expect(workPaymentSummary("100",[{amount:"0",paidAt:true},{amount:"100",paidAt:null}]).status).toBe("unpaid");
  });
  it("permite definir el abono de un trabajo manual y conserva el saldo exacto", () => {
    expect(milestonesFor("100.01","ONE_TIME","70").map(payment=>payment.amount)).toEqual(["70.00","30.01"]);
    expect(()=>milestonesFor("100","ONE_TIME","101")).toThrow();
  });
});
