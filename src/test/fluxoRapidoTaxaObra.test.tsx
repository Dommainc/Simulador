import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import { FluxoRapido } from '@/components/simulacoes/FluxoRapido';
import { montarDadosRapida } from '@/lib/simulacaoRapida';

// Cronograma cadastrado de janeiro/2026: 2026 inteiro sem obra, depois 10%, 20%, 30%...
const emp = {
  id: 'liv', name: 'LIV', constructionMonths: 24, startDate: '2026-01-01',
  monthlyEvolutionPercentages: [...Array(12).fill(0), 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 100, 100],
};

vi.mock('@/hooks/useEmpreendimentoData', () => ({
  useEmpreendimentoData: () => ({
    isLoading: false,
    getById: (id: string) => (id === 'liv' ? emp : undefined),
  }),
}));

const unidade = { bloco: 'A', unit: '101', empreendimento_name: 'LIV', sale_value: 300000, appraisal_value: 300000 };
const entrada = { financiamento: 200000, subsidio: 0, fgts: 0, ato: 0, comAvalista: false, comDocumentacao: false, primeiraPrestacao: 1500 };

describe('simulação rápida: taxa de obra ao escolher o empreendimento', () => {
  it('ao escolher o empreendimento, a tabela passa a mostrar a taxa de obra do cronograma', () => {
    // Começa sem empreendimento (nome do mapa não casou com o cadastro).
    const semEmp = montarDadosRapida(unidade, entrada);
    const { container, rerender } = render(
      <FluxoRapido property={semEmp.property} approvalLetter={semEmp.approvalLetter} simulationParams={semEmp.simulationParams} renda={8000} />,
    );
    const comEmp = montarDadosRapida({ ...unidade, empreendimento_id: 'liv' }, entrada);
    rerender(
      <FluxoRapido property={comEmp.property} approvalLetter={comEmp.approvalLetter} simulationParams={comEmp.simulationParams} renda={8000} />,
    );
    const texto = container.textContent ?? '';
    // Mês 2 do fluxo (fev/2027) cai em 20% da curva: 1.500 × 20% + 50 = R$ 350,00.
    expect(texto).toContain('350,00');
  });
});
