import { describe, it, expect, vi, afterEach } from 'vitest';
import { useLayoutEffect, useState, type ReactNode } from 'react';
import { render, screen, fireEvent, within, waitFor, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { EmpreendimentoData } from '@/hooks/useEmpreendimentoData';
import type { ProposalData } from '@/types/proposal';

// O gráfico do fluxo (recharts) mede o contêiner com ResizeObserver, que o jsdom não tem.
vi.stubGlobal('ResizeObserver', class {
  observe() {}
  unobserve() {}
  disconnect() {}
});

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: vi.fn(), functions: { invoke: vi.fn() }, auth: { getSession: vi.fn() } },
}));

// Curva de obra no formato cadastrado: evolui até 99% e termina com meses a 100%.
const evolucao: number[] = [];
for (let i = 0; i < 30; i++) evolucao.push(Math.min(99, Math.round(((i + 1) / 30) * 99)));
for (let i = 0; i < 4; i++) evolucao.push(100);

const base: Omit<EmpreendimentoData, 'id' | 'name' | 'maxParcelasEntrada'> = {
  constructionMonths: 30,
  startDate: '2026-01-01',
  monthlyEvolutionPercentages: evolucao,
};

const EMPREENDIMENTOS: EmpreendimentoData[] = [
  { ...base, id: 'liv', name: 'LIV Primavera', maxParcelasEntrada: 48 },
  { ...base, id: 'prime', name: 'Prime Caxias', maxParcelasEntrada: 100 },
];

// Referência estável: o componente usa a função como dependência de useMemo.
const getById = (id: string) => EMPREENDIMENTOS.find((e) => e.id === id);
vi.mock('@/hooks/useEmpreendimentoData', () => ({
  useEmpreendimentoData: () => ({ empreendimentos: EMPREENDIMENTOS, isLoading: false, getById }),
}));

import { ProposalProvider, useProposal } from '@/contexts/ProposalContext';
import { CalculationsStep } from '@/components/wizard/steps/CalculationsStep';

function proposta(empreendimentoId: string, nome: string): ProposalData {
  return {
    status: 'rascunho',
    clients: [
      { full_name: 'Cliente Teste', cpf: '000.000.000-00', rg: '1', monthly_income: 8000, estado_civil: 'Solteiro' },
    ],
    intermediary: {},
    property: {
      empreendimento_id: empreendimentoId, empreendimento_name: nome,
      block: 'A', unit: '101', sale_value: 256000, appraisal_value: 275000,
    },
    approval_letter: {
      approved_value: 200000, subsidy: 0, fgts: 0, entry_value: 56000, financed_value: 200000,
      first_installment: 1315, bank: 'CAIXA', amortization_system: 'SAC',
    },
    simulation_params: {
      simulation_start_date: '2026-01-01', construction_months: 30, construction_rate: 0.009,
      entry_bands: [], construction_phases: [], apply_annual_adjustment: false,
      has_documentation: false, discount: 0, has_guarantor: false, entry_ato: 5000,
      construction_start_month: 2, payment_day: 15, financing_interest_rate: 9, modalidade: 'MCMV',
    },
  };
}

/** Carrega a proposta no contexto antes de montar a etapa de cálculos. */
function Preparar({ dados, children }: { dados: ProposalData; children: ReactNode }) {
  const { dispatch } = useProposal();
  const [pronto, setPronto] = useState(false);
  useLayoutEffect(() => {
    dispatch({ type: 'SET_PROPOSAL', payload: dados });
    setPronto(true);
  }, [dispatch, dados]);
  return pronto ? <>{children}</> : null;
}

function abrir(dados: ProposalData) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <ProposalProvider>
        <Preparar dados={dados}>
          <CalculationsStep />
        </Preparar>
      </ProposalProvider>
    </QueryClientProvider>,
  );
}

/** Mês de cada linha da tabela do fluxo e se a célula da Entrada tem campo para digitar. */
function linhasDaTabela(container: HTMLElement) {
  return Array.from(container.querySelectorAll('tbody tr'))
    .map((tr) => {
      const celulas = tr.querySelectorAll('td');
      const mes = Number(celulas[0]?.textContent?.trim());
      return { mes, temCampo: !!celulas[2]?.querySelector('input') };
    })
    // As linhas separadoras de ano (2026, 2027...) têm o ano na primeira célula; o teto de mês é 420.
    .filter((l) => Number.isInteger(l.mes) && l.mes > 0 && l.mes <= 420);
}

