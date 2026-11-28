/**
 * Ações em lote de Meus registros (só ADM).
 *
 * Antes de tocar no banco, separa as simulações que podem receber a ação das
 * que serão ignoradas, com o motivo — o resumo final mostra as duas listas.
 * Cada simulação aplicável é gravada uma a uma pelas mesmas operações da ação
 * individual, para valerem as mesmas regras, gatilhos, históricos e e-mails.
 */

export type AcaoLote = 'aprovar' | 'reprovar' | 'cancelar' | 'excluir';

export interface SimulacaoLote {
  id: string;
  status: string | null;
  user_id: string;
}

export interface PermissoesLote {
  usuarioId: string;
  podeAprovar: boolean;
  podeCancelarAprovada: boolean;
  podeExcluirDeTerceiros: boolean;
}

export interface PlanoLote<T extends SimulacaoLote> {
  aplicar: T[];
  ignoradas: { simulacao: T; motivo: string }[];
}

const ROTULO_STATUS: Record<string, string> = {
  rascunho: 'rascunho',
  aguardando_aprovacao: 'aguardando aprovação',
  aprovada: 'aprovada',
  rejeitada: 'rejeitada',
  cancelada: 'cancelada',
};

const rotulo = (status: string | null) => ROTULO_STATUS[status || 'rascunho'] ?? String(status);

/** Por que esta simulação não recebe a ação; null quando recebe. */
function motivoParaIgnorar(acao: AcaoLote, s: SimulacaoLote, p: PermissoesLote): string | null {
  const status = s.status || 'rascunho';
  switch (acao) {
    case 'aprovar':
    case 'reprovar':
      if (!p.podeAprovar) return 'sem permissão para aprovar';
      return status === 'aguardando_aprovacao' ? null : `está ${rotulo(status)}`;
    case 'cancelar':
      if (!p.podeCancelarAprovada) return 'sem permissão para cancelar';
      return status === 'aprovada' ? null : `só aprovadas podem ser canceladas (está ${rotulo(status)})`;
    case 'excluir':
      if (p.podeExcluirDeTerceiros) return null;
      if (s.user_id !== p.usuarioId) return 'é de outro usuário';
      return status === 'rascunho' ? null : `só rascunhos podem ser excluídos (está ${rotulo(status)})`;
  }
}

export function planejarLote<T extends SimulacaoLote>(acao: AcaoLote, selecionadas: T[], p: PermissoesLote): PlanoLote<T> {
  const plano: PlanoLote<T> = { aplicar: [], ignoradas: [] };
  for (const s of selecionadas) {
    const motivo = motivoParaIgnorar(acao, s, p);
    if (motivo) plano.ignoradas.push({ simulacao: s, motivo });
    else plano.aplicar.push(s);
  }
  return plano;
}

const VERBO: Record<AcaoLote, [string, string]> = {
  aprovar: ['aprovada', 'aprovadas'],
  reprovar: ['reprovada', 'reprovadas'],
  cancelar: ['cancelada', 'canceladas'],
  excluir: ['excluída', 'excluídas'],
};

/** "8 aprovadas · 1 ignorada · 1 falhou". */
export function resumirLote(acao: AcaoLote, feitas: number, ignoradas: number, falhas: number): string {
  const [um, varios] = VERBO[acao];
  const partes = [`${feitas} ${feitas === 1 ? um : varios}`];
  if (ignoradas > 0) partes.push(`${ignoradas} ${ignoradas === 1 ? 'ignorada' : 'ignoradas'}`);
  if (falhas > 0) partes.push(`${falhas} ${falhas === 1 ? 'falhou' : 'falharam'}`);
  return partes.join(' · ');
}
