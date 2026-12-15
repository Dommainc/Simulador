import { describe, expect, it } from "vitest";
import { REGRAS_SEED } from "@/lib/comissoes/motor/seed";
import type { Regra } from "@/lib/comissoes/motor/tipos";
import { deLinha, formatarPct, mensagemDeErro, paraSalvar, regrasCandidatas, resumoTaxas, sugerirRegraPorImobiliaria, totalTaxas, type LinhaRegra } from "../regras";

const linha: LinhaRegra = {
  id: "r1",
  nome: "IMOB · até 5 vendas",
  tipo: "comissao",
  canal: "imob",
  variante: "até 5 vendas",
  empreendimento_chave: null,
  vigencia_inicio: "2026-01-01",
  vigencia_fim: null,
  domma_minimo_centavos: 200000,
  ativa: true,
  enviar_sienge: false,
  dia_pagamento: null,
  criado_em: "",
  atualizado_em: "",
  regra_papeis: [
    { id: "p2", regra_id: "r1", papel: "viabilizador", base: "venda", percentual: 0.5, valor_fixo_centavos: null,
      beneficiario_id: null, pct_antecipacao: 10, ordem_antecipacao: 2 },
    { id: "p1", regra_id: "r1", papel: "imobiliaria", base: "venda", percentual: 4.2, valor_fixo_centavos: null,
      beneficiario_id: null, pct_antecipacao: 90, ordem_antecipacao: 1 },
  ],
};

describe("deLinha", () => {
  it("converte a linha do banco no formato do motor, papéis em ordem", () => {
    const r = deLinha(linha);
    expect(r).toEqual({ ...REGRAS_SEED.imob_ate_5, enviarSienge: false, diaPagamento: null, id: "r1", nome: "IMOB · até 5 vendas" });
  });

  it("aceita percentuais vindos como texto (numeric do Postgres)", () => {
    const l = { ...linha, regra_papeis: [{ ...linha.regra_papeis[1], percentual: "4.2" as unknown as number }] };
    expect(deLinha(l).papeis[0].percentual).toBe(4.2);
  });
});

describe("paraSalvar", () => {
  it("zera percentual em papel fixo e limpa campos vazios", () => {
    const r: Regra = {
      ...REGRAS_SEED.imob_ate_5,
      variante: "",
      empreendimentoChave: "",
      papeis: [{ papel: "corretor", base: "fixo", percentual: 3, valorFixoCentavos: 50000, pctAntecipacao: 0, ordemAntecipacao: 0 }],
    };
    const { p_regra, p_papeis } = paraSalvar(r);
    expect(p_regra.variante).toBeNull();
    expect(p_regra.empreendimento_chave).toBeNull();
    expect(p_papeis[0]).toMatchObject({ percentual: 0, valor_fixo_centavos: 50000 });
  });
});

describe("regrasCandidatas", () => {
  const todas: Regra[] = [
    ...Object.values(REGRAS_SEED),
    { ...REGRAS_SEED.imob_ate_5, id: "liv", variante: "campanha Liv", empreendimentoChave: "liv-primavera" },
    { ...REGRAS_SEED.imob_ate_5, id: "velha", variante: "antiga", vigenciaInicio: "2025-01-01", vigenciaFim: "2025-12-31" },
    { ...REGRAS_SEED.imob_ate_5, id: "inativa", variante: "inativa", ativa: false },
    { ...REGRAS_SEED.imob_ate_5, id: "premio", tipo: "premio", variante: "prêmio" },
  ];

  it("filtra por tipo, canal, vigência e ativa; regras gerais quando não há específica", () => {
    const r = regrasCandidatas(todas, { tipo: "comissao", canal: "imob", empreendimentoChave: "outro", data: "2026-11-12" });
    expect(r.map((x) => x.id)).toEqual(["imob_ate_10", "imob_ate_5", "imob_mais_10"]);
  });

  it("regra específica do empreendimento vence as gerais", () => {
    const r = regrasCandidatas(todas, { tipo: "comissao", canal: "imob", empreendimentoChave: "liv-primavera", data: "2026-11-12" });
    expect(r.map((x) => x.id)).toEqual(["liv"]);
  });

  it("respeita o fim da vigência", () => {
    const r = regrasCandidatas(todas, { tipo: "comissao", canal: "imob", data: "2025-06-01" });
    expect(r.map((x) => x.id)).toEqual(["velha"]);
  });

  it("sem canal, devolve todas as do tipo", () => {
    expect(regrasCandidatas(todas, { tipo: "comissao", data: "2026-11-12" })).toHaveLength(5);
    expect(regrasCandidatas(todas, { tipo: "premio", data: "2026-11-12" }).map((x) => x.id)).toEqual(["premio"]);
  });
});

