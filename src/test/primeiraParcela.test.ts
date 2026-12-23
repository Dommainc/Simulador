import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getFirstDayNextMonth } from '@/contexts/ProposalContext';
import { redatarFluxo } from '@/lib/proSolutoCalculations';

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf-8');

describe('a primeira parcela de entrada vence no mês seguinte', () => {
  it('o fluxo começa no dia 1º do mês seguinte, inclusive na virada do ano', () => {
    expect(getFirstDayNextMonth(new Date(2026, 11, 23))).toBe('2027-01-01');
    expect(getFirstDayNextMonth(new Date(2027, 0, 31))).toBe('2027-02-01');
  });

  it('um fluxo salvo com datas antigas passa para os meses a partir do novo início', () => {
    const salvo = [1, 2, 13].map((month) => ({ month, date: '2026-10-15', proSolutoPayment: 500 }));
    expect(redatarFluxo(salvo, '2027-01-01', 10)).toEqual([
      { month: 1, date: '2027-01-10', proSolutoPayment: 500 },
      { month: 2, date: '2027-02-10', proSolutoPayment: 500 },
      { month: 13, date: '2028-01-10', proSolutoPayment: 500 },
    ]);
  });

  it('abrir ou duplicar não volta o início para hoje', () => {
    const wizard = ler('src/components/wizard/ProposalWizard.tsx');
    expect(wizard).toContain('simulation_start_date: inicio,');
    expect(wizard).not.toContain('simulation_start_date: new Date()');
    expect(ler('src/pages/MeusRegistros.tsx')).toContain('_travada:');
  });
});

describe('termo de ciência', () => {
  it('é preenchido na escolha do tipo de venda, não no Resumo', () => {
    expect(ler('src/components/wizard/EscolhaTipoVendaDialog.tsx')).toContain('<PendenciasDetalhe');
    expect(ler('src/components/wizard/steps/SummaryStep.tsx')).not.toContain('<PendenciasDetalhe');
  });
});
