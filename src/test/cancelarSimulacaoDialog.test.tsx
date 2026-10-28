import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ can: vi.fn(), maybeSingle: vi.fn(), update: vi.fn(), eq: vi.fn(), toast: vi.fn() }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ can: mocks.can }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: mocks.toast }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: () => ({ update: mocks.update }) } }));
import { CancelarSimulacaoDialog } from '@/components/simulacoes/CancelarSimulacaoDialog';

const alvo = { id: 'sim-1', cliente_nome: 'Ana', status: 'aprovada' };
beforeEach(() => {
  vi.clearAllMocks();
  mocks.can.mockReturnValue(true);
  const consulta = { eq: mocks.eq, select: () => ({ maybeSingle: mocks.maybeSingle }) };
  mocks.update.mockReturnValue(consulta);
  mocks.eq.mockReturnValue(consulta);
});
afterEach(cleanup);

describe('confirmação de cancelamento', () => {
  it('não oferece a ação para usuário sem permissão', () => {
    mocks.can.mockReturnValue(false);
    render(<CancelarSimulacaoDialog simulacao={alvo} onClose={vi.fn()} onCancelada={vi.fn()} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('exige motivo e cancela somente uma linha ainda aprovada, sem enviar autor/data falsificáveis', async () => {
    mocks.maybeSingle.mockResolvedValue({ data: { id: 'sim-1' }, error: null });
    const onCancelada = vi.fn();
    const onClose = vi.fn();
    render(<CancelarSimulacaoDialog simulacao={alvo} onClose={onClose} onCancelada={onCancelada} />);
    expect(screen.getByRole('button', { name: 'Confirmar cancelamento' }).hasAttribute('disabled')).toBe(true);
    fireEvent.change(screen.getByLabelText('Motivo do cancelamento'), { target: { value: '  Desistência  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar cancelamento' }));
    await waitFor(() => expect(onCancelada).toHaveBeenCalledWith('sim-1'));
    expect(mocks.update).toHaveBeenCalledWith({ status: 'cancelada', motivo_cancelamento: 'Desistência' });
    expect(mocks.eq).toHaveBeenCalledWith('status', 'aprovada');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it('não informa sucesso quando o banco recusa a operação', async () => {
    mocks.maybeSingle.mockResolvedValue({ data: null, error: { code: '42501', message: 'Permissão negada.' } });
    const onCancelada = vi.fn();
    render(<CancelarSimulacaoDialog simulacao={alvo} onClose={vi.fn()} onCancelada={onCancelada} />);
    fireEvent.change(screen.getByLabelText('Motivo do cancelamento'), { target: { value: 'Desistência' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar cancelamento' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Permissão negada.'));
    expect(onCancelada).not.toHaveBeenCalled();
  });
  it('não cancela quando o status da lista ficou desatualizado', async () => {
    mocks.maybeSingle.mockResolvedValue({ data: null, error: null });
    const onCancelada = vi.fn();
    render(<CancelarSimulacaoDialog simulacao={alvo} onClose={vi.fn()} onCancelada={onCancelada} />);
    fireEvent.change(screen.getByLabelText('Motivo do cancelamento'), { target: { value: 'Desistência' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar cancelamento' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('mudou de status'));
    expect(onCancelada).not.toHaveBeenCalled();
  });
});
