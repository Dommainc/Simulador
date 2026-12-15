import { calcular } from "./motor/calcular";
import { deCentavos, paraCentavos } from "./motor/dinheiro";
import { REGRAS_SEED, type RegraSeedId } from "./motor/seed";

/**
 * Adaptador da calculadora para o motor genérico (src/lib/motor).
 * Mantém o formato de entrada e saída que as telas atuais já usam.
 */

type PorPapel = {
  corretor?: number;
  gerente?: number;
  diretor?: number;
  diretorVendas?: number;
  imobiliaria?: number;
  viabilizador?: number;
};

export interface CalculationResult {
  dommaValue: number;
  commissionsToDistribute: number;
  anticipations: Pick<PorPapel, "corretor" | "gerente" | "imobiliaria" | "viabilizador">;
  finalCommissions: PorPapel;
  totalPayments: PorPapel;
}

export type CommissionRule = RegraSeedId;
// "imob_ate_5"   IMOB - Até 5 Vendas: 4,2% Imobiliária e 0,5% Viabilizador
// "imob_ate_10"  IMOB - Até 10 Vendas: 4,2% Imobiliária e 0,6% Viabilizador
// "imob_mais_10" IMOB - Mais de 10 Vendas: 4,2% Imobiliária e 0,7% Viabilizador
// "house_novo"   HOUSE - Corretor NOVO: 2,3% Corretor e 0,8% Gerente
// "house_antigo" HOUSE - Corretor ANTIGO: 2,5% Corretor e 0,8% Gerente

export function calculateCommissions(
  valorAto: number,
  valorContrato: number,
  rule: CommissionRule,
): CalculationResult {
  const regra = REGRAS_SEED[rule];
  const valorContratoCentavos = paraCentavos(valorContrato);

  const resultado = calcular(
    {
      canal: regra.canal,
      valorAtoCentavos: paraCentavos(valorAto),
      valorUnidadeCentavos: valorContratoCentavos,
      descontoCentavos: 0,
      valorVendaCentavos: valorContratoCentavos,
      dataVenda: new Date().toISOString().slice(0, 10),
      empreendimentoChave: "",
    },
    regra,
  );

  const anticipations: Record<string, number> = {};
  const finalCommissions: Record<string, number> = {};

  resultado.porPapel.forEach((p, i) => {
    finalCommissions[p.papel] = deCentavos(p.comissaoCentavos);
    if (regra.papeis[i].pctAntecipacao > 0) {
      anticipations[p.papel] = deCentavos(p.antecipacaoCentavos);
    }
  });

  return {
    dommaValue: deCentavos(resultado.dommaCentavos),
    commissionsToDistribute: deCentavos(resultado.totalComissoesCentavos),
    anticipations,
    finalCommissions,
    totalPayments: { ...finalCommissions },
  };
}
