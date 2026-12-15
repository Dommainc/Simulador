import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { HeroInicio } from '@/components/inicio/HeroInicio';

const abas = [{ chave: 'painel', rotulo: 'Visão geral' }, { chave: 'simulacoes', rotulo: 'Simulações' }] as const;

describe('cabeçalho do Início', () => {
  it('saudação, atalhos que abrem a lista filtrada e abas', () => {
    const abrir = vi.fn();
    const trocar = vi.fn();
    render(
      <HeroInicio data="quarta-feira, 2 de dezembro" saudacao="Bom dia" nome="Admin" frase="18 simulações voltaram para correção."
        rejeitadas={18} rascunhos={170} aguardando={0} abas={abas} abaAtiva="painel" aoTrocarAba={trocar} aoAbrirStatus={abrir} />,
    );
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Bom dia, Admin');
    expect(screen.queryByText('aguardando aprovação')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /em correção/ }));
    expect(abrir).toHaveBeenCalledWith('rejeitada');
    fireEvent.click(screen.getByRole('tab', { name: 'Simulações' }));
    expect(trocar).toHaveBeenCalledWith('simulacoes');
    expect(screen.getByRole('tab', { name: 'Visão geral' }).getAttribute('aria-selected')).toBe('true');
  });

  it('sem pendências, só a frase de tudo em dia', () => {
    render(<HeroInicio data="x" saudacao="Boa tarde" frase="Tudo em dia por aqui." rejeitadas={0} rascunhos={0} aguardando={0}
      abas={abas} abaAtiva="painel" aoTrocarAba={() => {}} aoAbrirStatus={() => {}} />);
    expect(screen.getByText('Tudo em dia por aqui.')).toBeTruthy();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });
});

describe('botão Ocultar valores', () => {
  it('alterna o rótulo e avisa o clique', () => {
    const alternar = vi.fn();
    const { rerender } = render(
      <HeroInicio<'painel'> data="x" saudacao="Oi" frase="f" rejeitadas={0} rascunhos={0} aguardando={0}
        abas={[{ chave: 'painel', rotulo: 'Visão geral' }]} abaAtiva="painel" aoTrocarAba={() => {}}
        aoAbrirStatus={() => {}} valoresOcultos={false} aoAlternarValores={alternar} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Ocultar valores' }));
    expect(alternar).toHaveBeenCalledTimes(1);
    rerender(
      <HeroInicio<'painel'> data="x" saudacao="Oi" frase="f" rejeitadas={0} rascunhos={0} aguardando={0}
        abas={[{ chave: 'painel', rotulo: 'Visão geral' }]} abaAtiva="painel" aoTrocarAba={() => {}}
        aoAbrirStatus={() => {}} valoresOcultos aoAlternarValores={alternar} />,
    );
    expect(screen.getByRole('button', { name: 'Mostrar valores' }).getAttribute('aria-pressed')).toBe('true');
  });
});
