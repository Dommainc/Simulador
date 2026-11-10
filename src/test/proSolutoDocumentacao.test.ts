import { describe, it, expect } from 'vitest';
import {
  calcularProSoluto, calculateProSolutoSummary, generateIncomeBasedProSolutoFlow,
} from '@/lib/proSolutoCalculations';
import type { EmpreendimentoData } from '@/hooks/useEmpreendimentoData';
import type { Property, ApprovalLetter, SimulationParams } from '@/types/proposal';

// Caso real (simulação do Marcus Vinicius, #0150): venda 271.000, avaliação 310.000
// (documentação = 5% = 15.500), financiamento 172.338,04, desconto 5.000.
// Saldo sem documentação = 93.661,96; com documentação = 109.161,96.
const base = {
  saleValue: 271000,
  appraisalValue: 310000,
  financedValue: 172338.04,
  subsidy: 0,
  fgts: 0,
  discount: 5000,
  hasDocumentation: true,
};

describe('calcularProSoluto: documentação entra no total da entrada', () => {
  it('sem Ato, o Pró-Soluto é o saldo mais a documentação (print 1)', () => {
    const r = calcularProSoluto({ ...base, entryAto: 0 });
    expect(r.documentationCost).toBe(15500);
    expect(r.totalAPagar).toBe(109161.96);
    expect(r.atoEfetivo).toBe(0);
    expect(r.proSolutoReal).toBe(109161.96);
  });

  it('o Ato igual ao total zera o Pró-Soluto, sem sobrar a documentação (print 2)', () => {
    const r = calcularProSoluto({ ...base, entryAto: 109161.96 });
    expect(r.atoEfetivo).toBe(109161.96);
    expect(r.proSolutoReal).toBe(0);
  });

  it('um Ato parcial abate primeiro do total, documentação incluída', () => {
    const r = calcularProSoluto({ ...base, entryAto: 100000 });
    expect(r.proSolutoReal).toBe(9161.96);
  });

  it('um Ato acima do total é limitado ao total e o Pró-Soluto fica em zero', () => {
    const r = calcularProSoluto({ ...base, entryAto: 120000 });
    expect(r.atoEfetivo).toBe(109161.96);
    expect(r.proSolutoReal).toBe(0);
  });

  it('sem documentação, o Ato abate só o saldo', () => {
    const r = calcularProSoluto({ ...base, hasDocumentation: false, entryAto: 50000 });
    expect(r.documentationCost).toBe(0);
    expect(r.totalAPagar).toBe(93661.96);
    expect(r.proSolutoReal).toBe(43661.96);
  });

  it('nunca fica negativo quando o financiamento supera o valor de venda', () => {
    const r = calcularProSoluto({ ...base, financedValue: 300000, entryAto: 20000 });
    expect(r.totalAPagar).toBe(15500);
    expect(r.atoEfetivo).toBe(15500);
    expect(r.proSolutoReal).toBe(0);
  });

  it('não deixa resíduo de ponto flutuante nos centavos', () => {
    // 100,3 - 100,1 em ponto flutuante dá 0,19999999999999574
    const r = calcularProSoluto({
      saleValue: 100.3, appraisalValue: 0, financedValue: 0, subsidy: 0, fgts: 0,
      discount: 0, entryAto: 100.1, hasDocumentation: false,
    });
    expect(r.proSolutoReal).toBe(0.2);
  });
});

describe('calculateProSolutoSummary: mesma regra no resumo usado por PDF e fluxo', () => {
  const property: Property = {
    empreendimento_id: 'test', empreendimento_name: 'T', block: 'A', unit: '101',
    sale_value: 271000, appraisal_value: 310000,
  };
  const approvalLetter: ApprovalLetter = {
    approved_value: 172338.04, subsidy: 0, fgts: 0, entry_value: 0,
    financed_value: 172338.04, first_installment: 1315, bank: 'CAIXA',
    amortization_system: 'SAC', approval_observation: 'Cliente Aprovado',
  };
  const params = (entry_ato: number): SimulationParams => ({
    simulation_start_date: '2026-01-01', construction_months: 30,
    construction_rate: 0.009, entry_bands: [], construction_phases: [],
    apply_annual_adjustment: false, has_documentation: true, discount: 5000,
    has_guarantor: false, entry_ato, construction_start_month: 2,
    payment_day: 15, financing_interest_rate: 9, modalidade: 'MCMV',
  });

  it('com o Ato do print 2, o resumo marca Pró-Soluto zero e o Ato efetivo', () => {
    const s = calculateProSolutoSummary(property, approvalLetter, params(109161.96));
    expect(s.proSolutoReal).toBe(0);
    expect(s.entryAto).toBe(109161.96);
    expect(s.documentationCost).toBe(15500);
  });

  it('sem Ato, o resumo mantém o Pró-Soluto do print 1', () => {
    const s = calculateProSolutoSummary(property, approvalLetter, params(0));
    expect(s.proSolutoReal).toBe(109161.96);
  });
});

describe('fluxo com Pró-Soluto zero', () => {
  it('não marca saldo a distribuir quando o Ato cobre tudo', () => {
    const evolucao: number[] = [];
    for (let i = 0; i < 30; i++) evolucao.push(Math.min(99, Math.round(((i + 1) / 30) * 99)));
    for (let i = 0; i < 4; i++) evolucao.push(100);
    const empreendimento: EmpreendimentoData = {
      id: 'test', name: 'T', constructionMonths: 30,
      startDate: '2026-01-01', monthlyEvolutionPercentages: evolucao,
    };
    const property: Property = {
      empreendimento_id: 'test', empreendimento_name: 'T', block: 'A', unit: '101',
      sale_value: 271000, appraisal_value: 310000,
    };
    const approvalLetter: ApprovalLetter = {
      approved_value: 172338.04, subsidy: 0, fgts: 0, entry_value: 0,
      financed_value: 172338.04, first_installment: 1315, bank: 'CAIXA',
      amortization_system: 'SAC', approval_observation: 'Cliente Aprovado',
    };
    const params: SimulationParams = {
      simulation_start_date: '2026-01-01', construction_months: 30,
      construction_rate: 0.009, entry_bands: [], construction_phases: [],
      apply_annual_adjustment: false, has_documentation: true, discount: 5000,
      has_guarantor: false, entry_ato: 109161.96, construction_start_month: 2,
      payment_day: 15, financing_interest_rate: 9, modalidade: 'MCMV',
    };
    const summary = calculateProSolutoSummary(property, approvalLetter, params);
    const resultado = generateIncomeBasedProSolutoFlow(summary, params, 8000, property, empreendimento);
    expect(resultado.hasResidualBalance).toBe(false);
    expect(resultado.residualBalance).toBe(0);
  });
});
