import { describe, it, expect } from 'vitest';
import { generateIncomeBasedProSolutoFlow, calculateProSolutoSummary } from '@/lib/proSolutoCalculations';
import type { EmpreendimentoData } from '@/hooks/useEmpreendimentoData';
import type { Property, ApprovalLetter, SimulationParams } from '@/types/proposal';

/**
 * Reproduz o cenário reportado: a taxa de obra ultrapassa o teto de renda no meio da
 * obra. Antes da correção isso zerava as parcelas de pró-soluto, que voltavam meses
 * depois (após o habite-se). As parcelas devem ser contínuas.
 *
 * Teto de renda = 30% de R$ 4.400 = R$ 1.320.
 * Taxa de obra = 1.320 × (evolução/100) + 50 → passa de R$ 1.320 quando evolução > ~96%.
 */
const property: Property = {
  empreendimento_id: 'test',
  empreendimento_name: 'Teste',
  block: 'A',
  unit: '101',
  sale_value: 250000,
  appraisal_value: 250000,
};

const approvalLetter: ApprovalLetter = {
  approved_value: 200000,
  subsidy: 0,
  fgts: 0,
  entry_value: 50000,
  financed_value: 200000,
  first_installment: 1320,
  bank: 'CAIXA',
  amortization_system: 'SAC',
  approval_observation: 'Cliente Aprovado',
};

const simulationParams: SimulationParams = {
  entry_term_months: 50,
  simulation_start_date: '2026-08-01',
  construction_months: 24,
  construction_rate: 0.009,
  entry_bands: [],
  construction_phases: [],
  apply_annual_adjustment: false,
  has_documentation: false,
  discount: 0,
  has_guarantor: false,
  entry_ato: 5000,
  construction_start_month: 2,
  payment_day: 20,
  financing_interest_rate: 9,
  modalidade: 'MCMV',
};

// Evolução com final lento (96→99%), faixa em que a taxa de obra ultrapassa o teto:
// 1.320 × 0,99 + 50 = R$ 1.356,80 > R$ 1.320 — mesma situação do fluxo reportado.
const evolucao: number[] = [
  5, 10, 15, 20, 25, 30, 35, 40, 45, 50,
  55, 60, 65, 70, 75, 80, 85, 90, 93, 96,
  97, 98, 99,
];
for (let i = 0; i < 30; i++) evolucao.push(100);

const empreendimento: EmpreendimentoData = {
  id: 'test',
  name: 'Teste',
  constructionMonths: evolucao.filter(e => e < 100).length,
  startDate: '2026-08-01',
  monthlyEvolutionPercentages: evolucao,
};

const totalFamilyIncome = 4400;

describe('Continuidade das parcelas de pró-soluto', () => {
  const summary = calculateProSolutoSummary(property, approvalLetter, simulationParams);
  const result = generateIncomeBasedProSolutoFlow(
    summary,
    simulationParams,
    totalFamilyIncome,
    property,
    empreendimento,
  );

  const dentroDoPrazo = result.flow.filter(r => r.month <= simulationParams.entry_term_months);
  const pagos = dentroDoPrazo.map(r => r.proSolutoPayment > 0.001);
  const ultimoPago = pagos.lastIndexOf(true);

  it('deve ter meses em que a taxa de obra estoura o teto (cenário válido)', () => {
    const estouram = dentroDoPrazo.filter(r => r.isConstructionFeeOverLimit);
    expect(estouram.length).toBeGreaterThan(0);
  });

  it('não deve interromper as parcelas e retomá-las meses depois', () => {
    const buracos: number[] = [];
    for (let i = 0; i < ultimoPago; i++) {
      if (!pagos[i]) buracos.push(dentroDoPrazo[i].month);
    }
    expect(buracos, `Meses zerados no meio do fluxo: ${buracos.join(', ')}`).toEqual([]);
  });

  it('deve respeitar o piso mínimo em todos os meses antes da quitação', () => {
    const abaixoDoPiso = dentroDoPrazo
      .slice(0, ultimoPago)
      .filter(r => r.proSolutoPayment > 0 && r.proSolutoPayment < 99.99)
      .map(r => r.month);
    expect(abaixoDoPiso, `Meses abaixo do piso: ${abaixoDoPiso.join(', ')}`).toEqual([]);
  });

  it('deve quitar o pró-soluto sem saldo residual', () => {
    expect(result.residualBalance).toBeLessThan(0.02);
  });
});