describe("resumoTaxas", () => {
  it("descreve as taxas da regra", () => {
    expect(resumoTaxas(REGRAS_SEED.imob_ate_5)).toBe("4,2% Imobiliária + 0,5% Viabilizador");
    expect(resumoTaxas(REGRAS_SEED.house_antigo)).toBe(
      "2,5% Corretor(a) + 0,8% Gerente + 0,55% Diretor(a) House + 0,3% Diretor(a) de Vendas",
    );
  });
});

describe("totalTaxas e formatarPct", () => {
  it("soma os percentuais da regra e formata sem ruído de ponto flutuante", () => {
    expect(totalTaxas(REGRAS_SEED.house_antigo)).toBeCloseTo(4.15, 10);
    expect(formatarPct(totalTaxas(REGRAS_SEED.house_antigo))).toBe("4,15%");
    expect(formatarPct(totalTaxas(REGRAS_SEED.imob_ate_5))).toBe("4,7%");
  });
});

describe("sugerirRegraPorImobiliaria", () => {
  const padrao: Regra = { ...REGRAS_SEED.imob_ate_5, id: "padrao", variante: "padrão" };
  const patrimovel: Regra = { ...REGRAS_SEED.imob_ate_5, id: "patrimovel", variante: "Patrimóvel" };
  const house: Regra = { ...REGRAS_SEED.house_antigo, id: "house" };
  const todas = [house, padrao, patrimovel];

  it("imobiliária Patrimóvel (com ou sem acento e texto a mais) escolhe a regra Patrimóvel", () => {
    expect(sugerirRegraPorImobiliaria(todas, "Patrimóvel Imóveis LTDA")?.id).toBe("patrimovel");
    expect(sugerirRegraPorImobiliaria(todas, "PATRIMOVEL")?.id).toBe("patrimovel");
  });
  it("nenhuma regra é padrão: outra imobiliária não escolhe nada", () => {
    expect(sugerirRegraPorImobiliaria(todas, "House Domma Imobiliária")).toBeUndefined();
  });
  it("sem imobiliária, ou sem regras de nome conhecido, não sugere nada", () => {
    expect(sugerirRegraPorImobiliaria(todas, "")).toBeUndefined();
    expect(sugerirRegraPorImobiliaria([house, { ...REGRAS_SEED.imob_ate_5, id: "x", variante: "até 5 vendas" }], "Qualquer")).toBeUndefined();
  });
});

describe("mensagemDeErro", () => {
  it("traduz conflito de vigência e falta de permissão", () => {
    expect(mensagemDeErro({ code: "23P01" })).toMatch(/Já existe uma regra ativa/);
    expect(mensagemDeErro({ code: "42501" })).toMatch(/administradores/);
    expect(mensagemDeErro({ message: "outro" })).toBe("outro");
  });
});

describe("beneficiário fixo no papel da regra", () => {
  it("o vínculo vai para o banco e volta ao ler a regra", () => {
    const linha = { id: "r9", nome: "x", tipo: "comissao", canal: "imob", variante: null, empreendimento_chave: null, vigencia_inicio: "2026-01-01", vigencia_fim: null, domma_minimo_centavos: null, ativa: true, enviar_sienge: false, dia_pagamento: null, criado_em: "", atualizado_em: "",
      regra_papeis: [{ id: "p1", regra_id: "r9", papel: "gerenteTreinamento", base: "fixo", percentual: 0, valor_fixo_centavos: 30000, beneficiario_id: "b-1", pct_antecipacao: 0, ordem_antecipacao: 0 }] };
    const regra = deLinha(linha as never);
    expect(regra.papeis[0].beneficiarioId).toBe("b-1");
    expect(paraSalvar({ ...regra, papeis: regra.papeis }).p_papeis[0]).toMatchObject({ beneficiario_id: "b-1" });
  });
});
