import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { createContext, useContext, useReducer, type ReactNode } from 'react';

// Select nativo no lugar do Radix, para escolher opções no jsdom.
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
    SelectItem: ({ value }: { value: string }) => {
      const s = useContext(Ctx);
      return <button disabled={s.disabled} onClick={() => s.onValueChange(value)}>{`opção ${value}`}</button>;
    },
  };
});

let estado: any;
let despachar: any;
vi.mock('@/contexts/ProposalContext', () => ({ useProposal: () => ({ state: estado, dispatch: despachar }) }));
vi.mock('@/hooks/useEmpreendimentoData', () => ({ useEmpreendimentoData: () => ({ empreendimentos: [] }) }));
vi.mock('@/hooks/useMapaDisponibilidade', () => ({
  useEmpreendimentos: () => ({ data: [{ id_empreendimento: '7', nome: 'Prime Caxias' }] }),
  useMapaDisponibilidade: () => ({
    data: { blocos: [{ bloco: 'Bloco 1', unidades: [
      { unidade: 'BL 01 -210', status: 'disponivel' },
      { unidade: 'BL 01 -211', status: 'disponivel' },
    ] }] },
  }),
  useUnidadeValores: () => ({
    data: { 'Bloco 1::BL 01 -210': { valor_venda: 254000, valor_avaliacao: 280000 } },
    isLoading: false,
  }),
}));

import { PropertyStep } from '@/components/wizard/steps/PropertyStep';

function escolher(unidade: string, imovel: Record<string, unknown>) {
  let gravado: any;
  function Tela() {
    const [property, set] = useReducer((_: any, p: any) => p, imovel);
    estado = { proposal: { property, simulation_params: {} } };
    despachar = (a: any) => { if (a.type === 'UPDATE_PROPERTY') { gravado = a.payload; set(a.payload); } };
    return <PropertyStep />;
  }
  render(<Tela />);
  fireEvent.click(screen.getByText(`opção ${unidade}`));
  cleanup();
  return gravado;
}

const base = { empreendimento_name: 'Prime Caxias', block: 'Bloco 1', unit: '', sale_value: 0, appraisal_value: 247000 };

describe('valor de venda ao escolher a unidade', () => {
  it('puxa o valor cadastrado no mapa e mantém a avaliação já preenchida', () => {
    expect(escolher('BL 01 -210', base)).toMatchObject({ unit: 'BL 01 -210', sale_value: 254000, appraisal_value: 247000 });
  });

  it('preenche a avaliação quando ainda está vazia', () => {
    expect(escolher('BL 01 -210', { ...base, appraisal_value: 0 })).toMatchObject({ appraisal_value: 280000 });
  });

  it('não carrega o preço da unidade anterior para uma sem valor cadastrado', () => {
    expect(escolher('BL 01 -211', { ...base, unit: 'BL 01 -210', sale_value: 254000 })).toMatchObject({ sale_value: 0 });
  });
});
