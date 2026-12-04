import { describe, expect, it } from "vitest";
import { pageNumber } from "@/components/table-pager";
import { navigation } from "@/lib/navigation";
import { normalizeSearchParams } from "@/lib/search-params";

describe("navegación de listados", () => {
  it("usa la última página disponible si se solicita una superior", () => {
    expect(pageNumber("999", 29)).toBe(2);
    expect(pageNumber("999", 0)).toBe(1);
    expect(pageNumber("-2", 29)).toBe(1);
    expect(pageNumber("abc", 29)).toBe(1);
  });

  it("toma el primer valor de una búsqueda repetida", () => {
    expect(normalizeSearchParams({ q: ["a", "b"], page: ["999", "1"], from: [] }))
      .toEqual({ q: "a", page: "999", from: undefined });
  });

  it("abre el filtro de facturas pendientes desde la barra lateral", () => {
    const menu = navigation.find(item => item.href === "/facturacion");
    expect(menu?.sub.find(item => item.name === "Pagos pendientes")?.href).toBe("/facturacion?payment=pending");
  });
});
