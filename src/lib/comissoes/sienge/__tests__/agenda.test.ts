import { describe, expect, it } from "vitest";
import { diaDoPagamento, podeEnviarAutomatico, vencimentoDoPagamento } from "../agenda";

describe("vencimento do pagamento", () => {
  it("é o dia escolhido do mês seguinte à venda", () => {
    expect(vencimentoDoPagamento("2026-11-11", 10)).toBe("2026-12-10");
    expect(vencimentoDoPagamento("2026-11-30", 5)).toBe("2026-12-05");
  });
  it("vira o ano quando a venda é em dezembro", () => {
    expect(vencimentoDoPagamento("2026-12-03", 10)).toBe("2027-01-10");
  });
  it("limita o dia a 28, para existir em todo mês", () => {
    expect(vencimentoDoPagamento("2026-01-15", 31)).toBe("2026-02-28");
  });
});

describe("dia do pagamento", () => {
  it("usa o dia da regra quando ela tem um; senão o geral; senão 10", () => {
    expect(diaDoPagamento(5, "10")).toBe(5);
    expect(diaDoPagamento(null, "15")).toBe(15);
    expect(diaDoPagamento(undefined, "")).toBe(10);
    expect(diaDoPagamento(null, "abc")).toBe(10);
  });
});

describe("envio automático", () => {
  it("só envia com chave geral ligada, regra liberada e sem bloqueios", () => {
    expect(podeEnviarAutomatico("sim", true, 0)).toBe(true);
    expect(podeEnviarAutomatico("nao", true, 0)).toBe(false);
    expect(podeEnviarAutomatico(undefined, true, 0)).toBe(false);
    expect(podeEnviarAutomatico("sim", false, 0)).toBe(false);
    expect(podeEnviarAutomatico("sim", true, 1)).toBe(false);
  });
});

import { acharCentroDoEmpreendimento } from "../agenda";
describe("centro de custo do título (da empresa devedora, com o nome do empreendimento)", () => {
  const centros = [
    { codigo: 183, nome: "Mad Imobiliaria - SELETO INHAUMA", empresa_codigo: 15 },
    { codigo: 95, nome: "Mad Imobiliaria - SELETO PRIMAVERA", empresa_codigo: 15 },
    { codigo: 99, nome: "SPE Inhauma Seleto - Receitas / Comissões", empresa_codigo: 11 },
  ];
  it("acha o centro da MAD com o nome do empreendimento", () => {
    expect(acharCentroDoEmpreendimento(centros, 15, "Seleto Inhaúma")).toBe(183);
    expect(acharCentroDoEmpreendimento(centros, 15, "Seleto Primavera")).toBe(95);
  });
  it("não usa centro de outra empresa e devolve null se não achar", () => {
    expect(acharCentroDoEmpreendimento(centros, 15, "Liv Primavera")).toBeNull();
    expect(acharCentroDoEmpreendimento(centros, null, "Seleto Inhaúma")).toBeNull();
  });
});
