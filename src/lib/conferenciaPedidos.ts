import { supabase } from '@/integrations/supabase/client';
import type { Conferencia } from '@/lib/conferenciaTipos';
export type { Conferencia };

/**
 * Pedidos de conferência de documentos feitos pela simulação. O Simulador grava o pedido
 * `pendente`; o agente (agente-conferencia-cv, comando `fila`) o executa em teste seco e grava o
 * resultado em `conferencias_cv`. O RLS decide quem pode pedir e ler; aqui só se fala com a tabela.
 */

export type StatusPedido = 'pendente' | 'executando' | 'concluido' | 'erro';

export interface Pedido {
  id: string;
  idprecadastro: number;
  status: StatusPedido;
  mensagem_erro: string | null;
  criado_em: string;
  iniciado_em: string | null;
  concluido_em: string | null;
}

type Erro = { message: string; code?: string } | null;
type Resposta = Promise<{ data: unknown; error: Erro }>;

/** O trecho do cliente do Supabase que este módulo usa (as tabelas ainda não estão nos tipos gerados). */
export interface ClientePedidos {
  from: (tabela: string) => {
    insert: (valores: object) => { select: (colunas: string) => { single: () => Resposta } };
    select: (colunas: string) => {
      eq: (coluna: string, valor: unknown) => {
        order: (coluna: string, opcoes: { ascending: boolean }) => {
          limit: (n: number) => { maybeSingle: () => Resposta };
        };
        maybeSingle: () => Resposta;
      };
    };
  };
}

const padrao = supabase as unknown as ClientePedidos;
const COLUNAS_PEDIDO = 'id, idprecadastro, status, mensagem_erro, criado_em, iniciado_em, concluido_em';

export async function criarPedido(idprecadastro: number, usuarioId: string, cliente: ClientePedidos = padrao): Promise<string> {
  const { data, error } = await cliente
    .from('conferencias_cv_pedidos')
    .insert({ idprecadastro, solicitado_por: usuarioId, status: 'pendente' })
    .select('id')
    .single();
  if (error) {
    // 23505: o índice único já tem um pedido ativo deste pré-cadastro.
    if (error.code === '23505') throw new Error('Já existe uma conferência em andamento para este pré-cadastro.');
    // 42501: o RLS recusou (sem permissão, ou a conferência foi desligada).
    if (error.code === '42501') throw new Error('Não foi possível pedir a conferência: sem permissão ou desligada pelo administrador.');
    throw new Error(error.message);
  }
  return (data as { id: string }).id;
}

export async function ultimoPedido(idprecadastro: number, cliente: ClientePedidos = padrao): Promise<Pedido | null> {
  const { data, error } = await cliente
    .from('conferencias_cv_pedidos')
    .select(COLUNAS_PEDIDO)
    .eq('idprecadastro', idprecadastro)
    .order('criado_em', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as Pedido | null) ?? null;
}

/** Só o resumo (veredito e contagens). Os achados por documento ficam em `detalheConferencia`. */
export type ResumoConferencia = Pick<Conferencia, 'id' | 'idprecadastro' | 'veredito' | 'contagem' | 'link' | 'gerado_em'>;
const COLUNAS_RESUMO = 'id, idprecadastro, veredito, contagem, link, gerado_em';

export async function ultimaConferencia(idprecadastro: number, cliente: ClientePedidos = padrao): Promise<ResumoConferencia | null> {
  const { data, error } = await cliente
    .from('conferencias_cv')
    .select(COLUNAS_RESUMO)
    .eq('idprecadastro', idprecadastro)
    .order('gerado_em', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as ResumoConferencia | null) ?? null;
}

/** Os achados de uma conferência, só quando o usuário pede para ver. */
export async function detalheConferencia(id: string, cliente: ClientePedidos = padrao): Promise<Conferencia['documentos']> {
  const { data, error } = await cliente
    .from('conferencias_cv')
    .select('documentos')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as { documentos: Conferencia['documentos'] } | null)?.documentos ?? [];
}

/** O estado do pedido se ele ainda está em andamento; null se terminou ou não existe. */
export function pedidoAtivo(pedido: Pedido | null): Extract<StatusPedido, 'pendente' | 'executando'> | null {
  return pedido && (pedido.status === 'pendente' || pedido.status === 'executando') ? pedido.status : null;
}

const DOIS_MINUTOS = 2 * 60 * 1000;

/** Pendente há mais de 2 minutos: o agente provavelmente não está aberto no computador. */
export function agenteParado(pedido: Pedido | null, agora: Date = new Date()): boolean {
  return !!pedido && pedido.status === 'pendente' && agora.getTime() - new Date(pedido.criado_em).getTime() > DOIS_MINUTOS;
}

export const ROTULO_STATUS_PEDIDO: Record<StatusPedido, string> = {
  pendente: 'Aguardando o agente',
  executando: 'Em execução',
  concluido: 'Concluída',
  erro: 'Erro',
};

export function rotuloStatusPedido(status: StatusPedido): string {
  return ROTULO_STATUS_PEDIDO[status];
}
