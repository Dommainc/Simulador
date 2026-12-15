import type { EscopoSimulacoes } from '@/lib/permissoes';

/**
 * Corretor vinculado à simulação (simulacoes.corretor_user_id).
 *
 * O corretor vinculado VÊ a simulação mesmo sem ser o autor — é o caso do
 * gerente que cria para um corretor do time. Editar, enviar, cancelar e excluir
 * continuam só com o autor e com quem gerencia (o banco garante isso).
 */

/**
 * Valor gravado na coluna ao salvar:
 *   - o corretor escolhido em Intermediadores (lista do time ou pré-cadastro);
 *   - sem escolha, quem só vê as próprias simulações é o próprio corretor;
 *   - gerente/ADM sem escolha: sem vínculo.
 */
export function corretorVinculado(
  escolhido: string | null | undefined,
  autorId: string,
  escopo: EscopoSimulacoes,
): string | null {
  if (escolhido) return escolhido;
  return escopo === 'proprias' ? autorId : null;
}

/** Nome da coluna Corretor: a conta vinculada; sem ela, o nome digitado; senão "—". */
export function nomeDoCorretor(
  corretorUserId: string | null | undefined,
  nomes: Record<string, string>,
  nomeDigitado: string | null | undefined,
): string {
  if (corretorUserId && nomes[corretorUserId]) return nomes[corretorUserId];
  return nomeDigitado?.trim() || '—';
}

/**
 * O usuário só enxerga esta simulação por estar vinculado como corretor: não é
 * o autor e não tem permissão de gestão sobre ela. A tela oferece só Ver e PDF.
 */
export function soCorretorVinculado(
  simulacao: { user_id: string; corretor_user_id?: string | null },
  usuarioId: string | undefined,
  escopo: EscopoSimulacoes,
): boolean {
  if (!usuarioId || simulacao.user_id === usuarioId) return false;
  if (escopo !== 'proprias') return false;
  return simulacao.corretor_user_id === usuarioId;
}
