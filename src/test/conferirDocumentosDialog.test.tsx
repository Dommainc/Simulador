import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  can: vi.fn(),
  toast: vi.fn(),
  lerConfig: vi.fn(),
  ultimoPedido: vi.fn(),
  ultimaConferencia: vi.fn(),
  criarPedido: vi.fn(),
  detalheConferencia: vi.fn(),
}));

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ can: mocks.can, user: { id: 'u1' } }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: mocks.toast }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/lib/conferenciaConfig', async (original) => ({
  ...(await original<typeof import('@/lib/conferenciaConfig')>()),
  lerConfigConferencia: mocks.lerConfig,
}));
vi.mock('@/lib/conferenciaPedidos', async (original) => ({
  ...(await original<typeof import('@/lib/conferenciaPedidos')>()),
  ultimoPedido: mocks.ultimoPedido,
  ultimaConferencia: mocks.ultimaConferencia,
  criarPedido: mocks.criarPedido,
  detalheConferencia: mocks.detalheConferencia,
}));

import { ConferirDocumentosDialog } from '@/components/simulacoes/ConferirDocumentosDialog';

const simulacao = (precadastro_id: unknown = '2942') => ({
  id: 'sim-1',
  cliente_nome: 'Ana Souza',
  dados_completos: { precadastro_id },
});

const pedido = (status: string, extra: object = {}) => ({
  id: 'p1', idprecadastro: 2942, status, mensagem_erro: null,
  criado_em: new Date().toISOString(), iniciado_em: null, concluido_em: null, ...extra,
});

const resultado = {
  id: 'c1', idprecadastro: 2942, cliente_nome: 'Ana Souza', situacao: 'Em análise', veredito: 'DIVERGENCIA',
  contagem: { DIVERGENTE: 2, ATENCAO: 1 }, link: null, gerado_em: '2026-12-01T10:00:00Z',
  documentos: [{ arquivo: 'cnh.pdf', tipo_cv: 'CNH', achados: [{ campo: 'Data de nascimento', status: 'DIVERGENTE' }] }],
};
// O resumo que o diálogo carrega de início: sem o JSON de documentos.
const { documentos: _ignorado, cliente_nome: _c, situacao: _s, ...resumoSemDocumentos } = resultado;

const abrir = (sim = simulacao()) => render(<ConferirDocumentosDialog aberto onFechar={vi.fn()} simulacao={sim} />);
const botaoConferir = () => screen.queryByRole('button', { name: 'Conferir documentos' });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.can.mockReturnValue(true);
  mocks.lerConfig.mockResolvedValue({ ativo: true, atualizado_em: null });
  mocks.ultimoPedido.mockResolvedValue(null);
  mocks.ultimaConferencia.mockResolvedValue(null);
  mocks.detalheConferencia.mockResolvedValue([]);
});
afterEach(cleanup);

