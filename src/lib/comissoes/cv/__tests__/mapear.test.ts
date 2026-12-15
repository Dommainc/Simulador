import { describe, expect, it } from "vitest";
import { centavosDoCV, lerSeries, mapearReserva, valorDeVendaDasSeries } from "../mapear";

const reserva = {
  idreserva: 4821,
  empreendimento: "Seleto Primavera",
  bloco: "Bloco 01",
  unidade: "305",
  cliente: "Cliente Exemplo",
  corretor: "Corretor Exemplo",
  imobiliaria: "Imobiliária Exemplo",
  valor_contrato: "352000.00",
  data_venda: "2026-10-01 10:15:26",
  idunidade: 77,
};

describe("centavosDoCV", () => {
  it("aceita número, texto internacional e texto brasileiro", () => {
    expect(centavosDoCV(352000)).toBe(35200000);
    expect(centavosDoCV("352000.00")).toBe(35200000);
    expect(centavosDoCV("352.000,50")).toBe(35200050);
    expect(centavosDoCV("R$ 1.234,56")).toBe(123456);
  });
  it("vazio, zero e lixo viram null", () => {
    for (const v of [null, undefined, "", 0, "0.00", "abc"]) expect(centavosDoCV(v)).toBeNull();
  });
});

describe("mapearReserva", () => {
  it("preenche a venda a partir da reserva", () => {
    const r = mapearReserva(reserva);
    expect(r.campos).toMatchObject({
      empreendimento: "Seleto Primavera",
      bloco: "Bloco 01",
      unidade: "305",
      cliente: "Cliente Exemplo",
      corretor: "Corretor Exemplo",
      imobiliaria: "Imobiliária Exemplo",
      valorVenda: "352.000,00",
      dataVenda: "2026-10-01",
    });
    expect(r.idreserva).toBe("4821");
    expect(r.doCV).toContain("valorVenda");
  });

  it("com a unidade, preenche Valor de avaliação e calcula o desconto", () => {
    const r = mapearReserva(reserva, { valor: "364000.00" });
    expect(r.campos.valorUnidade).toBe("364.000,00");
    expect(r.campos.desconto).toBe("12.000,00");
    expect(r.calculados).toEqual(["desconto"]);
    expect(r.doCV).toContain("valorUnidade");
  });

  it("sem desconto quando a unidade não custa mais que a venda", () => {
    expect(mapearReserva(reserva, { valor: "352000" }).campos.desconto).toBeUndefined();
    expect(mapearReserva(reserva, { valor: "300000" }).campos.desconto).toBeUndefined();
  });

  it("sem a unidade, lista Valor de avaliação como faltando", () => {
    expect(mapearReserva(reserva).faltando).toEqual(expect.arrayContaining(["valorUnidade"]));
  });

  it("campos vazios no CV viram pendência, não texto vazio", () => {
    const r = mapearReserva({ ...reserva, cliente: "", imobiliaria: null, valor_contrato: "0.00" });
    expect(r.faltando).toEqual(expect.arrayContaining(["cliente", "imobiliaria", "valorVenda"]));
    expect(r.campos.cliente).toBeUndefined();
  });
});

const condicoes = [
  { serie: "Ato", valor: "12000.00", parcela_quantidade: 1, vencimento: "2026-10-05", ativo: 1 },
  { serie: "Mensais", valor: "800.00", parcela_quantidade: 48, vencimento: "2026-11-05", ativo: 1 },
  { serie: "Financiamento", valor: "280000.00", parcela_quantidade: 1, ativo: 1 },
];

