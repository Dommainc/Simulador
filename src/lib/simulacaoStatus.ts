/**
 * Transições de status da simulação.
 *
 * O fluxo estava implementado três vezes — Aprovações, Meus Registros e o painel
 * administrativo — e as três divergiam: o painel admin não gravava `aprovado_por`,
 * e nenhuma das três limpava os campos da transição anterior. Uma simulação
 * rejeitada continuava carregando o `aprovado_por` de uma aprovação passada, o que
 * corrompe qualquer consulta de auditoria do tipo "quem aprovou isto".
 *
 * Cada transição aqui grava o estado COMPLETO: preenche o que passa a valer e
 * limpa o que deixou de valer. Preferir isto a `update` parciais espalhados.
 */

export type SimulacaoStatus =
  | 'rascunho'
  | 'aguardando_aprovacao'
  | 'aprovada'
  | 'rejeitada'
  | 'cancelada';

interface PatchStatus {
  status: SimulacaoStatus;
  aprovado_por: string | null;
  aprovado_em: string | null;
  motivo_rejeicao: string | null;
}

/** Volta ao início da fila. Descarta parecer anterior, seja aprovação ou rejeição. */
export function patchEnviarParaAprovacao(): PatchStatus {
  return {
    status: 'aguardando_aprovacao',
    aprovado_por: null,
    aprovado_em: null,
    motivo_rejeicao: null,
  };
}

/** Aprova registrando autor e data. `aprovadorId` ausente é erro de chamada, não estado válido. */
export function patchAprovar(aprovadorId: string): PatchStatus {
  return {
    status: 'aprovada',
    aprovado_por: aprovadorId,
    aprovado_em: new Date().toISOString(),
    motivo_rejeicao: null,
  };
}

/** Rejeita com motivo. Limpa a aprovação anterior para não deixar rastro contraditório. */
export function patchRejeitar(motivo: string): PatchStatus {
  return {
    status: 'rejeitada',
    aprovado_por: null,
    aprovado_em: null,
    motivo_rejeicao: motivo,
  };
}
