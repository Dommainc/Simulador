import { supabase } from '@/integrations/supabase/client';

/**
 * Interruptor que liga e desliga (pausa e retoma) a conferência automática de documentos.
 * Fica na tabela `conferencia_cv_config`, de uma única linha. O agente consulta `ativo` a cada
 * ciclo da fila; desligado, não pega pedidos e não gasta créditos. Quem altera é só quem tem
 * `conferencia_cv.configurar`: o RLS decide, esta tela só esconde o controle.
 */

export interface ConfigConferencia {
  ativo: boolean;
  atualizado_em: string | null;
}

type Resposta<T> = Promise<{ data: T | null; error: { message: string } | null }>;

/** O trecho do cliente do Supabase que esta tela usa (a tabela ainda não está nos tipos gerados). */
export interface ClienteConfig {
  from: (tabela: string) => {
    select: (colunas: string) => { maybeSingle: () => Resposta<ConfigConferencia> };
    update: (valores: { ativo: boolean }) => {
      eq: (coluna: string, valor: boolean) => {
        select: (colunas: string) => { maybeSingle: () => Resposta<{ ativo: boolean }> };
      };
    };
  };
}

const TABELA = 'conferencia_cv_config';
const padrao = supabase as unknown as ClienteConfig;

/** A configuração atual, ou null se a linha não existe ou o usuário não pode vê-la. */
export async function lerConfigConferencia(cliente: ClienteConfig = padrao): Promise<ConfigConferencia | null> {
  const { data, error } = await cliente.from(TABELA).select('ativo, atualizado_em').maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

export async function definirAgenteAtivo(ativo: boolean, cliente: ClienteConfig = padrao): Promise<void> {
  const { data, error } = await cliente.from(TABELA).update({ ativo }).eq('id', true).select('ativo').maybeSingle();
  if (error) throw new Error(error.message);
  // Sem permissão o RLS filtra a linha e o banco não devolve erro: nenhuma linha alterada.
  if (!data) throw new Error('Sem permissão para ligar ou desligar a conferência.');
}

export interface EstadoDoAgente {
  ligado: boolean | null;
  titulo: string;
  descricao: string;
}

export function estadoDoAgente(ativo: boolean | null): EstadoDoAgente {
  if (ativo === null) {
    return { ligado: null, titulo: 'Sem configuração', descricao: 'A configuração da conferência não foi encontrada no banco.' };
  }
  return ativo
    ? { ligado: true, titulo: 'Ligada', descricao: 'Os pedidos de conferência são aceitos e executados pelo agente.' }
    : {
        ligado: false,
        titulo: 'Desligada',
        descricao: 'Nenhum pedido novo é aceito e o agente fica em espera, sem gastar créditos.',
      };
}