describe("séries de pagamento", () => {
  it("lê as séries e ignora as inativas ou sem valor", () => {
    const s = lerSeries([...condicoes, { serie: "Antiga", valor: "100", ativo: 0 }, { serie: "Vazia", valor: "0" }, { valor: "5" }]);
    expect(s.map((x) => x.nome)).toEqual(["Ato", "Mensais", "Financiamento"]);
    expect(s[1]).toMatchObject({ valorCentavos: 80000, parcelas: 48, vencimento: "2026-11-05" });
  });

  it("o valor do ato vem da série Ato (maiúsculas e acento não importam)", () => {
    const r = mapearReserva(reserva, null, condicoes.map((c) => (c.serie === "Ato" ? { ...c, serie: "ATO" } : c)));
    expect(r.campos.valorAto).toBe("12.000,00");
    expect(r.doCV).toContain("valorAto");
    expect(r.faltando).not.toContain("valorAto");
    expect(r.series).toHaveLength(3);
  });

  it("sem a série Ato, avisa e deixa o ato para preencher", () => {
    const r = mapearReserva(reserva, null, [condicoes[1]]);
    expect(r.campos.valorAto).toBeUndefined();
    expect(r.faltando).toContain("valorAto");
    expect(r.avisos.join(" ")).toMatch(/série “Ato”/);
  });

  it("sem ler as condições (null), não inventa aviso de ato", () => {
    expect(mapearReserva(reserva).avisos).toEqual([]);
  });

  it("série Ato parcelada: usa o valor da série e pede conferência", () => {
    const r = mapearReserva(reserva, null, [{ serie: "Ato", valor: "4000.00", parcela_quantidade: 3 }]);
    expect(r.campos.valorAto).toBe("4.000,00");
    expect(r.avisos.join(" ")).toMatch(/3 parcelas/);
  });

  it("'Ato complementar' só entra quando não há a série Ato exata, com aviso", () => {
    const r = mapearReserva(reserva, null, [{ serie: "Ato complementar", valor: "3000.00", parcela_quantidade: 1 }]);
    expect(r.campos.valorAto).toBe("3.000,00");
    expect(r.avisos.join(" ")).toMatch(/Ato complementar/);
    const ambas = mapearReserva(reserva, null, [{ serie: "Ato", valor: "1000" }, { serie: "Ato complementar", valor: "3000" }]);
    expect(ambas.campos.valorAto).toBe("1.000,00");
  });

  it("desconto vem de uma série 'Desconto' (mesmo lançada com sinal negativo) e é marcado como CV", () => {
    const r = mapearReserva(reserva, { valor: "364000.00" }, [...condicoes, { serie: "Desconto", valor: "-12000.00", parcela_quantidade: 1 }]);
    expect(r.campos.desconto).toBe("12.000,00");
    expect(r.doCV).toContain("desconto");
    expect(r.calculados).not.toContain("desconto");
  });

  it("Valor de avaliação vem do valor de tabela da própria reserva (vgv_tabela), com prioridade sobre /unidades", () => {
    const r = mapearReserva({ ...reserva, vgv_tabela: "364000.00" }, { valor: "999999.00" }, condicoes);
    expect(r.campos.valorUnidade).toBe("364.000,00");
    expect(r.campos.desconto).toBe("12.000,00");
    expect(r.calculados).toEqual(["desconto"]);
  });

  it("sem vgv_tabela, usa o preço da unidade", () => {
    expect(mapearReserva({ ...reserva, vgv_tabela: "0.00" }, { valor: "364000.00" }).campos.valorUnidade).toBe("364.000,00");
  });

  it("sem série de desconto, mantém o desconto calculado (Valor de avaliação − Valor de venda)", () => {
    const r = mapearReserva(reserva, { valor: "364000.00" }, condicoes);
    expect(r.campos.desconto).toBe("12.000,00");
    expect(r.calculados).toEqual(["desconto"]);
  });

  it("o Valor de venda é a soma das séries (parcelas × quantidade), sem documentação, desconto e bônus", () => {
    const s = (serie: string, valor: string, q = 1) => ({ serie, valor, parcela_quantidade: q });
    const condicoes = [
      s("Financiamento", "251200.00"), s("FGTS", "2523.46"), s("Parcela Mensal", "875.00", 15), s("Parcela Mensal", "871.54"),
      s("Parcela Mensal", "870.00", 14), s("Desconto", "40000.00"), s("Bônus", "21000.00"), s("Documentação", "3000.00"), s("Ato", "13100.00"),
    ];
    expect(valorDeVendaDasSeries(lerSeries(condicoes))).toBe(29300000);
    const r = mapearReserva(reserva, { valor: "364000.00" }, condicoes);
    expect(r.campos).toMatchObject({ valorVenda: "293.000,00", vendaPorSeries: true });
    expect(r.doCV).toContain("valorVenda");
  });

  it("sem séries, o Valor de venda continua vindo do contrato do CV (sem a marca de séries)", () => {
    const r = mapearReserva(reserva, { valor: "364000.00" }, null);
    expect(r.campos.valorVenda).toBe("352.000,00");
    expect(r.campos.vendaPorSeries).toBeUndefined();
  });
});
