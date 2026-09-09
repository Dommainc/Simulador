import { describe, it, expect } from 'vitest';
import { parseDataLocal } from '@/lib/calculations';
import { getMonthIndexFromDate } from '@/data/empreendimentos';
import { generateIncomeBasedProSolutoFlow, calculateProSolutoSummary } from '@/lib/proSolutoCalculations';
import type { EmpreendimentoData } from '@/hooks/useEmpreendimentoData';
import type { Property, ApprovalLetter, SimulationParams } from '@/types/proposal';

/**
 * Datas do sistema chegam como 'AAAA-MM-01' e eram lidas com `new Date(...)`,
 * que interpreta a string como meia-noite UTC. Em UTC−3 isso cai no último dia
 * do mês anterior — e, quando a data é 1º de janeiro, no ano anterior.
 *
 * O efeito era um deslocamento de 12 meses na leitura da curva de obra de
 * qualquer empreendimento iniciado em janeiro: dois empreendimentos com datas de
 * início diferentes produziam exatamente o mesmo fluxo.
 */

describe('parseDataLocal', () => {
  it('preserva dia, mês e ano de uma data ISO', () => {
    const d = parseDataLocal('2026-01-01');
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(0);
    expect(d.getDate()).toBe(1);
  });

  it('não retrocede o ano em 1º de janeiro — o caso que quebrava', () => {
    expect(new Date('2026-01-01').getFullYear()).toBeLessThanOrEqual(2026); // comportamento cru, depende do fuso
    expect(parseDataLocal('2026-01-01').getFullYear()).toBe(2026); // estável em qualquer fuso
  });

  it('preserva o mês no primeiro dia de qualquer mês', () => {
    for (let mes = 1; mes <= 12; mes++) {
      const iso = `2026-${String(mes).padStart(2, '0')}-01`;
      expect(parseDataLocal(iso).getMonth(), `mês ${mes}`).toBe(mes - 1);
    }
  });
});

describe('getMonthIndexFromDate', () => {
  const curva = Array.from({ length: 24 }, (_, i) => Math.min(100, i * 5));

  const emp = (startDate: string): EmpreendimentoData => ({
    id: 'x', name: 'X', constructionMonths: 24, startDate,
    monthlyEvolutionPercentages: curva,
  });

  it('indexa a partir de janeiro do ano de início do empreendimento', () => {
    // Empreendimento iniciado em 2026: janeiro/2026 é o índice 0.
    expect(getMonthIndexFromDate(emp('2026-03-01'), new Date(2026, 0, 15))).toBe(0);
    expect(getMonthIndexFromDate(emp('2026-03-01'), new Date(2026, 5, 15))).toBe(5);
  });

  it('trata início em 1º de janeiro igual a qualquer outro mês do mesmo ano', () => {
    // Os dois começam em 2026, então a base do calendário é a mesma. Antes da
    // correção, o de janeiro caía em 2025 e devolvia 12 índices a mais.
    const alvo = new Date(2026, 4, 15);
    expect(getMonthIndexFromDate(emp('2026-01-01'), alvo))
      .toBe(getMonthIndexFromDate(emp('2026-06-01'), alvo));
    expect(getMonthIndexFromDate(emp('2026-01-01'), alvo)).toBe(4);
  });
});

describe('fluxo: empreendimentos diferentes produzem cronogramas diferentes', () => {
  const property = {
    empreendimento_id: 'test', empreendimento_name: 'T', block: 'A', unit: '101',
    sale_value: 256000, appraisal_value: 275000,
  } as Property;

  const approvalLetter = {
    approved_value: 200000, subsidy: 0, fgts: 0, entry_value: 56000,
    financed_value: 200000, first_installment: 1315, bank: 'CAIXA',
    amortization_system: 'SAC', approval_observation: 'ok',
  } as ApprovalLetter;

  const params = {
    simulation_start_date: '2026-02-01', construction_months: 30,
    construction_rate: 0.009, entry_bands: [], construction_phases: [],
    apply_annual_adjustment: false, has_documentation: false, discount: 0,
    has_guarantor: false, entry_ato: 5000, construction_start_month: 2,
    payment_day: 15, financing_interest_rate: 9, modalidade: 'MCMV',
  } as SimulationParams;

  const curva: number[] = [];
  for (let i = 0; i < 30; i++) curva.push(Math.min(99, Math.round(((i + 1) / 30) * 99)));
  for (let i = 0; i < 4; i++) curva.push(100);

  const fluxoPara = (inicioEmp: string) => {
    const emp: EmpreendimentoData = {
      id: 'test', name: 'T', constructionMonths: 30,
      startDate: inicioEmp, monthlyEvolutionPercentages: curva,
    };
    const summary = calculateProSolutoSummary(property, approvalLetter, params);
    return generateIncomeBasedProSolutoFlow(summary, params, 8000, property, emp);
  };

  it('empreendimento que começa em janeiro não é confundido com um do ano anterior', () => {
    // Setembro/2025 e janeiro/2026 estão a 4 meses de distância: os fluxos têm
    // que diferir. Antes da correção saíam idênticos, porque a base do de
    // janeiro colapsava em 2025.
    const setembro = fluxoPara('2025-09-01');
    const janeiro = fluxoPara('2026-01-01');

    expect(janeiro.flow[0].evolutionPercentage)
      .not.toBe(setembro.flow[0].evolutionPercentage);
  });

  it('obra que começa depois tem evolução menor no primeiro mês do fluxo', () => {
    const setembro = fluxoPara('2025-09-01');
    const janeiro = fluxoPara('2026-01-01');
    // A obra de janeiro/2026 é mais nova: no mesmo mês de fluxo ela está menos
    // avançada do que a que começou em setembro/2025.
    expect(janeiro.flow[0].evolutionPercentage)
      .toBeLessThan(setembro.flow[0].evolutionPercentage);
  });

  it('o mês 1 do fluxo é o mês da data de simulação', () => {
    // Comportamento validado pelo comercial: a primeira linha cai no mês da
    // "Data de Início da Simulação", que já é o primeiro dia do mês seguinte.
    const r = fluxoPara('2025-09-01');
    expect(r.flow[0].date.slice(0, 7)).toBe('2026-02');
  });
});
