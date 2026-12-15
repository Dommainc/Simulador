import type { StatusPedido } from '@/lib/conferenciaPedidos';

/**
 * Regras do botão "Conferir documentos" da simulação (ver
 * docs/superpowers/specs/2026-12-01-conferencia-documentos-simulacao-design.md). Funções puras,
 * sem tela nem banco: o diálogo e o menu só aplicam o que elas decidem.
 */

/** O pré-cadastro do CV guardado na simulação, ou null se não há ou o valor não é um número positivo. */
export function idPreCadastro(simulacao: { dados_completos?: { precadastro_id?: unknown } | null }): number | null {
  const bruto = String(simulacao.dados_completos?.precadastro_id ?? '').trim();
  if (!/^\d+$/.test(bruto)) return null;
  const numero = Number(bruto);
  return numero > 0 ? numero : null;
}

export interface EntradaBotaoConferencia {
  /** Tem `conferencia_cv.executar`. */
  podeExecutar: boolean;
  precadastroId: number | null;
  /** Estado do último pedido, se ele ainda está ativo (pendente ou executando). */
  pedidoAtivo: Extract<StatusPedido, 'pendente' | 'executando'> | null;
  /** O interruptor do painel administrativo. null = não foi possível saber (sem configuração). */
  agenteAtivo: boolean | null;
}

export interface EstadoBotaoConferencia {
  visivel: boolean;
  habilitado: boolean;
  /** Por que está desativado. null quando habilitado ou escondido. */
  motivo: string | null;
}

export function estadoBotaoConferencia(e: EntradaBotaoConferencia): EstadoBotaoConferencia {
  if (!e.podeExecutar) return { visivel: false, habilitado: false, motivo: null };
  const desativado = (motivo: string): EstadoBotaoConferencia => ({ visivel: true, habilitado: false, motivo });

  if (e.precadastroId === null) return desativado('Esta simulação não tem pré-cadastro vinculado.');
  if (e.agenteAtivo === false) return desativado('A conferência está desligada pelo administrador.');
  // Sem saber, não deixa pedir: o banco também recusa pedido sem a configuração.
  if (e.agenteAtivo === null) return desativado('Não foi possível saber se a conferência está ligada.');
  if (e.pedidoAtivo === 'pendente') return desativado('Já existe uma conferência pendente, aguardando o agente.');
  if (e.pedidoAtivo === 'executando') return desativado('Já existe uma conferência em execução.');
  return { visivel: true, habilitado: true, motivo: null };
}
