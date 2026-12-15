import type { Regra, RegraPapel } from "./tipos";

/** Regras atuais da calculadora, no formato do motor. Também alimentam o seed do banco. */
export type RegraSeedId = "imob_ate_5" | "imob_ate_10" | "imob_mais_10" | "house_novo" | "house_antigo";

const DOMMA_MINIMO_CENTAVOS = 200000; // R$ 2.000,00

function imob(id: RegraSeedId, variante: string, pctViabilizador: number): Regra {
  const papeis: RegraPapel[] = [
    { papel: "imobiliaria", base: "venda", percentual: 4.2, pctAntecipacao: 90, ordemAntecipacao: 1 },
    { papel: "viabilizador", base: "venda", percentual: pctViabilizador, pctAntecipacao: 10, ordemAntecipacao: 2 },
  ];
  return base(id, `IMOB · ${variante}`, "imob", variante, papeis);
}

function house(id: RegraSeedId, variante: string, pctCorretor: number): Regra {
  const papeis: RegraPapel[] = [
    { papel: "corretor", base: "venda", percentual: pctCorretor, pctAntecipacao: 90, ordemAntecipacao: 1 },
    { papel: "gerente", base: "venda", percentual: 0.8, pctAntecipacao: 10, ordemAntecipacao: 2 },
    { papel: "diretor", base: "venda", percentual: 0.55, pctAntecipacao: 0, ordemAntecipacao: 0 },
    { papel: "diretorVendas", base: "venda", percentual: 0.3, pctAntecipacao: 0, ordemAntecipacao: 0 },
  ];
  return base(id, `HOUSE · ${variante}`, "house", variante, papeis);
}

function base(id: string, nome: string, canal: Regra["canal"], variante: string, papeis: RegraPapel[]): Regra {
  return {
    id,
    nome,
    tipo: "comissao",
    canal,
    variante,
    empreendimentoChave: null,
    vigenciaInicio: "2026-01-01",
    vigenciaFim: null,
    dommaMinimoCentavos: DOMMA_MINIMO_CENTAVOS,
    ativa: true,
    papeis,
  };
}

export const REGRAS_SEED: Record<RegraSeedId, Regra> = {
  imob_ate_5: imob("imob_ate_5", "até 5 vendas", 0.5),
  imob_ate_10: imob("imob_ate_10", "até 10 vendas", 0.6),
  imob_mais_10: imob("imob_mais_10", "mais de 10 vendas", 0.7),
  house_novo: house("house_novo", "corretor novo", 2.3),
  house_antigo: house("house_antigo", "corretor antigo", 2.5),
};
