import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ limit: vi.fn() }));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: () => ({ select: () => ({ order: () => ({ limit: mocks.limit }) }) }) },
}));
vi.mock('@/components/admin/AgenteConferenciaCard', () => ({ default: () => null }));

import AdminConferenciaCV from '@/pages/admin/AdminConferenciaCV';

const linha = (id: string, cliente: string, veredito: string, achados: object[]) => ({
  id, idprecadastro: Number(id), cliente_nome: cliente, situacao: null, veredito, link: null,
  gerado_em: '2026-12-01T10:00:00Z', contagem: {},
  documentos: [{ arquivo: `${id}.pdf`, tipo_cv: `Documento ${id}`, achados }],
});

afterEach(cleanup);

describe('aba Conferência CV', () => {
  const dados = [
    linha('1', 'Cliente Um', 'DIVERGENCIA', [{ campo: 'CPF', status: 'DIVERGENTE', valor_cv: '111', valor_doc: '222' }]),
    linha('2', 'Cliente Dois', 'OK', [{ campo: 'Nome', status: 'OK' }]),
  ];
  const abrir = async () => {
    mocks.limit.mockResolvedValue({ data: dados, error: null });
    render(<AdminConferenciaCV />);
    await waitFor(() => expect(screen.getByText('Cliente Um')).toBeTruthy());
  };

  it('mostra o resultado e o que está errado direto na lista, sem clicar', async () => {
    await abrir();
    expect(screen.getByText('Documento 1')).toBeTruthy();
    expect(screen.getByText('222')).toBeTruthy();
    // O correto é só o selo: nada para listar.
    expect(screen.queryByText('Documento 2')).toBeNull();
  });

  it('filtra pelo resultado', async () => {
    await abrir();
    fireEvent.click(screen.getByRole('button', { name: /^Corretas 1$/ }));
    expect(screen.queryByText('Cliente Um')).toBeNull();
    expect(screen.getByText('Cliente Dois')).toBeTruthy();
  });
});
