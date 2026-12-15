import { describe, expect, it } from "vitest";
import { aplicarPercentual, deCentavos, formatarBRL, paraCentavos } from "../dinheiro";

describe("paraCentavos", () => {
  it("converte reais em centavos inteiros", () => {
    expect(paraCentavos(352000)).toBe(35200000);
    expect(paraCentavos(7333.33)).toBe(733333);
  });
  it("não sofre com ruído de ponto flutuante", () => {
    expect(paraCentavos(0.1 + 0.2)).toBe(30);
    expect(paraCentavos(1.005)).toBe(101);
  });
});

describe("deCentavos", () => {
  it("converte centavos em reais", () => {
    expect(deCentavos(1478400)).toBe(14784);
  });
});

describe("aplicarPercentual", () => {
  it("calcula a taxa em pontos percentuais", () => {
    expect(aplicarPercentual(35200000, 4.2)).toBe(1478400);
    expect(aplicarPercentual(35200000, 0.075)).toBe(26400);
  });
  it("arredonda meio centavo para cima", () => {
    expect(aplicarPercentual(150, 1)).toBe(2); // 1,5 centavo
    expect(aplicarPercentual(149, 1)).toBe(1); // 1,49 centavo
  });
});

describe("formatarBRL", () => {
  it("formata em reais", () => {
    expect(formatarBRL(1478400).replace(/\s/g, " ")).toBe("R$ 14.784,00");
  });
});