describe('etapa de cálculos respeita o limite de parcelas do empreendimento', () => {
  afterEach(cleanup);

  it('LIV (limite 48): a entrada só tem campo até o mês 48, embora o fluxo mostre 60 meses', async () => {
    const { container } = abrir(proposta('liv', 'LIV Primavera'));

    await waitFor(() => expect(linhasDaTabela(container).length).toBeGreaterThan(40));
    const linhas = linhasDaTabela(container);

    expect(Math.max(...linhas.map((l) => l.mes))).toBe(60);
    expect(linhas.filter((l) => l.mes <= 48).every((l) => l.temCampo)).toBe(true);
    expect(linhas.filter((l) => l.mes > 48).some((l) => l.temCampo)).toBe(false);
  });

  it('Prime (limite 100): série de 20 parcelas a partir do mês 60 estende o fluxo e cria todas', async () => {
    const { container } = abrir(proposta('prime', 'Prime Caxias'));
    await waitFor(() => expect(linhasDaTabela(container).length).toBeGreaterThan(40));
    expect(Math.max(...linhasDaTabela(container).map((l) => l.mes))).toBe(60);

    fireEvent.click(screen.getByRole('button', { name: /Criar série de parcelas/i }));
    const dialogo = await screen.findByRole('dialog');
    const [mesInicial, quantidade] = within(dialogo).getAllByRole('spinbutton') as HTMLInputElement[];
    fireEvent.change(within(dialogo).getByRole('textbox'), { target: { value: '30000' } });
    fireEvent.change(mesInicial, { target: { value: '60' } });
    fireEvent.change(quantidade, { target: { value: '20' } });

    // Sem aviso de fim do fluxo: o fluxo cresce para receber a série.
    expect(within(dialogo).queryByText(/cairiam depois do mês/i)).toBeNull();
    fireEvent.click(within(dialogo).getByRole('button', { name: /Criar parcelas|Substituir e criar/i }));

    await waitFor(() => expect(Math.max(...linhasDaTabela(container).map((l) => l.mes))).toBe(79));
    const comValor = Array.from(container.querySelectorAll('tbody tr'))
      .filter((tr) => {
        const celulas = tr.querySelectorAll('td');
        const mes = Number(celulas[0]?.textContent?.trim());
        const campo = celulas[2]?.querySelector('input') as HTMLInputElement | null;
        return mes >= 60 && mes <= 79 && !!campo && /[1-9]/.test(campo.value);
      })
      .length;
    expect(comValor).toBe(20);
  });

  it('LIV (limite 48): série de 48 parcelas a partir do mês 1 aparece na tabela', async () => {
    const { container } = abrir(proposta('liv', 'LIV Primavera'));
    await waitFor(() => expect(linhasDaTabela(container).length).toBeGreaterThan(40));

    fireEvent.click(screen.getByRole('button', { name: /Criar série de parcelas/i }));
    const dialogo = await screen.findByRole('dialog');
    const [, quantidade] = within(dialogo).getAllByRole('spinbutton') as HTMLInputElement[];
    fireEvent.change(within(dialogo).getByRole('textbox'), { target: { value: '100000' } });
    fireEvent.change(quantidade, { target: { value: '48' } });
    fireEvent.click(within(dialogo).getByRole('button', { name: /Criar parcelas|Substituir e criar/i }));

    await waitFor(() => {
      const comValor = Array.from(container.querySelectorAll('tbody tr')).filter((tr) => {
        const campo = tr.querySelectorAll('td')[2]?.querySelector('input') as HTMLInputElement | null;
        return !!campo && /[1-9]/.test(campo.value);
      });
      expect(comValor.length).toBe(48);
    });
  });

  it('Prime (limite 100): a entrada tem campo em todos os meses do fluxo', async () => {
    const { container } = abrir(proposta('prime', 'Prime Caxias'));

    await waitFor(() => expect(linhasDaTabela(container).length).toBeGreaterThan(40));
    const linhas = linhasDaTabela(container);

    expect(linhas.every((l) => l.temCampo)).toBe(true);
  });
});
