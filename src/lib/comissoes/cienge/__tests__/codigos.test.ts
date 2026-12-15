import { describe, expect, it } from "vitest";
import { lerCodigo } from "../codigos";

describe("lerCodigo", () => {
  it("vazio é não informado; por padrão precisa ser maior que zero", () => {
    expect(lerCodigo("")).toBeNull();
    expect(lerCodigo("15")).toBe(15);
    expect(lerCodigo("0")).toBeNaN();
    expect(lerCodigo("-3")).toBeNaN();
    expect(lerCodigo("abc")).toBeNaN();
  });

  it("com mínimo 0 (indexador), o código 0 é aceito", () => {
    expect(lerCodigo("0", 0)).toBe(0);
    expect(lerCodigo("1", 0)).toBe(1);
    expect(lerCodigo("-1", 0)).toBeNaN();
  });
});
