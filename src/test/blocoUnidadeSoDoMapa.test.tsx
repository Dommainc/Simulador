import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { createContext, useContext, type ReactNode } from 'react';

// Select nativo no lugar do Radix, para ler o estado no jsdom.
vi.mock('@/components/ui/select', () => {
  const Ctx = createContext<any>({});
  return {
    Select: ({ children, ...props }: any) => <Ctx.Provider value={props}>{children}</Ctx.Provider>,
    SelectTrigger: (p: any) => {
      const s = useContext(Ctx);
      return <button aria-label={p['aria-label']} disabled={s.disabled}>{s.value}</button>;
    },
    SelectValue: () => null,
    SelectContent: ({ children }: { children: ReactNode }) => <>{children}</>,
    SelectItem: ({ value }: { value: string }) => <span>{`opção ${value}`}</span>,
  };
});

vi.mock('@/contexts/ProposalContext', () => ({
  useProposal: () => ({
    state: { proposal: { property: { empreendimento_name: 'Prime Caxias', block: '', unit: '', sale_value: 0 }, simulation_params: {} } },
    dispatch: vi.fn(),
  }),
}));
vi.mock('@/hooks/useEmpreendimentoData', () => ({ useEmpreendimentoData: () => ({ empreendimentos: [] }) }));
vi.mock('@/hooks/useMapaDisponibilidade', () => ({
  useEmpreendimentos: () => ({ data: [{ id_empreendimento: '7', nome: 'Prime Caxias' }] }),
  // Mapa carregado, mas sem nenhuma unidade disponível.
  useMapaDisponibilidade: () => ({ data: { blocos: [] }, isLoading: false, isError: false }),
  useUnidadeValores: () => ({ data: {}, isLoading: false }),
}));

import { PropertyStep } from '@/components/wizard/steps/PropertyStep';

describe('bloco e unidade só da lista do mapa', () => {
  it('sem unidades no mapa, não vira texto livre: as listas ficam desabilitadas com aviso', () => {
    const { container } = render(<PropertyStep />);
    expect(container.querySelector('input#block')).toBeNull();
    expect(container.querySelector('input#unit')).toBeNull();
    expect(screen.getByRole('button', { name: 'Bloco / Torre' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Unidade / Apartamento' })).toBeDisabled();
    expect(screen.getByText(/Não há unidades disponíveis no mapa deste empreendimento/)).toBeTruthy();
  });
});
