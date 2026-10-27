import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Copy, FileDown, Trash2 } from 'lucide-react';
import { SimulacaoAcoesDialog } from '@/components/simulacoes/SimulacaoAcoesDialog';

afterEach(cleanup);

describe('ações da simulação', () => {
  it('mostra apenas Editar na lista e executa a ação escolhida após abrir a caixa', () => {
    const duplicar = vi.fn();
    render(<SimulacaoAcoesDialog cliente="Ana" empreendimento="Prime Caxias" acoes={[
      { label: 'Duplicar simulação', icon: Copy, onClick: duplicar },
      false,
    ]} />);
    expect(screen.queryByRole('button', { name: 'Duplicar simulação' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Editar simulação de Ana' }));
    expect(screen.getByText('Ana · Prime Caxias')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Duplicar simulação' }));
    expect(duplicar).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('mantém opções indisponíveis desativadas e não executa nada ao fechar', () => {
    const baixar = vi.fn();
    const excluir = vi.fn();
    render(<SimulacaoAcoesDialog cliente="Ana" acoes={[
      { label: 'Baixar PDF', icon: FileDown, disabled: true, onClick: baixar },
      { label: 'Excluir simulação', icon: Trash2, destructive: true, onClick: excluir },
    ]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Editar simulação de Ana' }));
    const pdf = screen.getByRole('button', { name: 'Baixar PDF' });
    expect(pdf.hasAttribute('disabled')).toBe(true);
    fireEvent.click(pdf);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(baixar).not.toHaveBeenCalled();
    expect(excluir).not.toHaveBeenCalled();
  });
});
