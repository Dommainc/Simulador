import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PainelPorPerfil } from '@/components/inicio/PainelPorPerfil';
import type { RegistroPainel } from '@/lib/painelPerfil';

const hoje = new Date();
const iso = (d = 3) => new Date(hoje.getFullYear(), hoje.getMonth(), d, 10).toISOString();
const reg = (sobre: Partial<RegistroPainel>): RegistroPainel => ({
  status: 'rascunho', user_id: 'c1', corretor_user_id: null, empreendimento: 'LIV', valor_venda: 300000,
  created_at: iso(), aprovado_em: null, ...sobre,
});

describe('Visão geral da tela Início', () => {
  it('mostra os cartões, o gráfico, a situação e a tabela por empreendimento', () => {
    const abrir = vi.fn();
    render(
      <PainelPorPerfil
        aba="geral"
        nomes={{}}
        aoAbrirStatus={abrir}
        registros={[
          reg({ status: 'aprovada', aprovado_em: iso(), empreendimento: 'Seleto', valor_venda: 700000 }),
          reg({ status: 'aguardando_aprovacao' }),
          reg({ status: 'rejeitada', empreendimento: 'Prime' }),
        ]}
      />,
    );
    expect(screen.getByText('Valor de venda aprovado')).toBeTruthy();
    expect(screen.getByText('Valor de venda por mês de criação')).toBeTruthy();
    expect(screen.getByText('Taxa de aprovação')).toBeTruthy();
    expect(screen.getByText('Desempenho por empreendimento')).toBeTruthy();
    expect(screen.getAllByRole('row').length).toBeGreaterThan(3);
    fireEvent.click(screen.getAllByRole('button', { name: /Aguardando aprovação/ })[0]);
    expect(abrir).toHaveBeenCalledWith('aguardando_aprovacao');
    fireEvent.change(screen.getByLabelText('Buscar empreendimento'), { target: { value: 'sel' } });
    expect(screen.getByText('Seleto')).toBeTruthy();
    expect(screen.queryByText('Prime')).toBeNull();
  });
});

describe('ocultar valores no painel do Início', () => {
  it('com ocultarValores, nenhum valor em dinheiro aparece; sem ele, aparece', () => {
    const registros = [reg({ status: 'aprovada', aprovado_em: iso(), empreendimento: 'Seleto', valor_venda: 700000 })];
    const { container, unmount } = render(<PainelPorPerfil aba="geral" nomes={{}} registros={registros} />);
    expect(container.textContent).toMatch(/R\$\s?\d/);
    unmount();
    const escondido = render(<PainelPorPerfil aba="geral" nomes={{}} registros={registros} ocultarValores />);
    expect(escondido.container.textContent).not.toMatch(/R\$\s?\d/);
    expect(escondido.container.textContent).toContain('R$ •••••');
  });
});
