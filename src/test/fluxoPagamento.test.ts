import { describe, it, expect } from 'vitest';
import { generateIncomeBasedProSolutoFlow, calculateProSolutoSummary } from '@/lib/proSolutoCalculations';
import type { EmpreendimentoData } from '@/hooks/useEmpreendimentoData';
import type { Property, ApprovalLetter, SimulationParams } from '@/types/proposal';

/**
 * Regras do fluxo de pagamento acordadas com o setor comercial:
 *
 *  - O parcelamento da entrada (pró-soluto) é preenchido MANUALMENTE pelo corretor.
 *    O sistema não distribui mais as parcelas automaticamente; devolve a coluna
 *    zerada e o valor total a distribuir.
 *  - A taxa de obra é cobrada durante a construção (evolução entre 0% e 100%).
 *  - A prestação de financiamento entra somente quando a obra termina, e a partir
 *    daí acompanha o cliente até o fim do fluxo.
 *  - Taxa de obra e prestação nunca incidem no mesmo mês.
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
  entry_term_months: 50, simulation_start_date: '2026-01-01', construction_months: 30,
  construction_rate: 0.009, entry_bands: [], construction_phases: [],
  apply_annual_adjustment: false, has_documentation: false, discount: 0,
  has_guarantor: false, entry_ato: 5000, construction_start_month: 2,
  payment_day: 15, financing_interest_rate: 9, modalidade: 'MCMV',
};

// Obra evolui de 0% a 99% ao longo de 30 meses e depois fica concluída.
const evolucao: number[] = [];
for (let i = 0; i < 30; i++) evolucao.push(Math.min(99, Math.round(((i + 1) / 30) * 99)));
for (let i = 0; i < 40; i++) evolucao.push(100);

const empreendimento: EmpreendimentoData = {
  id: 'test', name: 'T', constructionMonths: 30,
  startDate: '2026-01-01', monthlyEvolutionPercentages: evolucao,
};

const RENDA = 8000;

const summary = calculateProSolutoSummary(property, approvalLetter, simulationParams);
const resultado = generateIncomeBasedProSolutoFlow(
  summary, simulationParams, RENDA, property, empreendimento,
);

describe('Fluxo de pagamento', () => {
  it('devolve a coluna de pró-soluto zerada, para preenchimento manual', () => {
    const comValor = resultado.flow.filter(r => r.proSolutoPayment > 0.001).map(r => r.month);
    expect(comValor, `meses com pró-soluto automático: ${comValor.join(', ')}`).toEqual([]);
  });

  it('informa o pró-soluto total como saldo a distribuir', () => {
    expect(summary.proSolutoReal).toBeGreaterThan(0);
    expect(resultado.residualBalance).toBeCloseTo(summary.proSolutoReal, 2);
    expect(resultado.totalPaid).toBe(0);
  });

  it('não gera mais balões automáticos', () => {
    expect(resultado.balloonPayments).toEqual([]);
    expect(resultado.hasBalloonPayments).toBe(false);
  });

  it('nunca cobra taxa de obra e prestação de financiamento no mesmo mês', () => {
    const sobrepostos = resultado.flow
      .filter(r => r.constructionFee > 0.001 && (r.financingInstallment ?? 0) > 0.001)
      .map(r => r.month);
    expect(sobrepostos, `meses com os dois encargos: ${sobrepostos.join(', ')}`).toEqual([]);
  });

  it('só inicia a prestação depois que a taxa de obra termina', () => {
    const ultimoMesComTaxa = Math.max(
      ...resultado.flow.filter(r => r.constructionFee > 0.001).map(r => r.month),
    );
    const primeiroMesComPrestacao = Math.min(
      ...resultado.flow.filter(r => r.isFinancingInstallmentMonth).map(r => r.month),
    );
    expect(primeiroMesComPrestacao).toBeGreaterThan(ultimoMesComTaxa);
  });

  it('mantém a prestação até o fim do fluxo, sem interromper', () => {
    const inicio = resultado.flow.findIndex(r => r.isFinancingInstallmentMonth);
    expect(inicio, 'nenhum mês de financiamento no cenário').toBeGreaterThan(-1);

    const interrompidos = resultado.flow
      .slice(inicio)
      .filter(r => !r.isFinancingInstallmentMonth || (r.financingInstallment ?? 0) <= 0)
      .map(r => r.month);
    expect(interrompidos, `meses sem prestação após o início: ${interrompidos.join(', ')}`).toEqual([]);
  });

  it('considera o encargo do mês no comprometimento de renda', () => {
    const mesObra = resultado.flow.find(r => r.constructionFee > 0.001)!;
    expect(mesObra.incomeCommitmentPercentage).toBeCloseTo((mesObra.constructionFee / RENDA) * 100, 1);

    const mesFinanciado = resultado.flow.find(r => r.isFinancingInstallmentMonth)!;
    expect(mesFinanciado.incomeCommitmentPercentage)
      .toBeCloseTo(((mesFinanciado.financingInstallment ?? 0) / RENDA) * 100, 1);
  });
});
