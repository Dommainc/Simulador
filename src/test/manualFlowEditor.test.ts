import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useManualFlowEditor } from '@/hooks/useManualFlowEditor';
import type { ProSolutoFlowRow } from '@/lib/proSolutoCalculations';

/**
 * O fluxo manual é uma CÓPIA do fluxo calculado. Isso cria dois riscos que estes
 * testes cobrem:
 *
 *  1. Se a cópia for feita antes de os dados do empreendimento chegarem, ela
 *     congela com a taxa de obra zerada — e o editor não recopia, porque só copia
 *     enquanto está vazio. Na tela, a tabela aparece vazia.
 *  2. Se o empreendimento for trocado depois, a taxa de obra copiada fica
 *     desatualizada sem nenhum sinal visível.
 */

function linha(month: number, constructionFee: number, financing = 0): ProSolutoFlowRow {
  return {
    month,
    date: `2026-0${month}-15`,
    evolutionPercentage: financing > 0 ? 100 : month * 10,
    proSolutoPayment: 0,
    constructionFee,
    total: constructionFee + financing,
    incomeCommitmentPercentage: 0,
    isConstructionFeeOverLimit: false,
    notes: '',
    isFinancingInstallmentMonth: financing > 0,
    financingInstallment: financing,
  };
}

const fluxoVazio: ProSolutoFlowRow[] = [linha(1, 0), linha(2, 0), linha(3, 0)];
const fluxoReal: ProSolutoFlowRow[] = [linha(1, 300), linha(2, 600), linha(3, 0, 1315)];

const props = {
  proSolutoReal: 9000,
  monthlyIncomeCeiling: 2400,
  totalFamilyIncome: 8000,
  initialManualState: null,
};

describe('useManualFlowEditor', () => {
  it('copia o fluxo calculado ao entrar em modo manual', () => {
    const { result } = renderHook(() => useManualFlowEditor({ ...props, originalFlow: fluxoReal }));

    act(() => result.current.setIsManualMode(true));

    const linhas = result.current.getDisplayFlow();
    expect(linhas).toHaveLength(3);
    expect(linhas.map(l => l.constructionFee)).toEqual([300, 600, 0]);
    expect(linhas[2].financingInstallment).toBe(1315);
  });

  it('não recopia sozinho depois da primeira cópia (motivo da tabela vazia)', () => {
    // Reproduz a corrida: copia com o fluxo ainda sem os dados do empreendimento.
    const { result, rerender } = renderHook(
      ({ flow }) => useManualFlowEditor({ ...props, originalFlow: flow }),
      { initialProps: { flow: fluxoVazio } },
    );

    act(() => result.current.setIsManualMode(true));
    expect(result.current.getDisplayFlow().every(l => l.constructionFee === 0)).toBe(true);

    // Os dados chegam depois — a cópia continua zerada por conta própria.
    rerender({ flow: fluxoReal });
    expect(result.current.getDisplayFlow().every(l => l.constructionFee === 0)).toBe(true);
  });

  it('ressincroniza os encargos preservando a Entrada digitada', () => {
    const { result } = renderHook(() => useManualFlowEditor({ ...props, originalFlow: fluxoVazio }));

    act(() => result.current.setIsManualMode(true));
    act(() => result.current.updateRow(1, 'proSoluto', 1500));
    act(() => result.current.updateRow(2, 'proSoluto', 900));

    act(() => result.current.syncEncargosAutomaticos(fluxoReal));

    const linhas = result.current.getDisplayFlow();
    // encargos vieram do fluxo novo
    expect(linhas.map(l => l.constructionFee)).toEqual([300, 600, 0]);
    expect(linhas[2].financingInstallment).toBe(1315);
    // e o que o corretor digitou continua lá
    expect(linhas[0].manualProSoluto).toBe(1500);
    expect(linhas[1].manualProSoluto).toBe(900);
  });

  it('acusa saldo em aberto até a soma das parcelas fechar com o pró-soluto', () => {
    const { result } = renderHook(() => useManualFlowEditor({ ...props, originalFlow: fluxoReal }));

    act(() => result.current.setIsManualMode(true));
    expect(result.current.balanceSummary.remainingBalance).toBe(9000);
    expect(result.current.balanceSummary.isBalanced).toBe(false);

    act(() => result.current.updateRow(1, 'proSoluto', 4000));
    act(() => result.current.updateRow(2, 'proSoluto', 5000));

    expect(result.current.balanceSummary.remainingBalance).toBeCloseTo(0, 2);
    expect(result.current.balanceSummary.isBalanced).toBe(true);
  });
});