describe('diálogo Conferir documentos', () => {
  it('mostra o pré-cadastro da simulação e oferece o botão quando tudo está em ordem', async () => {
    abrir();
    await waitFor(() => expect(botaoConferir()).not.toBeNull());
    expect(screen.getByText(/Pré-cadastro #2942/)).toBeTruthy();
    expect(screen.getByText(/Ana Souza/)).toBeTruthy();
    expect(botaoConferir()!.hasAttribute('disabled')).toBe(false);
  });

  it('pede confirmação antes de gravar o pedido, avisando do custo e do teste seco', async () => {
    mocks.criarPedido.mockResolvedValue('novo');
    abrir();
    await waitFor(() => expect(botaoConferir()).not.toBeNull());
    fireEvent.click(botaoConferir()!);
    expect(mocks.criarPedido).not.toHaveBeenCalled();
    expect(screen.getByText(/créditos da IA/)).toBeTruthy();
    expect(screen.getByText(/nada é enviado ao CV/)).toBeTruthy();

    mocks.ultimoPedido.mockResolvedValue(pedido('pendente'));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(mocks.criarPedido).toHaveBeenCalledWith(2942, 'u1'));
    await waitFor(() => expect(screen.getByText('Aguardando o agente')).toBeTruthy());
    expect(botaoConferir()).toBeNull();
  });

  it('cancelar a confirmação não grava nada', async () => {
    abrir();
    await waitFor(() => expect(botaoConferir()).not.toBeNull());
    fireEvent.click(botaoConferir()!);
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(mocks.criarPedido).not.toHaveBeenCalled();
    expect(botaoConferir()).not.toBeNull();
  });

  it('simulação sem pré-cadastro: explica e não oferece o botão', async () => {
    abrir(simulacao(null));
    await waitFor(() => expect(screen.getByText('Esta simulação não tem pré-cadastro vinculado.')).toBeTruthy());
    expect(botaoConferir()).toBeNull();
    expect(mocks.ultimoPedido).not.toHaveBeenCalled();
  });

  it('conferência desligada pelo administrador: explica e não oferece o botão', async () => {
    mocks.lerConfig.mockResolvedValue({ ativo: false, atualizado_em: null });
    abrir();
    await waitFor(() => expect(screen.getByText('A conferência está desligada pelo administrador.')).toBeTruthy());
    expect(botaoConferir()).toBeNull();
  });

  it('pedido em execução: mostra o andamento e não deixa pedir de novo', async () => {
    mocks.ultimoPedido.mockResolvedValue(pedido('executando'));
    abrir();
    await waitFor(() => expect(screen.getByText('Em execução')).toBeTruthy());
    expect(botaoConferir()).toBeNull();
  });

  it('pedido pendente há mais de 2 minutos: avisa que o agente precisa estar aberto', async () => {
    mocks.ultimoPedido.mockResolvedValue(pedido('pendente', { criado_em: new Date(Date.now() - 5 * 60 * 1000).toISOString() }));
    abrir();
    await waitFor(() => expect(screen.getByText(/precisa estar aberto no computador/)).toBeTruthy());
  });

  it('pedido com erro: mostra a mensagem curta e deixa pedir de novo', async () => {
    mocks.ultimoPedido.mockResolvedValue(pedido('erro', { mensagem_erro: 'chave da IA recusada' }));
    abrir();
    await waitFor(() => expect(screen.getByText('chave da IA recusada')).toBeTruthy());
    expect(botaoConferir()).not.toBeNull();
  });

  it('mostra o resumo do último resultado e, logo depois, os achados, sem clique', async () => {
    mocks.ultimoPedido.mockResolvedValue(pedido('concluido'));
    mocks.ultimaConferencia.mockResolvedValue(resumoSemDocumentos);
    mocks.detalheConferencia.mockResolvedValue(resultado.documentos);
    abrir();
    await waitFor(() => expect(screen.getByText('Não está correto')).toBeTruthy());
    await waitFor(() => expect(screen.getByText('CNH')).toBeTruthy());
    expect(screen.getByText('Incorreto')).toBeTruthy();
    expect(screen.getByText('Data de nascimento')).toBeTruthy();
    expect(mocks.detalheConferencia).toHaveBeenCalledWith('c1');
    expect(mocks.detalheConferencia).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Conferir novamente' })).toBeTruthy();
  });

  it('pedido concluído não ocupa espaço: o resultado já diz tudo', async () => {
    mocks.ultimoPedido.mockResolvedValue(pedido('concluido'));
    mocks.ultimaConferencia.mockResolvedValue(resumoSemDocumentos);
    abrir();
    await waitFor(() => expect(screen.getByText('Não está correto')).toBeTruthy());
    expect(screen.queryByText('Concluída')).toBeNull();
  });

  it('pré-cadastro nunca conferido: diz isso e oferece o botão', async () => {
    abrir();
    await waitFor(() => expect(screen.getByText('Este pré-cadastro ainda não foi conferido.')).toBeTruthy());
    expect(botaoConferir()).not.toBeNull();
    expect(mocks.detalheConferencia).not.toHaveBeenCalled();
  });

  it('mostra a recusa do banco quando o pedido não pôde ser gravado', async () => {
    mocks.criarPedido.mockRejectedValue(new Error('Já existe uma conferência em andamento para este pré-cadastro.'));
    abrir();
    await waitFor(() => expect(botaoConferir()).not.toBeNull());
    fireEvent.click(botaoConferir()!);
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/em andamento/));
  });

  it('sem a permissão de executar, não oferece o botão', async () => {
    mocks.can.mockReturnValue(false);
    abrir();
    await waitFor(() => expect(screen.getByText(/não tem permissão/)).toBeTruthy());
    expect(botaoConferir()).toBeNull();
  });
});
