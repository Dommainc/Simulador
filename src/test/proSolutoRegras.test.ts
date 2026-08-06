import { describe, it, expect } from 'vitest';
import { generateIncomeBasedProSolutoFlow, calculateProSolutoSummary } from '@/lib/proSolutoCalculations';
import type { EmpreendimentoData } from '@/hooks/useEmpreendimentoData';
import type { Property, ApprovalLetter, SimulationParams } from '@/types/proposal';

/**
 * Regras do fluxo de pagamento acordadas com o setor:
 *  - a prestação de financiamento acompanha o cliente até o fim do fluxo;
 *  - o comprometimento de renda soma prestação + pró-soluto;
 *  - a curva do pró-soluto é sempre decrescente (nunca sobe);
 *  - o cliente nunca paga durante a obra menos do que pagará com a obra pronta.
 */

const property: Property = {
  empreendimento_id: 'test', empreendimento_name: 'T', block: 'A', unit: '101',
  sale_value: 256000, appraisal_value: 275000,
};

const approvalLetter: ApprovalLetter = {
  approved_value: 200000, subsidy: 0, fgts: 0, entry_value: 56000,
  financed_value: 200000, first_installment: 1315, bank: 'CAIXA',
  amortization_system: 'SAC', approval_observation: 'Cliente Aprovado',
};

const simulationParams: SimulationParams = {
  entry_term_months: 50, simulation_start_date: '2026-08-01', construction_months: 34,
  construction_rate: 0.009, entry_bands: [], construction_phases: [],
  apply_annual_adjustment: false, has_documentation: false, discount: 0,
  has_guarantor: false, entry_ato: 5000, construction_start_month: 2,
  payment_day: 15, financing_interest_rate: 9, modalidade: 'MCMV',
};

// Obra evolui até 100% no mês 35 e permanece concluída depois disso.
const evolucao: number[] = [];
for (let i = 0; i < 34; i++) evolucao.push(Math.min(99, Math.round(((i + 1) / 34) * 99)));
for (let i = 0; i < 30; i++) evolucao.push(100);

const empreendimento: EmpreendimentoData = {
  id: 'test', name: 'T', constructionMonths: 34,
  startDate: '2026-08-01', monthlyEvolutionPercentages: evolucao,
};

const RENDA = 8000;

const summary = calculateProSolutoSummary(property, approvalLetter, simulationParams);
const resultado = generateIncomeBasedProSolutoFlow(
  summary, simulationParams, RENDA, property, empreendimento,
);

const dentroDoPrazo = resultado.flow.filter(r => r.month <= simulationParams.entry_term_months);
const parcelas = dentroDoPrazo.map(r => r.proSolutoPayment);
const ultimaPaga = parcelas.map(p => p > 0.001).lastIndexOf(true);

describe('Regras do fluxo de pagamento', () => {
  it('mantém a prestação de financiamento até o fim do fluxo, sem interromper', () => {
    const inicio = resultado.flow.findIndex(r => r.isFinancingInstallmentMonth);
    expect(inicio, 'nenhum mês de financiamento encontrado no cenário').toBeGreaterThan(-1);

    const interrompidos = resultado.flow
      .slice(inicio)
      .filter(r => !r.isFinancingInstallmentMonth || (r.financingInstallment ?? 0) <= 0)
      .map(r => r.month);

    expect(interrompidos, `meses sem prestação após o início: ${interrompidos.join(', ')}`).toEqual([]);
  });

  it('soma a prestação de financiamento no comprometimento de renda', () => {
    const mesFinanciado = resultado.flow.find(r => r.isFinancingInstallmentMonth)!;
    const esperado = ((mesFinanciado.proSolutoPayment + (mesFinanciado.financingInstallment ?? 0)) / RENDA) * 100;
    expect(mesFinanciado.incomeCommitmentPercentage).toBeCloseTo(esperado, 1);
  });

  it('nunca aumenta o valor do pró-soluto de um mês para o seguinte', () => {
    const subidas: number[] = [];
    for (let i = 1; i <= ultimaPaga; i++) {
      if (parcelas[i] > parcelas[i - 1] + 0.01) subidas.push(dentroDoPrazo[i].month);
    }
    expect(subidas, `pró-soluto subiu nos meses: ${subidas.join(', ')}`).toEqual([]);
  });

  it('não deixa o cliente pagar durante a obra menos do que pagará com a obra pronta', () => {
    const duranteObra = dentroDoPrazo.filter(r => r.evolutionPercentage < 100 && r.proSolutoPayment > 0);
    const obraPronta = dentroDoPrazo.filter(r => r.evolutionPercentage >= 100 && r.proSolutoPayment > 0);
    if (duranteObra.length === 0 || obraPronta.length === 0) return;

    const menorDuranteObra = Math.min(...duranteObra.map(r => r.proSolutoPayment));
    const maiorObraPronta = Math.max(...obraPronta.map(r => r.proSolutoPayment));
    expect(menorDuranteObra).toBeGreaterThanOrEqual(maiorObraPronta - 0.01);
  });

  it('mantém as parcelas contínuas, sem meses zerados no meio', () => {
    const buracos: number[] = [];
    for (let i = 0; i < ultimaPaga; i++) {
      if (parcelas[i] <= 0.001) buracos.push(dentroDoPrazo[i].month);
    }
    expect(buracos, `meses zerados: ${buracos.join(', ')}`).toEqual([]);
  });

  it('quita o pró-soluto sem deixar saldo residual', () => {
    expect(resultado.residualBalance).toBeLessThan(0.02);
  });
});
