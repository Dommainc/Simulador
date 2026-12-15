import type { Pode } from '@/lib/permissoes';

/**
 * Quem pode excluir uma simulação. Espelha o RLS de DELETE (simulacoes_delete):
 * - quem tem `simulacoes.excluir_de_terceiros` (perfil Administrador) exclui qualquer uma,
 *   em qualquer status;
 * - o autor exclui só o próprio rascunho.
 */
export function podeExcluirSimulacao(
  pode: Pode,
  simulacao: { user_id: string; status?: string | null },
  usuarioId: string | undefined,
): boolean {
  if (pode('simulacoes.excluir_de_terceiros')) return true;
  return !!usuarioId && simulacao.user_id === usuarioId && (simulacao.status || 'rascunho') === 'rascunho';
}
