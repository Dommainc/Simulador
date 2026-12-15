import { describe, expect, it } from "vitest";
import { calcular } from "../calcular";
import { paraCentavos } from "../dinheiro";
import { REGRAS_SEED } from "../seed";
import type { Regra, VendaInput } from "../tipos";
import { CASOS, REGRAS } from "../../__tests__/casos-regressao";
import gabarito from "../../__tests__/gabarito-calculadora.json";

type Gab = {
  dommaValue: number;
  anticipations: Record<string, number>;
  finalCommissions: Record<string, number>;
};
const G = gabarito as Record<string, Gab>;

function venda(atoReais: number, vendaReais: number, extra: Partial<VendaInput> = {}): VendaInput {
  return {
    canal: "imob",
    valorAtoCentavos: paraCentavos(atoReais),
    valorUnidadeCentavos: paraCentavos(vendaReais),
    descontoCentavos: 0,
    valorVendaCentavos: paraCentavos(vendaReais),
    dataVenda: "2026-11-12",
    empreendimentoChave: "liv-primavera",
    ...extra,
  };
}

function papel(r: ReturnType<typeof calcular>, nome: string) {
  const p = r.porPapel.find((x) => x.papel === nome);
  if (!p) throw new Error(`papel ${nome} ausente`);
  return p;
}

describe("calcular reproduz a calculadora original", () => {
  for (const regra of REGRAS) {
    for (const caso of CASOS) {
      const chave = `${regra} | ${caso.nome}`;
      it(chave, () => {
        const r = calcular(venda(caso.valorAto, caso.valorContrato), REGRAS_SEED[regra]);
        const e = G[chave];
        expect(Math.abs(r.dommaCentavos / 100 - e.dommaValue)).toBeLessThanOrEqual(0.01);
        for (const [nome, valor] of Object.entries(e.finalCommissions)) {
          expect(Math.abs(papel(r, nome).comissaoCentavos / 100 - valor), `comissão ${nome}`).toBeLessThanOrEqual(0.01);
        }
        for (const [nome, valor] of Object.entries(e.anticipations)) {
          expect(Math.abs(papel(r, nome).antecipacaoCentavos / 100 - valor), `antecipação ${nome}`).toBeLessThanOrEqual(0.01);
        }
      });
    }
  }
});

describe("invariantes", () => {
  it("antecipações + Domma somam exatamente o ato quando há mínimo Domma", () => {
    for (const regra of REGRAS) {
      for (const caso of CASOS) {
        const v = venda(caso.valorAto, caso.valorContrato);
        const r = calcular(v, REGRAS_SEED[regra]);
        const antecip = r.porPapel.reduce((s, p) => s + p.antecipacaoCentavos, 0);
        expect(antecip + r.dommaCentavos).toBe(v.valorAtoCentavos);
      }
    }
  });

  it("antecipação nunca passa da comissão do papel", () => {
    for (const regra of REGRAS) {
      for (const caso of CASOS) {
        const r = calcular(venda(caso.valorAto, caso.valorContrato), REGRAS_SEED[regra]);
        for (const p of r.porPapel) expect(p.antecipacaoCentavos).toBeLessThanOrEqual(p.comissaoCentavos);
      }
    }
  });
});

const regraComExtras: Regra = {
  ...REGRAS_SEED.imob_ate_5,
  papeis: [
    ...REGRAS_SEED.imob_ate_5.papeis,
    { papel: "gerenciaDomma", base: "venda", percentual: 0.6, pctAntecipacao: 0, ordemAntecipacao: 0 },
    { papel: "coordenador", base: "venda", percentual: 0.075, pctAntecipacao: 0, ordemAntecipacao: 0 },
  ],
};

describe("papéis extras", () => {
  it("calcula gerência Domma e coordenador sobre o valor da venda", () => {
    const r = calcular(venda(2000, 352000), regraComExtras);
    expect(papel(r, "imobiliaria").comissaoCentavos).toBe(1478400);
    expect(papel(r, "gerenciaDomma").comissaoCentavos).toBe(211200);
    expect(papel(r, "coordenador").comissaoCentavos).toBe(26400);
    expect(r.totalComissoesCentavos).toBe(1478400 + 176000 + 211200 + 26400);
  });

  it("papéis sem antecipação não recebem nada do ato", () => {
    const r = calcular(venda(50000, 352000), regraComExtras);
    expect(papel(r, "gerenciaDomma").antecipacaoCentavos).toBe(0);
    expect(papel(r, "coordenador").antecipacaoCentavos).toBe(0);
  });
});

describe("bases unidade e fixo", () => {
  it("usa R$ unidade quando base = unidade", () => {
    const regra: Regra = {
      ...REGRAS_SEED.imob_ate_5,
      papeis: [{ papel: "imobiliaria", base: "unidade", percentual: 4.2, pctAntecipacao: 0, ordemAntecipacao: 0 }],
    };
    const r = calcular(venda(0, 352000, { valorUnidadeCentavos: paraCentavos(364000) }), regra);
    expect(papel(r, "imobiliaria").comissaoCentavos).toBe(1528800);
  });

  it("usa o valor fixo quando base = fixo", () => {
    const regra: Regra = {
      ...REGRAS_SEED.imob_ate_5,
      papeis: [{ papel: "corretor", base: "fixo", percentual: 0, valorFixoCentavos: 50000, pctAntecipacao: 0, ordemAntecipacao: 0 }],
    };
    expect(papel(calcular(venda(0, 352000), regra), "corretor").comissaoCentavos).toBe(50000);
  });
});

describe("prêmio (sem mínimo Domma)", () => {
  const premio: Regra = {
    ...REGRAS_SEED.imob_ate_5,
    id: "premio-teste",
    tipo: "premio",
    dommaMinimoCentavos: null,
    papeis: [
      { papel: "corretor", base: "fixo", percentual: 0, valorFixoCentavos: 100000, pctAntecipacao: 0, ordemAntecipacao: 0 },
      { papel: "imobiliaria", base: "venda", percentual: 0.5, pctAntecipacao: 0, ordemAntecipacao: 0 },
    ],
  };

  it("não antecipa nada e não gera parte Domma, qualquer que seja o ato", () => {
    const r = calcular(venda(40000, 352000), premio);
    expect(r.dommaCentavos).toBe(0);
    for (const p of r.porPapel) expect(p.antecipacaoCentavos).toBe(0);
    expect(r.totalComissoesCentavos).toBe(100000 + 176000);
  });
});
